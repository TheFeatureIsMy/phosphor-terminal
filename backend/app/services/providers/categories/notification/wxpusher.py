"""WxPusher (个人微信服务号推送) notification adapter."""
from __future__ import annotations

import time
from typing import Any

import aiohttp
from pydantic import BaseModel, Field

from app.services.providers.base import (
    HealthCheckResult, ProviderCategory, ProviderStatus, RateLimitInfo,
)
from app.services.system_trust import client_ssl_context

_WXPUSHER_SEND_URL = "https://wxpusher.zjiecode.com/api/send/message"


class WxPusherConfig(BaseModel):
    timeout_s: float = Field(default=6.0)


class WxPusherProvider:
    """WxPusher personal WeChat service-account push adapter."""

    category = ProviderCategory.NOTIFICATION
    provider_name = "wxpusher"
    is_multi_instance = False
    config_schema = WxPusherConfig

    async def send_message(
        self,
        credentials: dict,
        config: dict,
        *,
        title: str,
        markdown_text: str,
    ) -> tuple[bool, int | None, str | None]:
        app_token = str(credentials.get("app_token") or "").strip()
        uid = str(credentials.get("uid") or "").strip()
        if not app_token or not uid:
            return False, None, "app_token and uid required"
        cfg = self.config_schema.model_validate(config or {})
        uids = [u.strip() for u in uid.split(",") if u.strip()]
        payload: dict[str, Any] = {
            "appToken": app_token,
            "summary": title[:100],
            "content": f"### {title}\n\n{markdown_text}",
            "contentType": 3,  # Markdown
            "uids": uids,
        }
        timeout = aiohttp.ClientTimeout(total=cfg.timeout_s)
        connector = aiohttp.TCPConnector(ssl=client_ssl_context())
        start = time.monotonic()
        try:
            async with aiohttp.ClientSession(timeout=timeout, connector=connector) as session:
                async with session.post(_WXPUSHER_SEND_URL, json=payload) as resp:
                    latency = int((time.monotonic() - start) * 1000)
                    body = await resp.json(content_type=None)
                    if resp.status == 200 and isinstance(body, dict) and body.get("code") == 1000:
                        return True, latency, None
                    err = body.get("msg") if isinstance(body, dict) else f"HTTP {resp.status}"
                    return False, latency, str(err)[:200]
        except Exception as exc:
            return False, None, str(exc)[:200]

    async def test_connection(self, credentials: dict, config: dict) -> HealthCheckResult:
        ok, latency, err = await self.send_message(
            credentials,
            config,
            title="AlphaLoop 微信推送测试",
            markdown_text="AlphaLoop 量化终端个人微信（WxPusher）通知通道验证成功。",
        )
        return HealthCheckResult(
            success=ok,
            status=ProviderStatus.ACTIVE if ok else ProviderStatus.ERROR,
            latency_ms=latency,
            error=err,
            rate_limit=None,
        )

    async def fetch_rate_limit(self, credentials: dict, config: dict) -> RateLimitInfo | None:
        return None

    def mask_config(self, config: dict) -> dict:
        return dict(config)
