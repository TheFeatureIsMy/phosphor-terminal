"""CryptoCompare Social adapter. Real implementation (public free tier)."""
from __future__ import annotations

import time

import aiohttp
from pydantic import BaseModel, Field

from app.services.providers.base import (
    HealthCheckResult, ProviderCategory, ProviderStatus, RateLimitInfo,
)
from app.services.providers.http_client import base_asset, fetch_json


class CryptoCompareSocialConfig(BaseModel):
    base_url: str = Field(default="https://min-api.cryptocompare.com")
    timeout_s: float = Field(default=10.0)


class CryptoCompareSocialProvider:
    """CryptoCompare social stats adapter. Public free-tier endpoint."""

    category = ProviderCategory.SOCIAL
    provider_name = "cryptocompare_social"
    is_multi_instance = False
    config_schema = CryptoCompareSocialConfig

    async def test_connection(self, credentials: dict, config: dict) -> HealthCheckResult:
        cfg = self.config_schema.model_validate(config)
        url = f"{cfg.base_url.rstrip('/')}/data/v2/social/stats/latest?symbol=BTC&aggregate=1h&limit=1"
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
        """Fetch CryptoCompare hourly social stats for base symbol."""
        cfg = self.config_schema.model_validate(config or {})
        asset = base_asset(symbol)
        params: dict = {"symbol": asset, "aggregate": "1h", "limit": 24}
        api_key = (credentials or {}).get("api_key")
        if api_key:
            params["api_key"] = api_key
        url = f"{cfg.base_url.rstrip('/')}/data/v2/social/stats/latest"
        status, data = await fetch_json(url, params=params, timeout_s=cfg.timeout_s)
        if status != 200 or not isinstance(data, dict):
            return None
        rows = (data.get("Data") or {}).get("Data") if isinstance(data.get("Data"), dict) else data.get("Data")
        if not isinstance(rows, list):
            return None
        return {"provider": self.provider_name, "hourly_stats": rows}
