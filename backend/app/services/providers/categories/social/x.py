"""X (Twitter) social adapter — dual-track official API v2 + SocialData / RSSHub aggregators."""
from __future__ import annotations

import time
import xml.etree.ElementTree as ET
from typing import Literal

import aiohttp
from pydantic import BaseModel, Field

from app.services.providers.base import (
    HealthCheckResult, ProviderCategory, ProviderStatus, RateLimitInfo,
)
from app.services.providers.http_client import base_asset, fetch_json, fetch_text


class XConfig(BaseModel):
    mode: Literal["auto", "official", "socialdata", "rsshub"] = Field(default="auto")
    base_url: str = Field(default="https://api.x.com")
    socialdata_base_url: str = Field(default="https://api.socialdata.tools")
    rsshub_base_url: str = Field(default="")
    kol_handles: list[str] = Field(default_factory=list)
    timeout_s: float = Field(default=10.0)


def _parse_rss_items(xml_text: str, limit: int = 15) -> list[dict]:
    items: list[dict] = []
    try:
        root = ET.fromstring(xml_text)
    except ET.ParseError:
        return []
    for node in root.findall(".//item")[:limit]:
        title = (node.findtext("title") or "").strip()
        desc = (node.findtext("description") or "").strip()
        link = (node.findtext("link") or "").strip()
        pub = (node.findtext("pubDate") or "").strip()
        author = (node.findtext("author") or node.findtext("{http://purl.org/dc/elements/1.1/}creator") or "").strip()
        text = title or desc
        if text:
            items.append({
                "source": "x_rsshub",
                "author": author or "X",
                "title": text[:280],
                "url": link,
                "published_at": pub,
            })
    return items


