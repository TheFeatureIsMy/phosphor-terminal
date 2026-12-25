"""DEX provider registrations (Hyperliquid real public Info API; GMX/dYdX stubs)."""
from __future__ import annotations

import time

import aiohttp
from pydantic import BaseModel, Field

from app.services.providers.base import (
    HealthCheckResult, ProviderCategory, ProviderStatus, ProviderStubBase, RateLimitInfo,
)
from app.services.providers.registry import registry
from app.services.system_trust import client_ssl_context


class HyperliquidConfig(BaseModel):
    base_url: str = Field(default="https://api.hyperliquid.xyz")
    timeout_s: float = Field(default=8.0)


class HyperliquidProvider:
    """Hyperliquid perpetual DEX adapter (public /info meta probe requires no private key)."""

    category = ProviderCategory.DEX
    provider_name = "hyperliquid"
    is_multi_instance = False
    config_schema = HyperliquidConfig

    async def test_connection(self, credentials: dict, config: dict) -> HealthCheckResult:
        cfg = self.config_schema.model_validate(config or {})
        url = f"{cfg.base_url.rstrip('/')}/info"
        timeout = aiohttp.ClientTimeout(total=cfg.timeout_s)
        connector = aiohttp.TCPConnector(ssl=client_ssl_context())
        start = time.monotonic()
        try:
            async with aiohttp.ClientSession(timeout=timeout, connector=connector) as session:
                async with session.post(url, json={"type": "meta"}) as resp:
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


registry.register(HyperliquidProvider)

for _name in ("gmx", "dydx"):
    class _Stub(ProviderStubBase):
        category = ProviderCategory.DEX
        provider_name = _name
        is_multi_instance = False
    _Stub.__name__ = f"{_name.title()}Provider"
    registry.register(_Stub)
