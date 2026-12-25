"""Global Crypto RSS news adapter (CoinTelegraph official RSS 2.0 — zero-config free feed)."""
from __future__ import annotations

import time
import xml.etree.ElementTree as ET
from datetime import datetime, timezone

import aiohttp
from pydantic import BaseModel, Field

from app.services.providers.base import (
    HealthCheckResult, ProviderCategory, ProviderStatus, RateLimitInfo,
)
from app.services.system_trust import client_ssl_context

_DEFAULT_RSS_URL = "https://cointelegraph.com/rss"
_HEADERS = {"User-Agent": "Mozilla/5.0 AlphaLoop/2.5"}


class CryptoRSSConfig(BaseModel):
    feed_url: str = Field(default=_DEFAULT_RSS_URL)
    timeout_s: float = Field(default=8.0)
    limit: int = Field(default=20, ge=1, le=50)


class CryptoRSSProvider:
    """Zero-config global crypto news RSS adapter."""

    category = ProviderCategory.NEWS
    provider_name = "crypto_rss"
    is_multi_instance = False
    config_schema = CryptoRSSConfig

    async def test_connection(self, credentials: dict, config: dict) -> HealthCheckResult:
        cfg = self.config_schema.model_validate(config or {})
        timeout = aiohttp.ClientTimeout(total=cfg.timeout_s)
        connector = aiohttp.TCPConnector(ssl=client_ssl_context())
        start = time.monotonic()
        try:
            async with aiohttp.ClientSession(timeout=timeout, connector=connector) as session:
                async with session.get(cfg.feed_url, headers=_HEADERS) as resp:
                    latency = int((time.monotonic() - start) * 1000)
                    if resp.status == 200:
                        body = await resp.text()
                        if "<rss" in body[:500].lower() or "<item>" in body[:4000].lower():
                            return HealthCheckResult(
                                success=True, status=ProviderStatus.ACTIVE, latency_ms=latency, rate_limit=None,
                            )
                        return HealthCheckResult(
                            success=False, status=ProviderStatus.ERROR, latency_ms=latency, error="Invalid RSS XML",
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

    async def fetch_symbol_sentiment_feed(
        self, credentials: dict, config: dict, symbol: str,
    ) -> dict | None:
        cfg = self.config_schema.model_validate(config or {})
        timeout = aiohttp.ClientTimeout(total=cfg.timeout_s)
        connector = aiohttp.TCPConnector(ssl=client_ssl_context())
        try:
            async with aiohttp.ClientSession(timeout=timeout, connector=connector) as session:
                async with session.get(cfg.feed_url, headers=_HEADERS) as resp:
                    if resp.status != 200:
                        return None
                    xml_text = await resp.text()
        except Exception:
            return None

        try:
            root = ET.fromstring(xml_text)
        except ET.ParseError:
            return None

        items = []
        texts = []
        for node in root.findall(".//item")[: cfg.limit]:
            title = (node.findtext("title") or "").strip()
            if not title:
                continue
            link = (node.findtext("link") or "").strip()
            pub_date = (node.findtext("pubDate") or "").strip() or datetime.now(timezone.utc).isoformat()
            texts.append(title)
            items.append({
                "source": self.provider_name,
                "author": "CoinTelegraph",
                "title": title[:180],
                "url": link,
                "published_at": pub_date,
            })
        return {"provider": self.provider_name, "post_count": len(items), "texts": texts, "items": items}
