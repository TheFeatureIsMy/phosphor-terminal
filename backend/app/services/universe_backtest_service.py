"""Multi-asset Walk-Forward Dynamic Universe & Scanner Replay portfolio backtest engine."""
from __future__ import annotations

import logging
import math
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any

import numpy as np
import pandas as pd
from sqlalchemy.orm import Session

from app.services.dsl_interpreter import (
    compute_all_indicators,
    evaluate_filters,
    evaluate_group,
)
from app.services.market_snapshot_service import (
    L0FilterConfig,
    MarketSnapshotService,
    apply_l0_filters,
    build_offline_benchmark_universe,
)
from app.services.sector_catalog import (
    filter_items_by_sector,
    get_sector_meta,
    resolve_symbol_sector,
)

logger = logging.getLogger(__name__)


def _timeframe_to_bars_per_day(tf: str) -> int:
    mapping = {
        "1m": 1440,
        "3m": 480,
        "5m": 288,
        "15m": 96,
        "30m": 48,
        "1h": 24,
        "2h": 12,
        "4h": 6,
        "6h": 4,
        "8h": 3,
        "12h": 2,
        "1d": 1,
    }
    return mapping.get(tf, 24)


def _rebalance_bars(timeframe: str, rebalance_interval: str) -> int:
    if timeframe == "1d":
        if rebalance_interval == "1w":
            return 5
        if rebalance_interval == "1M":
            return 21
    if timeframe == "1w":
        if rebalance_interval == "1w":
            return 1
        if rebalance_interval == "1M":
            return 4
    bpd_tf = _timeframe_to_bars_per_day(timeframe)
    bpd_reb = _timeframe_to_bars_per_day(rebalance_interval)
    return max(1, round(bpd_tf / max(1, bpd_reb)))


def generate_synthetic_universe_ohlcv(
    symbols: list[str],
    *,
    bars: int = 240,
    timeframe: str = "1h",
    seed: int = 42,
) -> dict[str, pd.DataFrame]:
    """Generate deterministic multi-regime OHLCV benchmark data for offline validation."""
    rng = np.random.default_rng(seed)
    freq_map = {"5m": "5min", "15m": "15min", "1h": "1h", "4h": "4h", "1d": "1D"}
    freq = freq_map.get(timeframe, "1h")
    end_ts = pd.Timestamp.now(tz="UTC").floor("h")
    index = pd.date_range(end=end_ts, periods=bars, freq=freq)

    # Shared market factor + symbol-specific alpha & volume bursts
    market_factor = rng.normal(0.0002, 0.009, size=bars)
    base_prices = {s: v["price"] for v in build_offline_benchmark_universe() for s in [v["symbol"]]}

    out: dict[str, pd.DataFrame] = {}
    for idx, sym in enumerate(symbols):
        p0 = float(base_prices.get(sym, 20.0 + idx * 7.5))
        beta = 1.0 if sym.startswith("BTC/") else 1.2 + (idx % 5) * 0.25
        idio = rng.normal(0.0001 * ((idx % 3) - 0.5), 0.012, size=bars)
        rets = beta * market_factor + idio

        # Inject deterministic volume/momentum bursts on different bars per symbol
        burst_center = 45 + (idx * 17) % max(40, bars - 60)
        rets[burst_center : burst_center + 4] += 0.022 if idx % 3 != 2 else -0.024

        closes = p0 * np.exp(np.cumsum(rets))
        opens = np.roll(closes, 1)
        opens[0] = p0
        spread = np.abs(rng.normal(0.006, 0.004, size=bars))
        highs = np.maximum(opens, closes) * (1.0 + spread)
        lows = np.minimum(opens, closes) * (1.0 - spread)

        base_vol = (18_000_000.0 / max(p0, 1e-6)) / max(1, _timeframe_to_bars_per_day(timeframe))
        vols = base_vol * rng.lognormal(0.0, 0.35, size=bars)
        vols[burst_center : burst_center + 3] *= 3.8

        df = pd.DataFrame(
            {
                "open": opens,
                "high": highs,
                "low": lows,
                "close": closes,
                "volume": vols,
            },
            index=index,
        )
        out[sym] = df
    return out