class XProvider:
    """Dual-track X (Twitter) adapter supporting Official API v2, SocialData, and RSSHub."""

    category = ProviderCategory.SOCIAL
    provider_name = "x"
    is_multi_instance = False
    config_schema = XConfig

    async def test_connection(self, credentials: dict, config: dict) -> HealthCheckResult:
        cfg = self.config_schema.model_validate(config or {})
        token = str((credentials or {}).get("api_key") or "").strip()
        socialdata_key = str((credentials or {}).get("socialdata_api_key") or "").strip()
        mode = self._resolve_mode(cfg, credentials or {})

        if mode == "rsshub":
            rss_base = (cfg.rsshub_base_url or "https://rsshub.app").rstrip("/")
            url = f"{rss_base}/twitter/keyword/crypto"
            start = time.monotonic()
            status, body = await fetch_text(url, timeout_s=cfg.timeout_s)
            latency = int((time.monotonic() - start) * 1000)
            if status == 200 and body:
                return HealthCheckResult(success=True, status=ProviderStatus.ACTIVE, latency_ms=latency)
            return HealthCheckResult(
                success=False, status=ProviderStatus.ERROR, latency_ms=latency, error=f"RSSHub HTTP {status}",
            )

        if mode == "socialdata":
            url = f"{cfg.socialdata_base_url.rstrip('/')}/twitter/search"
            headers = {"Authorization": f"Bearer {socialdata_key or token}", "Accept": "application/json"}
            start = time.monotonic()
            status, data = await fetch_json(url, params={"query": "BTC", "type": "Latest"}, headers=headers, timeout_s=cfg.timeout_s)
            latency = int((time.monotonic() - start) * 1000)
            if status == 200 and isinstance(data, dict):
                return HealthCheckResult(success=True, status=ProviderStatus.ACTIVE, latency_ms=latency)
            return HealthCheckResult(
                success=False, status=ProviderStatus.INACTIVE if status in (401, 403) else ProviderStatus.ERROR,
                latency_ms=latency, error=f"SocialData HTTP {status}",
            )

        if not token:
            return HealthCheckResult(
                success=False, status=ProviderStatus.INACTIVE, error="missing bearer token",
            )
        url = f"{cfg.base_url.rstrip('/')}/2/users/me"
        timeout = aiohttp.ClientTimeout(total=cfg.timeout_s)
        headers = {"Authorization": f"Bearer {token}"}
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
                    status = ProviderStatus.INACTIVE if resp.status in (401, 403) else ProviderStatus.ERROR
                    return HealthCheckResult(
                        success=False, status=status,
                        latency_ms=latency, error=f"HTTP {resp.status}: {body[:120]}",
                    )
        except Exception as exc:
            return HealthCheckResult(
                success=False, status=ProviderStatus.ERROR,
                latency_ms=None, error=str(exc)[:200],
            )

    @staticmethod
    def _resolve_mode(cfg: XConfig, credentials: dict) -> str:
        if cfg.mode != "auto":
            return cfg.mode
        if credentials.get("socialdata_api_key"):
            return "socialdata"
        if credentials.get("api_key"):
            return "official"
        if cfg.rsshub_base_url:
            return "rsshub"
        return "official"

    async def fetch_hot_tweets(
        self,
        credentials: dict,
        config: dict,
        query: str = "crypto",
        limit: int = 15,
    ) -> list[dict]:
        """Fetch recent X posts using the active transport mode."""
        cfg = self.config_schema.model_validate(config or {})
        creds = credentials or {}
        mode = self._resolve_mode(cfg, creds)
        token = str(creds.get("api_key") or "").strip()
        socialdata_key = str(creds.get("socialdata_api_key") or token).strip()

        if mode == "socialdata" and socialdata_key:
            url = f"{cfg.socialdata_base_url.rstrip('/')}/twitter/search"
            headers = {"Authorization": f"Bearer {socialdata_key}", "Accept": "application/json"}
            status, data = await fetch_json(
                url, params={"query": query, "type": "Latest"}, headers=headers, timeout_s=cfg.timeout_s,
            )
            if status == 200 and isinstance(data, dict):
                tweets = data.get("tweets") or []
                out: list[dict] = []
                for tw in tweets[:limit]:
                    if not isinstance(tw, dict):
                        continue
                    txt = str(tw.get("full_text") or tw.get("text") or "").strip()
                    if not txt:
                        continue
                    user = tw.get("user") or {}
                    handle = user.get("screen_name") or "x_user"
                    tid = tw.get("id_str") or tw.get("id") or ""
                    out.append({
                        "source": "x_socialdata",
                        "author": f"@{handle}",
                        "title": txt[:280],
                        "url": f"https://x.com/{handle}/status/{tid}" if tid else "",
                        "published_at": str(tw.get("tweet_created_at") or ""),
                    })
                return out

        if mode == "official" and token:
            url = f"{cfg.base_url.rstrip('/')}/2/tweets/search/recent"
            headers = {"Authorization": f"Bearer {token}"}
            q = f"({query}) -is:retweet lang:en"
            status, data = await fetch_json(
                url,
                params={"query": q, "max_results": max(10, min(limit, 50)), "tweet.fields": "created_at,public_metrics"},
                headers=headers,
                timeout_s=cfg.timeout_s,
            )
            if status == 200 and isinstance(data, dict):
                tweets = data.get("data") or []
                return [
                    {
                        "source": "x_official",
                        "author": "X",
                        "title": str(tw.get("text") or "")[:280],
                        "url": f"https://x.com/i/web/status/{tw.get('id')}" if tw.get("id") else "",
                        "published_at": str(tw.get("created_at") or ""),
                    }
                    for tw in tweets[:limit]
                    if isinstance(tw, dict) and tw.get("text")
                ]

        if cfg.rsshub_base_url or mode == "rsshub":
            base = (cfg.rsshub_base_url or "https://rsshub.app").rstrip("/")
            target = (
                f"{base}/twitter/user/{cfg.kol_handles[0].lstrip('@')}"
                if cfg.kol_handles
                else f"{base}/twitter/keyword/{query}"
            )
            status, body = await fetch_text(target, timeout_s=cfg.timeout_s)
            if status == 200 and body:
                return _parse_rss_items(body, limit=limit)

        return []

    async def fetch_symbol_sentiment_feed(
        self, credentials: dict, config: dict, symbol: str,
    ) -> dict | None:
        asset = base_asset(symbol)
        items = await self.fetch_hot_tweets(credentials, config, query=f"${asset}", limit=15)
        if not items:
            return None
        return {
            "provider": self.provider_name,
            "post_count": len(items),
            "texts": [it["title"] for it in items],
            "items": items,
        }

    async def fetch_rate_limit(self, credentials: dict, config: dict) -> RateLimitInfo | None:
        return None

    def mask_config(self, config: dict) -> dict:
        return dict(config)
