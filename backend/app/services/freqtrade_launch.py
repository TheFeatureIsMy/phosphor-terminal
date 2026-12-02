"""Shared Freqtrade launch details for backtest and dry-run.

The timeframe on the rule package is the timeframe both commands select.
"""
from __future__ import annotations

from typing import Any


def rule_timeframe(dsl: dict[str, Any] | None) -> str:
    """Return the package timeframe, or 5m when the package does not name one."""
    if isinstance(dsl, dict):
        raw = str(dsl.get("timeframe") or "").strip()
        if raw:
            return raw
        strategy = dsl.get("strategy")
        if isinstance(strategy, dict):
            raw_v3 = str(strategy.get("timeframe") or "").strip()
            if raw_v3:
                return raw_v3
    return "5m"


def timeframe_overlay(timeframe: str) -> dict[str, str]:
    """Config fragment Freqtrade merges over the strategy class default."""
    return {"timeframe": timeframe}


def build_protections(dsl: dict[str, Any] | None) -> list[dict[str, Any]]:
    """Translate DSL cooldown_filter / risk.cooldown into Freqtrade protections."""
    if not isinstance(dsl, dict):
        return []
    candles = 0
    risk = dsl.get("risk")
    if isinstance(risk, dict) and risk.get("cooldown"):
        candles = max(candles, int(risk["cooldown"]))
    for flt in dsl.get("filters") or []:
        if isinstance(flt, dict) and flt.get("type") == "cooldown_filter":
            candles = max(candles, int(flt.get("candles") or 0))
    if candles <= 0:
        return []
    return [
        {
            "method": "CooldownPeriod",
            "stop_duration_candles": candles,
        }
    ]
