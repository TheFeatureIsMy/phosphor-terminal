"""CryptoQuant on-chain adapter. Real implementation."""
from __future__ import annotations

import time

import aiohttp
from pydantic import BaseModel, Field

from app.services.providers.base import (
    HealthCheckResult, ProviderCategory, ProviderStatus, RateLimitInfo,
)
from app.services.providers.http_client import base_asset, fetch_json


class CryptoQuantConfig(BaseModel):
    base_url: str = Field(default="https://api.cryptoquant.com")
    timeout_s: float = Field(default=10.0)


class CryptoQuantProvider:
    """CryptoQuant on-chain data adapter.

    Health check uses the cheapest public metric endpoint with API key
    in X-API-Token header. 401 maps to INACTIVE.
    """

    category = ProviderCategory.ONCHAIN
    provider_name = "cryptoquant"
    is_multi_instance = False
    config_schema = CryptoQuantConfig

    async def test_connection(self, credentials: dict, config: dict) -> HealthCheckResult:
        api_key = credentials.get("api_key", "")
        if not api_key:
            return HealthCheckResult(
                success=False, status=ProviderStatus.ERROR,
                error="api_key required", latency_ms=None, rate_limit=None,
            )
        cfg = self.config_schema.model_validate(config)
        url = f"{cfg.base_url.rstrip('/')}/v2/btc/metrics/indicators/sopr?window=1d"
        headers = {"X-API-Token": api_key}
        timeout = aiohttp.ClientTimeout(total=cfg.timeout_s)
        start = time.monotonic()
        try:
            async with aiohttp.ClientSession(timeout=timeout) as session:
                async with session.get(url, headers=headers) as resp:
                    latency = int((time.monotonic() - start) * 1000)
                    if resp.status == 200:
                        return HealthCheckResult(
                            success=True, status=ProviderStatus.ACTIVE,
                            latency_ms=latency, rate_limit=None,
                        )
                    body = await resp.text()
                    err = f"HTTP {resp.status}: {body[:120]}"
                    status = (
                        ProviderStatus.INACTIVE
                        if resp.status in (401, 403) else ProviderStatus.ERROR
                    )
                    return HealthCheckResult(
                        success=False, status=status,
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

    async def fetch_onchain_metrics(
        self, credentials: dict, config: dict, symbol: str,
    ) -> dict | None:
        """Fetch exchange inflow/outflow metrics from CryptoQuant."""
        api_key = (credentials or {}).get("api_key", "")
        if not api_key:
            return None
        cfg = self.config_schema.model_validate(config or {})
        asset = base_asset(symbol).lower()
        url = f"{cfg.base_url.rstrip('/')}/v1/{asset}/exchange-flows/inflow"
        status, data = await fetch_json(
            url,
            params={"window": "day", "limit": 2},
            headers={"X-API-Token": api_key},
            timeout_s=cfg.timeout_s,
        )
        if status != 200 or not isinstance(data, dict):
            return None
        rows = (data.get("result") or {}).get("data") or []
        if not rows:
            return None
        latest = rows[-1] if isinstance(rows[-1], dict) else {}
        return {
            "provider": self.provider_name,
            "exchange_inflow_24h": float(latest.get("inflow_total") or latest.get("value") or 0.0),
        }
