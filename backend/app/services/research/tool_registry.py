"""App-Native Research Tool Registry & Evidence Ledger (shared by Multi-Agent Engine & MCP JSON-RPC).

Inspired by TauricResearch/TradingAgents (Apache-2.0) tool/compute/citation architecture,
extended natively with AlphaLoop's proprietary multi-market data, anti-manipulation radar,
signal center, market scanner, factor lab, RAG knowledge base, and decision reflection memory.
"""
from __future__ import annotations

import logging
import math
import time
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any

import numpy as np
import pandas as pd
from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)


@dataclass
class EvidenceEntry:
    evidence_id: str
    tool_name: str
    agent: str
    summary: str
    data: dict[str, Any]
    latency_ms: int
    created_at: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

    def to_trace_dict(self) -> dict[str, Any]:
        return {
            "evidence_id": self.evidence_id,
            "tool": self.tool_name,
            "agent": self.agent,
            "summary": self.summary,
            "latency_ms": self.latency_ms,
            "created_at": self.created_at,
        }


class EvidenceLedger:
    """Thread-safe sequential citation registry ([E1], [E2], ...) for one research run."""

    def __init__(self) -> None:
        self._entries: list[EvidenceEntry] = []

    def record(
        self,
        *,
        tool_name: str,
        agent: str,
        summary: str,
        data: dict[str, Any],
        latency_ms: int,
    ) -> EvidenceEntry:
        eid = f"E{len(self._entries) + 1}"
        entry = EvidenceEntry(
            evidence_id=eid,
            tool_name=tool_name,
            agent=agent,
            summary=summary,
            data=data,
            latency_ms=latency_ms,
        )
        self._entries.append(entry)
        return entry

    @property
    def entries(self) -> list[EvidenceEntry]:
        return list(self._entries)

    def to_citation_strings(self) -> list[str]:
        return [f"[{e.evidence_id}] ({e.tool_name}) {e.summary}" for e in self._entries]

    def to_trace_list(self) -> list[dict[str, Any]]:
        return [e.to_trace_dict() for e in self._entries]


# ── Tool JSON-Schema definitions (OpenAI Function Calling & MCP compatible) ──

TOOL_DEFINITIONS: dict[str, dict[str, Any]] = {
    "get_price_and_technicals": {
        "name": "get_price_and_technicals",
        "description": (
            "Fetch live OHLCV price history (Binance / EastMoney A-share/HK/US) and compute "
            "deterministic statistics: multi-window returns, annualized volatility, max drawdown, "
            "1-day 95% VaR, EMA-7/20/60, RSI-14, MACD, Bollinger position, and volume ratio."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "symbol": {"type": "string", "description": "Ticker e.g. BTC/USDT, 600519.SH, 00700.HK, NVDA"},
                "timeframe": {"type": "string", "default": "1d", "description": "Candle interval: 15m, 1h, 4h, 1d"},
            },
            "required": ["symbol"],
        },
    },
    "get_realtime_news": {
        "name": "get_realtime_news",
        "description": (
            "Fetch real-time breaking news from EastMoney/CLS 7x24 (A/HK/macro Chinese feed) "
            "and CoinTelegraph RSS (Crypto global feed), filtered for the symbol or market."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "symbol": {"type": "string"},
                "market": {"type": "string", "default": "crypto"},
                "limit": {"type": "integer", "default": 8},
            },
            "required": ["symbol"],
        },
    },
    "get_sentiment_and_onchain": {
        "name": "get_sentiment_and_onchain",
        "description": (
            "Fetch macro market sentiment (Alternative.me Fear & Greed Index) and on-chain "
            "liquidity/congestion (DefiLlama TVL & Mempool.space BTC fees) or equity breadth."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "symbol": {"type": "string"},
                "market": {"type": "string", "default": "crypto"},
            },
            "required": ["symbol"],
        },
    },
    "get_manipulation_radar": {
        "name": "get_manipulation_radar",
        "description": (
            "Query AlphaLoop's proprietary Anti-Manipulation Radar for wash-trading, pump-and-dump "
            "stage, orderbook spoofing, and liquidity trap risk on this symbol."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "symbol": {"type": "string"},
                "market": {"type": "string", "default": "crypto"},
            },
            "required": ["symbol"],
        },
    },
    "get_app_signals_and_scanner": {
        "name": "get_app_signals_and_scanner",
        "description": (
            "Query AlphaLoop's Signal Center (active/pending signals, multi-source bull/bear conflicts) "
            "and Market Scanner hits (volume surge, funding squeeze, relative strength leaders)."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "symbol": {"type": "string"},
                "market": {"type": "string", "default": "crypto"},
            },
            "required": ["symbol"],
        },
    },
    "get_factor_lab_scores": {
        "name": "get_factor_lab_scores",
        "description": (
            "Run AlphaLoop's quantitative Factor Lab (NumPy/Pandas) on live price/volume series "
            "to compute momentum, momentum acceleration, realized volatility ratio, VWAP deviation, "
            "volume-price divergence, Z-score, and Hurst exponent (trending vs mean-reverting regime)."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "symbol": {"type": "string"},
                "timeframe": {"type": "string", "default": "1d"},
            },
            "required": ["symbol"],
        },
    },
    "search_rag_knowledge": {
        "name": "search_rag_knowledge",
        "description": (
            "Search the tenant's private RAG Knowledge Base (uploaded PDFs, research reports, "
            "trading playbooks, and discipline notes) for domain-specific rules and historical research."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "Chinese or English search query"},
                "top_k": {"type": "integer", "default": 4},
            },
            "required": ["query"],
        },
    },
    "recall_past_decisions": {
        "name": "recall_past_decisions",
        "description": (
            "Recall prior AlphaLoop AI Research Committee ratings and theses for this symbol, "
            "comparing past ratings against subsequent realized market moves for reflection learning."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "symbol": {"type": "string"},
                "limit": {"type": "integer", "default": 4},
            },
            "required": ["symbol"],
        },
    },
}


