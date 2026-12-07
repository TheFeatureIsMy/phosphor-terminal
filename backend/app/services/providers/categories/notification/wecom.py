"""WeCom (企业微信) group robot webhook notification adapter."""
from __future__ import annotations

import time
from typing import Any

import aiohttp
from pydantic import BaseModel, Field

from app.services.providers.base import (
    HealthCheckResult, ProviderCategory, ProviderStatus, RateLimitInfo,
)
from app.services.system_trust import client_ssl_context


class WeComConfig(BaseModel):
    msg_type: str = Field(default="markdown")
    timeout_s: float = Field(default=6.0)


class WeComProvider:
    """WeCom group bot webhook adapter (messages deliver straight to WeChat)."""

    category = ProviderCategory.NOTIFICATION
    provider_name = "wecom"
    is_multi_instance = False
    config_schema = WeComConfig

    async def send_message(
        self,
        credentials: dict,
        config: dict,
        *,
        title: str,
        markdown_text: str,
    ) -> tuple[bool, int | None, str | None]:
        webhook_url = str(credentials.get("webhook_url") or "").strip()
        if not webhook_url:
            return False, None, "webhook_url required"
        cfg = self.config_schema.model_validate(config or {})
        if cfg.msg_type == "text":
            payload: dict[str, Any] = {"msgtype": "text", "text": {"content": f"{title}\n{markdown_text}"}}
        else:
            payload = {
                "msgtype": "markdown",
                "markdown": {"content": f"### {title}\n{markdown_text}"},
            }
        timeout = aiohttp.ClientTimeout(total=cfg.timeout_s)
        connector = aiohttp.TCPConnector(ssl=client_ssl_context())
        start = time.monotonic()
        try:
            async with aiohttp.ClientSession(timeout=timeout, connector=connector) as session:
                async with session.post(webhook_url, json=payload) as resp:
                    latency = int((time.monotonic() - start) * 1000)
                    body = await resp.json(content_type=None)
                    if resp.status == 200 and isinstance(body, dict) and body.get("errcode") == 0:
                        return True, latency, None
                    err = body.get("errmsg") if isinstance(body, dict) else f"HTTP {resp.status}"
                    return False, latency, str(err)[:200]
        except Exception as exc:
            return False, None, str(exc)[:200]

    async def test_connection(self, credentials: dict, config: dict) -> HealthCheckResult:
        ok, latency, err = await self.send_message(
            credentials,
            config,
            title="AlphaLoop 微信通知测试",
            markdown_text="AlphaLoop 量化终端已成功连通企业微信群机器人，个人微信可实时接收策略与风控告警。",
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
