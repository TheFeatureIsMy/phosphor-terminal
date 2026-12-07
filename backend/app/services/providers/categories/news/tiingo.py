"""Tiingo financial & equity news feed adapter."""
from __future__ import annotations

import time

import aiohttp
from pydantic import BaseModel, Field

from app.services.providers.base import (
    HealthCheckResult, ProviderCategory, ProviderStatus, RateLimitInfo,
)
from app.services.providers.http_client import fetch_json
from app.services.system_trust import client_ssl_context


class TiingoConfig(BaseModel):
    base_url: str = Field(default="https://api.tiingo.com")
    timeout_s: float = Field(default=6.0)


class TiingoProvider:
    """Tiingo News API adapter for US equities and macro catalysts."""

    category = ProviderCategory.NEWS
    provider_name = "tiingo"
    is_multi_instance = False
    config_schema = TiingoConfig

    async def test_connection(self, credentials: dict, config: dict) -> HealthCheckResult:
        api_key = str((credentials or {}).get("api_key") or "").strip()
        if not api_key:
            return HealthCheckResult(
                success=False, status=ProviderStatus.ERROR, error="api_key required", latency_ms=None, rate_limit=None,
            )
        cfg = self.config_schema.model_validate(config or {})
        url = f"{cfg.base_url.rstrip('/')}/tiingo/news?limit=3&token={api_key}"
        timeout = aiohttp.ClientTimeout(total=cfg.timeout_s)
        connector = aiohttp.TCPConnector(ssl=client_ssl_context())
        start = time.monotonic()
        try:
            async with aiohttp.ClientSession(timeout=timeout, connector=connector) as session:
                async with session.get(url) as resp:
                    latency = int((time.monotonic() - start) * 1000)
                    if resp.status == 200:
                        return HealthCheckResult(success=True, status=ProviderStatus.ACTIVE, latency_ms=latency, rate_limit=None)
                    text = await resp.text()
                    status = ProviderStatus.INACTIVE if resp.status in (401, 403) else ProviderStatus.ERROR
                    return HealthCheckResult(success=False, status=status, latency_ms=latency, error=f"HTTP {resp.status}: {text[:120]}")
        except Exception as exc:
            return HealthCheckResult(success=False, status=ProviderStatus.ERROR, latency_ms=None, error=str(exc)[:200])

    async def fetch_rate_limit(self, credentials: dict, config: dict) -> RateLimitInfo | None:
        return None

    def mask_config(self, config: dict) -> dict:
        return dict(config)

    async def fetch_symbol_sentiment_feed(
        self, credentials: dict, config: dict, symbol: str,
    ) -> dict | None:
        api_key = str((credentials or {}).get("api_key") or "").strip()
        if not api_key:
            return None
        cfg = self.config_schema.model_validate(config or {})
        params: dict = {"limit": 15, "token": api_key}
        clean = (symbol or "").split("/")[0].split(".")[0].upper()
        if clean.isalpha() and "/" not in symbol and not symbol.endswith((".SH", ".SZ", ".BJ", ".HK")):
            params["tickers"] = clean
        status, data = await fetch_json(f"{cfg.base_url.rstrip('/')}/tiingo/news", params=params, timeout_s=cfg.timeout_s)
        if status != 200 or not isinstance(data, list):
            return None
        items = []
        texts = []
        for row in data[:15]:
            if not isinstance(row, dict) or not row.get("title"):
                continue
            title = str(row["title"]).strip()
            texts.append(title)
            items.append({
                "source": self.provider_name,
                "author": str(row.get("source") or "Tiingo"),
                "title": title,
                "url": str(row.get("url") or ""),
                "published_at": str(row.get("publishedDate") or ""),
            })
        return {"provider": self.provider_name, "post_count": len(items), "texts": texts, "items": items}
