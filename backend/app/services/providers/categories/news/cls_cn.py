"""CLS (财联社) 7x24 Chinese financial telegraph news adapter (zero-config free feed)."""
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

_CLS_TELEGRAPH_URL = "https://www.cls.cn/nodeapi/telegraphList"


class CLSNewsConfig(BaseModel):
    timeout_s: float = Field(default=6.0)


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
                    _CLS_TELEGRAPH_URL,
                    params={"app": "CailianpressWeb", "os": "web", "sv": "8.4.6", "rn": "5"},
                    headers={"User-Agent": "Mozilla/5.0 AlphaLoop/2.5"},
                ) as resp:
                    latency = int((time.monotonic() - start) * 1000)
                    if resp.status == 200:
                        return HealthCheckResult(
                            success=True, status=ProviderStatus.ACTIVE, latency_ms=latency, rate_limit=None,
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
            _CLS_TELEGRAPH_URL,
            params={"app": "CailianpressWeb", "os": "web", "sv": "8.4.6", "rn": "20"},
            timeout_s=cfg.timeout_s,
        )
        if status != 200 or not isinstance(data, dict):
            return None
        roll = ((data.get("data") or {}).get("roll_data") or [])
        items = []
        texts = []
        for row in roll[:15]:
            if not isinstance(row, dict):
                continue
            title = str(row.get("title") or row.get("brief") or row.get("content") or "").strip()
            if not title:
                continue
            texts.append(title)
            ctime = row.get("ctime")
            pub_iso = (
                datetime.fromtimestamp(int(ctime), tz=timezone.utc).isoformat()
                if isinstance(ctime, (int, float))
                else datetime.now(timezone.utc).isoformat()
            )
            items.append({
                "source": self.provider_name,
                "author": "财联社电报",
                "title": title[:180],
                "url": str(row.get("shareurl") or f"https://www.cls.cn/detail/{row.get('id', '')}"),
                "published_at": pub_iso,
            })
        return {"provider": self.provider_name, "post_count": len(items), "texts": texts, "items": items}
