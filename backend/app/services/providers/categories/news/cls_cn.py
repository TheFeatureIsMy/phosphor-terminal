"""China 7x24 financial telegraph news adapter (EastMoney 7x24 primary, CLS fallback — zero-config free feed)."""
from __future__ import annotations

import time
from datetime import datetime, timezone

import aiohttp
from pydantic import BaseModel, Field

from app.services.providers.base import (
    HealthCheckResult, ProviderCategory, ProviderStatus, RateLimitInfo,
)
from app.services.providers.http_client import fetch_json
from app.services.system_trust import client_ssl_context

_EASTMONEY_FAST_URL = "https://np-listapi.eastmoney.com/comm/web/getFastNewsList"
_HEADERS = {"User-Agent": "Mozilla/5.0 AlphaLoop/2.5"}


class CLSNewsConfig(BaseModel):
    timeout_s: float = Field(default=6.0)
    limit: int = Field(default=25, ge=1, le=50)


class CLSNewsProvider:
    """Zero-config China A-share & HK 7x24 breaking financial news adapter."""

    category = ProviderCategory.NEWS
    provider_name = "cls_cn"
    is_multi_instance = False
    config_schema = CLSNewsConfig

    async def test_connection(self, credentials: dict, config: dict) -> HealthCheckResult:
        cfg = self.config_schema.model_validate(config or {})
        timeout = aiohttp.ClientTimeout(total=cfg.timeout_s)
        connector = aiohttp.TCPConnector(ssl=client_ssl_context())
        start = time.monotonic()
        try:
            async with aiohttp.ClientSession(timeout=timeout, connector=connector) as session:
                async with session.get(
                    _EASTMONEY_FAST_URL,
                    params={
                        "client": "web",
                        "biz": "web_724",
                        "fastColumn": "102",
                        "sortEnd": "",
                        "pageSize": "3",
                        "req_trace": "1",
                    },
                    headers=_HEADERS,
                ) as resp:
                    latency = int((time.monotonic() - start) * 1000)
                    if resp.status == 200:
                        payload = await resp.json(content_type=None)
                        rows = ((payload or {}).get("data") or {}).get("fastNewsList") or []
                        if rows:
                            return HealthCheckResult(
                                success=True, status=ProviderStatus.ACTIVE, latency_ms=latency, rate_limit=None,
                            )
                        return HealthCheckResult(
                            success=False, status=ProviderStatus.ERROR, latency_ms=latency, error="Empty fast news feed",
                        )
                    return HealthCheckResult(
                        success=False, status=ProviderStatus.ERROR, latency_ms=latency, error=f"HTTP {resp.status}",
                    )
        except Exception as exc:
            return HealthCheckResult(success=False, status=ProviderStatus.ERROR, latency_ms=None, error=str(exc)[:200])

    async def fetch_rate_limit(self, credentials: dict, config: dict) -> RateLimitInfo | None:
        return None

    def mask_config(self, config: dict) -> dict:
        return dict(config)

    async def fetch_symbol_sentiment_feed(
        self, credentials: dict, config: dict, symbol: str,
    ) -> dict | None:
        cfg = self.config_schema.model_validate(config or {})
        status, data = await fetch_json(
            _EASTMONEY_FAST_URL,
            params={
                "client": "web",
                "biz": "web_724",
                "fastColumn": "102",
                "sortEnd": "",
                "pageSize": str(cfg.limit),
                "req_trace": "1",
            },
            headers=_HEADERS,
            timeout_s=cfg.timeout_s,
        )
        if status != 200 or not isinstance(data, dict):
            return None
        roll = ((data.get("data") or {}).get("fastNewsList") or [])
        items = []
        texts = []
        for row in roll[: cfg.limit]:
            if not isinstance(row, dict):
                continue
            title = str(row.get("title") or row.get("summary") or "").strip()
            if not title:
                continue
            texts.append(title)
            show_time = str(row.get("showTime") or "").strip()
            pub_iso = show_time or datetime.now(timezone.utc).isoformat()
            code = str(row.get("code") or "")
            items.append({
                "source": self.provider_name,
                "author": "东方财富 7×24 快讯",
                "title": title[:180],
                "url": f"https://finance.eastmoney.com/a/{code}.html" if code else "https://kuaixun.eastmoney.com/",
                "published_at": pub_iso,
            })
        return {"provider": self.provider_name, "post_count": len(items), "texts": texts, "items": items}
