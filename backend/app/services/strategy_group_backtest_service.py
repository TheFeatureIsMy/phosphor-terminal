"""Causal multi-mode equity curve comparison for StrategyGroup portfolios.

Evaluates every enabled member leg on a common daily timeline (strict t-1 signal -> t return)
using real cached/live MarketDataService OHLCV when available, and falling back transparently
to deterministic offline benchmark OHLCV (`data_source_mode="offline_benchmark"`) otherwise.
"""
from __future__ import annotations

import logging
import math
import uuid
from typing import Any, Optional

import numpy as np
import pandas as pd
from sqlalchemy.orm import Session

from app.domain.strategy import StrategyVersion
from app.domain.strategy_group import StrategyGroupRebalanceRun
from app.repositories.strategy_group_repository import StrategyGroupRepository
from app.schemas.strategy_group import (
    AllocationModeLiteral,
    EquityCompareRequest,
    EquityCompareResponse,
    EquityCurvePoint,
    LegBacktestMetrics,
    ModeBacktestMetrics,
)
from app.services.dsl_interpreter import compute_all_indicators, evaluate_group
from app.services.portfolio_router_service import (
    MacroRegimeRouter,
    SOFT_WEIGHT_MATRIX,
)
from app.services.strategy_group_service import MODE_LABELS, StrategyGroupService
from app.services.universe_backtest_service import generate_synthetic_universe_ohlcv

logger = logging.getLogger(__name__)


def _series_metrics(
    equity: np.ndarray,
    exposures: np.ndarray,
    turnover_sum: float,
    gross_turn_sum: float,
    periods_per_year: float = 252.0,
) -> dict[str, float]:
    n = len(equity)
    if n < 2 or equity[0] <= 0:
        return {
            "total_return_pct": 0.0,
            "cagr_pct": 0.0,
            "max_drawdown_pct": 0.0,
            "sharpe": 0.0,
            "avg_exposure_pct": 0.0,
            "turnover_x_per_year": 0.0,
            "netting_saved_pct": 0.0,
        }
    total_ret = float(equity[-1] / equity[0] - 1.0)
    years = max((n - 1) / periods_per_year, 1.0 / periods_per_year)
    cagr = float((equity[-1] / equity[0]) ** (1.0 / years) - 1.0) if equity[-1] > 0 else -1.0
    peaks = np.maximum.accumulate(equity)
    dd = equity / np.where(peaks > 0, peaks, 1.0) - 1.0
    mdd = float(dd.min())
    rets = np.diff(equity) / np.where(equity[:-1] > 0, equity[:-1], 1.0)
    std = float(np.std(rets, ddof=1)) if len(rets) > 1 else 0.0
    sharpe = float((np.mean(rets) / std) * math.sqrt(periods_per_year)) if std > 1e-12 else 0.0
    avg_exp = float(np.mean(exposures)) * 100.0
    ann_turn = float(turnover_sum / years)
    saved_pct = (
        max(0.0, (gross_turn_sum - turnover_sum) / gross_turn_sum) * 100.0
        if gross_turn_sum > 1e-9
        else 0.0
    )
    return {
        "total_return_pct": round(total_ret * 100.0, 2),
        "cagr_pct": round(cagr * 100.0, 2),
        "max_drawdown_pct": round(mdd * 100.0, 2),
        "sharpe": round(sharpe, 2),
        "avg_exposure_pct": round(avg_exp, 2),
        "turnover_x_per_year": round(ann_turn, 2),
        "netting_saved_pct": round(saved_pct, 2),
    }


def _resolve_role_soft_weight(role_key: str, raw_rw: dict[str, float]) -> float:
    if role_key in raw_rw:
        return float(raw_rw[role_key])
    if role_key == "core":
        return min(1.0, float(raw_rw.get("bull", 0.0)) + float(raw_rw.get("range", 0.0)))
    return float(raw_rw.get("range", 0.0))


def _signal_position_series(df: pd.DataFrame, dsl: dict[str, Any]) -> pd.Series:
    """Strictly causal 0/1 holding state generated from a member's DSL entry/exit rules."""
    if df.empty or len(df) < 30:
        return pd.Series(0.0, index=df.index)
    try:
        ind_df = compute_all_indicators(df.copy(), dsl)
        entry_raw = evaluate_group(ind_df, dsl.get("entry") or {})
        exit_raw = evaluate_group(ind_df, dsl.get("exit") or {})
        entry_sig = entry_raw.fillna(False).astype(bool).to_numpy()
        exit_sig = exit_raw.fillna(False).astype(bool).to_numpy()
    except Exception:
        # Fallback simple causal trend filter (SMA20 > SMA60) when custom rule unsupported
        c = df["close"].astype(float)
        ma20 = c.rolling(20, min_periods=20).mean()
        ma60 = c.rolling(60, min_periods=60).mean()
        return (ma20 > ma60).astype(float).fillna(0.0)

    pos = np.zeros(len(df), dtype=float)
    holding = False
    for i in range(len(df)):
        if holding:
            if exit_sig[i]:
                holding = False
        elif entry_sig[i]:
            holding = True
        pos[i] = 1.0 if holding else 0.0
    return pd.Series(pos, index=df.index)


