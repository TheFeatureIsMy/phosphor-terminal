"""StrategyRuleDSL Interpreter — pure Python, no eval/exec, no Freqtrade dependency.

Evaluates validated RulePackage against pandas DataFrames.
All unknown indicators/operators fail closed (return False/NaN).
"""
from __future__ import annotations

import logging
import math
from typing import Any

import numpy as np
import pandas as pd

logger = logging.getLogger(__name__)

SUPPORTED_SCHEMA_VERSIONS = {"2.5", "3.0"}

# ── Indicator computation ───────────────────────────────────────────

def compute_indicator(df: pd.DataFrame, name: str, params: dict[str, Any]) -> pd.Series:
    try:
        return _INDICATOR_MAP[name](df, params)
    except KeyError:
        logger.warning("unknown indicator '%s', returning NaN", name)
        return pd.Series(np.nan, index=df.index)
    except Exception:
        logger.exception("error computing indicator '%s'", name)
        return pd.Series(np.nan, index=df.index)


def _rsi(df: pd.DataFrame, params: dict) -> pd.Series:
    period = int(params.get("period", 14))
    delta = df["close"].diff()
    gain = delta.clip(lower=0)
    loss = -delta.clip(upper=0)
    avg_gain = gain.ewm(alpha=1 / period, min_periods=period, adjust=False).mean()
    avg_loss = loss.ewm(alpha=1 / period, min_periods=period, adjust=False).mean()
    rs = avg_gain / avg_loss.replace(0, np.nan)
    return 100 - (100 / (1 + rs))


def _ema(df: pd.DataFrame, params: dict) -> pd.Series:
    period = int(params.get("period", 20))
    return df["close"].ewm(span=period, min_periods=period, adjust=False).mean()


def _sma(df: pd.DataFrame, params: dict) -> pd.Series:
    period = int(params.get("period", 20))
    return df["close"].rolling(window=period, min_periods=period).mean()


def _macd(df: pd.DataFrame, params: dict) -> pd.Series:
    fast = int(params.get("fast", 12))
    slow = int(params.get("slow", 26))
    ema_fast = df["close"].ewm(span=fast, min_periods=fast, adjust=False).mean()
    ema_slow = df["close"].ewm(span=slow, min_periods=slow, adjust=False).mean()
    return ema_fast - ema_slow


def _macd_signal(df: pd.DataFrame, params: dict) -> pd.Series:
    signal_period = int(params.get("signal", 9))
    macd_line = _macd(df, params)
    return macd_line.ewm(span=signal_period, min_periods=signal_period, adjust=False).mean()


def _bb_upper(df: pd.DataFrame, params: dict) -> pd.Series:
    period = int(params.get("period", 20))
    std_dev = float(params.get("std", 2.0))
    sma = df["close"].rolling(window=period, min_periods=period).mean()
    std = df["close"].rolling(window=period, min_periods=period).std()
    return sma + std_dev * std


def _bb_lower(df: pd.DataFrame, params: dict) -> pd.Series:
    period = int(params.get("period", 20))
    std_dev = float(params.get("std", 2.0))
    sma = df["close"].rolling(window=period, min_periods=period).mean()
    std = df["close"].rolling(window=period, min_periods=period).std()
    return sma - std_dev * std


def _atr(df: pd.DataFrame, params: dict) -> pd.Series:
    period = int(params.get("period", 14))
    high = df["high"]
    low = df["low"]
    prev_close = df["close"].shift(1)
    tr = pd.concat([
        high - low,
        (high - prev_close).abs(),
        (low - prev_close).abs(),
    ], axis=1).max(axis=1)
    return tr.rolling(window=period, min_periods=period).mean()


def _volume(df: pd.DataFrame, params: dict) -> pd.Series:
    return df["volume"].astype(float)


def _volume_sma(df: pd.DataFrame, params: dict) -> pd.Series:
    period = int(params.get("period", 20))
    return df["volume"].astype(float).rolling(window=period, min_periods=period).mean()


def _price_col(col: str):
    def _fn(df: pd.DataFrame, params: dict) -> pd.Series:
        return df[col].astype(float)
    return _fn


