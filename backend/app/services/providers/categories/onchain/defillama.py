"""DefiLlama TVL + Mempool.space public on-chain adapter (zero-config free feed)."""
from __future__ import annotations

import time

import aiohttp
from pydantic import BaseModel, Field

from app.services.providers.base import (
    HealthCheckResult, ProviderCategory, ProviderStatus, RateLimitInfo,
)
from app.services.providers.http_client import fetch_json
from app.services.system_trust import client_ssl_context

_LLAMA_CHAINS_URL = "https://api.llama.fi/v2/chains"
_MEMPOOL_FEES_URL = "https://mempool.space/api/v1/fees/recommended"


class DefiLlamaConfig(BaseModel):
    base_url: str = Field(default="https://api.llama.fi")
    mempool_url: str = Field(default="https://mempool.space")
    timeout_s: float = Field(default=8.0)


class DefiLlamaOnchainProvider:
    """Zero-config public on-chain TVL & Bitcoin mempool congestion adapter."""

    category = ProviderCategory.ONCHAIN
    provider_name = "defillama"
    is_multi_instance = False
    config_schema = DefiLlamaConfig

    async def test_connection(self, credentials: dict, config: dict) -> HealthCheckResult:
        cfg = self.config_schema.model_validate(config or {})
        timeout = aiohttp.ClientTimeout(total=cfg.timeout_s)
        connector = aiohttp.TCPConnector(ssl=client_ssl_context())
        start = time.monotonic()
        try:
            async with aiohttp.ClientSession(timeout=timeout, connector=connector) as session:
                async with session.get(f"{cfg.base_url.rstrip('/')}/v2/chains") as resp:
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

    async def fetch_onchain_metrics(
        self, credentials: dict, config: dict, symbol: str,
    ) -> dict | None:
        cfg = self.config_schema.model_validate(config or {})
        status, chains = await fetch_json(f"{cfg.base_url.rstrip('/')}/v2/chains", timeout_s=cfg.timeout_s)
        fee_status, fees = await fetch_json(
            f"{cfg.mempool_url.rstrip('/')}/api/v1/fees/recommended", timeout_s=cfg.timeout_s
        )
        total_tvl = 0.0
        if status == 200 and isinstance(chains, list):
            total_tvl = sum(float(c.get("tvl") or 0.0) for c in chains if isinstance(c, dict))
        fastest_fee = int(fees.get("fastestFee") or 0) if fee_status == 200 and isinstance(fees, dict) else 0
        if total_tvl <= 0 and fastest_fee <= 0:
            return None
        return {
            "provider": self.provider_name,
            "total_defi_tvl_usd": round(total_tvl, 2),
            "btc_fastest_fee_sat_vb": fastest_fee,
            "contract_interactions": fastest_fee,
        }
