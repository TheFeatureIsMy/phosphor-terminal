"""Admin API for provider configuration: CRUD, test, enable/disable, audit."""
from __future__ import annotations

import hashlib
import json as _json
import logging
from datetime import datetime, timezone

import aiohttp
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.security.deps import get_current_tenant_id
from app.models.provider_config import ProviderAuditLog, ProviderConfig
from app.schemas.provider_config import (
    HealthCheckResultSchema, ProviderConfigPayload, ProviderConfigView,
    ProviderSummaryView, ProviderTestRequest,
)
from app.services.providers.base import ProviderCategory
from app.services.providers.config_service import (
    DuplicateProviderError, ProviderConfigService,
)
from app.services.providers.health_service import ProviderHealthService
from app.services.providers.registry import registry
from app.services.providers.scheduler import ProviderHealthScheduler
from app.services.system_trust import client_ssl_context

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/admin/providers", tags=["admin-providers"])


def _get_client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def _record_audit(db, provider_id, action, actor="api", before_hash=None, after_hash=None, ip=None):
    db.add(ProviderAuditLog(
        provider_id=provider_id, action=action, actor=actor,
        before_hash=before_hash, after_hash=after_hash, ip=ip,
    ))


def _tenant_int(raw: str | None) -> int | None:
    try:
        return int(raw) if raw is not None else None
    except (TypeError, ValueError):
        return None


def _hash_creds(credentials_ct):
    if not credentials_ct:
        return None
    return hashlib.sha256(credentials_ct.encode()).hexdigest()[:8]


@router.get("/categories")
def list_categories() -> dict:
    out = {}
    for cat in ProviderCategory:
        providers = []
        for name in registry.list_providers(cat):
            adapter = registry.get(cat, name)
            providers.append({"name": name, "is_multi_instance": adapter.is_multi_instance})
        out[cat.value] = providers
    return {"categories": out}


