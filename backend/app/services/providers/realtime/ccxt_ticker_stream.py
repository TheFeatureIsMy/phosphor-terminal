"""CCXT Binance whole-market ticker background poller. Updates TickerCache & MarketSnapshotService."""
from __future__ import annotations

import asyncio
import logging
import os

logger = logging.getLogger(__name__)


def _proxy_from_env() -> str | None:
    """Read an outbound HTTPS proxy from the standard env vars, if set."""
    for key in ("HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy"):
        value = os.environ.get(key)
        if value:
            return value
    return None


async def run_binance_ticker_stream(symbols: list[str] | None = None) -> None:
    """Background task: poll Binance full-market tickers (or explicit symbols) every 15–30 seconds."""
    from app.services.market_snapshot_service import (
        MarketSnapshotService,
        normalize_ccxt_tickers,
    )
    from app.services.providers.realtime.ticker_cache import ticker_cache

    try:
        import ccxt.async_support as ccxt
    except ImportError:
        logger.warning("ccxt.async_support not available; ticker stream disabled")
        return

    config: dict = {"enableRateLimit": True}
    proxy = _proxy_from_env()
    if proxy:
        config["httpsProxy"] = proxy
        logger.info("Binance ticker stream using proxy %s", proxy)
    exchange = ccxt.binance(config)
    snap_svc = MarketSnapshotService()
    try:
        while True:
            try:
                if symbols:
                    for symbol in symbols:
                        ticker = await exchange.fetch_ticker(symbol)
                        ticker_cache.set(symbol, {
                            "last": ticker.get("last"),
                            "bid": ticker.get("bid"),
                            "ask": ticker.get("ask"),
                            "change_pct": ticker.get("percentage"),
                            "volume": ticker.get("baseVolume"),
                            "ts": ticker.get("timestamp"),
                        })
                    await asyncio.sleep(30)
                else:
                    raw_tickers = await exchange.fetch_tickers()
                    funding_map: dict[str, float] = {}
                    if hasattr(exchange, "fapiPublicGetPremiumIndex"):
                        try:
                            prem = await exchange.fapiPublicGetPremiumIndex()
                            if isinstance(prem, list):
                                for row in prem:
                                    sym = row.get("symbol")
                                    fr = row.get("lastFundingRate")
                                    if sym and fr is not None:
                                        funding_map[str(sym)] = float(fr)
                        except Exception:
                            pass
                    normalized = normalize_ccxt_tickers(
                        raw_tickers,
                        market_id="crypto",
                        exchange="binance",
                        funding_rates=funding_map,
                    )
                    for item in normalized:
                        ticker_cache.set(item["symbol"], {
                            "last": item["price"],
                            "bid": item["bid"],
                            "ask": item["ask"],
                            "change_pct": item["change_24h_pct"],
                            "volume": item["quote_volume_24h"],
                            "ts": item["ts"],
                        })
                    snap_svc.set_cached_snapshot(
                        normalized,
                        market_id="crypto",
                        exchange="binance",
                        source_mode="live_exchange",
                    )
                    await asyncio.sleep(15)
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                logger.warning("Ticker poll error: %s", exc)
                await asyncio.sleep(30)
    finally:
        await exchange.close()
