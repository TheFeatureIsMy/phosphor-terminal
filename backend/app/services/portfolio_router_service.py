"""Meta-Router & Portfolio Merger foundation for multi-leg regime strategies.

Provides stateless, strictly causal interfaces (`StrategyIntent`, `RegimeSnapshot`,
`MacroRegimeRouter`, `PortfolioMerger`) that compose independent sub-strategies
(`bull`, `range`, `bear`) without cross-strategy self-crossing fees.

NOTE: AlphaLoop's core StrategyV2/StrategyVersion schema currently models single
DSL strategies bound to a CapitalPool. This module defines the clean service
contract for future StrategyGroup / Meta-Router orchestration without requiring
breaking database migrations.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Literal, Optional

import numpy as np
import pandas as pd

RegimeLabel = Literal["BULL", "RANGE", "BEAR"]
AllocationMode = Literal["equal_weight", "soft_router", "shared_slot", "custom_weight"]

# Default non-overfit soft weight matrix (sum = max invested gross exposure)
SOFT_WEIGHT_MATRIX: dict[RegimeLabel, dict[str, float]] = {
    "BULL": {"bull": 0.65, "range": 0.30, "bear": 0.05},
    "RANGE": {"bull": 0.25, "range": 0.45, "bear": 0.15},
    "BEAR": {"bull": 0.00, "range": 0.15, "bear": 0.30},
}

EQUAL_WEIGHT_MAP: dict[str, float] = {
    "bull": 1.0 / 3.0,
    "range": 1.0 / 3.0,
    "bear": 1.0 / 3.0,
}


@dataclass(frozen=True)
class StrategyIntent:
    """Target-weight intent emitted by an independent sub-strategy."""

    strategy_id: str          # "bull" | "range" | "bear"
    symbol: str
    as_of: str
    target_weight: float      # 0.0 ~ 1.0 of this sub-strategy's per-symbol budget
    action: str = "HOLD"      # "HOLD" | "BUY" | "ADD" | "TRIM" | "EXIT" | "FLAT"
    reason: str = ""
    stop_px: Optional[float] = None
    take_profit_px: Optional[float] = None


@dataclass(frozen=True)
class RegimeSnapshot:
    """Causal macro regime snapshot produced by MacroRegimeRouter."""

    as_of: str
    macro_regime: RegimeLabel
    weights: dict[str, float]
    cash_reserve: float
    close: float
    ma30: float
    ma30_slope_4w: float
    hv26_pct: float


@dataclass(frozen=True)
class MergedOrder:
    """Netted portfolio target and delta emitted by PortfolioMerger."""

    symbol: str
    net_target_weight: float
    current_weight: float
    delta_weight: float
    action: Literal["BUY", "SELL", "HOLD"]
    gross_intent_weight: float
    netting_saved_weight: float
    contributors: dict[str, float]


class MacroRegimeRouter:
    """Minimal orthogonal macro regime classifier with confirmation hysteresis.

    Uses closed benchmark weekly bars (e.g. 510300.SH):
      - BULL: close > MA30, MA12 >= 0.99 * MA30, MA30 4-week slope > 0
      - BEAR: close < MA30, MA12 <= MA30, MA30 4-week slope < -0.005
      - RANGE: otherwise
    Requires `confirm_weeks` consecutive bars in a new state before switching.
    """

    def __init__(
        self,
        *,
        confirm_weeks: int = 2,
        weight_matrix: dict[RegimeLabel, dict[str, float]] | None = None,
    ) -> None:
        self._confirm = max(1, int(confirm_weeks))
        self._matrix = weight_matrix or SOFT_WEIGHT_MATRIX

    def classify_series(self, weekly_close: pd.Series) -> pd.DataFrame:
        c = weekly_close.astype(float)
        ma12 = c.rolling(12, min_periods=12).mean()
        ma30 = c.rolling(30, min_periods=30).mean()
        slope4 = ma30 / ma30.shift(4) - 1.0
        ret = c.pct_change()
        hv26 = ret.rolling(26, min_periods=20).std() * np.sqrt(52.0)
        hv26_pct = hv26.rolling(52, min_periods=26).rank(pct=True)

        raw = np.where(
            (c > ma30) & (ma12 >= ma30 * 0.99) & (slope4 > 0.0),
            "BULL",
            np.where(
                (c < ma30) & (ma12 <= ma30) & (slope4 < -0.005),
                "BEAR",
                "RANGE",
            ),
        )

        confirmed: list[RegimeLabel] = []
        cur: RegimeLabel = "RANGE"
        streak_lbl: Optional[str] = None
        streak_len = 0
        for lbl in raw:
            if lbl == cur:
                streak_lbl = lbl
                streak_len = 1
            elif lbl == streak_lbl:
                streak_len += 1
                if streak_len >= self._confirm:
                    cur = lbl  # type: ignore[assignment]
            else:
                streak_lbl = lbl
                streak_len = 1
            confirmed.append(cur)

        return pd.DataFrame(
            {
                "close": c,
                "ma12": ma12,
                "ma30": ma30,
                "ma30_slope_4w": slope4,
                "hv26_pct": hv26_pct,
                "regime_raw": raw,
                "macro_regime": confirmed,
            },
            index=c.index,
        )

    def latest_snapshot(self, weekly_close: pd.Series) -> RegimeSnapshot:
        df = self.classify_series(weekly_close)
        if df.empty:
            raise ValueError("weekly_close must not be empty")
        last = df.iloc[-1]
        reg: RegimeLabel = last["macro_regime"]
        weights = dict(self._matrix[reg])
        as_of = str(df.index[-1].date()) if hasattr(df.index[-1], "date") else str(df.index[-1])
        return RegimeSnapshot(
            as_of=as_of,
            macro_regime=reg,
            weights=weights,
            cash_reserve=round(max(0.0, 1.0 - sum(weights.values())), 4),
            close=round(float(last["close"]), 4) if pd.notna(last["close"]) else 0.0,
            ma30=round(float(last["ma30"]), 4) if pd.notna(last["ma30"]) else 0.0,
            ma30_slope_4w=round(float(last["ma30_slope_4w"]), 5) if pd.notna(last["ma30_slope_4w"]) else 0.0,
            hv26_pct=round(float(last["hv26_pct"]), 4) if pd.notna(last["hv26_pct"]) else 0.0,
        )


class PortfolioMerger:
    """Combines intents from independent sub-strategies into netted orders."""

    def merge(
        self,
        intents: list[StrategyIntent],
        *,
        mode: AllocationMode = "shared_slot",
        regime_weights: dict[str, float] | None = None,
        custom_weights: dict[str, float] | None = None,
        current_weights: dict[str, float] | None = None,
        slot_scale: float = 1.0,
        max_symbol_weight: float = 0.25,
        max_gross_exposure: float = 1.0,
        bear_weight_cap: float = 0.5,
        min_delta: float = 0.005,
        include_strategies: set[str] | None = None,
    ) -> list[MergedOrder]:
        cur_map = current_weights or {}
        if mode == "equal_weight":
            if include_strategies:
                n = max(1, len(include_strategies))
                w_map = {k: 1.0 / n for k in include_strategies}
            else:
                w_map = dict(EQUAL_WEIGHT_MAP)
        elif mode == "soft_router":
            w_map = dict(regime_weights or SOFT_WEIGHT_MATRIX["RANGE"])
        elif mode == "custom_weight":
            w_map = dict(custom_weights or {})
        else:  # shared_slot: mutually-exclusive legs share full symbol slot (avoid 1/3 cash lockup)
            w_map = {"bull": 1.0, "range": 1.0, "bear": bear_weight_cap}

        by_sym: dict[str, dict[str, float]] = {}
        for it in intents:
            if include_strategies is not None and it.strategy_id not in include_strategies:
                continue
            if mode == "shared_slot" and it.strategy_id not in w_map:
                leg_w = 1.0
            else:
                leg_w = w_map.get(it.strategy_id, 0.0)
            contrib = float(it.target_weight) * leg_w * slot_scale
            by_sym.setdefault(it.symbol, {})[it.strategy_id] = contrib

        all_syms = sorted(set(by_sym.keys()) | set(cur_map.keys()))
        raw_targets: dict[str, float] = {}
        raw_nets: dict[str, float] = {}
        gross_map: dict[str, float] = {}
        contribs_map: dict[str, dict[str, float]] = {}
        for sym in all_syms:
            contribs = by_sym.get(sym, {})
            gross = sum(abs(v) for v in contribs.values())
            raw_net = sum(contribs.values())
            raw_targets[sym] = max(0.0, min(max_symbol_weight, raw_net))
            raw_nets[sym] = raw_net
            gross_map[sym] = gross
            contribs_map[sym] = contribs

        # Portfolio-level gross exposure scaling (preserves relative weights)
        total_target = sum(raw_targets.values())
        gross_scale = 1.0
        if max_gross_exposure > 0 and total_target > max_gross_exposure:
            gross_scale = max_gross_exposure / total_target

        orders: list[MergedOrder] = []
        for sym in all_syms:
            contribs = {k: v * gross_scale for k, v in contribs_map[sym].items()}
            gross = gross_map[sym]
            raw_net = raw_nets[sym]
            net_tgt = raw_targets[sym] * gross_scale
            cur_w = float(cur_map.get(sym, 0.0))
            delta = net_tgt - cur_w
            saved = max(0.0, gross - abs(raw_net))
            if abs(delta) < min_delta:
                action: Literal["BUY", "SELL", "HOLD"] = "HOLD"
            else:
                action = "BUY" if delta > 0 else "SELL"
            orders.append(
                MergedOrder(
                    symbol=sym,
                    net_target_weight=round(net_tgt, 6),
                    current_weight=round(cur_w, 6),
                    delta_weight=round(delta, 6),
                    action=action,
                    gross_intent_weight=round(gross, 6),
                    netting_saved_weight=round(saved, 6),
                    contributors={k: round(v, 6) for k, v in contribs.items()},
                )
            )
        return orders
