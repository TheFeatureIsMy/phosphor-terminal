"""Deterministic multi-provider routing and orchestration policy summary."""
from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from app.models.provider_config import ProviderConfig
from app.services.providers.config_service import ProviderConfigService


def _is_usable(row: ProviderConfig) -> bool:
    if not row.enabled:
        return False
    if row.category == "cex" and row.provider_name in ("freqtrade", "qmt_bridge", "futu"):
        return True
    if row.category == "dex" and row.provider_name in ("hyperliquid",):
        return True
    if row.category == "llm" and row.provider_name in ("ollama", "local_bridge"):
        return True
    if row.category in ("market_data", "news", "social", "onchain") and row.provider_name in (
        "kline", "orderbook", "funding", "oi",
        "cls_cn", "crypto_rss", "cryptopanic", "cryptocompare_news",
        "fear_greed", "defillama",
    ):
        return True
    return row.credential_status == "configured"


def _row_brief(row: ProviderConfig) -> dict[str, Any]:
    cfg = row.config or {}
    return {
        "id": row.id,
        "category": row.category,
        "provider_name": row.provider_name,
        "instance_name": row.instance_name,
        "is_active": bool(row.is_active),
        "priority": int(row.priority or 0),
        "status": row.status or "unknown",
        "latency_ms": row.latency_ms,
        "routing_role": cfg.get("routing_role", "default"),
        "market_scope": cfg.get("market_scope", "all"),
        "model": cfg.get("model"),
    }


def _health_rank(row: ProviderConfig) -> tuple[int, int, int, int]:
    status_score = 2 if row.status == "active" else (1 if row.status in ("unknown", "degraded") else 0)
    return (
        1 if row.is_active else 0,
        status_score,
        int(row.priority or 0),
        -(int(row.latency_ms) if row.latency_ms is not None else 9999),
    )


class ProviderRouterService:
    """Resolves active primary/failover/fan-out routes across all configured providers."""

    def __init__(self, config_service: ProviderConfigService | None = None) -> None:
        self._cfg = config_service or ProviderConfigService()

    def build_summary(self, db: Session, tenant_id: int | None = None) -> dict[str, Any]:
        rows = [r for r in self._cfg.list(db, enabled_only=True, tenant_id=tenant_id) if _is_usable(r)]

        by_cat: dict[str, list[ProviderConfig]] = {}
        for r in rows:
            by_cat.setdefault(r.category, []).append(r)

        # 1. Execution: primary per market scope
        exec_rows = sorted(by_cat.get("cex", []) + by_cat.get("dex", []), key=_health_rank, reverse=True)
        exec_primary = _row_brief(exec_rows[0]) if exec_rows else None

        # 2. Market Data: ordered priority failover chain
        mkt_rows = sorted(by_cat.get("market_data", []), key=_health_rank, reverse=True)
        market_chain = [_row_brief(r) for r in mkt_rows]

        # 3. Intelligence (news + social + onchain): parallel fan-out merge
        intel_rows = sorted(
            by_cat.get("news", []) + by_cat.get("social", []) + by_cat.get("onchain", []),
            key=_health_rank,
            reverse=True,
        )
        intel_pool = [_row_brief(r) for r in intel_rows]

        # 4. LLM: role-bound routing (fast / reasoning / fallback / primary)
        llm_rows = sorted(by_cat.get("llm", []), key=_health_rank, reverse=True)
        llm_roles: dict[str, dict[str, Any] | None] = {
            "primary": _row_brief(llm_rows[0]) if llm_rows else None,
            "fast": None,
            "reasoning": None,
            "fallback": None,
        }
        for r in llm_rows:
            role = str((r.config or {}).get("routing_role") or "").lower()
            if role in ("fast", "reasoning", "fallback") and llm_roles[role] is None:
                llm_roles[role] = _row_brief(r)
        if llm_roles["fast"] is None and llm_rows:
            llm_roles["fast"] = _row_brief(llm_rows[0])
        if llm_roles["reasoning"] is None and llm_rows:
            llm_roles["reasoning"] = _row_brief(llm_rows[0])
        if llm_roles["fallback"] is None and len(llm_rows) > 1:
            llm_roles["fallback"] = _row_brief(llm_rows[1])

        # 5. Notification: all active alert channels
        notif_rows = sorted(by_cat.get("notification", []), key=_health_rank, reverse=True)

        return {
            "execution": {
                "strategy": "market_primary_route",
                "primary": exec_primary,
                "backups": [_row_brief(r) for r in exec_rows[1:]],
            },
            "market_data": {
                "strategy": "priority_failover",
                "chain": market_chain,
            },
            "intelligence": {
                "strategy": "fanout_dedup_merge",
                "sources": intel_pool,
            },
            "llm": {
                "strategy": "role_binding_with_fallback",
                "routes": llm_roles,
                "all": [_row_brief(r) for r in llm_rows],
            },
            "notification": {
                "strategy": "fanout_broadcast",
                "channels": [_row_brief(r) for r in notif_rows],
            },
        }
