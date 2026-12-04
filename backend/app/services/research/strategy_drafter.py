"""Generate StrategyDraft from a SignalCandidate via LLM.

Calls LLM to convert signal description into StrategyRuleDSL JSON,
then validates via DSLValidator. Never generates Python.
"""
from __future__ import annotations

from dataclasses import asdict
import hashlib
import json
import re
import uuid
from datetime import datetime, timezone
from typing import Any

from app.domain.dsl import ALLOWED_TIMEFRAMES, DSLIndicator, INDICATORS_REQUIRING_PERIOD
from app.schemas.research_v2 import SignalCandidateData, StrategyDraftData
from app.services.dsl_validator import DSLValidator
from app.services.llm_service import LLMResponse, LLMService
from app.services.research.prompt_templates import (
    STRATEGY_DRAFT_SYSTEM_PROMPT,
    STRATEGY_DRAFT_USER_PROMPT,
)
from app.services.research.report_builder import _extract_json_text


PYTHON_KEYWORDS = {"import ", "from ", "exec(", "eval(", "def ", "class ", "__", "subprocess", "os.system"}
_VALID_INDICATORS = {e.value for e in DSLIndicator}
_PERIOD_INDICATORS = {e.value for e in INDICATORS_REQUIRING_PERIOD}
_SCALAR_OPS = {">", ">=", "<", "<=", "==", "!="}


def _parse_indicator_spec(raw_ind: Any, raw_params: Any = None) -> tuple[str, dict[str, Any]]:
    params = dict(raw_params) if isinstance(raw_params, dict) else {}
    s = str(raw_ind or "rsi").strip().lower()
    m = re.fullmatch(r"([a-z_]+?)(\d{1,3})", s)
    if m and m.group(1) in _VALID_INDICATORS:
        ind = m.group(1)
        params.setdefault("period", int(m.group(2)))
    elif s in ("price", "last", "spot"):
        ind = "close"
    elif s in ("bollinger", "bb", "boll"):
        ind = "bb_upper"
    elif s in _VALID_INDICATORS:
        ind = s
    else:
        ind = "rsi"

    if ind in _PERIOD_INDICATORS:
        p = params.get("period")
        if not isinstance(p, (int, float)) or p < 1:
            params["period"] = 14
        else:
            params["period"] = int(p)
    return ind, params


def _sanitize_rule(rule: Any, is_exit: bool) -> dict[str, Any]:
    if not isinstance(rule, dict):
        return {
            "type": "indicator_threshold",
            "indicator": "rsi",
            "params": {"period": 14},
            "operator": ">" if is_exit else "<",
            "value": 70 if is_exit else 30,
        }
    r = dict(rule)
    rtype = str(r.get("type") or r.get("rule_type") or "").strip().lower()
    if rtype in ("signal_confirmation", "manipulation_score_filter", "volume_filter", "volatility_filter", "cooldown_filter", "portfolio_exposure_filter"):
        if rtype == "manipulation_score_filter":
            r.setdefault("missing_data_policy", "degrade_to_paper_only")
        r["type"] = rtype
        return r

    ind, params = _parse_indicator_spec(
        r.get("indicator") or r.get("left_operand") or "rsi",
        r.get("params"),
    )
    op = str(r.get("operator") or "").strip().lower()
    dir_raw = str(r.get("direction") or "").strip().lower()
    cross_raw = r.get("cross_indicator") or r.get("cross_with") or r.get("right_operand") or r.get("target")
    if not cross_raw and isinstance(r.get("value"), str) and not r["value"].replace(".", "").replace("-", "").isdigit():
        cross_raw = r["value"]

    if rtype == "indicator_cross" or op in ("crosses_above", "crosses_below"):
        if cross_raw:
            cross_ind, cross_params = _parse_indicator_spec(cross_raw, r.get("cross_params"))
            direction = (
                "crosses_below"
                if "below" in dir_raw or "below" in op or op in ("<", "<=")
                else "crosses_above"
            )
            return {
                "type": "indicator_cross",
                "indicator": ind,
                "params": params,
                "cross_indicator": cross_ind,
                "cross_params": cross_params,
                "direction": direction,
            }
        # Downgrade numeric-only cross into valid threshold rule
        op = "<" if ("below" in dir_raw or "below" in op) else ">"

    scalar_op = op if op in _SCALAR_OPS else (">" if is_exit else "<")
    val = r.get("value", r.get("threshold"))
    if not isinstance(val, (int, float)):
        try:
            val = float(val) if val is not None else (70 if is_exit else 30)
        except (TypeError, ValueError):
            val = 70 if is_exit else 30
    return {
        "type": "indicator_threshold",
        "indicator": ind,
        "params": params,
        "operator": scalar_op,
        "value": val,
    }


