"""DingTalk (钉钉) custom group robot notification adapter with optional HMAC-SHA256 signing."""
from __future__ import annotations

import base64
import hashlib
import hmac
import time
import urllib.parse
from typing import Any

import aiohttp
from pydantic import BaseModel, Field

from app.services.providers.base import (
    HealthCheckResult, ProviderCategory, ProviderStatus, RateLimitInfo,
)
from app.services.system_trust import client_ssl_context


def sign_dingtalk_url(webhook_url: str, secret: str | None = None, ts_ms: int | None = None) -> str:
    """Append DingTalk timestamp & HMAC-SHA256 signature query parameters when secret is set."""
    if not secret:
        return webhook_url
    timestamp = str(ts_ms if ts_ms is not None else int(time.time() * 1000))
    string_to_sign = f"{timestamp}\n{secret}"
    hmac_code = hmac.new(
        secret.encode("utf-8"),
        string_to_sign.encode("utf-8"),
        digestmod=hashlib.sha256,
    ).digest()
    sign = urllib.parse.quote_plus(base64.b64encode(hmac_code).decode("utf-8"))
    sep = "&" if "?" in webhook_url else "?"
    return f"{webhook_url}{sep}timestamp={timestamp}&sign={sign}"


class DingTalkConfig(BaseModel):
    msg_type: str = Field(default="markdown")
    timeout_s: float = Field(default=6.0)


class DingTalkProvider:
    """DingTalk group robot notification adapter."""

    category = ProviderCategory.NOTIFICATION
    provider_name = "dingtalk"
    is_multi_instance = False
    config_schema = DingTalkConfig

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
        secret = str(credentials.get("secret") or "").strip() or None
        cfg = self.config_schema.model_validate(config or {})
        signed_url = sign_dingtalk_url(webhook_url, secret)
        if cfg.msg_type == "text":
            payload: dict[str, Any] = {"msgtype": "text", "text": {"content": f"{title}\n{markdown_text}"}}
        else:
            payload = {
                "msgtype": "markdown",
                "markdown": {"title": title, "text": f"### {title}\n\n{markdown_text}"},
            }
        timeout = aiohttp.ClientTimeout(total=cfg.timeout_s)
        connector = aiohttp.TCPConnector(ssl=client_ssl_context())
        start = time.monotonic()
        try:
            async with aiohttp.ClientSession(timeout=timeout, connector=connector) as session:
                async with session.post(signed_url, json=payload) as resp:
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
            title="AlphaLoop 钉钉通知测试",
            markdown_text="AlphaLoop 量化终端已成功连通钉钉机器人告警通道。",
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