@router.get("", response_model=list[ProviderConfigView])
def list_providers(
    category: str | None = Query(default=None),
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    svc = ProviderConfigService()
    rows = svc.list(db, category=category, tenant_id=_tenant_int(tenant_raw))
    return [svc.to_view(r) for r in rows]



@router.get("/health-summary", response_model=ProviderSummaryView)
def health_summary(
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    q = db.query(ProviderConfig)
    tenant_id = _tenant_int(tenant_raw)
    if tenant_id is not None:
        q = q.filter(ProviderConfig.tenant_id == tenant_id)
    rows = q.all()
    by_category = {}
    total_active = total_error = total_disabled = total_configured = 0
    for r in rows:
        by_category[r.category] = by_category.get(r.category, 0) + 1
        if r.status == "active": total_active += 1
        if r.status == "error": total_error += 1
        if not r.enabled: total_disabled += 1
        if r.credential_status == "configured": total_configured += 1
    return ProviderSummaryView(
        by_category=by_category, total_active=total_active, total_error=total_error,
        total_disabled=total_disabled, total_configured=total_configured,
        total=len(rows), checked_at=datetime.now(timezone.utc),
    )


@router.post("/health-tick")
async def health_tick():
    sched = ProviderHealthScheduler()
    tested = await sched.tick_once()
    return {"tested": tested}


class BulkImportRequest(BaseModel):
    raw_text: str = Field(min_length=1, max_length=20000)


class OpenRouterOAuthRequest(BaseModel):
    code: str = Field(min_length=1)
    code_verifier: str = Field(min_length=1)
    code_challenge_method: str = Field(default="S256")
    model: str = Field(default="anthropic/claude-sonnet-4")
    instance_name: str = Field(default="openrouter-oauth")


_ENV_PROVIDER_MAP: dict[str, tuple[str, str, str, dict[str, str]]] = {
    "OPENAI_API_KEY": ("llm", "openai", "api_key", {"base_url": "https://api.openai.com/v1", "model": "gpt-4o"}),
    "ANTHROPIC_API_KEY": ("llm", "anthropic", "api_key", {"model": "claude-sonnet-4-20250514"}),
    "DEEPSEEK_API_KEY": ("llm", "deepseek", "api_key", {"base_url": "https://api.deepseek.com/v1", "model": "deepseek-chat"}),
    "DASHSCOPE_API_KEY": ("llm", "qwen", "api_key", {"base_url": "https://dashscope.aliyuncs.com/compatible-mode/v1", "model": "qwen-plus"}),
    "QWEN_API_KEY": ("llm", "qwen", "api_key", {"base_url": "https://dashscope.aliyuncs.com/compatible-mode/v1", "model": "qwen-plus"}),
    "ZHIPU_API_KEY": ("llm", "zhipu", "api_key", {"base_url": "https://open.bigmodel.cn/api/paas/v4", "model": "glm-4"}),
    "MOONSHOT_API_KEY": ("llm", "moonshot", "api_key", {"base_url": "https://api.moonshot.cn/v1", "model": "moonshot-v1-8k"}),
    "GEMINI_API_KEY": ("llm", "gemini", "api_key", {"model": "gemini-2.0-flash"}),
    "GROQ_API_KEY": ("llm", "groq", "api_key", {"base_url": "https://api.groq.com/openai/v1", "model": "llama-3.3-70b-versatile"}),
    "XAI_API_KEY": ("llm", "xai_grok", "api_key", {"base_url": "https://api.x.ai/v1", "model": "grok-3-mini"}),
    "OPENROUTER_API_KEY": ("llm", "openrouter", "api_key", {"base_url": "https://openrouter.ai/api/v1", "model": "anthropic/claude-sonnet-4"}),
    "DINGTALK_WEBHOOK": ("notification", "dingtalk", "webhook_url", {"msg_type": "markdown"}),
    "WECOM_WEBHOOK": ("notification", "wecom", "webhook_url", {"msg_type": "markdown"}),
    "DISCORD_WEBHOOK": ("notification", "discord", "webhook_url", {}),
    "TELEGRAM_BOT_TOKEN": ("notification", "telegram", "bot_token", {"dry_run": False}),
    "X_BEARER_TOKEN": ("social", "x", "bearer_token", {}),
    "LUNARCRUSH_API_KEY": ("social", "lunarcrush", "api_key", {}),
    "CRYPTOPANIC_API_KEY": ("news", "cryptopanic", "api_key", {}),
    "FINNHUB_API_KEY": ("news", "finnhub", "api_key", {"base_url": "https://finnhub.io/api/v1"}),
    "TIINGO_API_KEY": ("news", "tiingo", "api_key", {"base_url": "https://api.tiingo.com"}),
    "THS_IFIND_REFRESH_TOKEN": ("market_data", "ths_ifind", "refresh_token", {"base_url": "https://quantapi.51ifind.com"}),
    "WHALE_ALERT_API_KEY": ("onchain", "whale_alert", "api_key", {}),
}


def _parse_kv_input(raw_text: str) -> dict[str, str]:
    stripped = raw_text.strip()
    if stripped.startswith("{"):
        try:
            loaded = _json.loads(stripped)
            if isinstance(loaded, dict):
                return {str(k).strip().upper(): str(v).strip() for k, v in loaded.items() if v is not None and str(v).strip()}
        except Exception:
            pass
    out: dict[str, str] = {}
    for line in stripped.splitlines():
        clean = line.strip()
        if not clean or clean.startswith("#"):
            continue
        if clean.startswith("export "):
            clean = clean[7:].strip()
        if "=" not in clean:
            continue
        k, v = clean.split("=", 1)
        val = v.strip().strip('"').strip("'").strip()
        if k.strip() and val:
            out[k.strip().upper()] = val
    return out


@router.post("/detect-local")
async def detect_local_runtimes():
    """Probe local Ollama / LiteLLM / OpenAI-compatible bridge / Freqtrade runtimes without requiring keys."""
    detected: list[dict] = []
    timeout = aiohttp.ClientTimeout(total=1.2)
    async with aiohttp.ClientSession(timeout=timeout) as session:
        # 1) Ollama on 11434
        try:
            async with session.get("http://127.0.0.1:11434/api/tags") as resp:
                if resp.status == 200:
                    data = await resp.json(content_type=None)
                    models = [str(m.get("name") or "") for m in (data.get("models") or []) if m.get("name")]
                    detected.append({
                        "kind": "llm",
                        "category": "llm",
                        "provider_name": "ollama",
                        "label": "Ollama (本地模型)",
                        "endpoint": "http://127.0.0.1:11434",
                        "models": models[:10],
                        "suggested_model": models[0] if models else "qwen2.5:7b",
                        "ready": True,
                    })
        except Exception:
            pass

        # 2) Local OpenAI-compatible Bridge (LiteLLM / vLLM / OneAPI)
        for port in (4000, 8081, 3001):
            try:
                async with session.get(f"http://127.0.0.1:{port}/v1/models") as resp:
                    if resp.status == 200:
                        data = await resp.json(content_type=None)
                        models = [str(m.get("id") or "") for m in (data.get("data") or []) if m.get("id")]
                        detected.append({
                            "kind": "llm",
                            "category": "llm",
                            "provider_name": "local_bridge",
                            "label": f"本地 AI 网关 (:{port})",
                            "endpoint": f"http://127.0.0.1:{port}/v1",
                            "models": models[:10],
                            "suggested_model": models[0] if models else "default",
                            "ready": True,
                        })
                        break
            except Exception:
                pass

        # 3) Freqtrade
        ft_url = str(getattr(settings, "freqtrade_url", "") or "http://127.0.0.1:8080").rstrip("/")
        try:
            async with session.get(f"{ft_url}/api/v1/ping") as resp:
                if resp.status == 200:
                    detected.append({
                        "kind": "execution",
                        "category": "cex",
                        "provider_name": "freqtrade",
                        "label": "Freqtrade 执行引擎",
                        "endpoint": ft_url,
                        "models": [],
                        "ready": True,
                    })
        except Exception:
            pass

        # 4) China A-Share miniQMT / xtquant local bridge
        try:
            async with session.get("http://127.0.0.1:18810/health") as resp:
                if resp.status == 200:
                    detected.append({
                        "kind": "execution",
                        "category": "cex",
                        "provider_name": "qmt_bridge",
                        "label": "miniQMT A股本地桥",
                        "endpoint": "http://127.0.0.1:18810",
                        "models": [],
                        "ready": True,
                    })
        except Exception:
            pass

        # 5) FutuOpenD TCP Gateway (127.0.0.1:11111)
        try:
            import asyncio

            _, writer = await asyncio.wait_for(asyncio.open_connection("127.0.0.1", 11111), timeout=0.6)
            writer.close()
            try:
                await writer.wait_closed()
            except Exception:
                pass
            detected.append({
                "kind": "execution",
                "category": "cex",
                "provider_name": "futu",
                "label": "富途 FutuOpenD 网关",
                "endpoint": "127.0.0.1:11111",
                "models": [],
                "ready": True,
            })
        except Exception:
            pass

    return {"detected": detected, "total": len(detected)}


@router.post("/bulk-import")
def bulk_import_providers(
    body: BulkImportRequest,
    request: Request,
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    """Parse pasted .env or JSON secrets and create/update matching provider configurations cleanly."""
    kv = _parse_kv_input(body.raw_text)
    if not kv:
        raise HTTPException(status_code=400, detail={"code": "empty_payload", "message": "未识别到有效的 KEY=VALUE 或 JSON 键值对"})

    svc = ProviderConfigService()
    tenant_id = _tenant_int(tenant_raw)
    imported: list[dict] = []
    skipped: list[str] = []

    # Pair compound credentials cleanly when present in the same paste
    compound_extras: dict[tuple[str, str], dict[str, str]] = {
        ("notification", "dingtalk"): {
            k: kv[env_k] for k, env_k in (("secret", "DINGTALK_SECRET"),) if env_k in kv
        },
        ("notification", "telegram"): {
            k: kv[env_k] for k, env_k in (("chat_id", "TELEGRAM_CHAT_ID"),) if env_k in kv
        },
        ("notification", "wxpusher"): {
            k: kv[env_k]
            for k, env_k in (("app_token", "WXPUSHER_APP_TOKEN"), ("uid", "WXPUSHER_UID"))
            if env_k in kv
        },
        ("cex", "binance"): {
            k: kv[env_k]
            for k, env_k in (("api_key", "BINANCE_API_KEY"), ("api_secret", "BINANCE_API_SECRET"))
            if env_k in kv
        },
        ("cex", "alpaca"): {
            k: kv[env_k]
            for k, env_k in (("api_key", "ALPACA_API_KEY"), ("api_secret", "ALPACA_API_SECRET"))
            if env_k in kv
        },
        ("cex", "longport"): {
            k: kv[env_k]
            for k, env_k in (
                ("app_key", "LONGPORT_APP_KEY"),
                ("app_secret", "LONGPORT_APP_SECRET"),
                ("access_token", "LONGPORT_ACCESS_TOKEN"),
            )
            if env_k in kv
        },
        ("cex", "qmt_bridge"): {
            k: kv[env_k]
            for k, env_k in (("bridge_token", "QMT_BRIDGE_TOKEN"),)
            if env_k in kv
        },
        ("cex", "futu"): {
            k: kv[env_k]
            for k, env_k in (
                ("login_account", "FUTU_LOGIN_ACCOUNT"),
                ("trd_pwd_md5", "FUTU_TRD_PWD_MD5"),
                ("api_token", "FUTU_API_TOKEN"),
            )
            if env_k in kv
        },
    }

    handled_pairs: set[tuple[str, str]] = set()
    for env_key, raw_val in kv.items():
        spec = _ENV_PROVIDER_MAP.get(env_key)
        if not spec:
            continue
        cat, prov, cred_field, default_cfg = spec
        if not registry.has(ProviderCategory(cat), prov):
            continue
        inst = prov if cat == "llm" else None
        creds = {cred_field: raw_val, **compound_extras.get((cat, prov), {})}
        payload = {
            "category": cat,
            "provider_name": prov,
            "instance_name": inst,
            "enabled": True,
            "config": dict(default_cfg),
            "credentials": creds,
        }
        existing = svc.get_by_identity(db, cat, prov, inst, tenant_id=tenant_id)
        if existing is not None:
            merged_cfg = {**(existing.config or {}), **default_cfg}
            svc.update(db, existing.id, {"config": merged_cfg, "credentials": creds, "enabled": True}, tenant_id=tenant_id)
            imported.append({"category": cat, "provider_name": prov, "action": "updated"})
        else:
            row = svc.upsert(db, payload, tenant_id=tenant_id)
            imported.append({"category": cat, "provider_name": prov, "action": "created", "id": row.id})
        handled_pairs.add((cat, prov))

    # Handle standalone compound pairs (e.g. WXPUSHER / BINANCE)
    for (cat, prov), extra_creds in compound_extras.items():
        if (cat, prov) in handled_pairs or not extra_creds:
            continue
        if (cat, prov) == ("notification", "wxpusher") and not (extra_creds.get("app_token") and extra_creds.get("uid")):
            continue
        if (cat, prov) == ("cex", "binance") and not (extra_creds.get("api_key") and extra_creds.get("api_secret")):
            continue
        if (cat, prov) == ("cex", "alpaca") and not (extra_creds.get("api_key") and extra_creds.get("api_secret")):
            continue
        if (cat, prov) == ("cex", "longport") and not (
            extra_creds.get("app_key") and extra_creds.get("app_secret") and extra_creds.get("access_token")
        ):
            continue
        if (cat, prov) == ("cex", "qmt_bridge") and not extra_creds.get("bridge_token"):
            continue
        if (cat, prov) == ("cex", "futu") and not (
            extra_creds.get("login_account") or extra_creds.get("api_token")
        ):
            continue
        if not registry.has(ProviderCategory(cat), prov):
            continue
        existing = svc.get_by_identity(db, cat, prov, None, tenant_id=tenant_id)
        if prov == "binance":
            default_cfg = {"mode": "demo", "base_url": "https://demo-api.binance.com/api"}
        elif prov == "alpaca":
            default_cfg = {"mode": "paper"}
        elif prov == "futu":
            default_cfg = {"mode": "simulate", "opend_host": "127.0.0.1", "opend_port": 11111}
        else:
            default_cfg = {}
        if existing is not None:
            svc.update(db, existing.id, {"credentials": extra_creds, "enabled": True}, tenant_id=tenant_id)
            imported.append({"category": cat, "provider_name": prov, "action": "updated"})
        else:
            svc.upsert(db, {
                "category": cat, "provider_name": prov, "instance_name": None,
                "enabled": True, "config": default_cfg, "credentials": extra_creds,
            }, tenant_id=tenant_id)
            imported.append({"category": cat, "provider_name": prov, "action": "created"})
        handled_pairs.add((cat, prov))

    for k in kv:
        if k not in _ENV_PROVIDER_MAP and k not in (
            "DINGTALK_SECRET", "TELEGRAM_CHAT_ID", "WXPUSHER_APP_TOKEN", "WXPUSHER_UID",
            "BINANCE_API_KEY", "BINANCE_API_SECRET",
            "ALPACA_API_KEY", "ALPACA_API_SECRET",
            "LONGPORT_APP_KEY", "LONGPORT_APP_SECRET", "LONGPORT_ACCESS_TOKEN",
            "QMT_BRIDGE_TOKEN",
            "FUTU_LOGIN_ACCOUNT", "FUTU_TRD_PWD_MD5", "FUTU_API_TOKEN",
        ):
            skipped.append(k)

    db.commit()
    return {"imported": imported, "imported_count": len(imported), "skipped_keys": skipped}


@router.post("/openrouter/oauth-exchange", response_model=ProviderConfigView)
async def openrouter_oauth_exchange(
    body: OpenRouterOAuthRequest,
    request: Request,
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    """Exchange OpenRouter OAuth PKCE code for an API key and store it encrypted."""
    timeout = aiohttp.ClientTimeout(total=12.0)
    connector = aiohttp.TCPConnector(ssl=client_ssl_context())
    try:
        async with aiohttp.ClientSession(timeout=timeout, connector=connector) as session:
            async with session.post(
                "https://openrouter.ai/api/v1/auth/keys",
                json={
                    "code": body.code,
                    "code_verifier": body.code_verifier,
                    "code_challenge_method": body.code_challenge_method,
                },
            ) as resp:
                data = await resp.json(content_type=None)
                if resp.status >= 400 or not isinstance(data, dict) or not data.get("key"):
                    raise HTTPException(
                        status_code=400,
                        detail={"code": "oauth_exchange_failed", "message": str(data)[:200]},
                    )
                api_key = str(data["key"]).strip()
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail={"code": "oauth_upstream_error", "message": str(exc)[:200]})

    svc = ProviderConfigService()
    tenant_id = _tenant_int(tenant_raw)
    cfg = {"base_url": "https://openrouter.ai/api/v1", "model": body.model}
    creds = {"api_key": api_key}
    existing = svc.get_by_identity(db, "llm", "openrouter", body.instance_name, tenant_id=tenant_id)
    if existing is not None:
        svc.update(db, existing.id, {"config": cfg, "credentials": creds, "enabled": True}, tenant_id=tenant_id)
        db.commit()
        db.refresh(existing)
        _record_audit(db, existing.id, "oauth_update", after_hash=_hash_creds(existing.credentials_ct), ip=_get_client_ip(request))
        db.commit()
        return svc.to_view(existing)
    row = svc.upsert(
        db,
        {
            "category": "llm",
            "provider_name": "openrouter",
            "instance_name": body.instance_name,
            "enabled": True,
            "config": cfg,
            "credentials": creds,
        },
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(row)
    _record_audit(db, row.id, "oauth_create", after_hash=_hash_creds(row.credentials_ct), ip=_get_client_ip(request))
    db.commit()
    return svc.to_view(row)


class FutuOpenDDeployRequest(BaseModel):
    login_account: str = Field(default="", max_length=64)
    login_pwd_md5: str = Field(default="", max_length=64)
    port: int = Field(default=11111, ge=1, le=65535)
    dry_run: bool = False


@router.post("/futu/deploy-opend")
async def deploy_futu_opend(body: FutuOpenDDeployRequest):
    """Check or start the local FutuOpenD Docker gateway cleanly."""
    import asyncio
    import os
    import shutil
    from pathlib import Path

    compose_path = Path(__file__).resolve().parents[4] / "docker-compose.futu.yml"
    cmd_hint = "docker compose -f docker-compose.futu.yml up -d futu-opend"

    async def _is_open() -> bool:
        try:
            _, writer = await asyncio.wait_for(asyncio.open_connection("127.0.0.1", body.port), timeout=0.6)
            writer.close()
            try:
                await writer.wait_closed()
            except Exception:
                pass
            return True
        except Exception:
            return False

    if await _is_open():
        return {
            "status": "already_running",
            "reachable": True,
            "endpoint": f"127.0.0.1:{body.port}",
            "command": cmd_hint,
            "message": f"FutuOpenD 网关已在 127.0.0.1:{body.port} 运行中，可直接测试连接。",
        }

    if body.dry_run:
        return {
            "status": "ready",
            "reachable": False,
            "endpoint": f"127.0.0.1:{body.port}",
            "command": cmd_hint,
            "message": "可执行下方 Docker 命令或在装有 Docker 的主机点击部署。",
        }

    docker_bin = shutil.which("docker")
    if not docker_bin:
        return {
            "status": "docker_missing",
            "reachable": False,
            "endpoint": f"127.0.0.1:{body.port}",
            "command": cmd_hint,
            "message": "本机未检测到 Docker，请先下载桌面版 FutuOpenD 客户端或在容器宿主机执行命令启动。",
        }

    if not compose_path.exists():
        return {
            "status": "compose_missing",
            "reachable": False,
            "endpoint": f"127.0.0.1:{body.port}",
            "command": cmd_hint,
            "message": "未找到 docker-compose.futu.yml。",
        }

    env = dict(os.environ)
    if body.login_account.strip():
        env["FUTU_LOGIN_ACCOUNT"] = body.login_account.strip()
    if body.login_pwd_md5.strip():
        env["FUTU_LOGIN_PWD_MD5"] = body.login_pwd_md5.strip()

    proc = await asyncio.create_subprocess_exec(
        docker_bin,
        "compose",
        "-f",
        str(compose_path),
        "up",
        "-d",
        "futu-opend",
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
        env=env,
    )
    stdout_b, stderr_b = await asyncio.wait_for(proc.communicate(), timeout=30.0)
    if proc.returncode != 0:
        err = (stderr_b or stdout_b).decode(errors="ignore").strip()[:220]
        return {
            "status": "deploy_failed",
            "reachable": False,
            "endpoint": f"127.0.0.1:{body.port}",
            "command": cmd_hint,
            "message": f"Docker 启动未成功：{err}",
        }

    await asyncio.sleep(1.0)
    up = await _is_open()
    return {
        "status": "deployed",
        "reachable": up,
        "endpoint": f"127.0.0.1:{body.port}",
        "command": cmd_hint,
        "message": "FutuOpenD 容器已启动。" if up else "FutuOpenD 容器已启动，请稍候完成短信设备锁校验后点击测速。",
    }


class RoutingUpdateRequest(BaseModel):
    priority: int | None = Field(default=None, ge=0, le=10_000)
    is_active: bool | None = None
    routing_role: str | None = Field(default=None, max_length=32)
    market_scope: str | None = Field(default=None, max_length=32)


@router.get("/routing-summary")
def get_routing_summary(
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    from app.services.providers.routing_service import ProviderRouterService

    return ProviderRouterService().build_summary(db, tenant_id=_tenant_int(tenant_raw))


@router.post("/{provider_id}/set-primary", response_model=ProviderConfigView)
def set_primary_provider(
    provider_id: int,
    request: Request,
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    svc = ProviderConfigService()
    row = svc.set_primary(db, provider_id, tenant_id=_tenant_int(tenant_raw))
    if row is None:
        raise HTTPException(status_code=404, detail={"code": "not_found"})
    db.commit()
    db.refresh(row)
    _record_audit(db, row.id, "set_primary", ip=_get_client_ip(request))
    db.commit()
    return svc.to_view(row)


@router.patch("/{provider_id}/routing", response_model=ProviderConfigView)
def update_provider_routing(
    provider_id: int,
    body: RoutingUpdateRequest,
    request: Request,
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    svc = ProviderConfigService()
    row = svc.update_routing(
        db,
        provider_id,
        priority=body.priority,
        is_active=body.is_active,
        routing_role=body.routing_role,
        market_scope=body.market_scope,
        tenant_id=_tenant_int(tenant_raw),
    )
    if row is None:
        raise HTTPException(status_code=404, detail={"code": "not_found"})
    db.commit()
    db.refresh(row)
    _record_audit(db, row.id, "update_routing", ip=_get_client_ip(request))
    db.commit()
    return svc.to_view(row)


@router.get("/{provider_id}", response_model=ProviderConfigView)
def get_provider(
    provider_id: int,
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    svc = ProviderConfigService()
    row = svc.get(db, provider_id, tenant_id=_tenant_int(tenant_raw))
    if row is None:
        raise HTTPException(status_code=404, detail={"code": "not_found"})
    return svc.to_view(row)


@router.post("", response_model=ProviderConfigView, status_code=201)
def create_provider(
    payload: ProviderConfigPayload,
    request: Request,
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    try:
        category = ProviderCategory(payload.category)
    except ValueError:
        raise HTTPException(status_code=400, detail={"code": "invalid_payload"})
    if not registry.has(category, payload.provider_name):
        raise HTTPException(status_code=400, detail={"code": "unknown_provider"})

    svc = ProviderConfigService()
    try:
        tenant_id = int(tenant_raw) if tenant_raw is not None else None
        row = svc.upsert(db, payload.model_dump(), tenant_id=tenant_id)
        db.commit()
        db.refresh(row)
    except DuplicateProviderError as e:
        db.rollback()
        raise HTTPException(status_code=409, detail={"code": "duplicate", "message": str(e)})

    _record_audit(db, row.id, "create", after_hash=_hash_creds(row.credentials_ct), ip=_get_client_ip(request))
    db.commit()
    return svc.to_view(row)


@router.put("/{provider_id}", response_model=ProviderConfigView)
def update_provider(
    provider_id: int,
    payload: dict,
    request: Request,
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    svc = ProviderConfigService()
    tenant_id = _tenant_int(tenant_raw)
    row = svc.get(db, provider_id, tenant_id=tenant_id)
    if row is None:
        raise HTTPException(status_code=404, detail={"code": "not_found"})
    from app.schemas.provider_config import (
        LLMConfig, CEXConfig, DeXConfig, NotificationConfig,
        MarketDataConfig, OnchainConfig, SocialConfig, NewsConfig,
    )
    schema_map = {
        "llm": LLMConfig, "cex": CEXConfig, "dex": DeXConfig,
        "notification": NotificationConfig, "market_data": MarketDataConfig,
        "onchain": OnchainConfig, "social": SocialConfig, "news": NewsConfig,
    }
    Schema = schema_map[row.category]
    payload_with_id = {**payload, "category": row.category, "provider_name": row.provider_name}
    if row.category != "llm":
        payload_with_id["instance_name"] = None
    else:
        payload_with_id["instance_name"] = row.instance_name
    validated = Schema.model_validate(payload_with_id)
    before_hash = _hash_creds(row.credentials_ct)
    updated = svc.update(db, provider_id, validated.model_dump(), tenant_id=tenant_id)
    if updated is None:
        raise HTTPException(status_code=404, detail={"code": "not_found"})
    db.commit()
    db.refresh(row)
    after_hash = _hash_creds(row.credentials_ct)
    _record_audit(db, row.id, "update", before_hash=before_hash, after_hash=after_hash, ip=_get_client_ip(request))
    db.commit()
    return svc.to_view(row)


@router.delete("/{provider_id}", status_code=204)
def delete_provider(
    provider_id: int,
    request: Request,
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    svc = ProviderConfigService()
    tenant_id = _tenant_int(tenant_raw)
    row = svc.get(db, provider_id, tenant_id=tenant_id)
    if row is None:
        raise HTTPException(status_code=404, detail={"code": "not_found"})
    # Insert audit log FIRST so the FK is satisfied when the row is deleted
    _record_audit(db, provider_id, "delete", ip=_get_client_ip(request))
    svc.delete(db, provider_id, tenant_id=tenant_id)
    db.commit()


@router.post("/{provider_id}/test", response_model=HealthCheckResultSchema)
async def test_provider(
    provider_id: int,
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    svc = ProviderConfigService()
    row = svc.get(db, provider_id, tenant_id=_tenant_int(tenant_raw))
    if row is None:
        raise HTTPException(status_code=404, detail={"code": "not_found"})
    health = ProviderHealthService(registry=registry)
    result = await health.test_from_row(db, row)
    db.commit()
    return HealthCheckResultSchema(
        success=result.success, status=result.status.value,
        latency_ms=result.latency_ms, error=result.error,
        rate_limit=result.rate_limit.model_dump() if result.rate_limit else None,
        checked_at=result.checked_at,
    )


@router.post("/test", response_model=HealthCheckResultSchema)
async def test_ephemeral(body: ProviderTestRequest):
    health = ProviderHealthService(registry=registry)
    result = await health.test_ephemeral(
        category=body.category, provider_name=body.provider_name,
        credentials=body.credentials or {}, config=body.config,
    )
    return HealthCheckResultSchema(
        success=result.success, status=result.status.value,
        latency_ms=result.latency_ms, error=result.error,
        rate_limit=result.rate_limit.model_dump() if result.rate_limit else None,
        checked_at=result.checked_at,
    )


@router.post("/{provider_id}/enable", response_model=ProviderConfigView)
def enable_provider(
    provider_id: int,
    request: Request,
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    svc = ProviderConfigService()
    row = svc.set_enabled(
        db, provider_id, True, tenant_id=_tenant_int(tenant_raw),
    )
    if row is None:
        raise HTTPException(status_code=404, detail={"code": "not_found"})
    db.commit()
    _record_audit(db, row.id, "enable", ip=_get_client_ip(request))
    db.commit()
    return svc.to_view(row)


@router.post("/{provider_id}/disable", response_model=ProviderConfigView)
def disable_provider(
    provider_id: int,
    request: Request,
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    svc = ProviderConfigService()
    row = svc.set_enabled(
        db, provider_id, False, tenant_id=_tenant_int(tenant_raw),
    )
    if row is None:
        raise HTTPException(status_code=404, detail={"code": "not_found"})
    db.commit()
    _record_audit(db, row.id, "disable", ip=_get_client_ip(request))
    db.commit()
    return svc.to_view(row)


@router.post("/{provider_id}/rotate-credentials", status_code=501)
def rotate_credentials(provider_id: int):
    raise HTTPException(status_code=501, detail={"code": "not_implemented"})


@router.get("/{provider_id}/audit-log")
def get_audit_log(
    provider_id: int,
    limit: int = Query(default=50, ge=1, le=500),
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    row = ProviderConfigService().get(
        db, provider_id, tenant_id=_tenant_int(tenant_raw),
    )
    if row is None:
        raise HTTPException(status_code=404, detail={"code": "not_found"})
    rows = db.query(ProviderAuditLog).filter(
        ProviderAuditLog.provider_id == provider_id
    ).order_by(ProviderAuditLog.created_at.desc()).limit(limit).all()
    return [{
        "id": r.id, "action": r.action, "actor": r.actor,
        "before_hash": r.before_hash, "after_hash": r.after_hash,
        "ip": r.ip, "created_at": r.created_at.isoformat() if r.created_at else None,
    } for r in rows]