_INDICATOR_MAP = {
    "rsi": _rsi,
    "ema": _ema,
    "sma": _sma,
    "macd": _macd,
    "macd_signal": _macd_signal,
    "bb_upper": _bb_upper,
    "bb_lower": _bb_lower,
    "atr": _atr,
    "volume": _volume,
    "volume_sma": _volume_sma,
    "close": _price_col("close"),
    "open": _price_col("open"),
    "high": _price_col("high"),
    "low": _price_col("low"),
}


# ── Operator evaluation (vectorized) ───────────────────────────────

def apply_operator(series: pd.Series, operator: str, value: Any = None,
                   min_value: Any = None, max_value: Any = None,
                   other_series: pd.Series | None = None) -> pd.Series:
    try:
        return _OPERATOR_MAP[operator](series, value, min_value, max_value, other_series)
    except KeyError:
        logger.warning("unknown operator '%s', returning False", operator)
        return pd.Series(False, index=series.index)
    except Exception:
        logger.exception("error applying operator '%s'", operator)
        return pd.Series(False, index=series.index)


def _op_gt(s, v, *_): return s > v
def _op_gte(s, v, *_): return s >= v
def _op_lt(s, v, *_): return s < v
def _op_lte(s, v, *_): return s <= v
def _op_eq(s, v, *_): return s == v
def _op_neq(s, v, *_): return s != v

def _op_between(s, _v, mn, mx, *_): return (s >= mn) & (s <= mx)
def _op_not_between(s, _v, mn, mx, *_): return (s < mn) | (s > mx)

def _op_crosses_above(s, _v, _mn, _mx, other):
    prev_s = s.shift(1)
    prev_o = other.shift(1)
    return (prev_s <= prev_o) & (s > other)

def _op_crosses_below(s, _v, _mn, _mx, other):
    prev_s = s.shift(1)
    prev_o = other.shift(1)
    return (prev_s >= prev_o) & (s < other)


_OPERATOR_MAP = {
    ">": _op_gt, ">=": _op_gte, "<": _op_lt, "<=": _op_lte,
    "==": _op_eq, "!=": _op_neq,
    "between": _op_between, "not_between": _op_not_between,
    "crosses_above": _op_crosses_above, "crosses_below": _op_crosses_below,
}


# ── Rule evaluation ────────────────────────────────────────────────

_ALT_DATA_RULE_TYPES = {
    "sentiment_filter",
    "news_heat_filter",
    "funding_filter",
    "onchain_filter",
    "circuit_breaker_filter",
    "structure_signal_filter",
    "ai_growth_filter",
}


def evaluate_rule(df: pd.DataFrame, rule: dict, indicator_cache: dict[str, pd.Series]) -> pd.Series:
    rule_type = rule.get("type", "")
    try:
        if rule_type == "indicator_threshold":
            return _eval_indicator_threshold(df, rule, indicator_cache)
        elif rule_type == "indicator_cross":
            return _eval_indicator_cross(df, rule, indicator_cache)
        elif rule_type in ("volume_filter", "volatility_filter"):
            return _eval_indicator_threshold(df, rule, indicator_cache)
        elif rule_type == "cooldown_filter":
            return pd.Series(True, index=df.index)
        elif rule_type == "manipulation_score_filter":
            return _eval_manipulation_score_filter(df, rule, indicator_cache)
        elif rule_type in _ALT_DATA_RULE_TYPES:
            return _eval_alt_data_filter(df, rule, indicator_cache)
        elif rule_type == "signal_confirmation":
            return _eval_signal_confirmation(df, rule, indicator_cache)
        elif rule_type == "portfolio_exposure_filter":
            return pd.Series(True, index=df.index)
        else:
            logger.warning("unsupported rule type '%s', returning False", rule_type)
            return pd.Series(False, index=df.index)
    except Exception:
        logger.exception("error evaluating rule type '%s'", rule_type)
        return pd.Series(False, index=df.index)


