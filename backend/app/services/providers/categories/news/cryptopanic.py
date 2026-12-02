"""CryptoPanic News adapter. Real implementation (public free tier)."""
from __future__ import annotations

import time

import aiohttp
from pydantic import BaseModel, Field

from app.services.providers.base import (
    HealthCheckResult, ProviderCategory, ProviderStatus, RateLimitInfo,
)
from app.services.providers.http_client import base_asset, fetch_json


class CryptoPanicConfig(BaseModel):
    base_url: str = Field(default="https://cryptopanic.com")
    timeout_s: float = Field(default=10.0)


class CryptoPanicProvider:
    """CryptoPanic news data adapter. Public free-tier /api/v1/posts/."""

    category = ProviderCategory.NEWS
    provider_name = "cryptopanic"
    is_multi_instance = False
    config_schema = CryptoPanicConfig

    async def test_connection(self, credentials: dict, config: dict) -> HealthCheckResult:
        cfg = self.config_schema.model_validate(config)
        url = f"{cfg.base_url.rstrip('/')}/api/v1/posts/?filter=hot&page=1"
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
        """Fetch symbol-filtered news posts from CryptoPanic."""
        cfg = self.config_schema.model_validate(config or {})
        asset = base_asset(symbol)
        params: dict = {"currencies": asset, "filter": "hot", "public": "true"}
        token = (credentials or {}).get("api_key") or (credentials or {}).get("auth_token")
        if token:
            params["auth_token"] = token
        url = f"{cfg.base_url.rstrip('/')}/api/v1/posts/"
        status, data = await fetch_json(url, params=params, timeout_s=cfg.timeout_s)
        if status != 200 or not isinstance(data, dict):
            return None
        posts = data.get("results") or []
        titles = [str(p.get("title") or "") for p in posts[:15] if p.get("title")]
        items = [
            {
                "source": self.provider_name,
                "author": ((p.get("source") or {}).get("title") or "CryptoPanic"),
                "title": str(p.get("title") or ""),
                "url": str(p.get("url") or ""),
                "published_at": str(p.get("published_at") or ""),
                "votes": p.get("votes") or {},
            }
            for p in posts[:15]
            if isinstance(p, dict) and p.get("title")
        ]
        return {"provider": self.provider_name, "post_count": len(posts), "texts": titles, "items": items}
