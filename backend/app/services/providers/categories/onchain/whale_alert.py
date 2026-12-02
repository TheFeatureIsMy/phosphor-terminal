"""Whale Alert on-chain adapter. Real implementation (public status endpoint)."""
from __future__ import annotations

import time

import aiohttp
from pydantic import BaseModel, Field

from app.services.providers.base import (
    HealthCheckResult, ProviderCategory, ProviderStatus, RateLimitInfo,
)
from app.services.providers.http_client import base_asset, fetch_json


class WhaleAlertConfig(BaseModel):
    base_url: str = Field(default="https://api.whale-alert.io")
    timeout_s: float = Field(default=10.0)


class WhaleAlertProvider:
    """Whale Alert on-chain data adapter. Public /v1/status endpoint."""

    category = ProviderCategory.ONCHAIN
    provider_name = "whale_alert"
    is_multi_instance = False
    config_schema = WhaleAlertConfig

    async def test_connection(self, credentials: dict, config: dict) -> HealthCheckResult:
        cfg = self.config_schema.model_validate(config)
        url = f"{cfg.base_url.rstrip('/')}/v1/status"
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

    async def fetch_onchain_metrics(
        self, credentials: dict, config: dict, symbol: str,
    ) -> dict | None:
        """Fetch recent large whale transactions from Whale Alert when api_key is configured."""
        api_key = (credentials or {}).get("api_key", "")
        if not api_key:
            return None
        cfg = self.config_schema.model_validate(config or {})
        asset = base_asset(symbol).lower()
        start_ts = int(time.time()) - 86400
        url = f"{cfg.base_url.rstrip('/')}/v1/transactions"
        status, data = await fetch_json(
            url,
            params={"api_key": api_key, "currency": asset, "min_value": 500000, "start": start_ts},
            timeout_s=cfg.timeout_s,
        )
        if status != 200 or not isinstance(data, dict):
            return None
        txs = data.get("transactions") or []
        inflow_usd = 0.0
        outflow_usd = 0.0
        for tx in txs:
            amt = float(tx.get("amount_usd") or 0.0)
            to_type = ((tx.get("to") or {}).get("owner_type") or "").lower()
            from_type = ((tx.get("from") or {}).get("owner_type") or "").lower()
            if to_type == "exchange":
                inflow_usd += amt
            elif from_type == "exchange":
                outflow_usd += amt
        return {
            "provider": self.provider_name,
            "whale_transfer_count": len(txs),
            "exchange_inflow_24h": inflow_usd,
            "exchange_outflow_24h": outflow_usd,
        }
