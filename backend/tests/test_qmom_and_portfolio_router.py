"""Tests for integrated A-share strategies, Q-Mom ranking, buffer/sector caps, and Meta-Router."""
from __future__ import annotations

import numpy as np
import pandas as pd

from app.services.dsl_validator import DSLValidator
from app.services.portfolio_router_service import (
    EQUAL_WEIGHT_MAP,
    MacroRegimeRouter,
    PortfolioMerger,
    SOFT_WEIGHT_MATRIX,
    StrategyIntent,
)
from app.services.strategy_presets import A_SHARE_STRATEGY_PRESETS, QMOM_CSI300_DSL
from app.services.universe_backtest_service import (
    UniverseBacktestService,
    generate_synthetic_universe_ohlcv,
)


def test_all_three_a_share_presets_pass_dsl_validator():
    validator = DSLValidator()
    assert len(A_SHARE_STRATEGY_PRESETS) == 3
    keys = {p["key"] for p in A_SHARE_STRATEGY_PRESETS}
    assert keys == {"qmom_csi300", "pool_rebound_ref", "regime_router_3leg"}
    for preset in A_SHARE_STRATEGY_PRESETS:
        report = validator.validate(preset["dsl"])
        assert report.valid, f"{preset['key']} invalid: {report.errors}"
        assert report.error_count == 0


def test_universe_backtest_qmom_with_buffer_and_sector_cap():
    symbols = [
        "600036.SH", "000001.SZ", "601318.SH",  # finance
        "600519.SH", "000858.SZ", "000333.SZ",  # consumer
        "300750.SZ", "002594.SZ",               # nev
    ]
    candles = generate_synthetic_universe_ohlcv(symbols, bars=180, timeframe="1d", seed=7)
    dsl = {
        **QMOM_CSI300_DSL,
        "symbols": symbols,
        "universe": {
            "mode": "dynamic_screener",
            "market_id": "a_share",
            "exchange": "sse",
            "rank_by": "low_vol_quality_momentum",
            "rank_direction": "desc",
            "top_k": 4,
            "hold_rank_buffer": 6,
            "max_per_sector": 2,
            "rebalance_interval": "1M",
            "max_open_trades": 4,
        },
    }
    svc = UniverseBacktestService()
    outcome = svc.run(
        dsl=dsl,
        mode="dynamic_screener",
        candles_by_symbol=candles,
        initial_capital=100_000.0,
        stake_amount=20_000.0,
        max_open_trades=4,
        fee=0.0015,
        slippage_bps=0.0,
        data_source_mode="offline_benchmark",
    )
    assert outcome.success is True
    assert len(outcome.universe_windows) >= 3
    for win in outcome.universe_windows:
        assert len(win["selected_symbols"]) <= 4


def test_macro_regime_router_hysteresis_and_snapshots():
    idx = pd.date_range("2024-01-05", periods=90, freq="W-FRI")
    # Uptrend -> flat -> downtrend
    prices = np.concatenate([
        np.linspace(3.0, 5.0, 45),
        np.full(15, 5.0),
        np.linspace(4.9, 3.1, 30),
    ])
    s = pd.Series(prices, index=idx)
    router = MacroRegimeRouter(confirm_weeks=2)
    df = router.classify_series(s)
    assert "BULL" in set(df["macro_regime"])
    assert "BEAR" in set(df["macro_regime"])
    snap = router.latest_snapshot(s)
    assert snap.macro_regime == "BEAR"
    assert snap.weights == SOFT_WEIGHT_MATRIX["BEAR"]
    assert abs(sum(snap.weights.values()) + snap.cash_reserve - 1.0) < 1e-6


def test_portfolio_merger_modes_and_netting():
    intents = [
        StrategyIntent(strategy_id="bull", symbol="600036.SH", as_of="2026-12-23", target_weight=0.8),
        StrategyIntent(strategy_id="range", symbol="600036.SH", as_of="2026-12-23", target_weight=0.4),
        StrategyIntent(strategy_id="bear", symbol="300750.SZ", as_of="2026-12-23", target_weight=1.0),
    ]
    merger = PortfolioMerger()

    # Equal-weight (1/3 each)
    eq_orders = {o.symbol: o for o in merger.merge(intents, mode="equal_weight", slot_scale=0.25, max_symbol_weight=0.5)}
    expected_600036 = (0.8 * EQUAL_WEIGHT_MAP["bull"] + 0.4 * EQUAL_WEIGHT_MAP["range"]) * 0.25
    assert abs(eq_orders["600036.SH"].net_target_weight - expected_600036) < 1e-5
    assert eq_orders["600036.SH"].action == "BUY"

    # Soft router BEAR blocks bull leg completely
    rt_orders = {
        o.symbol: o
        for o in merger.merge(
            intents, mode="soft_router", regime_weights=SOFT_WEIGHT_MATRIX["BEAR"], slot_scale=0.25
        )
    }
    assert rt_orders["600036.SH"].contributors.get("bull", 0.0) == 0.0
    assert rt_orders["300750.SZ"].net_target_weight > 0

    # Shared-slot with Bear dropped (B++ winning architecture)
    sh_orders = {
        o.symbol: o
        for o in merger.merge(
            intents, mode="shared_slot", include_strategies={"bull", "range"}, slot_scale=0.25, max_symbol_weight=0.25
        )
    }
    assert sh_orders["600036.SH"].net_target_weight == 0.25
    assert "300750.SZ" not in sh_orders


def test_universe_backtest_request_accepts_qmom_rank_by():
    from app.routers.scanner import UniverseBacktestRequest

    req = UniverseBacktestRequest(
        mode="dynamic_screener",
        market_id="a_share",
        rank_by="low_vol_quality_momentum",
        top_k=8,
        rebalance_interval="1d",
        max_open_trades=5,
        initial_capital=100_000.0,
        allow_offline_benchmark=True,
    )
    assert req.rank_by == "low_vol_quality_momentum"
