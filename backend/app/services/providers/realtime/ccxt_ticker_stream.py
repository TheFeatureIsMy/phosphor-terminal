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


async def broadcast_market_ticks(items: list[dict], *, source_mode: str = "live_exchange") -> None:
    """Broadcast compact latest price snapshots to WebSocket subscribers on `market_ticks`."""
    if not items:
        return
    try:
        from app.routers.websocket import manager

        if manager.subscriber_count("market_ticks") <= 0:
            return
        ticks = {
            str(it["symbol"]): {
                "price": float(it.get("price") or 0),
                "change_24h_pct": float(it.get("change_24h_pct") or 0),
                "volume": float(it.get("quote_volume_24h") or 0),
                "market_id": str(it.get("market_id") or "crypto"),
                "ts": int(it.get("ts") or 0),
            }
            for it in items[:160]
            if it.get("symbol") and float(it.get("price") or 0) > 0
        }
        if ticks:
            await manager.broadcast(
                "market_ticks",
                {"source_mode": source_mode, "ticks": ticks},
            )
    except Exception as exc:
        logger.debug("WS market_ticks broadcast skipped: %s", exc)


async def run_binance_ticker_stream(symbols: list[str] | None = None) -> None:
    """Background task: poll whole-market Crypto (Binance -> OKX -> Bitget) & Equity snapshots."""
    from app.services.equity_market_data import fetch_equity_batch_snapshots
    from app.services.market_snapshot_service import (
        MarketSnapshotService,
        normalize_ccxt_tickers,
    )
    from app.services.providers.realtime.ticker_cache import ticker_cache

    try:
        import ccxt.async_support as ccxt
    except ImportError:
        logger.warning("ccxt.async_support not available; crypto ticker stream disabled")
        ccxt = None  # type: ignore[assignment]

    config: dict = {"enableRateLimit": True, "timeout": 8000}
    proxy = _proxy_from_env()
    if proxy:
        config["httpsProxy"] = proxy
        logger.info("Ticker stream using proxy %s", proxy)

    snap_svc = MarketSnapshotService()
    exchanges: dict[str, object] = {}
    if ccxt is not None:
        for ex_id in ("binance", "okx", "bitget"):
            cls = getattr(ccxt, ex_id, None)
            if cls is not None:
                exchanges[ex_id] = cls(dict(config))

    eq_cycle = 0
    try:
        while True:
            try:
                crypto_items: list[dict] = []
                if symbols:
                    for ex_id, exchange in exchanges.items():
                        try:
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
                            break
                        except Exception:
                            continue
                else:
                    for ex_id, exchange in exchanges.items():
                        try:
                            raw_tickers = await exchange.fetch_tickers()
                            funding_map: dict[str, float] = {}
                            if ex_id == "binance" and hasattr(exchange, "fapiPublicGetPremiumIndex"):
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
                            crypto_items = normalize_ccxt_tickers(
                                raw_tickers,
                                market_id="crypto",
                                exchange=ex_id,
                                funding_rates=funding_map,
                            )
                            if crypto_items:
                                for item in crypto_items:
                                    ticker_cache.set(item["symbol"], {
                                        "last": item["price"],
                                        "bid": item["bid"],
                                        "ask": item["ask"],
                                        "change_pct": item["change_24h_pct"],
                                        "volume": item["quote_volume_24h"],
                                        "ts": item["ts"],
                                    })
                                snap_svc.set_cached_snapshot(
                                    crypto_items,
                                    market_id="crypto",
                                    exchange="binance",
                                    source_mode="live_exchange",
                                )
                                await broadcast_market_ticks(crypto_items, source_mode="live_exchange")
                                break
                        except Exception as exc:
                            logger.debug("Ticker poll skipped for %s: %s", ex_id, exc)

                    # Refresh equity batch snapshots (A-Share / HK / US) every 2nd cycle (~20s)
                    if eq_cycle % 2 == 0:
                        eq_items = await asyncio.to_thread(fetch_equity_batch_snapshots, None, market_id="all")
                        if eq_items:
                            for item in eq_items:
                                ticker_cache.set(item["symbol"], {
                                    "last": item["price"],
                                    "bid": item["bid"],
                                    "ask": item["ask"],
                                    "change_pct": item["change_24h_pct"],
                                    "volume": item["quote_volume_24h"],
                                    "ts": item["ts"],
                                })
                            for eq_mkt in ("a_share", "us_stock", "hk_stock"):
                                sub = [it for it in eq_items if it.get("market_id") == eq_mkt]
                                if sub:
                                    snap_svc.set_cached_snapshot(
                                        sub,
                                        market_id=eq_mkt,
                                        exchange="binance",
                                        source_mode="live_exchange",
                                    )
                            await broadcast_market_ticks(eq_items, source_mode="live_exchange")
                            if crypto_items:
                                snap_svc.set_cached_snapshot(
                                    crypto_items + eq_items,
                                    market_id="all",
                                    exchange="binance",
                                    source_mode="live_exchange",
                                )
                    eq_cycle += 1
                # Push cached/fast-tick deltas every ~2s while WebSocket subscribers are connected
                if not symbols:
                    for _tick_step in range(4):
                        await asyncio.sleep(2.5)
                        from app.routers.websocket import manager

                        if manager.subscriber_count("market_ticks") > 0:
                            cached_items = [
                                {
                                    "symbol": k,
                                    "price": v.get("last"),
                                    "change_24h_pct": v.get("change_pct"),
                                    "quote_volume_24h": v.get("volume"),
                                    "ts": v.get("ts"),
                                }
                                for k, v in list(ticker_cache.all().items())[:120]
                            ]
                            await broadcast_market_ticks(cached_items, source_mode="live_exchange")
                else:
                    await asyncio.sleep(20)
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                logger.warning("Ticker poll error: %s", exc)
                await asyncio.sleep(30)
    finally:
        for exchange in exchanges.values():
            try:
                await exchange.close()
            except Exception:
                pass
