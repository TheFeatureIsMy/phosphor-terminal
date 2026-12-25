"""Alternative.me Crypto Fear & Greed Index adapter (zero-config free public social sentiment)."""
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

_FNG_URL = "https://api.alternative.me/fng/"


class FearGreedConfig(BaseModel):
    base_url: str = Field(default=_FNG_URL)
    timeout_s: float = Field(default=6.0)
    limit: int = Field(default=7, ge=1, le=30)


class FearGreedProvider:
    """Zero-config macro crypto sentiment index (Alternative.me Fear & Greed)."""

    category = ProviderCategory.SOCIAL
    provider_name = "fear_greed"
    is_multi_instance = False
    config_schema = FearGreedConfig

    async def test_connection(self, credentials: dict, config: dict) -> HealthCheckResult:
        cfg = self.config_schema.model_validate(config or {})
        timeout = aiohttp.ClientTimeout(total=cfg.timeout_s)
        connector = aiohttp.TCPConnector(ssl=client_ssl_context())
        start = time.monotonic()
        try:
            async with aiohttp.ClientSession(timeout=timeout, connector=connector) as session:
                async with session.get(cfg.base_url, params={"limit": "1"}) as resp:
                    latency = int((time.monotonic() - start) * 1000)
                    if resp.status == 200:
                        data = await resp.json(content_type=None)
                        if isinstance(data, dict) and data.get("data"):
                            return HealthCheckResult(
                                success=True, status=ProviderStatus.ACTIVE, latency_ms=latency, rate_limit=None,
                            )
                        return HealthCheckResult(
                            success=False, status=ProviderStatus.ERROR, latency_ms=latency, error="Empty index payload",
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
        status, data = await fetch_json(cfg.base_url, params={"limit": str(cfg.limit)}, timeout_s=cfg.timeout_s)
        if status != 200 or not isinstance(data, dict):
            return None
        rows = data.get("data") or []
        if not rows or not isinstance(rows[0], dict):
            return None
        latest = rows[0]
        val = int(latest.get("value") or 50)
        label = str(latest.get("value_classification") or "Neutral")
        ts = latest.get("timestamp")
        pub_iso = (
            datetime.fromtimestamp(int(ts), tz=timezone.utc).isoformat()
            if str(ts).isdigit()
            else datetime.now(timezone.utc).isoformat()
        )
        summary = f"Crypto Fear & Greed Index: {val}/100 ({label})"
        return {
            "provider": self.provider_name,
            "score": round((val - 50) / 50.0, 3),
            "fear_greed_value": val,
            "classification": label,
            "post_count": len(rows),
            "texts": [summary],
            "items": [
                {
                    "source": self.provider_name,
                    "author": "Alternative.me",
                    "title": summary,
                    "url": "https://alternative.me/crypto/fear-and-greed-index/",
                    "published_at": pub_iso,
                }
            ],
        }