def normalize_ai_dsl(
    raw_dsl: Any,
    target_symbol: str,
    fallback_timeframe: str = "1d",
) -> dict[str, Any]:
    """Repair common LLM field omissions/aliases on StrategyRuleDSL v2.5 payloads.

    Explicitly preserves broken root schemas (wrong schema_version or missing both
    entry & exit blocks) so structural validator rejection remains intact.
    """
    if not isinstance(raw_dsl, dict):
        return _build_fallback_dsl(target_symbol, "long")
    ver = str(raw_dsl.get("schema_version") or "2.5")
    has_entry = isinstance(raw_dsl.get("entry"), dict)
    has_exit = isinstance(raw_dsl.get("exit"), dict)
    if ver not in ("2.5", "2.0") or (not has_entry and not has_exit):
        return raw_dsl

    dsl = dict(raw_dsl)
    dsl["schema_version"] = "2.5"
    tf = str(dsl.get("timeframe") or fallback_timeframe).strip()
    dsl["timeframe"] = tf if tf in ALLOWED_TIMEFRAMES else fallback_timeframe

    syms = dsl.get("symbols")
    if not isinstance(syms, list) or not syms or syms == ["MACRO"] or syms == ["ALL-MARKET"] or syms == ["AUTO"]:
        dsl["symbols"] = [target_symbol]

    for block_key, is_exit in (("entry", False), ("exit", True)):
        blk = dsl.get(block_key)
        if not isinstance(blk, dict):
            blk = {"logic": "AND", "rules": [_sanitize_rule(None, is_exit)]}
        logic = str(blk.get("logic") or "AND").upper()
        if logic not in ("AND", "OR"):
            logic = "AND"
        rules = blk.get("rules")
        clean_rules = [_sanitize_rule(r, is_exit) for r in rules] if isinstance(rules, list) and rules else [_sanitize_rule(None, is_exit)]
        dsl[block_key] = {"logic": logic, "rules": clean_rules}

    if not isinstance(dsl.get("filters"), list):
        dsl["filters"] = []

    ps = dsl.get("position_sizing")
    if not isinstance(ps, dict):
        dsl["position_sizing"] = {"position_pct": 0.05}
    else:
        ps = dict(ps)
        pct = ps.get("position_pct", ps.get("positionPct", 0.05))
        try:
            pct_f = float(pct)
        except (TypeError, ValueError):
            pct_f = 0.05
        if pct_f > 1.0:
            pct_f = max(0.01, min(1.0, pct_f / 100.0))
        elif pct_f <= 0.0:
            pct_f = 0.05
        ps["position_pct"] = round(pct_f, 4)
        ps.pop("positionPct", None)
        dsl["position_sizing"] = ps

    rk = dsl.get("risk")
    if not isinstance(rk, dict):
        dsl["risk"] = {"stoploss": -0.05, "max_open_trades": 3, "trailing_stop": False}
    else:
        rk = dict(rk)
        sl = rk.get("stoploss", -0.05)
        try:
            sl_f = float(sl)
        except (TypeError, ValueError):
            sl_f = -0.05
        if sl_f > 0:
            sl_f = -abs(sl_f)
        sl_f = max(-0.99, min(-0.01, sl_f))
        rk["stoploss"] = sl_f
        mot = rk.get("max_open_trades", 3)
        try:
            mot_i = max(1, min(50, int(mot)))
        except (TypeError, ValueError):
            mot_i = 3
        rk["max_open_trades"] = mot_i
        rk["trailing_stop"] = bool(rk.get("trailing_stop", False))
        dsl["risk"] = rk

    return dsl


