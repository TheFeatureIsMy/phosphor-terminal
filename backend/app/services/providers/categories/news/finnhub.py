"""Finnhub US Stock News & Quote adapter (free tier: 60 calls/min)."""
from __future__ import annotations

import time
from datetime import datetime, timedelta, timezone

import aiohttp
from pydantic import BaseModel, Field

from app.services.providers.base import (
    HealthCheckResult, ProviderCategory, ProviderStatus, RateLimitInfo,
)
from app.services.providers.http_client import fetch_json
from app.services.providers.runtime import RateLimitParser
from app.services.system_trust import client_ssl_context


class FinnhubConfig(BaseModel):
    base_url: str = Field(default="https://finnhub.io/api/v1")
    timeout_s: float = Field(default=6.0)


class FinnhubProvider:
    """Finnhub stock news & quote adapter."""

    category = ProviderCategory.NEWS
    provider_name = "finnhub"
    is_multi_instance = False
    config_schema = FinnhubConfig

    async def test_connection(self, credentials: dict, config: dict) -> HealthCheckResult:
        api_key = str((credentials or {}).get("api_key") or "").strip()
        if not api_key:
            return HealthCheckResult(
                success=False, status=ProviderStatus.ERROR, error="api_key required", latency_ms=None, rate_limit=None,
            )
        cfg = self.config_schema.model_validate(config or {})
        url = f"{cfg.base_url.rstrip('/')}/news?category=general&token={api_key}"
        timeout = aiohttp.ClientTimeout(total=cfg.timeout_s)
        connector = aiohttp.TCPConnector(ssl=client_ssl_context())
        start = time.monotonic()
        try:
            async with aiohttp.ClientSession(timeout=timeout, connector=connector) as session:
                async with session.get(url) as resp:
                    latency = int((time.monotonic() - start) * 1000)
                    rl = RateLimitParser.parse(dict(resp.headers))
                    if resp.status == 200:
                        return HealthCheckResult(success=True, status=ProviderStatus.ACTIVE, latency_ms=latency, rate_limit=rl)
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
        clean_sym = (symbol or "").split("/")[0].split(".")[0].upper()
        now = datetime.now(timezone.utc)
        week_ago = (now - timedelta(days=5)).strftime("%Y-%m-%d")
        today = now.strftime("%Y-%m-%d")
        is_us = clean_sym.isalpha() and not symbol.endswith((".SH", ".SZ", ".BJ", ".HK")) and "/" not in symbol
        if is_us and clean_sym:
            url = f"{cfg.base_url.rstrip('/')}/company-news"
            params = {"symbol": clean_sym, "from": week_ago, "to": today, "token": api_key}
        else:
            url = f"{cfg.base_url.rstrip('/')}/news"
            params = {"category": "general", "token": api_key}
        status, data = await fetch_json(url, params=params, timeout_s=cfg.timeout_s)
        if status != 200 or not isinstance(data, list):
            return None
        items = []
        texts = []
        for row in data[:15]:
            if not isinstance(row, dict) or not row.get("headline"):
                continue
            title = str(row["headline"]).strip()
            texts.append(title)
            dt = row.get("datetime")
            pub_iso = (
                datetime.fromtimestamp(int(dt), tz=timezone.utc).isoformat()
                if isinstance(dt, (int, float))
                else now.isoformat()
            )
            items.append({
                "source": self.provider_name,
                "author": str(row.get("source") or "Finnhub"),
                "title": title,
                "url": str(row.get("url") or ""),
                "published_at": pub_iso,
            })
        return {"provider": self.provider_name, "post_count": len(items), "texts": texts, "items": items}