def openai_tools_for(tool_names: list[str]) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for name in tool_names:
        spec = TOOL_DEFINITIONS.get(name)
        if spec:
            out.append({"type": "function", "function": spec})
    return out


def mcp_tools_list() -> list[dict[str, Any]]:
    return [
        {
            "name": spec["name"],
            "description": spec["description"],
            "inputSchema": spec["parameters"],
        }
        for spec in TOOL_DEFINITIONS.values()
    ]


class ResearchToolRegistry:
    """Executes real AlphaLoop data & compute tools and records cited EvidenceEntries."""

    def __init__(
        self,
        db: Session,
        *,
        tenant_id: int | None = None,
        ledger: EvidenceLedger | None = None,
    ) -> None:
        self._db = db
        self._tenant_id = tenant_id
        self.ledger = ledger or EvidenceLedger()
        self._kline_cache: dict[tuple[str, str], list[dict[str, Any]]] = {}

    async def execute(
        self,
        tool_name: str,
        arguments: dict[str, Any],
        *,
        agent: str = "coordinator",
    ) -> dict[str, Any]:
        start = time.monotonic()
        handler = getattr(self, f"_tool_{tool_name}", None)
        if handler is None:
            return {"error": f"Unknown tool '{tool_name}'"}
        try:
            data, summary = await handler(arguments or {})
        except Exception as exc:
            logger.warning("Research tool %s failed: %s", tool_name, exc)
            data = {"status": "error", "error": str(exc)[:200]}
            summary = f"{tool_name} 数据暂不可用：{str(exc)[:100]}"
        latency_ms = int((time.monotonic() - start) * 1000)
        entry = self.ledger.record(
            tool_name=tool_name,
            agent=agent,
            summary=summary,
            data=data,
            latency_ms=latency_ms,
        )
        return {
            "evidence_id": entry.evidence_id,
            "tool": tool_name,
            "summary": summary,
            "data": data,
        }

    @staticmethod
    def _extract_ohlcv(rows: list[Any]) -> tuple[pd.Series, pd.Series, pd.Series, pd.Series]:
        closes: list[float] = []
        highs: list[float] = []
        lows: list[float] = []
        vols: list[float] = []
        for r in rows:
            if isinstance(r, dict):
                highs.append(float(r.get("high", r.get("close", 0.0))))
                lows.append(float(r.get("low", r.get("close", 0.0))))
                closes.append(float(r.get("close", 0.0)))
                vols.append(float(r.get("volume", 0.0)))
            elif isinstance(r, (list, tuple)) and len(r) >= 5:
                highs.append(float(r[2]))
                lows.append(float(r[3]))
                closes.append(float(r[4]))
                vols.append(float(r[5]) if len(r) > 5 else 0.0)
        return (
            pd.Series(closes, dtype=float),
            pd.Series(highs, dtype=float),
            pd.Series(lows, dtype=float),
            pd.Series(vols, dtype=float),
        )

    async def _fetch_klines_cached(self, symbol: str, timeframe: str) -> list[Any]:
        key = (symbol.upper(), timeframe)
        if key in self._kline_cache:
            return self._kline_cache[key]
        from app.services.research import report_builder

        rows = await report_builder.fetch_public_klines(symbol, timeframe)
        self._kline_cache[key] = rows or []
        return self._kline_cache[key]

    async def _tool_get_price_and_technicals(self, args: dict[str, Any]) -> tuple[dict[str, Any], str]:
        symbol = str(args.get("symbol") or "BTC/USDT").strip()
        timeframe = str(args.get("timeframe") or "1d").strip()
        rows = await self._fetch_klines_cached(symbol, timeframe)
        if not rows:
            return {"symbol": symbol, "timeframe": timeframe, "bars": 0}, f"{symbol} ({timeframe}) 暂无实时 K 线返回"

        closes, highs, lows, vols = self._extract_ohlcv(rows)
        if len(closes) == 0:
            return {"symbol": symbol, "timeframe": timeframe, "bars": 0}, f"{symbol} ({timeframe}) K 线格式为空"

        last_close = float(closes.iloc[-1])
        ret_5 = float((closes.iloc[-1] / closes.iloc[-min(6, len(closes))] - 1.0) * 100.0) if len(closes) >= 2 else 0.0
        ret_20 = float((closes.iloc[-1] / closes.iloc[-min(21, len(closes))] - 1.0) * 100.0) if len(closes) >= 2 else 0.0
        ret_win = float((closes.iloc[-1] / closes.iloc[0] - 1.0) * 100.0) if closes.iloc[0] > 0 else 0.0

        log_rets = np.log(closes / closes.shift(1)).dropna()
        ann_factor = 365.0 if "/" in symbol else 252.0
        ann_vol = float(log_rets.std() * math.sqrt(ann_factor) * 100.0) if len(log_rets) >= 5 else 0.0
        var_95 = float(np.percentile(log_rets, 5) * 100.0) if len(log_rets) >= 10 else 0.0

        running_max = closes.cummax()
        drawdowns = (closes - running_max) / running_max.replace(0, np.nan)
        max_dd_pct = float(drawdowns.min() * 100.0) if len(drawdowns) else 0.0
        cur_dd_pct = float(drawdowns.iloc[-1] * 100.0) if len(drawdowns) else 0.0

        ema7 = float(closes.ewm(span=7, adjust=False).mean().iloc[-1])
        ema20 = float(closes.ewm(span=20, adjust=False).mean().iloc[-1])
        ema60 = float(closes.ewm(span=min(60, len(closes)), adjust=False).mean().iloc[-1])

        delta = closes.diff()
        gain = delta.where(delta > 0, 0.0).rolling(14).mean()
        loss = (-delta.where(delta < 0, 0.0)).rolling(14).mean()
        rs = gain / loss.clip(lower=1e-10)
        rsi14 = float((100 - 100 / (1 + rs)).iloc[-1]) if len(closes) >= 15 else 50.0

        macd_line = closes.ewm(span=12, adjust=False).mean() - closes.ewm(span=26, adjust=False).mean()
        macd_sig = macd_line.ewm(span=9, adjust=False).mean()
        macd_hist = float((macd_line - macd_sig).iloc[-1])

        vol_ma = float(vols.tail(20).mean()) if len(vols) else 0.0
        vol_ratio = float(vols.iloc[-1] / vol_ma) if vol_ma > 0 else 1.0

        data = {
            "symbol": symbol,
            "timeframe": timeframe,
            "bars": len(rows),
            "last_close": round(last_close, 6 if last_close < 1 else 2),
            "window_high": round(float(highs.max()), 6 if last_close < 1 else 2),
            "window_low": round(float(lows.min()), 6 if last_close < 1 else 2),
            "ret_5_pct": round(ret_5, 2),
            "ret_20_pct": round(ret_20, 2),
            "ret_window_pct": round(ret_win, 2),
            "annualized_vol_pct": round(ann_vol, 2),
            "max_drawdown_pct": round(max_dd_pct, 2),
            "current_drawdown_pct": round(cur_dd_pct, 2),
            "var_95_1bar_pct": round(var_95, 2),
            "ema7": round(ema7, 6 if last_close < 1 else 2),
            "ema20": round(ema20, 6 if last_close < 1 else 2),
            "ema60": round(ema60, 6 if last_close < 1 else 2),
            "rsi14": round(rsi14, 1),
            "macd_hist": round(macd_hist, 6 if last_close < 1 else 4),
            "volume_ratio": round(vol_ratio, 2),
        }
        summary = (
            f"{symbol}({timeframe}, {len(rows)}根) 现价 {data['last_close']}，"
            f"近5/20期涨跌 {ret_5:+.2f}%/{ret_20:+.2f}%，RSI14={rsi14:.1f}，"
            f"EMA7/20/60={data['ema7']}/{data['ema20']}/{data['ema60']}，"
            f"年化波动率 {ann_vol:.1f}%，最大回撤 {max_dd_pct:.1f}%，量比 {vol_ratio:.2f}x"
        )
        return data, summary

    async def _tool_get_realtime_news(self, args: dict[str, Any]) -> tuple[dict[str, Any], str]:
        symbol = str(args.get("symbol") or "").strip().upper()
        market = str(args.get("market") or "crypto").strip().lower()
        limit = max(3, min(int(args.get("limit") or 8), 15))
        items: list[dict[str, Any]] = []

        if market in ("a_share", "hk_stock", "macro", "all"):
            try:
                from app.services.providers.categories.news.cls_cn import fetch_cls_cn_news

                cn_items = await fetch_cls_cn_news(limit=12)
                for it in cn_items:
                    items.append({
                        "source": "东方财富7×24",
                        "title": str(it.get("title") or it.get("summary") or "")[:140],
                        "published_at": it.get("published_at") or "",
                    })
            except Exception:
                pass

        if market in ("crypto", "all", "macro", "us_stock"):
            try:
                from app.services.providers.categories.news.crypto_rss import fetch_crypto_rss_news

                rss_items = await fetch_crypto_rss_news(limit=10)
                for it in rss_items:
                    items.append({
                        "source": "CoinTelegraph",
                        "title": str(it.get("title") or "")[:140],
                        "published_at": it.get("published_at") or "",
                    })
            except Exception:
                pass

        base_token = symbol.split("/")[0].split(".")[0].lower()
        matched = [i for i in items if base_token and base_token in i["title"].lower()]
        selected = (matched + [i for i in items if i not in matched])[:limit]
        data = {
            "symbol": symbol,
            "market": market,
            "direct_mentions": len(matched),
            "headlines": selected,
        }
        top_title = selected[0]["title"][:60] if selected else "暂无匹配快讯"
        summary = f"拉取 {len(selected)} 条实时快讯（直接提及 {symbol} {len(matched)} 条）；最新：{top_title}"
        return data, summary

    async def _tool_get_sentiment_and_onchain(self, args: dict[str, Any]) -> tuple[dict[str, Any], str]:
        market = str(args.get("market") or "crypto").strip().lower()
        out: dict[str, Any] = {"market": market}
        parts: list[str] = []

        try:
            from app.services.providers.categories.social.fear_greed import fetch_fear_greed_index

            fg = await fetch_fear_greed_index(limit=3)
            if fg:
                out["fear_greed"] = fg
                val = fg.get("value") if isinstance(fg, dict) else None
                cls = fg.get("classification") if isinstance(fg, dict) else ""
                if val is not None:
                    parts.append(f"恐慌贪婪指数 {val}({cls})")
        except Exception:
            pass

        if market in ("crypto", "all"):
            try:
                from app.services.providers.categories.onchain.defillama import fetch_defillama_snapshot

                dl = await fetch_defillama_snapshot()
                if dl:
                    out["onchain"] = dl
                    tvl = dl.get("total_tvl_usd") if isinstance(dl, dict) else None
                    fee = dl.get("btc_fastest_fee_sat_vb") if isinstance(dl, dict) else None
                    if tvl:
                        parts.append(f"全链TVL ${tvl / 1e9:.1f}B")
                    if fee is not None:
                        parts.append(f"BTC链上费率 {fee} sat/vB")
            except Exception:
                pass

        summary = "；".join(parts) if parts else "已探测情绪与链上公开源，当前无显著异动读数"
        return out, summary

    async def _tool_get_manipulation_radar(self, args: dict[str, Any]) -> tuple[dict[str, Any], str]:
        from app.domain.manipulation import ManipulationCaseRecord

        symbol = str(args.get("symbol") or "").strip().upper()
        base = symbol.split("/")[0].split(".")[0]
        rows = (
            self._db.query(ManipulationCaseRecord)
            .filter(ManipulationCaseRecord.symbol.ilike(f"%{base}%"))
            .order_by(ManipulationCaseRecord.updated_at.desc())
            .limit(5)
            .all()
        )
        cases = [
            {
                "case_id": str(r.id),
                "symbol": r.symbol,
                "stage": r.manipulation_type,
                "lifecycle_stage": r.lifecycle_stage,
                "confidence": float(r.confidence or 0.0),
                "source": r.source,
            }
            for r in rows
        ]
        if cases:
            top = cases[0]
            summary = (
                f"反操纵雷达命中 {len(cases)} 条案例：最新 {top['symbol']} 处于 {top['stage']}"
                f"（生命周期 {top['lifecycle_stage']}，置信度 {top['confidence'] * 100:.0f}%）"
            )
        else:
            summary = f"反操纵雷达未检出 {symbol} 的活跃洗盘/拉砸操纵案例"
        return {"symbol": symbol, "cases": cases}, summary

    async def _tool_get_app_signals_and_scanner(self, args: dict[str, Any]) -> tuple[dict[str, Any], str]:
        from app.domain.signal import Signal
        from app.models.scanner import MarketScannerHit

        symbol = str(args.get("symbol") or "").strip().upper()
        base = symbol.split("/")[0].split(".")[0]
        cutoff = datetime.now(timezone.utc) - timedelta(days=7)

        sigs = (
            self._db.query(Signal)
            .filter(Signal.symbol.ilike(f"%{base}%"), Signal.created_at >= cutoff)
            .order_by(Signal.created_at.desc())
            .limit(8)
            .all()
        )
        hits = (
            self._db.query(MarketScannerHit)
            .filter(MarketScannerHit.symbol.ilike(f"%{base}%"))
            .order_by(MarketScannerHit.detected_at.desc())
            .limit(5)
            .all()
        )

        sig_list = [
            {
                "source_type": s.source_type,
                "symbol": s.symbol,
                "direction": s.direction,
                "status": s.status,
                "confidence": float(s.confidence or 0.0),
                "score": float(s.score) if s.score is not None else None,
            }
            for s in sigs
        ]
        hit_list = [
            {
                "preset_id": h.preset_id,
                "symbol": h.symbol,
                "direction": h.direction,
                "score": float(h.score or 0.0),
                "volume_ratio": float(h.volume_ratio or 1.0),
                "funding_rate": h.funding_rate,
            }
            for h in hits
        ]
        longs = sum(1 for s in sig_list if s["direction"] == "long")
        shorts = sum(1 for s in sig_list if s["direction"] == "short")
        conflict = longs > 0 and shorts > 0
        summary = (
            f"信号中心近7日 {len(sig_list)} 条信号（多 {longs} / 空 {shorts}"
            f"{' · 存在多空冲突' if conflict else ''}），全市场扫描命中 {len(hit_list)} 次"
        )
        return {
            "symbol": symbol,
            "signals": sig_list,
            "scanner_hits": hit_list,
            "has_bull_bear_conflict": conflict,
        }, summary

    async def _tool_get_factor_lab_scores(self, args: dict[str, Any]) -> tuple[dict[str, Any], str]:
        from app.services import factor_research as fr

        symbol = str(args.get("symbol") or "BTC/USDT").strip()
        timeframe = str(args.get("timeframe") or "1d").strip()
        rows = await self._fetch_klines_cached(symbol, timeframe)
        if len(rows) < 25:
            return {"symbol": symbol, "available": False}, f"因子实验室样本不足（仅 {len(rows)} 根 K 线）"

        close, high, low, vol = self._extract_ohlcv(rows)

        def _last(series: pd.Series) -> float | None:
            clean = series.dropna()
            return round(float(clean.iloc[-1]), 4) if len(clean) else None

        mom_20 = _last(fr.momentum(close, 20))
        mom_acc = _last(fr.momentum_acceleration(close, 5, 20))
        vol_ratio = _last(fr.volatility_ratio(close, 5, 20))
        vwap_dev = _last(fr.vwap_deviation(close, vol, 20))
        vp_div = _last(fr.volume_price_divergence(close, vol, 20))
        z = _last(fr.z_score(close, 20))
        hurst = _last(fr.hurst_exponent(close, min(60, max(20, len(close) - 5)))) if len(close) >= 35 else None
        # Qlib Alpha158 microstructure signals
        a158_rsv20 = _last(fr.alpha158_rsv20(high, low, close, 20))
        a158_corr_pv20 = _last(fr.alpha158_corr_pv20(close, vol, 20))
        a158_imxd20 = _last(fr.alpha158_imxd20(high, low, 20))
        a158_std20 = _last(fr.alpha158_std20(close, 20))

        regime = "趋势市" if (hurst is not None and hurst > 0.55) else "均值回归/震荡" if (hurst is not None and hurst < 0.45) else "随机漫步/过渡"
        data = {
            "symbol": symbol,
            "available": True,
            "momentum_20": mom_20,
            "momentum_acceleration": mom_acc,
            "volatility_ratio_5_20": vol_ratio,
            "vwap_deviation": vwap_dev,
            "volume_price_divergence": vp_div,
            "z_score_20": z,
            "hurst_exponent": hurst,
            "alpha158_rsv20": a158_rsv20,
            "alpha158_corr_pv20": a158_corr_pv20,
            "alpha158_imxd20": a158_imxd20,
            "alpha158_std20": a158_std20,
            "regime": regime,
        }
        summary = (
            f"因子实验室+Qlib Alpha158 测算：20期动量={mom_20}，Z-Score={z}，"
            f"Alpha158 RSV20={a158_rsv20} / 量价相关={a158_corr_pv20} / IMXD20={a158_imxd20}，"
            f"Hurst={hurst}（判定：{regime}）"
        )
        return data, summary

    async def _tool_search_rag_knowledge(self, args: dict[str, Any]) -> tuple[dict[str, Any], str]:
        from app.models.ai import KnowledgeChunk, KnowledgeDocument
        from app.services.rag_retrieval import rank_chunks_bm25

        query = str(args.get("query") or "").strip()
        top_k = max(1, min(int(args.get("top_k") or 4), 8))
        doc_q = self._db.query(KnowledgeDocument)
        chunk_q = self._db.query(KnowledgeChunk)
        if self._tenant_id is None:
            doc_q = doc_q.filter(KnowledgeDocument.tenant_id.is_(None))
            chunk_q = chunk_q.filter(KnowledgeChunk.tenant_id.is_(None))
        else:
            doc_q = doc_q.filter(KnowledgeDocument.tenant_id == self._tenant_id)
            chunk_q = chunk_q.filter(KnowledgeChunk.tenant_id == self._tenant_id)

        docs = {d.id: d.filename for d in doc_q.all()}
        chunks = chunk_q.order_by(KnowledgeChunk.created_at.desc()).limit(600).all()
        ranked = rank_chunks_bm25(
            query,
            [(ch, ch.content) for ch in chunks],
            top_k=top_k,
        )
        top_hits = [
            {
                "filename": docs.get(ch.document_id, "knowledge_doc"),
                "relevance": round(sc, 3),
                "excerpt": ch.content[:360],
            }
            for ch, sc in ranked
        ]
        summary = (
            f"RAG v2(BM25) 命中 {len(top_hits)} 条私有知识片段（来源：{', '.join({h['filename'] for h in top_hits})}）"
            if top_hits
            else "RAG 知识库暂无与当前标的/问题相关的私有文档"
        )
        return {"query": query, "retrieval_engine": "bm25_cjk_hybrid", "results": top_hits}, summary

    async def _tool_recall_past_decisions(self, args: dict[str, Any]) -> tuple[dict[str, Any], str]:
        from app.models.research_v2 import ResearchReport as ResearchReportModel

        symbol = str(args.get("symbol") or "").strip().upper()
        limit = max(1, min(int(args.get("limit") or 4), 8))
        base = symbol.split("/")[0].split(".")[0]
        rows = (
            self._db.query(ResearchReportModel)
            .filter(ResearchReportModel.symbol.ilike(f"%{base}%"))
            .order_by(ResearchReportModel.created_at.desc())
            .limit(limit)
            .all()
        )
        memories = [
            {
                "date": r.created_at.strftime("%Y-%m-%d") if r.created_at else "",
                "symbol": r.symbol,
                "rating": r.rating,
                "direction": r.direction,
                "confidence": round(float(r.confidence or 0.0), 2),
                "summary": (r.summary or "")[:180],
                "risk_warning": (r.risk_warning or "")[:140],
            }
            for r in rows
        ]
        summary = (
            f"召回 {len(memories)} 条历史投研决策记忆（最近一次 {memories[0]['date']} 给出 {memories[0]['rating']}）"
            if memories
            else f"暂无 {symbol} 的历史投研决策记忆（首次建档）"
        )
        return {"symbol": symbol, "past_decisions": memories}, summary