def _sha256(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()[:32]


def _contains_python(text: str) -> bool:
    lower = text.lower()
    return any(kw in lower for kw in PYTHON_KEYWORDS)


def _build_fallback_dsl(symbol: str, direction: str) -> dict[str, Any]:
    """Minimal valid DSL as fallback when LLM output is unparseable."""
    indicator = "rsi"
    if direction in ("long", "buy"):
        entry_op, entry_val = "<", 30
        exit_op, exit_val = ">", 70
    else:
        entry_op, entry_val = ">", 70
        exit_op, exit_val = "<", 30

    return {
        "schema_version": "2.5",
        "timeframe": "1d",
        "symbols": [symbol],
        "entry": {
            "logic": "AND",
            "rules": [{
                "type": "indicator_threshold",
                "indicator": indicator,
                "params": {"period": 14},
                "operator": entry_op,
                "value": entry_val,
            }],
        },
        "exit": {
            "logic": "AND",
            "rules": [{
                "type": "indicator_threshold",
                "indicator": indicator,
                "params": {"period": 14},
                "operator": exit_op,
                "value": exit_val,
            }],
        },
        "filters": [],
        "position_sizing": {"position_pct": 0.05},
        "risk": {
            "stoploss": -0.05,
            "max_open_trades": 3,
            "trailing_stop": False,
        },
    }


async def generate_strategy_draft(
    llm_service: LLMService,
    candidate: SignalCandidateData,
    report_id: uuid.UUID,
    name_hint: str | None = None,
    llm_provider: str | None = None,
) -> tuple[StrategyDraftData, LLMResponse | None, str, str]:
    """Generate a StrategyDraft from a SignalCandidate.

    Returns (draft, llm_response, input_hash, output_hash).
    """
    direction_str = candidate.direction.value if hasattr(candidate.direction, 'value') else str(candidate.direction)
    target_symbol = (
        "SPY"
        if str(candidate.symbol or "").strip().upper() in ("", "MACRO", "ALL-MARKET")
        else str(candidate.symbol).strip().upper()
    )

    user_prompt = STRATEGY_DRAFT_USER_PROMPT.format(
        symbol=target_symbol,
        direction=direction_str,
        entry_logic=candidate.entry_logic,
        exit_logic=candidate.exit_logic,
        suggested_indicators=", ".join(candidate.suggested_indicators),
        time_horizon=candidate.time_horizon,
    )
    input_hash = _sha256(user_prompt)

    messages = [
        {"role": "system", "content": STRATEGY_DRAFT_SYSTEM_PROMPT},
        {"role": "user", "content": user_prompt},
    ]

    rule_dsl: dict[str, Any]
    llm_response: LLMResponse | None = None
    output_hash = ""

    try:
        llm_response = await llm_service.chat(
            messages,
            temperature=0.2,
            max_tokens=8192,
            provider_name=llm_provider,
        )
        output_hash = _sha256(llm_response.content)
        content = _extract_json_text(llm_response.content)

        if _contains_python(content):
            rule_dsl = _build_fallback_dsl(target_symbol, direction_str)
        else:
            parsed = json.loads(content)
            rule_dsl = normalize_ai_dsl(parsed, target_symbol, "1d")
    except Exception:
        rule_dsl = _build_fallback_dsl(target_symbol, direction_str)

    validator = DSLValidator()
    validation = validator.validate(rule_dsl)

    auto_name = name_hint or f"AI-{target_symbol}-{direction_str}-{datetime.now(timezone.utc).strftime('%Y%m%d')}"

    draft = StrategyDraftData(
        candidate_id=candidate.candidate_id,
        report_id=report_id,
        name=auto_name[:128],
        description=f"Auto-generated from AI research: {candidate.reasoning[:200]}",
        rule_dsl=rule_dsl,
        dsl_valid=validation.valid,
        dsl_errors=[asdict(e) for e in validation.errors],
        dsl_warnings=[asdict(w) for w in validation.warnings],
        source_type="ai_research",
        auto_execute=False,
        requires_human_confirm=True,
        created_at=datetime.now(timezone.utc),
    )

    return draft, llm_response, input_hash, output_hash