def _eval_manipulation_score_filter(
    df: pd.DataFrame,
    rule: dict,
    cache: dict[str, Any],
) -> pd.Series:
    """Evaluate manipulation_score_filter against DF columns or runtime context.

    Supports ``max_score`` (defensive cap), ``min_score`` (piggyback trigger),
    and ``allowed_stages`` (e.g. ``["accumulate", "markup"]``). Pure OHLCV callers
    without manipulation context keep pass-through behavior.
    """
    max_score = rule.get("max_score")
    min_score = rule.get("min_score")
    allowed_stages = rule.get("allowed_stages")
    policy = rule.get("missing_data_policy", "reject")

    def _score_mask(series: pd.Series) -> pd.Series:
        m = pd.Series(True, index=df.index)
        if max_score is not None:
            m = m & (series <= float(max_score))
        if min_score is not None:
            m = m & (series >= float(min_score))
        return m

    stage_ok = pd.Series(True, index=df.index)
    if allowed_stages:
        if "manipulation_stage" in df.columns:
            stage_ok = df["manipulation_stage"].astype(str).isin(allowed_stages)
        elif "__manipulation_stage__" in cache:
            cur_stage = cache["__manipulation_stage__"]
            if cur_stage is None:
                stage_ok = pd.Series(policy != "reject", index=df.index)
            else:
                stage_ok = pd.Series(str(cur_stage) in allowed_stages, index=df.index)

    if "manipulation_score" in df.columns:
        series = df["manipulation_score"].astype(float)
        if policy == "reject":
            return series.notna() & _score_mask(series) & stage_ok
        return (series.isna() | _score_mask(series)) & stage_ok

    if "__manipulation_score__" in cache:
        score = cache["__manipulation_score__"]
        if score is None:
            return pd.Series(policy != "reject", index=df.index)
        score_val = float(score)
        ok = True
        if max_score is not None:
            ok = ok and (score_val <= float(max_score))
        if min_score is not None:
            ok = ok and (score_val >= float(min_score))
        return pd.Series(ok, index=df.index) & stage_ok

    return pd.Series(True, index=df.index) & stage_ok


def _eval_alt_data_filter(
    df: pd.DataFrame,
    rule: dict,
    cache: dict[str, Any],
) -> pd.Series:
    """Evaluate alt-data and platform filter rules against DF columns or runtime context."""
    ind_name = str(rule.get("indicator") or "")
    op = str(rule.get("operator") or ">=")
    val = rule.get("value")
    min_val = rule.get("min_value")
    max_val = rule.get("max_value")
    policy = str(rule.get("missing_data_policy") or "degrade_to_paper_only")
    params = rule.get("params") or {}

    # Keyword gate for breaking news / X hotspots
    keywords = [str(k).strip().lower() for k in (params.get("keywords") or []) if str(k).strip()]
    if keywords and "__hotspot_titles__" in cache:
        titles = [str(t).lower() for t in (cache.get("__hotspot_titles__") or [])]
        if not any(kw in t for t in titles for kw in keywords):
            return pd.Series(False, index=df.index)

    if ind_name and ind_name in df.columns:
        series = df[ind_name].astype(float)
        mask = apply_operator(series, op, value=val, min_value=min_val, max_value=max_val).fillna(False).astype(bool)
        if policy == "reject":
            return series.notna() & mask
        return series.isna() | mask

    alt_ctx = cache.get("__alt_context__") if isinstance(cache.get("__alt_context__"), dict) else {}
    ctx_key = f"__{ind_name}__"
    has_key = ctx_key in cache or ind_name in alt_ctx
    if not has_key:
        # Pure OHLCV backtests without alt-data columns keep pass-through compatibility
        return pd.Series(True, index=df.index)

    raw_val = cache[ctx_key] if ctx_key in cache else alt_ctx[ind_name]
    if raw_val is None:
        return pd.Series(policy != "reject", index=df.index)

    scalar_series = pd.Series(float(raw_val), index=df.index)
    return apply_operator(scalar_series, op, value=val, min_value=min_val, max_value=max_val).fillna(False).astype(bool)