@dataclass
class UniverseBacktestOutcome:
    success: bool
    mode: str
    data_source_mode: str
    universe_symbols: list[str]
    metrics: dict[str, Any] = field(default_factory=dict)
    equity_curve: list[dict[str, Any]] = field(default_factory=list)
    trades: list[dict[str, Any]] = field(default_factory=list)
    symbol_breakdown: list[dict[str, Any]] = field(default_factory=list)
    sector_breakdown: list[dict[str, Any]] = field(default_factory=list)
    universe_windows: list[dict[str, Any]] = field(default_factory=list)
    scanner_events_summary: dict[str, Any] = field(default_factory=dict)
    error_message: str = ""


class UniverseBacktestService:
    """Runs walk-forward dynamic screener and scanner-replay backtests across a full market universe."""

    def __init__(self, snapshot_service: MarketSnapshotService | None = None) -> None:
        self._snap = snapshot_service or MarketSnapshotService()

    def resolve_universe_candles(
        self,
        *,
        db: Session | None,
        dsl: dict[str, Any],
        timeframe: str,
        explicit_symbols: list[str] | None = None,
        allow_offline_benchmark: bool = False,
        max_pool_size: int = 30,
        candles_limit: int = 240,
    ) -> tuple[dict[str, pd.DataFrame], str]:
        """Resolve multi-symbol OHLCV data without lookahead."""
        univ = dsl.get("universe") if isinstance(dsl.get("universe"), dict) else {}
        filters = univ.get("filters") if isinstance(univ.get("filters"), dict) else {}
        market_id = str(univ.get("market_id") or "crypto")
        sector_id = str(univ.get("sector_id") or filters.get("sector_id") or "all").lower()
        exchange = str(univ.get("exchange") or "binance")
        quote_asset = str(filters.get("quote_asset") or "USDT")
        min_vol = float(filters.get("min_24h_volume") or 10_000_000.0)
        max_spread = float(filters.get("max_spread_bps") or 35.0)
        exclude_stables = bool(filters.get("exclude_stables", True))

        candidate_symbols: list[str] = []
        data_source_mode = "unavailable"

        if explicit_symbols and len(explicit_symbols) >= 2 and "__ALL__" not in explicit_symbols:
            candidate_symbols = list(dict.fromkeys(explicit_symbols))[:max_pool_size]
        else:
            snap = self._snap.get_or_refresh_snapshot(
                db=db,
                market_id=market_id,
                exchange=exchange,
                quote_asset=quote_asset,
                allow_offline_benchmark=allow_offline_benchmark,
            )
            data_source_mode = str(snap["source_mode"])
            l0_cfg = L0FilterConfig(
                market_id=market_id,
                exchange=exchange,
                quote_asset=quote_asset,
                min_24h_volume=min_vol,
                max_spread_bps=max_spread,
                exclude_stables=exclude_stables,
            )
            eligible = apply_l0_filters(snap["items"], l0_cfg)
            if sector_id and sector_id != "all":
                sec_filtered = filter_items_by_sector(eligible, sector_id)
                if sec_filtered:
                    eligible = sec_filtered
            eligible.sort(key=lambda x: float(x.get("quote_volume_24h") or 0.0), reverse=True)
            candidate_symbols = [i["symbol"] for i in eligible[:max_pool_size]]
            if len(candidate_symbols) < 2 and sector_id and sector_id != "all":
                sec_meta = get_sector_meta(sector_id)
                if sec_meta:
                    for t in sec_meta["tickers"]:
                        if t not in candidate_symbols:
                            candidate_symbols.append(t)
                    candidate_symbols = candidate_symbols[:max_pool_size]
            if (
                sector_id in ("all", "", "crypto_l1")
                and market_id.lower() in ("crypto", "all")
                and "BTC/USDT" not in candidate_symbols
                and quote_asset.upper() == "USDT"
            ):
                candidate_symbols.insert(0, "BTC/USDT")

        if not candidate_symbols:
            return {}, "unavailable"

        # Try MarketDataService cached/live OHLCV in parallel (supports Crypto CCXT + Equity Eastmoney/Tencent)
        loaded: dict[str, pd.DataFrame] = {}
        try:
            import concurrent.futures
            from app.services.market_data import MarketDataService

            mds = MarketDataService()

            def _load_one(sym: str) -> tuple[str, pd.DataFrame | None]:
                cached = mds.get_ohlcv_sync(sym, timeframe, candles_limit)
                if cached and len(cached) >= 40:
                    df = pd.DataFrame(cached)
                    ts_col = "timestamp" if "timestamp" in df.columns else df.columns[0]
                    if pd.api.types.is_numeric_dtype(df[ts_col]):
                        df.index = pd.to_datetime(df[ts_col], unit="ms", utc=True)
                    else:
                        df.index = pd.to_datetime(df[ts_col], utc=True)
                    return sym, df[["open", "high", "low", "close", "volume"]].astype(float)
                return sym, None

            with concurrent.futures.ThreadPoolExecutor(max_workers=min(6, max(1, len(candidate_symbols)))) as pool:
                for sym, df in pool.map(_load_one, candidate_symbols):
                    if df is not None:
                        loaded[sym] = df
        except Exception as exc:
            logger.debug("MarketDataService OHLCV load skipped: %s", exc)

        if len(loaded) >= 2:
            return loaded, "live_exchange" if data_source_mode == "live_exchange" else "cached_ohlcv"

        if allow_offline_benchmark:
            bench_syms = candidate_symbols if len(candidate_symbols) >= 2 else [
                item["symbol"] for item in build_offline_benchmark_universe()[:16]
            ]
            return (
                generate_synthetic_universe_ohlcv(
                    bench_syms,
                    bars=candles_limit,
                    timeframe=timeframe,
                ),
                "offline_benchmark",
            )

        return {}, "unavailable"

    def run(
        self,
        *,
        dsl: dict[str, Any],
        mode: str = "dynamic_screener",
        candles_by_symbol: dict[str, pd.DataFrame] | None = None,
        initial_capital: float = 10_000.0,
        stake_amount: float = 1_000.0,
        max_open_trades: int = 5,
        fee: float = 0.001,
        slippage_bps: float = 5.0,
        data_source_mode: str = "live_exchange",
    ) -> UniverseBacktestOutcome:
        if not candles_by_symbol or len(candles_by_symbol) == 0:
            return UniverseBacktestOutcome(
                success=False,
                mode=mode,
                data_source_mode=data_source_mode,
                universe_symbols=[],
                error_message="No multi-symbol OHLCV universe data available. Connect exchange or enable offline benchmark dataset.",
            )

        timeframe = str(
            dsl.get("timeframe")
            or (dsl.get("strategy") or {}).get("timeframe")
            or "1h"
        )
        univ = dsl.get("universe") if isinstance(dsl.get("universe"), dict) else {}
        rank_by = str(univ.get("rank_by") or "volume_surge")
        rank_dir = str(univ.get("rank_direction") or "desc")
        top_k = max(1, int(univ.get("top_k") or 8))
        raw_buf = univ.get("hold_rank_buffer")
        hold_rank_buffer = max(top_k, int(raw_buf)) if raw_buf is not None else None
        raw_max_sec = univ.get("max_per_sector")
        max_per_sector = max(1, int(raw_max_sec)) if raw_max_sec is not None else None
        rebalance_interval = str(univ.get("rebalance_interval") or "4h")
        reb_bars = _rebalance_bars(timeframe, rebalance_interval)
        max_slots = max(1, int(univ.get("max_open_trades") or max_open_trades or 5))
        eff_fee = float(fee) + float(slippage_bps or 0.0) / 10_000.0

        risk_cfg = dsl.get("risk") if isinstance(dsl.get("risk"), dict) else {}
        stop_cfg = dsl.get("stop_policy") if isinstance(dsl.get("stop_policy"), dict) else {}
        stoploss = float(risk_cfg.get("stoploss") or -float(stop_cfg.get("fallback_stop_pct") or 0.04))
        if stoploss > 0:
            stoploss = -stoploss
        take_profit_pct = 0.08
        roi_map = risk_cfg.get("minimal_roi")
        if isinstance(roi_map, dict) and "0" in roi_map:
            try:
                take_profit_pct = max(0.01, float(roi_map["0"]))
            except (TypeError, ValueError):
                pass

        # Align all symbols onto unified timeline
        all_symbols = sorted(candles_by_symbol.keys())
        common_index = candles_by_symbol[all_symbols[0]].index
        for sym in all_symbols[1:]:
            common_index = common_index.intersection(candles_by_symbol[sym].index)
        if len(common_index) < 30:
            # Fall back to longest union index reindexed forward-filled
            longest = max(candles_by_symbol.values(), key=len).index
            common_index = longest

        aligned: dict[str, pd.DataFrame] = {}
        for sym, df in candles_by_symbol.items():
            # Preserve exact common_index length so positional index `i` stays synchronized across all assets;
            # leading NaNs before an asset's first bar represent pre-listing periods (no bfill lookahead bias).
            re = df.reindex(common_index).ffill()
            if int(re["close"].notna().sum()) >= 25:
                aligned[sym] = re
        all_symbols = sorted(aligned.keys())
        if not all_symbols:
            return UniverseBacktestOutcome(
                success=False,
                mode=mode,
                data_source_mode=data_source_mode,
                universe_symbols=[],
                error_message="Insufficient overlapping bars across universe symbols.",
            )

        # Precompute DSL entry/exit/filter signals per symbol strictly per-bar (causal indicators)
        entry_group = dsl.get("entry") or dsl.get("entry_logic") or {"logic": "AND", "rules": []}
        exit_group = dsl.get("exit") or dsl.get("exit_logic") or {"logic": "OR", "rules": []}
        filters_list = dsl.get("filters") or []

        signals_entry: dict[str, pd.Series] = {}
        signals_exit: dict[str, pd.Series] = {}
        vol_ratios: dict[str, pd.Series] = {}
        mom_scores: dict[str, pd.Series] = {}
        mom120_map: dict[str, pd.Series] = {}
        vol60_map: dict[str, pd.Series] = {}
        max20_map: dict[str, pd.Series] = {}
        ann_factor = math.sqrt(252.0 if timeframe in ("1d", "1w", "1M") else _timeframe_to_bars_per_day(timeframe) * 365.0)
        mom_win = min(120, max(10, len(common_index) // 2))
        vol_win = min(60, max(8, len(common_index) // 3))
        max_win = min(20, max(5, len(common_index) // 6))

        for sym, df in aligned.items():
            cache = compute_all_indicators(df, dsl)
            has_entry_rules = bool(entry_group.get("rules"))
            if has_entry_rules:
                e_mask = evaluate_group(df, entry_group, cache) & evaluate_filters(df, filters_list, cache)
            else:
                e_mask = pd.Series(False, index=df.index)
            x_mask = evaluate_group(df, exit_group, cache) if exit_group.get("rules") else pd.Series(False, index=df.index)

            vol_sma = df["volume"].rolling(20, min_periods=5).mean().replace(0, np.nan)
            vr = (df["volume"] / vol_sma).fillna(1.0)
            mom = df["close"].pct_change(6).fillna(0.0) * 100.0
            daily_ret = df["close"].pct_change()
            mom120_map[sym] = df["close"].pct_change(mom_win)
            vol60_map[sym] = daily_ret.rolling(vol_win, min_periods=max(5, vol_win // 2)).std() * ann_factor
            max20_map[sym] = daily_ret.rolling(max_win, min_periods=max(3, max_win // 2)).max()

            if mode == "scanner_replay":
                # Trigger when scanner event detects volume surge or oversold impulse (+ optional DSL confirm)
                if rank_by == "oversold_reversal":
                    delta = df["close"].diff()
                    gain = delta.clip(lower=0).ewm(alpha=1 / 14, min_periods=5, adjust=False).mean()
                    loss = (-delta.clip(upper=0)).ewm(alpha=1 / 14, min_periods=5, adjust=False).mean().replace(0, np.nan)
                    rsi = 100.0 - (100.0 / (1.0 + gain / loss))
                    scanner_hit = (rsi < 34.0) & (vr >= 1.5)
                else:
                    scanner_hit = (vr >= 2.0) & (mom > 1.2)
                e_mask = (scanner_hit & e_mask) if has_entry_rules else scanner_hit

            signals_entry[sym] = e_mask.fillna(False).astype(bool)
            signals_exit[sym] = x_mask.fillna(False).astype(bool)
            vol_ratios[sym] = vr
            mom_scores[sym] = mom

        # Walk-forward portfolio simulation
        cash = float(initial_capital)
        open_positions: dict[str, dict[str, Any]] = {}
        closed_trades: list[dict[str, Any]] = []
        equity_curve: list[dict[str, Any]] = []
        universe_windows: list[dict[str, Any]] = []
        active_universe: list[str] = all_symbols[:top_k]

        signals_triggered = 0
        signals_skipped_slot_cap = 0
        peak_equity = float(initial_capital)
        n_bars = len(common_index)

        for i in range(20, n_bars):
            ts = common_index[i]
            ts_str = ts.isoformat()

            # Walk-forward rebalance: strictly uses data <= i (no lookahead)
            if (i - 20) % reb_bars == 0:
                univ_mkt = str(univ.get("market_id") or "all")
                if rank_by == "low_vol_quality_momentum":
                    # Q-Mom: 40% momentum + 35% low volatility + 25% low MAX daily jump
                    raw_m = {s: float(mom120_map[s].iloc[i]) for s in all_symbols if pd.notna(aligned[s]["close"].iloc[i]) and pd.notna(mom120_map[s].iloc[i])}
                    raw_v = {s: -float(vol60_map[s].iloc[i]) for s in all_symbols if pd.notna(aligned[s]["close"].iloc[i]) and pd.notna(vol60_map[s].iloc[i])}
                    raw_x = {s: -float(max20_map[s].iloc[i]) for s in all_symbols if pd.notna(aligned[s]["close"].iloc[i]) and pd.notna(max20_map[s].iloc[i])}
                    rm = pd.Series(raw_m).rank(pct=True) if raw_m else pd.Series(dtype=float)
                    rv = pd.Series(raw_v).rank(pct=True) if raw_v else pd.Series(dtype=float)
                    rx = pd.Series(raw_x).rank(pct=True) if raw_x else pd.Series(dtype=float)
                    common_s = set(rm.index) & set(rv.index) & set(rx.index)
                    scored_pairs = [
                        (sym, 0.40 * float(rm[sym]) + 0.35 * float(rv[sym]) + 0.25 * float(rx[sym]))
                        for sym in common_s
                    ]
                else:
                    scored_pairs = []
                    for sym in all_symbols:
                        c_val = aligned[sym]["close"].iloc[i]
                        if pd.isna(c_val) or float(c_val) <= 0:
                            continue
                        vr_val = float(vol_ratios[sym].iloc[i])
                        mom_val = float(mom_scores[sym].iloc[i])
                        if rank_by == "oversold_reversal":
                            fac = -mom_val + vr_val * 0.5
                        elif rank_by == "momentum" or rank_by == "rs_leaders":
                            fac = mom_val
                        elif rank_by == "composite":
                            fac = vr_val * 2.0 + mom_val * 0.6
                        else:  # volume_surge / default
                            fac = vr_val * 2.5 + max(0.0, mom_val) * 0.4
                        scored_pairs.append((sym, fac))
                scored_pairs.sort(key=lambda x: x[1], reverse=(rank_dir != "asc"))
                rank_of = {sym: r + 1 for r, (sym, _) in enumerate(scored_pairs)}

                # Optional hysteresis buffer band (keep open holdings still inside top hold_rank_buffer)
                selected: list[str] = []
                if hold_rank_buffer is not None:
                    kept = [s for s in open_positions if rank_of.get(s, 10_000) <= hold_rank_buffer]
                    kept.sort(key=lambda s: rank_of.get(s, 10_000))
                    selected.extend(kept[:top_k])

                sec_counts: dict[str, int] = {}
                for s in selected:
                    sec_id, _ = resolve_symbol_sector(s, univ_mkt)
                    sec_counts[sec_id] = sec_counts.get(sec_id, 0) + 1

                for sym, _ in scored_pairs:
                    if len(selected) >= top_k:
                        break
                    if sym in selected:
                        continue
                    sec_id, _ = resolve_symbol_sector(sym, univ_mkt)
                    if max_per_sector is not None and sec_counts.get(sec_id, 0) >= max_per_sector:
                        continue
                    selected.append(sym)
                    sec_counts[sec_id] = sec_counts.get(sec_id, 0) + 1

                active_universe = selected
                universe_windows.append({
                    "timestamp": ts_str,
                    "selected_symbols": active_universe,
                    "eligible_count": len(all_symbols),
                })

            # 1. Check exits on currently open positions
            to_close: list[tuple[str, float, str]] = []
            for sym, pos in open_positions.items():
                bar = aligned[sym].iloc[i]
                high_p = float(bar["high"])
                low_p = float(bar["low"])
                close_p = float(bar["close"])
                entry_p = float(pos["entry_price"])

                pos["max_high"] = max(pos["max_high"], high_p)
                pos["min_low"] = min(pos["min_low"], low_p)

                sl_price = entry_p * (1.0 + stoploss)
                tp_price = entry_p * (1.0 + take_profit_pct)

                if low_p <= sl_price:
                    to_close.append((sym, sl_price, "stop_loss"))
                elif high_p >= tp_price:
                    to_close.append((sym, tp_price, "take_profit"))
                elif bool(signals_exit[sym].iloc[i]):
                    to_close.append((sym, close_p, "dsl_exit"))

            for sym, exit_p, reason in to_close:
                pos = open_positions.pop(sym)
                qty = float(pos["qty"])
                gross = qty * exit_p
                fee_cost = gross * eff_fee
                proceeds = gross - fee_cost
                pnl = proceeds - float(pos["cost_basis"])
                ret_pct = (pnl / float(pos["cost_basis"])) * 100.0
                cash += proceeds
                mfe_pct = ((float(pos["max_high"]) - float(pos["entry_price"])) / float(pos["entry_price"])) * 100.0
                mae_pct = ((float(pos["min_low"]) - float(pos["entry_price"])) / float(pos["entry_price"])) * 100.0
                closed_trades.append({
                    "open_time": pos["open_time"],
                    "close_time": ts_str,
                    "pair": sym,
                    "side": "long",
                    "open_price": round(float(pos["entry_price"]), 8),
                    "close_price": round(exit_p, 8),
                    "quantity": round(qty, 8),
                    "profit": round(pnl, 4),
                    "profit_pct": round(ret_pct, 3),
                    "duration": f"{max(1, i - pos['open_bar'])} bars",
                    "exit_reason": reason,
                    "mfe_pct": round(mfe_pct, 2),
                    "mae_pct": round(mae_pct, 2),
                })

            # 2. Check new entries strictly within active_universe (or scanner triggers)
            entry_pool = active_universe if mode == "dynamic_screener" else all_symbols
            candidates_bar: list[tuple[str, float]] = []
            for sym in entry_pool:
                if sym in open_positions:
                    continue
                c_val = aligned[sym]["close"].iloc[i]
                if pd.isna(c_val) or float(c_val) <= 0:
                    continue
                if bool(signals_entry[sym].iloc[i]):
                    signals_triggered += 1
                    candidates_bar.append((sym, float(vol_ratios[sym].iloc[i])))

            candidates_bar.sort(key=lambda x: x[1], reverse=True)
            for sym, _ in candidates_bar:
                if len(open_positions) >= max_slots or cash < stake_amount * (1.0 + eff_fee):
                    signals_skipped_slot_cap += 1
                    continue
                entry_p = float(aligned[sym]["close"].iloc[i])
                if entry_p <= 0:
                    continue
                order_val = min(float(stake_amount), cash / (1.0 + eff_fee))
                qty = order_val / entry_p
                cost = order_val * (1.0 + eff_fee)
                cash -= cost
                open_positions[sym] = {
                    "entry_price": entry_p,
                    "qty": qty,
                    "cost_basis": cost,
                    "open_time": ts_str,
                    "open_bar": i,
                    "max_high": entry_p,
                    "min_low": entry_p,
                }

            # 3. Mark-to-market equity curve
            pos_val = sum(
                float(pos["qty"]) * float(aligned[sym]["close"].iloc[i])
                for sym, pos in open_positions.items()
            )
            equity = cash + pos_val
            peak_equity = max(peak_equity, equity)
            dd = ((peak_equity - equity) / peak_equity) if peak_equity > 0 else 0.0
            equity_curve.append({
                "timestamp": ts_str,
                "equity": round(equity, 2),
                "drawdown": round(dd, 5),
            })

        # Close remaining open positions at final bar mark
        final_ts = common_index[-1].isoformat()
        for sym, pos in list(open_positions.items()):
            exit_p = float(aligned[sym]["close"].iloc[-1])
            qty = float(pos["qty"])
            proceeds = qty * exit_p * (1.0 - eff_fee)
            pnl = proceeds - float(pos["cost_basis"])
            ret_pct = (pnl / float(pos["cost_basis"])) * 100.0
            cash += proceeds
            closed_trades.append({
                "open_time": pos["open_time"],
                "close_time": final_ts,
                "pair": sym,
                "side": "long",
                "open_price": round(float(pos["entry_price"]), 8),
                "close_price": round(exit_p, 8),
                "quantity": round(qty, 8),
                "profit": round(pnl, 4),
                "profit_pct": round(ret_pct, 3),
                "duration": f"{max(1, (n_bars - 1) - pos['open_bar'])} bars",
                "exit_reason": "end_of_test",
                "mfe_pct": round(((float(pos["max_high"]) - float(pos["entry_price"])) / float(pos["entry_price"])) * 100.0, 2),
                "mae_pct": round(((float(pos["min_low"]) - float(pos["entry_price"])) / float(pos["entry_price"])) * 100.0, 2),
            })

        final_equity = cash
        total_return_pct = ((final_equity - initial_capital) / initial_capital) * 100.0

        # BTC benchmark over same span
        btc_sym = next((s for s in all_symbols if s.startswith("BTC/")), all_symbols[0])
        btc_df = aligned[btc_sym]
        btc_valid = btc_df["close"].iloc[20:].dropna()
        btc_start = float(btc_valid.iloc[0]) if len(btc_valid) > 0 else 0.0
        btc_end = float(btc_valid.iloc[-1]) if len(btc_valid) > 0 else 0.0
        benchmark_return_pct = ((btc_end - btc_start) / btc_start * 100.0) if btc_start > 0 else 0.0
        alpha_pct = total_return_pct - benchmark_return_pct

        # Sharpe & drawdown (use 252 trading days for equities, 365 for crypto)
        eq_vals = np.array([p["equity"] for p in equity_curve], dtype=float)
        if len(eq_vals) >= 3:
            rets = np.diff(eq_vals) / np.maximum(eq_vals[:-1], 1e-6)
            std = float(np.std(rets))
            mkt_kind = str(univ.get("market_id") or "").lower()
            ann_days = 252 if mkt_kind in ("a_share", "us_stock", "hk_stock") else 365
            sharpe = (float(np.mean(rets)) / std * math.sqrt(_timeframe_to_bars_per_day(timeframe) * ann_days)) if std > 1e-9 else 0.0
        else:
            sharpe = 0.0
        max_dd_pct = max((p["drawdown"] * 100.0 for p in equity_curve), default=0.0)

        wins = [t for t in closed_trades if t["profit"] > 0]
        losses = [t for t in closed_trades if t["profit"] < 0]
        win_rate = (len(wins) / len(closed_trades) * 100.0) if closed_trades else 0.0
        gross_win = sum(t["profit"] for t in wins)
        gross_loss = abs(sum(t["profit"] for t in losses))
        # Return None (displayed as ∞) when there are winning trades with zero losses
        profit_factor = (gross_win / gross_loss) if gross_loss > 0 else (None if gross_win > 0 else 0.0)

        # Symbol & sector attribution breakdown
        univ_mkt = str((dsl.get("universe") or {}).get("market_id") or "all")
        by_sym: dict[str, list[dict[str, Any]]] = {}
        for t in closed_trades:
            by_sym.setdefault(t["pair"], []).append(t)
        total_abs_profit = final_equity - initial_capital
        symbol_breakdown: list[dict[str, Any]] = []
        by_sector: dict[str, dict[str, Any]] = {}
        for sym, sym_trades in by_sym.items():
            s_pnl = sum(t["profit"] for t in sym_trades)
            s_wins = sum(1 for t in sym_trades if t["profit"] > 0)
            sec_id, sec_name = resolve_symbol_sector(sym, univ_mkt)
            symbol_breakdown.append({
                "symbol": sym,
                "sector_id": sec_id,
                "sector_name": sec_name,
                "trades": len(sym_trades),
                "wins": s_wins,
                "win_rate": round(s_wins / len(sym_trades) * 100.0, 1),
                "total_profit": round(s_pnl, 2),
                "avg_return_pct": round(sum(t["profit_pct"] for t in sym_trades) / len(sym_trades), 2),
                "contribution_pct": round((s_pnl / total_abs_profit * 100.0) if abs(total_abs_profit) > 1e-6 else 0.0, 1),
            })
            sec_acc = by_sector.setdefault(
                sec_id,
                {
                    "sector_id": sec_id,
                    "sector_name": sec_name,
                    "symbols": set(),
                    "trades": 0,
                    "wins": 0,
                    "total_profit": 0.0,
                },
            )
            sec_acc["symbols"].add(sym)
            sec_acc["trades"] += len(sym_trades)
            sec_acc["wins"] += s_wins
            sec_acc["total_profit"] += s_pnl
        symbol_breakdown.sort(key=lambda r: r["total_profit"], reverse=True)
        sector_breakdown: list[dict[str, Any]] = []
        for sec_acc in by_sector.values():
            n_tr = sec_acc["trades"]
            s_pnl = sec_acc["total_profit"]
            sector_breakdown.append({
                "sector_id": sec_acc["sector_id"],
                "sector_name": sec_acc["sector_name"],
                "symbol_count": len(sec_acc["symbols"]),
                "symbols": sorted(sec_acc["symbols"]),
                "trades": n_tr,
                "wins": sec_acc["wins"],
                "win_rate": round((sec_acc["wins"] / n_tr) * 100.0, 1) if n_tr else 0.0,
                "total_profit": round(s_pnl, 2),
                "contribution_pct": round((s_pnl / total_abs_profit * 100.0) if abs(total_abs_profit) > 1e-6 else 0.0, 1),
            })
        sector_breakdown.sort(key=lambda r: r["total_profit"], reverse=True)

        avg_mfe = (sum(t["mfe_pct"] for t in closed_trades) / len(closed_trades)) if closed_trades else 0.0
        avg_mae = (sum(t["mae_pct"] for t in closed_trades) / len(closed_trades)) if closed_trades else 0.0

        return UniverseBacktestOutcome(
            success=True,
            mode=mode,
            data_source_mode=data_source_mode,
            universe_symbols=all_symbols,
            metrics={
                "total_return": round(total_return_pct, 2),
                "sharpe_ratio": round(sharpe, 2),
                "max_drawdown": round(max_dd_pct, 2),
                "win_rate": round(win_rate, 1),
                "profit_factor": round(profit_factor, 2) if profit_factor is not None else None,
                "total_trades": len(closed_trades),
                "absolute_profit": round(total_abs_profit, 2),
                "benchmark_return_pct": round(benchmark_return_pct, 2),
                "alpha_pct": round(alpha_pct, 2),
                "universe_size": len(all_symbols),
                "top_k": top_k,
                "avg_trade_duration": f"{round(sum(int(t['duration'].split()[0]) for t in closed_trades) / len(closed_trades), 1)} bars" if closed_trades else "0 bars",
                "best_trade": round(max((t["profit_pct"] for t in closed_trades), default=0.0), 2),
                "worst_trade": round(min((t["profit_pct"] for t in closed_trades), default=0.0), 2),
            },
            equity_curve=equity_curve,
            trades=closed_trades,
            symbol_breakdown=symbol_breakdown,
            sector_breakdown=sector_breakdown,
            universe_windows=universe_windows[:40],
            scanner_events_summary={
                "signals_triggered": signals_triggered,
                "executed_trades": len(closed_trades),
                "skipped_slot_cap": signals_skipped_slot_cap,
                "avg_mfe_pct": round(avg_mfe, 2),
                "avg_mae_pct": round(avg_mae, 2),
                "rebalance_windows": len(universe_windows),
            },
        )