class StrategyGroupBacktestService:
    def __init__(self, db: Session) -> None:
        self._db = db
        self._repo = StrategyGroupRepository(db)
        self._group_svc = StrategyGroupService(db)

    def _load_candles(
        self,
        symbols: list[str],
        *,
        bars: int,
        allow_offline_benchmark: bool,
        seed: int,
    ) -> tuple[dict[str, pd.DataFrame], str, list[str]]:
        warnings: list[str] = []
        unique_syms = list(dict.fromkeys([s for s in symbols if s]))
        if not unique_syms:
            unique_syms = ["510300.SH", "600036.SH", "600519.SH"]

        loaded: dict[str, pd.DataFrame] = {}
        try:
            from app.services.market_data import MarketDataService

            mds = MarketDataService()
            for sym in unique_syms:
                cached = mds.get_ohlcv_sync(sym, "1d", bars)
                if cached and len(cached) >= 60:
                    df = pd.DataFrame(cached)
                    ts_col = "timestamp" if "timestamp" in df.columns else df.columns[0]
                    if pd.api.types.is_numeric_dtype(df[ts_col]):
                        df.index = pd.to_datetime(df[ts_col], unit="ms", utc=True).normalize()
                    else:
                        df.index = pd.to_datetime(df[ts_col], utc=True).normalize()
                    df = df[~df.index.duplicated(keep="last")].sort_index()
                    loaded[sym] = df[["open", "high", "low", "close", "volume"]].astype(float)
        except Exception as exc:
            logger.debug("MarketDataService load skipped in equity compare: %s", exc)

        if len(loaded) >= 2:
            return loaded, "live_cached", warnings

        if not allow_offline_benchmark:
            return loaded, "unavailable", ["Insufficient cached/live OHLCV data for equity comparison"]

        synth = generate_synthetic_universe_ohlcv(unique_syms, bars=bars, timeframe="1d", seed=seed)
        normalized: dict[str, pd.DataFrame] = {}
        for sym, df in synth.items():
            d = df.copy()
            d.index = pd.to_datetime(d.index, utc=True).normalize()
            normalized[sym] = d
        warnings.append(
            "当前本地缺少完整日线缓存，已使用确定性离线基准数据 (offline_benchmark) 进行四模式因果回放；结论仅验证组合结构与轧差逻辑，不代表实盘历史收益。"
        )
        return normalized, "offline_benchmark", warnings

    def compare_equity_curves(
        self,
        group_id: uuid.UUID,
        req: EquityCompareRequest,
        *,
        tenant_id: Optional[int],
        created_by: str = "api",
    ) -> Optional[EquityCompareResponse]:
        group = self._repo.get_group(group_id, tenant_id=tenant_id)
        if not group:
            return None

        members = self._group_svc._serialize_group(group, include_members=True).members
        benchmark = self._group_svc._infer_benchmark(group, members) or "510300.SH"

        all_syms: list[str] = [benchmark]
        for m in members:
            for s in m.symbols:
                if s not in all_syms:
                    all_syms.append(s)
        # Bound symbol count for snappy interactive comparison
        all_syms = all_syms[:20]

        candles, source_mode, warnings = self._load_candles(
            all_syms,
            bars=req.bars,
            allow_offline_benchmark=req.allow_offline_benchmark,
            seed=req.seed,
        )
        if not candles:
            return EquityCompareResponse(
                group_id=group.id,
                data_source_mode=source_mode,
                benchmark_symbol=benchmark,
                bars=0,
                start_date="",
                end_date="",
                fee_per_side=req.fee_per_side,
                warnings=warnings,
            )

        # Common timeline across loaded symbols
        idx = sorted(set().union(*(df.index.tolist() for df in candles.values())))
        timeline = pd.DatetimeIndex(idx[-req.bars:])
        closes = pd.DataFrame({sym: df["close"].reindex(timeline).ffill() for sym, df in candles.items()})
        rets = closes.pct_change().fillna(0.0).clip(-0.3, 0.3)

        # Causal macro regime classified on lagged weekly benchmark closes
        bench_sym = benchmark if benchmark in closes.columns else next(iter(closes.columns))
        bench_close = closes[bench_sym].dropna()
        router_cfg = group.router_config or {}
        confirm_weeks = int(router_cfg.get("confirm_weeks", 2))
        weight_matrix = router_cfg.get("weight_matrix") or SOFT_WEIGHT_MATRIX
        bear_cap = float(router_cfg.get("bear_weight_cap", 0.5))

        weekly_bench = bench_close.resample("W-FRI").last().dropna()
        if len(weekly_bench) >= 35:
            reg_df = MacroRegimeRouter(confirm_weeks=confirm_weeks, weight_matrix=weight_matrix).classify_series(weekly_bench)
            daily_regime = reg_df["macro_regime"].reindex(timeline, method="ffill").fillna("RANGE")
        else:
            # Short timeline fallback: causal 20d/60d trend
            ma20 = closes[bench_sym].rolling(20, min_periods=10).mean()
            ma60 = closes[bench_sym].rolling(60, min_periods=20).mean()
            slope = ma60 / ma60.shift(5) - 1.0
            raw_reg = np.where(
                (closes[bench_sym] > ma60) & (ma20 >= ma60 * 0.99) & (slope > 0),
                "BULL",
                np.where((closes[bench_sym] < ma60) & (ma20 <= ma60) & (slope < -0.005), "BEAR", "RANGE"),
            )
            daily_regime = pd.Series(raw_reg, index=timeline)

        # Strictly lag regime by 1 bar so decisions at t only use info from t-1
        lagged_regime = daily_regime.shift(1).fillna("RANGE")
        regime_counts = {str(k): int(v) for k, v in lagged_regime.value_counts().items()}

        # Build per-leg causal target-weight matrices (indexed by timeline x loaded symbols)
        sym_cols = [s for s in closes.columns if s != bench_sym] or list(closes.columns)
        leg_targets: dict[str, pd.DataFrame] = {}
        leg_meta: dict[str, Any] = {}
        role_counts: dict[str, int] = {}
        for m in members:
            role_counts[m.role_key] = role_counts.get(m.role_key, 0) + 1

        leg_metrics: list[LegBacktestMetrics] = []
        for m in members:
            lk = m.role_key if (m.role_key != "custom" and role_counts.get(m.role_key, 0) == 1) else str(m.strategy_id)
            ver = self._db.get(StrategyVersion, m.strategy_version_id) if m.strategy_version_id else None
            dsl = ver.rule_dsl if (ver and isinstance(ver.rule_dsl, dict)) else {}
            leg_syms = [s for s in m.symbols if s in candles] or sym_cols[:4]
            per_sym_w = min(float(m.max_weight_cap), 1.0 / max(1, len(leg_syms)))

            mat = pd.DataFrame(0.0, index=timeline, columns=sym_cols)
            for sym in leg_syms:
                if sym not in mat.columns:
                    continue
                pos = _signal_position_series(candles[sym].reindex(timeline).ffill().bfill(), dsl)
                # Shift 1 bar: enter on t using t-1 close signal (strictly causal)
                mat[sym] = pos.shift(1).fillna(0.0) * per_sym_w

            # Standalone leg equity curve
            leg_arr = mat.to_numpy()
            ret_arr = rets[sym_cols].to_numpy()
            n = len(timeline)
            eq = np.ones(n, dtype=float)
            exp = leg_arr.sum(axis=1)
            prev_w = np.zeros(len(sym_cols), dtype=float)
            turn = 0.0
            for t in range(1, n):
                delta_t = float(np.abs(leg_arr[t] - prev_w).sum())
                turn += delta_t
                bar_ret = float((leg_arr[t] * ret_arr[t]).sum()) - delta_t * req.fee_per_side
                eq[t] = eq[t - 1] * max(0.0, 1.0 + bar_ret)
                prev_w = leg_arr[t]
            lm = _series_metrics(eq, exp, turn, turn)
            leg_metrics.append(
                LegBacktestMetrics(
                    leg_key=lk,
                    strategy_id=str(m.strategy_id),
                    strategy_name=m.strategy_name,
                    role_key=m.role_key,
                    enabled=m.enabled,
                    total_return_pct=lm["total_return_pct"],
                    cagr_pct=lm["cagr_pct"],
                    max_drawdown_pct=lm["max_drawdown_pct"],
                    sharpe=lm["sharpe"],
                    avg_exposure_pct=lm["avg_exposure_pct"],
                )
            )
            if m.enabled:
                leg_targets[lk] = mat
                leg_meta[lk] = m

        enabled_keys = list(leg_targets.keys())
        n = len(timeline)
        ret_arr = rets[sym_cols].to_numpy()
        max_sym_w = float(group.max_symbol_weight)
        max_gross = float(group.max_gross_exposure)

        mode_curves: dict[AllocationModeLiteral, np.ndarray] = {}
        mode_metrics: list[ModeBacktestMetrics] = []
        modes: list[AllocationModeLiteral] = ["shared_slot", "equal_weight", "soft_router", "custom_weight"]

        for mode in modes:
            eq = np.ones(n, dtype=float)
            exp = np.zeros(n, dtype=float)
            prev_net = np.zeros(len(sym_cols), dtype=float)
            prev_legs = {lk: np.zeros(len(sym_cols), dtype=float) for lk in enabled_keys}
            net_turn = 0.0
            gross_turn = 0.0

            for t in range(1, n):
                reg = str(lagged_regime.iloc[t])
                raw_rw = weight_matrix.get(reg) or SOFT_WEIGHT_MATRIX["RANGE"]
                net_w = np.zeros(len(sym_cols), dtype=float)
                bar_gross_turn = 0.0

                for lk in enabled_keys:
                    mem = leg_meta[lk]
                    if mode == "equal_weight":
                        lw = 1.0 / max(1, len(enabled_keys))
                    elif mode == "soft_router":
                        lw = _resolve_role_soft_weight(mem.role_key, raw_rw)
                    elif mode == "custom_weight":
                        lw = float(mem.base_weight)
                    else:  # shared_slot
                        lw = bear_cap if mem.role_key == "bear" else 1.0
                    contrib = leg_targets[lk].iloc[t].to_numpy() * lw
                    bar_gross_turn += float(np.abs(contrib - prev_legs[lk]).sum())
                    prev_legs[lk] = contrib
                    net_w += contrib

                net_w = np.clip(net_w, 0.0, max_sym_w)
                tot_w = float(net_w.sum())
                if max_gross > 0 and tot_w > max_gross:
                    net_w *= max_gross / tot_w
                    tot_w = max_gross

                bar_net_turn = float(np.abs(net_w - prev_net).sum())
                net_turn += bar_net_turn
                gross_turn += bar_gross_turn
                exp[t] = tot_w
                bar_ret = float((net_w * ret_arr[t]).sum()) - bar_net_turn * req.fee_per_side
                eq[t] = eq[t - 1] * max(0.0, 1.0 + bar_ret)
                prev_net = net_w

            mode_curves[mode] = eq
            mm = _series_metrics(eq, exp, net_turn, gross_turn)
            mode_metrics.append(
                ModeBacktestMetrics(
                    allocation_mode=mode,
                    label=MODE_LABELS[mode],
                    **mm,
                )
            )

        # Normalize benchmark to 1.0
        b_vals = closes[bench_sym].to_numpy(dtype=float)
        b_base = b_vals[0] if b_vals[0] > 0 else 1.0
        bench_curve = b_vals / b_base

        # Downsample chart points gently if very long (> 400 bars) while preserving endpoints
        step = max(1, math.ceil(n / 360))
        pick = list(range(0, n, step))
        if pick[-1] != n - 1:
            pick.append(n - 1)
        series = [
            EquityCurvePoint(
                date=timeline[i].strftime("%Y-%m-%d"),
                shared_slot=round(float(mode_curves["shared_slot"][i]), 5),
                equal_weight=round(float(mode_curves["equal_weight"][i]), 5),
                soft_router=round(float(mode_curves["soft_router"][i]), 5),
                custom_weight=round(float(mode_curves["custom_weight"][i]), 5),
                benchmark=round(float(bench_curve[i]), 5),
                regime=str(lagged_regime.iloc[i]),
            )
            for i in pick
        ]

        run_id: Optional[uuid.UUID] = None
        if req.persist:
            run = StrategyGroupRebalanceRun(
                tenant_id=group.tenant_id,
                group_id=group.id,
                mode="compare",
                allocation_mode=group.allocation_mode,
                as_of=timeline[-1].strftime("%Y-%m-%d"),
                macro_regime=str(lagged_regime.iloc[-1]),
                regime_snapshot={"benchmark_symbol": bench_sym, "regime_counts": regime_counts},
                intents_snapshot=[],
                merged_orders=[m.model_dump() for m in mode_metrics],
                metrics_summary={
                    "kind": "equity_compare",
                    "data_source_mode": source_mode,
                    "bars": n,
                    "mode_count": len(mode_metrics),
                },
                status="completed",
                created_by=created_by,
            )
            self._repo.add_run(run)
            run_id = run.id

        return EquityCompareResponse(
            group_id=group.id,
            run_id=run_id,
            data_source_mode=source_mode,
            benchmark_symbol=bench_sym,
            bars=n,
            start_date=timeline[0].strftime("%Y-%m-%d"),
            end_date=timeline[-1].strftime("%Y-%m-%d"),
            fee_per_side=req.fee_per_side,
            regime_counts=regime_counts,
            latest_regime=str(lagged_regime.iloc[-1]),
            series=series,
            mode_metrics=mode_metrics,
            leg_metrics=leg_metrics,
            warnings=warnings,
        )