def _eval_signal_confirmation(
    df: pd.DataFrame,
    rule: dict,
    cache: dict[str, Any],
) -> pd.Series:
    """Evaluate signal_confirmation against Signal Center / AI runtime context."""
    alt_ctx = cache.get("__alt_context__") if isinstance(cache.get("__alt_context__"), dict) else {}
    has_conf = "__signal_confidence__" in cache or "signal_confidence" in alt_ctx
    if not has_conf:
        return pd.Series(True, index=df.index)
    conf = cache["__signal_confidence__"] if "__signal_confidence__" in cache else alt_ctx.get("signal_confidence")
    if conf is None or float(conf) < float(rule.get("min_confidence", 0.0)):
        return pd.Series(False, index=df.index)
    req_dir = rule.get("required_direction")
    if req_dir:
        actual_dir = cache.get("__signal_direction__") or alt_ctx.get("signal_direction")
        if actual_dir and str(actual_dir).lower() != str(req_dir).lower():
            return pd.Series(False, index=df.index)
    return pd.Series(True, index=df.index)


def _get_indicator(df: pd.DataFrame, name: str, params: dict,
                   cache: dict[str, pd.Series]) -> pd.Series:
    key = f"{name}_{hash(frozenset(params.items()))}"
    if key not in cache:
        cache[key] = compute_indicator(df, name, params)
    return cache[key]


def _eval_indicator_threshold(df: pd.DataFrame, rule: dict,
                              cache: dict[str, pd.Series]) -> pd.Series:
    ind_name = rule.get("indicator", "")
    params = rule.get("params", {})
    series = _get_indicator(df, ind_name, params, cache)

    op = rule.get("operator", "")
    result = apply_operator(
        series, op,
        value=rule.get("value"),
        min_value=rule.get("min_value"),
        max_value=rule.get("max_value"),
    )
    return result.fillna(False).astype(bool)


def _eval_indicator_cross(df: pd.DataFrame, rule: dict,
                          cache: dict[str, pd.Series]) -> pd.Series:
    ind_a = _get_indicator(df, rule.get("indicator", ""), rule.get("params", {}), cache)
    ind_b = _get_indicator(df, rule.get("cross_indicator", ""), rule.get("cross_params", {}), cache)
    direction = rule.get("direction", "crosses_above")
    result = apply_operator(ind_a, direction, other_series=ind_b)
    return result.fillna(False).astype(bool)


# ── Group / Filter evaluation ──────────────────────────────────────

def evaluate_group(df: pd.DataFrame, group: dict,
                   indicator_cache: dict[str, pd.Series]) -> pd.Series:
    logic = group.get("logic", "AND")
    rules = group.get("rules", [])
    if not rules:
        return pd.Series(False, index=df.index)

    results = [evaluate_rule(df, r, indicator_cache) for r in rules]

    if logic == "AND":
        combined = results[0]
        for r in results[1:]:
            combined = combined & r
        return combined
    else:
        combined = results[0]
        for r in results[1:]:
            combined = combined | r
        return combined


def evaluate_filters(df: pd.DataFrame, filters: list[dict],
                     indicator_cache: dict[str, pd.Series]) -> pd.Series:
    if not filters:
        return pd.Series(True, index=df.index)
    results = [evaluate_rule(df, f, indicator_cache) for f in filters]
    combined = results[0]
    for r in results[1:]:
        combined = combined & r
    return combined


# ── Top-level evaluate ──────────────────────────────────────────────

def compute_all_indicators(df: pd.DataFrame, rules_dict: dict) -> dict[str, pd.Series]:
    cache: dict[str, pd.Series] = {}
    all_rules = []
    entry = rules_dict.get("entry") or rules_dict.get("entry_logic") or {}
    exit_ = rules_dict.get("exit") or rules_dict.get("exit_logic") or {}
    all_rules.extend(entry.get("rules", []))
    all_rules.extend(exit_.get("rules", []))
    all_rules.extend(rules_dict.get("filters", []))

    for rule in all_rules:
        ind = rule.get("indicator")
        params = rule.get("params", {})
        if ind:
            _get_indicator(df, ind, params, cache)
        cross_ind = rule.get("cross_indicator")
        cross_params = rule.get("cross_params", {})
        if cross_ind:
            _get_indicator(df, cross_ind, cross_params, cache)

    return cache
