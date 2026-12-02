"""CryptoCompare News adapter. Real implementation (public free tier)."""
from __future__ import annotations

import time

import aiohttp
from pydantic import BaseModel, Field

from app.services.providers.base import (
    HealthCheckResult, ProviderCategory, ProviderStatus, RateLimitInfo,
)
from app.services.providers.http_client import base_asset, fetch_json


class CryptoCompareNewsConfig(BaseModel):
    base_url: str = Field(default="https://min-api.cryptocompare.com")
    timeout_s: float = Field(default=10.0)


class CryptoCompareNewsProvider:
    """CryptoCompare news data adapter. Public free-tier /data/v2/news/."""

    category = ProviderCategory.NEWS
    provider_name = "cryptocompare_news"
    is_multi_instance = False
    config_schema = CryptoCompareNewsConfig

    async def test_connection(self, credentials: dict, config: dict) -> HealthCheckResult:
        cfg = self.config_schema.model_validate(config)
        url = f"{cfg.base_url.rstrip('/')}/data/v2/news/?lang=EN&limit=1"
        timeout = aiohttp.ClientTimeout(total=cfg.timeout_s)
        start = time.monotonic()
        try:
            async with aiohttp.ClientSession(timeout=timeout) as session:
                async with session.get(url) as resp:
                    latency = int((time.monotonic() - start) * 1000)
                    if resp.status == 200:
                        return HealthCheckResult(
                            success=True, status=ProviderStatus.ACTIVE,
                            latency_ms=latency, rate_limit=None,
                        )
                    body = await resp.text()
                    err = f"HTTP {resp.status}: {body[:120]}"
                    return HealthCheckResult(
                        success=False, status=ProviderStatus.ERROR,
                        latency_ms=latency, error=err,
                    )
        except Exception as exc:
            return HealthCheckResult(
                success=False, status=ProviderStatus.ERROR,
                latency_ms=None, error=str(exc)[:200],
            )

    async def fetch_rate_limit(self, credentials: dict, config: dict) -> RateLimitInfo | None:
        return None

    def mask_config(self, config: dict) -> dict:
        return dict(config)

    async def fetch_symbol_sentiment_feed(
        self, credentials: dict, config: dict, symbol: str,
    ) -> dict | None:
        """Fetch latest CryptoCompare news articles relevant to base symbol."""
        cfg = self.config_schema.model_validate(config or {})
        asset = base_asset(symbol)
        params: dict = {"lang": "EN", "categories": asset}
        api_key = (credentials or {}).get("api_key")
        if api_key:
            params["api_key"] = api_key
        url = f"{cfg.base_url.rstrip('/')}/data/v2/news/"
        status, data = await fetch_json(url, params=params, timeout_s=cfg.timeout_s)
        if status != 200 or not isinstance(data, dict):
            return None
        items = data.get("Data") or []
        texts = [
            f"{it.get('title', '')}. {str(it.get('body', ''))[:200]}".strip()
            for it in items[:15]
            if isinstance(it, dict) and it.get("title")
        ]
        structured = [
            {
                "source": self.provider_name,
                "author": str(it.get("source") or "CryptoCompare"),
                "title": str(it.get("title") or ""),
                "url": str(it.get("url") or ""),
                "published_at": str(it.get("published_on") or ""),
            }
            for it in items[:15]
            if isinstance(it, dict) and it.get("title")
        ]
        return {"provider": self.provider_name, "post_count": len(items), "texts": texts, "items": structured}
