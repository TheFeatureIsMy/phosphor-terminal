"""Market data service using CCXT for real-time data from Binance public API.

No API key required. Uses SQLite cache to avoid rate limits on repeated requests.
"""
from __future__ import annotations

import json
import sqlite3
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np

_SQLITE_WRITE_LOCK = threading.Lock()


class MarketDataService:
    """Real-time + cached market data from Binance public API."""

    def __init__(self, db_path: str = "data/market_data.db") -> None:
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._exchange = None
        self._init_db()

    def _get_exchange(self, exchange_id: str = "binance"):
        if exchange_id == "binance" and self._exchange is not None:
            return self._exchange
        try:
            import ccxt
            cls = getattr(ccxt, exchange_id, None)
            if cls is None:
                return None
            ex = cls({"enableRateLimit": True, "timeout": 6000})
            if exchange_id == "binance":
                self._exchange = ex
            return ex
        except ImportError:
            return None

    def _fetch_ccxt_ohlcv_sync(self, symbol: str, timeframe: str, limit: int) -> list:
        for ex_id in ("binance", "okx", "bitget"):
            ex = self._get_exchange(ex_id)
            if ex is None:
                continue
            try:
                raw = ex.fetch_ohlcv(symbol, timeframe, None, limit)
                if raw:
                    return raw
            except Exception:
                continue
        return []

    def get_ohlcv_sync(
        self,
        symbol: str,
        timeframe: str = "1d",
        limit: int = 100,
    ) -> list[dict[str, Any]]:
        """Synchronously fetch real OHLCV across Equity (Eastmoney/Tencent) and Crypto (CCXT)."""
        import os
        from app.services.equity_market_data import fetch_equity_klines, is_equity_symbol

        cached = self._get_cached_ohlcv(symbol, timeframe, limit)
        if cached and len(cached) >= limit:
            return cached

        if os.environ.get("PYTEST_CURRENT_TEST"):
            return cached or []

        if is_equity_symbol(symbol):
            bars = fetch_equity_klines(symbol, timeframe=timeframe, limit=limit)
            if bars:
                raw_rows = [
                    [b["timestamp"], b["open"], b["high"], b["low"], b["close"], b["volume"]]
                    for b in bars
                ]
                self._cache_ohlcv(symbol, timeframe, raw_rows)
                return bars[-limit:]
            return cached or []

        raw = self._fetch_ccxt_ohlcv_sync(symbol, timeframe, limit)
        if raw:
            self._cache_ohlcv(symbol, timeframe, raw)
            return [
                {
                    "timestamp": candle[0],
                    "open": float(candle[1]),
                    "high": float(candle[2]),
                    "low": float(candle[3]),
                    "close": float(candle[4]),
                    "volume": float(candle[5]),
                }
                for candle in raw
            ]
        return cached or []

    def _init_db(self) -> None:
        with sqlite3.connect(str(self.db_path)) as conn:
            conn.execute("""
                CREATE TABLE IF NOT EXISTS ohlcv_cache (
                    symbol TEXT NOT NULL,
                    timeframe TEXT NOT NULL,
                    timestamp INTEGER NOT NULL,
                    open REAL,
                    high REAL,
                    low REAL,
                    close REAL,
                    volume REAL,
                    fetched_at TEXT NOT NULL,
                    PRIMARY KEY (symbol, timeframe, timestamp)
                )
            """)
            conn.execute("""
                CREATE INDEX IF NOT EXISTS idx_ohlcv_symbol_tf
                ON ohlcv_cache(symbol, timeframe, timestamp)
            """)
            conn.commit()

    @property
    def available(self) -> bool:
        try:
            import ccxt  # noqa: F401
            return True
        except ImportError:
            return False

    async def get_recent_prices(self, symbol: str, limit: int = 100) -> list[float]:
        """Get recent close prices. Try cache first, then fetch from exchange/equity feed."""
        import asyncio

        bars = await asyncio.to_thread(self.get_ohlcv_sync, symbol, "1h", limit)
        return [float(b["close"]) for b in bars] if bars else []

    async def get_ohlcv(
        self,
        symbol: str,
        timeframe: str = "1d",
        limit: int = 100,
    ) -> list[dict[str, Any]]:
        """Get full OHLCV data. Returns list of dicts with open/high/low/close/volume."""
        import asyncio

        return await asyncio.to_thread(self.get_ohlcv_sync, symbol, timeframe, limit)

    def _get_cached_prices(self, symbol: str, timeframe: str, limit: int) -> list[float]:
        with sqlite3.connect(str(self.db_path)) as conn:
            rows = conn.execute(
                "SELECT close FROM ohlcv_cache WHERE symbol=? AND timeframe=? ORDER BY timestamp DESC LIMIT ?",
                (symbol, timeframe, limit),
            ).fetchall()
        return [float(r[0]) for r in reversed(rows)] if rows else []

    def _get_cached_ohlcv(self, symbol: str, timeframe: str, limit: int) -> list[dict]:
        with sqlite3.connect(str(self.db_path)) as conn:
            rows = conn.execute(
                "SELECT timestamp, open, high, low, close, volume FROM ohlcv_cache WHERE symbol=? AND timeframe=? ORDER BY timestamp DESC LIMIT ?",
                (symbol, timeframe, limit),
            ).fetchall()
        if not rows:
            return []
        return [
            {"timestamp": r[0], "open": float(r[1]), "high": float(r[2]),
             "low": float(r[3]), "close": float(r[4]), "volume": float(r[5])}
            for r in reversed(rows)
        ]

    def _cache_ohlcv(self, symbol: str, timeframe: str, ohlcv: list) -> None:
        now = datetime.now(timezone.utc).isoformat()
        with _SQLITE_WRITE_LOCK, sqlite3.connect(str(self.db_path), timeout=10.0) as conn:
            conn.executemany(
                "INSERT OR REPLACE INTO ohlcv_cache (symbol, timeframe, timestamp, open, high, low, close, volume, fetched_at) VALUES (?,?,?,?,?,?,?,?,?)",
                [(symbol, timeframe, c[0], c[1], c[2], c[3], c[4], c[5], now) for c in ohlcv],
            )
            conn.commit()


# Module-level singleton
market_data_service = MarketDataService()
