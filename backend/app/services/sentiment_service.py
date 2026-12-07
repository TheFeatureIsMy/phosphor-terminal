"""Market sentiment analysis service backed by FinBERT, live Fear & Greed Index, and OHLCV momentum."""
from __future__ import annotations

import json
import logging
import os
import urllib.request
from datetime import datetime, timedelta, timezone
from typing import Any

from app.services.sentiment_finbert import FinBERTAdapter
from app.services.system_trust import client_ssl_context

logger = logging.getLogger(__name__)
_finbert = FinBERTAdapter()


def analyze_sentiment(text: str) -> dict[str, Any]:
    result = _finbert.analyze_text(text)
    return {
        "text": text[:200],
        "sentiment": result["label"],
        "score": round(abs(result["score"]), 3) if result["label"] != "neutral" else round(0.5 + abs(result["score"]) * 0.5, 3),
        "positive_prob": round(max(result["score"], 0), 3) if result["label"] == "positive" else round(max(1 - abs(result["score"]), 0), 3),
        "negative_prob": round(max(-result["score"], 0), 3) if result["label"] == "negative" else round(max(1 - abs(result["score"]), 0), 3),
    }


def _fetch_fng_history(days: int) -> list[dict[str, Any]]:
    if os.environ.get("PYTEST_CURRENT_TEST"):
        return []
    try:
        req = urllib.request.Request(
            f"https://api.alternative.me/fng/?limit={max(1, min(days, 30))}",
            headers={"User-Agent": "AlphaLoop/2.5"},
        )
        with urllib.request.urlopen(req, timeout=4.0, context=client_ssl_context()) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
        rows = payload.get("data") or []
        return list(reversed(rows)) if isinstance(rows, list) else []
    except Exception as exc:
        logger.debug("Fear & Greed fetch skipped: %s", exc)
        return []


def _label_for(score: float) -> str:
    return "positive" if score > 0.6 else ("negative" if score < 0.4 else "neutral")


def get_market_sentiment(symbol: str = "BTC/USDT", days: int = 7) -> dict[str, Any]:
    """Compute symbol sentiment trend from real OHLCV momentum + Fear & Greed (deterministic fallback if offline)."""
    from app.services.market_data import market_data_service

    now = datetime.now(timezone.utc)
    bars = market_data_service.get_ohlcv_sync(symbol, timeframe="1d", limit=max(days + 2, 10))
    fng_rows = _fetch_fng_history(days)

    trend_data: list[dict[str, Any]] = []
    is_live = bool(bars or fng_rows)

    for i in range(days):
        date_str = (now - timedelta(days=days - 1 - i)).strftime("%Y-%m-%d")
        score = 0.5
        if bars and len(bars) >= 2:
            bar_idx = min(len(bars) - 1, max(1, len(bars) - days + i))
            prev_c = float(bars[bar_idx - 1]["close"] or 1.0)
            curr_c = float(bars[bar_idx]["close"] or prev_c)
            ret = (curr_c - prev_c) / max(prev_c, 1e-9)
            score = max(0.1, min(0.9, 0.5 + ret * 4.0))
        if fng_rows and i < len(fng_rows):
            fng_norm = max(0.0, min(1.0, float(fng_rows[i].get("value") or 50) / 100.0))
            score = (score * 0.5 + fng_norm * 0.5) if bars else fng_norm

        score = round(score, 3)
        trend_data.append({
            "date": date_str,
            "score": score,
            "sentiment": _label_for(score),
            "volume": int(float(bars[min(len(bars) - 1, i)]["volume"])) if bars else 0,
        })

    avg_score = sum(d["score"] for d in trend_data) / len(trend_data)

    return {
        "symbol": symbol,
        "period_days": days,
        "average_score": round(avg_score, 3),
        "overall_sentiment": _label_for(avg_score),
        "trend": trend_data,
        "simulated": not is_live,
        "sources": {
            "news": len(fng_rows),
            "social": len(bars),
            "analyst": 0,
        },
    }


def get_sentiment_summary() -> dict[str, Any]:
    """Get overall market sentiment summary across major pairs using real data when reachable."""
    symbols = ["BTC/USDT", "ETH/USDT", "SOL/USDT", "BNB/USDT"]
    sentiments: list[dict[str, Any]] = []
    fng_rows = _fetch_fng_history(1)
    fng_val = int(fng_rows[-1].get("value") or 50) if fng_rows else 50
    any_live = bool(fng_rows)

    for sym in symbols:
        data = get_market_sentiment(sym, 3)
        if not data.get("simulated"):
            any_live = True
        t = data["trend"]
        chg = round(t[-1]["score"] - t[0]["score"], 3) if len(t) >= 2 else 0.0
        sentiments.append({
            "symbol": sym,
            "score": data["average_score"],
            "sentiment": data["overall_sentiment"],
            "change_24h": chg,
        })

    if not fng_rows and sentiments:
        avg_s = sum(s["score"] for s in sentiments) / len(sentiments)
        fng_val = max(0, min(100, round(avg_s * 100)))

    fng_label = "贪婪" if fng_val > 60 else ("恐惧" if fng_val < 40 else "中性")
    return {
        "market_overview": sentiments,
        "fear_greed_index": fng_val,
        "fear_greed_label": fng_label,
        "simulated": not any_live,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
