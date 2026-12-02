"""LunarCrush social adapter. Real implementation (public discovery)."""
from __future__ import annotations

import time

import aiohttp
from pydantic import BaseModel, Field

from app.services.providers.base import (
    HealthCheckResult, ProviderCategory, ProviderStatus, RateLimitInfo,
)


class LunarCrushConfig(BaseModel):
    base_url: str = Field(default="https://lunarcrush.com")
    timeout_s: float = Field(default=10.0)


class LunarCrushProvider:
    """LunarCrush social data adapter. Public /4.0/coins/list."""

    category = ProviderCategory.SOCIAL
    provider_name = "lunarcrush"
    is_multi_instance = False
    config_schema = LunarCrushConfig

    async def test_connection(self, credentials: dict, config: dict) -> HealthCheckResult:
        cfg = self.config_schema.model_validate(config)
        url = f"{cfg.base_url.rstrip('/')}/4.0/coins/list"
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
        """Fetch coin social buzz metrics from LunarCrush /4.0/coins/list."""
        from app.services.providers.http_client import base_asset, fetch_json

        cfg = self.config_schema.model_validate(config or {})
        asset = base_asset(symbol)
        headers = {}
        token = str((credentials or {}).get("api_key") or "").strip()
        if token:
            headers["Authorization"] = f"Bearer {token}"
        url = f"{cfg.base_url.rstrip('/')}/4.0/coins/list"
        status, data = await fetch_json(url, headers=headers or None, timeout_s=cfg.timeout_s)
        if status != 200 or not isinstance(data, dict):
            return None
        rows = data.get("data") or []
        matched = [r for r in rows if isinstance(r, dict) and str(r.get("symbol") or "").upper() == asset]
        if not matched:
            return None
        c = matched[0]
        social_vol = int(c.get("social_volume_24h") or c.get("interactions_24h") or 0)
        galaxy = float(c.get("galaxy_score") or 50.0)
        sent = float(c.get("sentiment") or 50.0)
        text = f"{asset} LunarCrush galaxy={galaxy:.1f} sentiment={sent:.1f}% interactions={social_vol}"
        return {
            "provider": self.provider_name,
            "post_count": max(1, social_vol),
            "texts": [text],
            "items": [{"source": "lunarcrush", "author": "LunarCrush", "title": text, "url": "", "published_at": ""}],
        }
