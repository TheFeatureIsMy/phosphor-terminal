"""Unified Breaking News Hotspots & X (Twitter) Live Feed Service."""
from __future__ import annotations

import asyncio
import logging
import re
import time
from datetime import datetime, timezone
from typing import Any

from sqlalchemy.orm import Session

from app.services.manipulation.radar_service import _collect_provider_feeds
from app.services.providers.http_client import base_asset, fetch_json
from app.services.sentiment_finbert import FinBERTAdapter

logger = logging.getLogger(__name__)

_CACHE: dict[tuple[int | None, str], tuple[float, dict[str, Any]]] = {}
_CACHE_TTL_S = 60.0


def _hotspots_redis():
    import os
    if os.environ.get("PYTEST_CURRENT_TEST"):
        return None
    try:
        import redis
        from app.config import settings
        return redis.Redis.from_url(settings.redis_url, decode_responses=True, socket_connect_timeout=0.5, socket_timeout=0.5)
    except Exception:
        return None

_TICKER_SET = {
    "BTC", "ETH", "SOL", "BNB", "XRP", "DOGE", "PEPE", "SHIB",
    "AVAX", "SUI", "ARB", "OP", "UNI", "LINK", "AAVE", "ENA",
    "ONDO", "LDO", "WLD", "TON", "ADA", "DOT", "NEAR", "APT",
    "NVDA", "AAPL", "MSFT", "TSLA", "AMZN", "META", "GOOGL", "AMD",
    "SMH", "SPY", "QQQ", "TSM", "AVGO", "MSTR", "COIN", "BABA",
}

_CATALYST_WORDS = (
    "etf", "sec", "hack", "exploit", "listing", "binance", "coinbase",
    "upgrade", "mainnet", "airdrop", "burn", "unlock", "liquidation",
    "surge", "dump", "whale", "fed", "rate", "halving", "breaking",
    "earnings", "guidance", "buyback", "tariff", "cpi", "fomc",
    "涨停", "算力", "芯片", "回购", "预增", "分红", "降息", "美联储", "突破",
)


def extract_tickers(text: str) -> list[str]:
    """Extract mentioned crypto tickers such as '$SOL' or standalone uppercase symbols."""
    upper = text.upper()
    found: list[str] = []
    for sym in re.findall(r"\$([A-Z]{2,8})\b", upper):
        if sym not in found:
            found.append(sym)
    for token in re.findall(r"\b([A-Z]{2,6})\b", upper):
        if token in _TICKER_SET and token not in found:
            found.append(token)
    return found[:5]


def compute_heat_score(title: str, source: str, votes: dict | None = None) -> float:
    """Estimate normalized catalyst heat score (0..100)."""
    lower = title.lower()
    score = 42.0
    if source.startswith("x_"):
        score += 14.0
    elif source == "cryptopanic":
        score += 10.0
    hits = sum(1 for kw in _CATALYST_WORDS if kw in lower)
    score += min(30.0, hits * 8.5)
    if isinstance(votes, dict):
        pos = int(votes.get("positive") or 0) + int(votes.get("important") or 0) * 2
        neg = int(votes.get("negative") or 0)
        score += min(20.0, (pos + neg) * 1.5)
    return round(min(100.0, max(10.0, score)), 1)


