"""Canvas AI generation — natural language → StrategyRuleDSL.

Takes a conversational prompt, calls the LLM to produce a StrategyRuleDSL
JSON, validates via DSLValidator, and returns the DSL + validation report.
Never generates Python. Falls back to a minimal valid DSL on parse failure.
"""
from __future__ import annotations

import json
import logging
from typing import Any

from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.services.dsl_validator import DSLValidator
from app.services.llm_service import create_llm_service_from_env
from app.services.research.report_builder import _extract_json_text
from app.services.research.strategy_drafter import normalize_ai_dsl
from app.services.research.symbol_resolver import resolve_symbol_sync

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/canvas", tags=["canvas-ai"])

_SYSTEM_PROMPT = """You are a quant strategy rule generator. Convert the user's natural-language
trading strategy description into a valid StrategyRuleDSL JSON object (schema_version "2.5").

The DSL MUST have this exact shape:
{
  "schema_version": "2.5",
  "timeframe": "1d",
  "symbols": ["BTC/USDT"],
  "entry": { "logic": "AND", "rules": [ { "type": "indicator_threshold", "indicator": "rsi", "params": {"period": 14}, "operator": "<", "value": 30 } ] },
  "exit":  { "logic": "AND", "rules": [ { "type": "indicator_threshold", "indicator": "rsi", "params": {"period": 14}, "operator": ">", "value": 70 } ] },
  "filters": [],
  "position_sizing": { "position_pct": 0.05 },
  "risk": { "stoploss": -0.05, "max_open_trades": 3, "trailing_stop": false }
}

Allowed indicators: rsi, ema, sma, macd, macd_signal, bb_upper, bb_lower, atr, volume, volume_sma, close, open, high, low.
- indicator_threshold rule: {"type": "indicator_threshold", "indicator": "...", "params": {"period": 14}, "operator": "<|>|<=|>=|==|!=", "value": 30}
- indicator_cross rule: {"type": "indicator_cross", "indicator": "close", "params": {}, "cross_indicator": "ema", "cross_params": {"period": 25}, "direction": "crosses_above|crosses_below"}

Rules:
- Respond ONLY with the JSON object. No prose, no markdown fences, no Python.
- Preserve the resolved multi-market symbol (e.g. BTC/USDT, 300750.SZ, 00700.HK, NVDA, SOXX) in "symbols".
- MUST include risk.max_open_trades (e.g. 3) and position_sizing.position_pct (e.g. 0.05).
- entry logic for long bias: buy on oversold/crosses_above; exit on overbought/crosses_below.
"""


class CanvasAIGenerateRequest(BaseModel):
    prompt: str = Field(..., min_length=1, max_length=4000)
    symbol: str = "AUTO"
    previous_dsl: dict[str, Any] | None = None


def _build_fallback_dsl(symbol: str) -> dict[str, Any]:
    return {
        "schema_version": "2.5",
        "timeframe": "1d",
        "symbols": [symbol],
        "entry": {"logic": "AND", "rules": [{
            "type": "indicator_threshold", "indicator": "rsi",
            "params": {"period": 14}, "operator": "<", "value": 30,
        }]},
        "exit": {"logic": "AND", "rules": [{
            "type": "indicator_threshold", "indicator": "rsi",
            "params": {"period": 14}, "operator": ">", "value": 70,
        }]},
        "filters": [],
        "position_sizing": {"position_pct": 0.05},
        "risk": {"stoploss": -0.05, "max_open_trades": 3, "trailing_stop": False},
    }


@router.post("/ai-generate")
async def ai_generate(body: CanvasAIGenerateRequest):
    """Generate a StrategyRuleDSL from natural language (supports multi-market & follow-up edits)."""
    rule_dsl: dict[str, Any]
    llm_error: str | None = None

    resolved = resolve_symbol_sync(body.prompt, "all")
    raw_symbol = (body.symbol or "").strip().upper()
    prev_syms = body.previous_dsl.get("symbols") if isinstance(body.previous_dsl, dict) else None
    prev_symbol = str(prev_syms[0]).strip().upper() if isinstance(prev_syms, list) and prev_syms else ""
    if resolved:
        target_symbol = resolved[0]
    elif prev_symbol and raw_symbol in ("", "AUTO", "BTC/USDT"):
        target_symbol = prev_symbol
    elif raw_symbol in ("", "AUTO", "MACRO"):
        target_symbol = "BTC/USDT"
    else:
        target_symbol = raw_symbol

    try:
        llm = create_llm_service_from_env()
        prev_block = (
            f"\nExisting Strategy Rules to refine:\n{json.dumps(body.previous_dsl, ensure_ascii=False)}\n"
            if body.previous_dsl
            else ""
        )
        messages = [
            {"role": "system", "content": _SYSTEM_PROMPT},
            {"role": "user", "content": f"Target symbol: {target_symbol}{prev_block}\nUser instruction:\n{body.prompt}"},
        ]
        resp = await llm.chat(messages, temperature=0.2, max_tokens=8192)
        content = _extract_json_text(resp.content)
        parsed_dsl = json.loads(content)
        rule_dsl = normalize_ai_dsl(parsed_dsl, target_symbol, "1d")
    except Exception as exc:  # noqa: BLE001 — LLM/parse failure falls back
        logger.warning("[canvas-ai] LLM generation failed, using fallback: %s", exc)
        llm_error = str(exc)[:200]
        rule_dsl = _build_fallback_dsl(target_symbol)

    validation = DSLValidator().validate(rule_dsl)

    return {
        "dsl": rule_dsl,
        "valid": validation.valid,
        "error_count": validation.error_count,
        "warning_count": validation.warning_count,
        "errors": [
            {"code": e.code, "path": e.path, "message": e.message, "severity": e.severity}
            for e in validation.errors
        ],
        "warnings": [
            {"code": w.code, "path": w.path, "message": w.message, "severity": w.severity}
            for w in validation.warnings
        ],
        "llm_error": llm_error,
    }