"""Manipulation scoring engine — aggregates features into sub-scores."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any


@dataclass
class ManipulationResult:
    symbol: str
    timeframe: str
    manipulation_score: float = 0.0
    stop_hunt_score: float = 0.0
    pump_dump_score: float = 0.0
    liquidity_trap_score: float = 0.0
    holder_concentration_score: float = 0.0
    funding_squeeze_score: float = 0.0
    risk_level: str = "low"
    features: dict[str, float] = field(default_factory=dict)
    reasoning: str = ""
    data_quality: dict[str, bool] = field(default_factory=dict)

    def to_scores_dict(self) -> dict[str, float]:
        return {
            "manipulation_score": self.manipulation_score,
            "stop_hunt_score": self.stop_hunt_score,
            "pump_dump_score": self.pump_dump_score,
            "liquidity_trap_score": self.liquidity_trap_score,
            "holder_concentration_score": self.holder_concentration_score,
            "funding_squeeze_score": self.funding_squeeze_score,
        }


def _weighted_avg(values: list[tuple[float, float]]) -> float:
    total_weight = sum(w for _, w in values)
    if total_weight == 0:
        return 0.0
    return sum(v * w for v, w in values) / total_weight


def _risk_level(score: float) -> str:
    if score >= 80:
        return "extreme"
    if score >= 60:
        return "high"
    if score >= 40:
        return "medium"
    return "low"


def compute_manipulation_scores(
    features: dict[str, float],
    symbol: str = "",
    timeframe: str = "1h",
    cross_market_features: dict[str, float] | None = None,
    orderbook_features: dict[str, float] | None = None,
    onchain_features: dict[str, float] | None = None,
    social_features: dict[str, float] | None = None,
) -> ManipulationResult:
    stop_hunt = _weighted_avg([
        (features.get("wick_ratio_up", 0), 0.3),
        (features.get("wick_ratio_down", 0), 0.3),
        (features.get("volume_zscore", 0), 0.2),
        (features.get("pinbar_score", 0), 0.2),
    ])

    pump_dump = _weighted_avg([
        (features.get("pump_then_dump", 0), 0.5),
        (features.get("volume_price_divergence", 0), 0.3),
        (features.get("volume_zscore", 0), 0.2),
    ])

    liquidity_trap = _weighted_avg([
        (features.get("price_range_spike", 0), 0.4),
        (features.get("volume_zscore", 0), 0.3),
        (features.get("dump_then_recover", 0), 0.3),
    ])

    cm = cross_market_features or {}
    ob = orderbook_features or {}
    oc = onchain_features or {}
    sc = social_features or {}

    funding_squeeze = cm.get("cross_market_squeeze_score", 0.0)
    holder_conc = _weighted_avg([
        (oc.get("holder_concentration_score", 0.0), 0.50),
        (oc.get("holder_concentration_delta", 0.0), 0.20),
        (oc.get("exchange_inflow_zscore", 0.0), 0.20),
        (oc.get("whale_activity_score", 0.0), 0.10),
    ]) if oc else 0.0

    components: list[tuple[float, float]] = [
        (stop_hunt, 0.30 if not cm else 0.22),
        (pump_dump, 0.30 if not cm else 0.22),
        (liquidity_trap, 0.25 if not cm else 0.18),
    ]
    if cm:
        components.append((funding_squeeze, 0.25))
    if oc:
        components.append((holder_conc, 0.15))
    if ob and ob.get("spoof_score", 0) > 0:
        components.append((ob.get("spoof_score", 0), 0.10))

    overall = _weighted_avg(components)
    risk = _risk_level(overall)

    reasons = []
    if stop_hunt > 60:
        reasons.append(f"stop_hunt elevated ({stop_hunt:.0f})")
    if pump_dump > 60:
        reasons.append(f"pump_dump pattern detected ({pump_dump:.0f})")
    if liquidity_trap > 60:
        reasons.append(f"liquidity trap signals ({liquidity_trap:.0f})")
    if funding_squeeze > 50:
        reasons.append(f"cross-market squeeze detected ({funding_squeeze:.0f})")
    if holder_conc > 50:
        reasons.append(f"on-chain holder concentration elevated ({holder_conc:.0f})")
    if ob.get("spoof_score", 0) > 50:
        reasons.append(f"orderbook spoofing elevated ({ob['spoof_score']:.0f})")
    if not reasons:
        reasons.append("no significant manipulation signals")

    return ManipulationResult(
        symbol=symbol,
        timeframe=timeframe,
        manipulation_score=round(overall, 1),
        stop_hunt_score=round(stop_hunt, 1),
        pump_dump_score=round(pump_dump, 1),
        liquidity_trap_score=round(liquidity_trap, 1),
        holder_concentration_score=round(holder_conc, 1),
        funding_squeeze_score=round(funding_squeeze, 1),
        risk_level=risk,
        features=features,
        reasoning="; ".join(reasons),
        data_quality={
            "layer_a": True,
            "layer_b": bool(ob),
            "layer_c": bool(oc),
            "layer_d": bool(sc),
            "layer_e": bool(cm),
        },
    )