class HotspotsService:
    """Aggregates breaking crypto news and X/Twitter feeds with FinBERT scoring."""

    def __init__(self) -> None:
        self._finbert = FinBERTAdapter()

    async def get_feed(
        self,
        db: Session | None,
        tenant_id: int | None,
        *,
        symbol: str | None = None,
        source: str | None = None,
        limit: int = 30,
    ) -> dict[str, Any]:
        cache_key = (tenant_id, (symbol or "").upper())
        now = time.monotonic()
        cached = _CACHE.get(cache_key)
        if cached and (now - cached[0]) < _CACHE_TTL_S and not source:
            payload = dict(cached[1])
            payload["items"] = payload["items"][:limit]
            return payload
        redis_key = f"alphaloop:hotspots:feed:{tenant_id or 0}:{(symbol or 'ALL').upper()}"
        r = _hotspots_redis() if not source else None
        if r is not None:
            try:
                import json
                raw_redis = r.get(redis_key)
                if raw_redis:
                    payload = json.loads(raw_redis)
                    _CACHE[cache_key] = (now, payload)
                    out_cached = dict(payload)
                    out_cached["items"] = (out_cached.get("items") or [])[:limit]
                    return out_cached
            except Exception:
                pass

        raw_items: list[dict[str, Any]] = []
        active_sources: list[str] = []
        query_sym = symbol or "BTC/USDT"

        # 1) Query tenant-configured News + Social providers (including X / LunarCrush / CryptoPanic)
        if db is not None:
            feeds = _collect_provider_feeds(db, tenant_id, ("news", "social"))
            tasks = []
            for adapter, creds, cfg in feeds:
                fn = getattr(adapter, "fetch_symbol_sentiment_feed", None)
                if fn is not None:
                    tasks.append(fn(creds, cfg, query_sym))
            if tasks:
                results = await asyncio.gather(*tasks, return_exceptions=True)
                for res in results:
                    if isinstance(res, dict):
                        prov = str(res.get("provider") or "")
                        if prov and prov not in active_sources:
                            active_sources.append(prov)
                        for it in res.get("items") or []:
                            if isinstance(it, dict) and it.get("title"):
                                raw_items.append(it)

        # 2) Zero-config public fallback feeds (CryptoPanic rising + CryptoCompare general news)
        if not raw_items:
            raw_items, public_sources = await self._fetch_public_hotspots(symbol)
            for s in public_sources:
                if s not in active_sources:
                    active_sources.append(s)

        # Normalize, score with FinBERT, extract tickers, deduplicate
        seen_titles: set[str] = set()
        scored: list[dict[str, Any]] = []
        asset_filter = base_asset(symbol) if symbol else None

        for it in raw_items:
            title = str(it.get("title") or "").strip()
            if not title:
                continue
            norm = title[:80].lower()
            if norm in seen_titles:
                continue
            seen_titles.add(norm)

            src = str(it.get("source") or "news")
            if source and source != "all" and not src.startswith(source):
                continue

            tickers = extract_tickers(title)
            if asset_filter and tickers and asset_filter not in tickers and not source:
                # Keep global BTC/macro items only if matching or symbol unspecified
                pass

            sent = self._finbert.analyze_text(title)
            heat = compute_heat_score(title, src, it.get("votes"))
            scored.append({
                "id": str(abs(hash(norm))),
                "source": src,
                "author": str(it.get("author") or src),
                "title": title,
                "url": str(it.get("url") or ""),
                "published_at": str(it.get("published_at") or datetime.now(timezone.utc).isoformat()),
                "tickers": tickers or ([asset_filter] if asset_filter else []),
                "sentiment_score": round(float(sent.get("score") or 0.0), 4),
                "sentiment_label": str(sent.get("label") or "neutral"),
                "heat_score": heat,
            })

        scored.sort(key=lambda x: x["heat_score"], reverse=True)
        out = {
            "items": scored[:limit],
            "total": len(scored),
            "active_sources": active_sources,
            "state": "healthy" if scored else "data_source_unavailable",
            "fetched_at": datetime.now(timezone.utc).isoformat(),
        }
        if not source:
            _CACHE[cache_key] = (now, out)
            if r is not None:
                try:
                    import json
                    r.setex(redis_key, int(_CACHE_TTL_S), json.dumps(out))
                except Exception:
                    pass
        return out

    async def _fetch_public_hotspots(self, symbol: str | None) -> tuple[list[dict[str, Any]], list[str]]:
        from app.services.providers.categories.news.cls_cn import CLSNewsProvider

        cp_params: dict[str, Any] = {"filter": "rising", "public": "true"}
        if symbol:
            cp_params["currencies"] = base_asset(symbol)
        cc_params: dict[str, Any] = {"lang": "EN"}
        if symbol:
            cc_params["categories"] = base_asset(symbol)

        (cp_st, cp_data), (cc_st, cc_data), cls_res = await asyncio.gather(
            fetch_json("https://cryptopanic.com/api/v1/posts/", params=cp_params, timeout_s=3.5),
            fetch_json("https://min-api.cryptocompare.com/data/v2/news/", params=cc_params, timeout_s=3.5),
            CLSNewsProvider().fetch_symbol_sentiment_feed({}, {"timeout_s": 3.5}, symbol or ""),
            return_exceptions=True,
        ) if not isinstance(symbol, str) or "/" not in symbol else (
            *(await asyncio.gather(
                fetch_json("https://cryptopanic.com/api/v1/posts/", params=cp_params, timeout_s=3.5),
                fetch_json("https://min-api.cryptocompare.com/data/v2/news/", params=cc_params, timeout_s=3.5),
            )),
            None,
        )

        items: list[dict[str, Any]] = []
        sources: list[str] = []
        if isinstance(cls_res, dict) and cls_res.get("items"):
            sources.append("cls_cn")
            items.extend(cls_res["items"][:10])
        if cp_st == 200 and isinstance(cp_data, dict):
            posts = cp_data.get("results") or []
            if posts:
                sources.append("cryptopanic")
            for p in posts[:15]:
                if isinstance(p, dict) and p.get("title"):
                    items.append({
                        "source": "cryptopanic",
                        "author": ((p.get("source") or {}).get("title") or "CryptoPanic"),
                        "title": str(p.get("title") or ""),
                        "url": str(p.get("url") or ""),
                        "published_at": str(p.get("published_at") or ""),
                        "votes": p.get("votes") or {},
                    })

        if cc_st == 200 and isinstance(cc_data, dict):
            rows = cc_data.get("Data") or []
            if rows:
                sources.append("cryptocompare_news")
            for it in rows[:15]:
                if isinstance(it, dict) and it.get("title"):
                    pub = it.get("published_on")
                    pub_iso = (
                        datetime.fromtimestamp(int(pub), tz=timezone.utc).isoformat()
                        if isinstance(pub, (int, float))
                        else str(pub or "")
                    )
                    items.append({
                        "source": "cryptocompare_news",
                        "author": str(it.get("source") or "CryptoCompare"),
                        "title": str(it.get("title") or ""),
                        "url": str(it.get("url") or ""),
                        "published_at": pub_iso,
                    })

        return items, sources
