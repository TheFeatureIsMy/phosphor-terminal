"""Tests for prompt-aware multi-market symbol resolution and equity kline routing."""
from __future__ import annotations

import pytest

from app.services.research.report_builder import _gtimg_code, _is_equity, report_from_klines
from app.services.research.symbol_resolver import resolve_symbol_and_market, resolve_symbol_sync


def test_resolve_chinese_stock_names_and_codes():
    assert resolve_symbol_sync("评估下宁德时代", "all") == ("300750.SZ", "a_share")
    assert resolve_symbol_sync("看看贵州茅台走势", "crypto") == ("600519.SH", "a_share")
    assert resolve_symbol_sync("分析 300750 风险", "all") == ("300750.SZ", "a_share")
    assert resolve_symbol_sync("00700.HK 估值如何", "all") == ("00700.HK", "hk_stock")
    assert resolve_symbol_sync("NVDA 还能突破吗", "all") == ("NVDA", "us_stock")
    assert resolve_symbol_sync("ETH 短期走势", "all") == ("ETH/USDT", "crypto")


@pytest.mark.asyncio
async def test_resolve_symbol_overrides_mismatched_default_symbol():
    sym, mkt = await resolve_symbol_and_market(
        "评估下宁德时代",
        explicit_symbol="BTC/USDT",
        explicit_market="crypto",
    )
    assert sym == "300750.SZ"
    assert mkt == "a_share"


@pytest.mark.asyncio
async def test_resolve_symbol_preserves_explicit_request_when_no_prompt():
    sym, mkt = await resolve_symbol_and_market(None, "ETH/USDT", "crypto")
    assert sym == "ETH/USDT"
    assert mkt == "crypto"


def test_equity_detection_and_gtimg_mapping():
    assert _is_equity("300750.SZ") is True
    assert _is_equity("00700.HK") is True
    assert _is_equity("NVDA") is True
    assert _is_equity("BTC/USDT") is False
    assert _gtimg_code("300750.SZ") == "sz300750"
    assert _gtimg_code("600519.SH") == "sh600519"
    assert _gtimg_code("00700.HK") == "hk00700"
    assert _gtimg_code("NVDA") == "usNVDA"


def test_report_from_klines_uses_equity_label_for_a_share():
    rows = [
        ["2026-12-03", "210.0", "215.0", "209.0", "211.65", "378264"],
        ["2026-12-04", "211.0", "211.7", "204.5", "205.02", "450000"],
    ]
    report = report_from_klines("300750.SZ", "a_share", "1d", rows)
    assert report.summary.startswith("Public market 300750.SZ (a_share)")
    assert "Tencent Finance" in report.evidence[0]


@pytest.mark.asyncio
async def test_resolve_sector_and_macro_free_form_queries():
    sym1, mkt1 = await resolve_symbol_and_market(
        "近期针对美股半导体 你有什么看法",
        explicit_symbol="AUTO",
        explicit_market="all",
    )
    assert sym1 == "SOXX"
    assert mkt1 == "us_stock"

    sym2, mkt2 = await resolve_symbol_and_market(
        "A股半导体近期资金流向",
        explicit_symbol="AUTO",
        explicit_market="all",
    )
    assert sym2 == "588000.SH"
    assert mkt2 == "a_share"

    sym3, mkt3 = await resolve_symbol_and_market(
        "美联储降息对全球资产配置和风险偏好有何影响",
        explicit_symbol="BTC/USDT",
        explicit_market="all",
    )
    assert sym3 == "MACRO"
    assert mkt3 == "macro"


def test_dsl_validator_accepts_multimarket_symbols():
    from app.services.dsl_validator import DSLValidator
    from app.services.research.strategy_drafter import _build_fallback_dsl

    validator = DSLValidator()
    for sym in ("BTC/USDT", "300750.SZ", "600519.SH", "00700.HK", "NVDA", "SOXX"):
        rep = validator.validate(_build_fallback_dsl(sym, "long"))
        assert rep.valid is True, f"Expected {sym} to validate, got {rep.errors}"

    for bad_sym in ("BTCUSDT", "ETHUSDT", "/USDT", "BTC/"):
        rep = validator.validate(_build_fallback_dsl(bad_sym, "long"))
        assert rep.valid is False
        assert any(e.code == "DSL_SYMBOL_NOT_ALLOWED" for e in rep.errors)


def test_normalize_ai_dsl_repairs_llm_omissions():
    from app.services.dsl_validator import DSLValidator
    from app.services.research.strategy_drafter import normalize_ai_dsl

    validator = DSLValidator()
    # Simulated real LLM output with missing max_open_trades, missing position_pct, and incomplete indicator_cross
    raw_llm = {
        "schema_version": "2.5",
        "symbols": ["300750.SZ"],
        "entry": {
            "logic": "AND",
            "rules": [{"rule_type": "indicator_threshold", "left_operand": "rsi", "operator": "<", "threshold": 30}],
        },
        "exit": {
            "logic": "OR",
            "rules": [{"type": "indicator_cross", "indicator": "close", "operator": "crosses_below", "cross_with": "ema25"}],
        },
        "risk": {"stoploss": 0.05},
    }
    normalized = normalize_ai_dsl(raw_llm, "300750.SZ", "1d")
    report = validator.validate(normalized)
    assert report.valid is True, f"Expected normalized DSL to validate, got {report.errors}"
    assert normalized["risk"]["max_open_trades"] == 3
    assert normalized["risk"]["stoploss"] == -0.05
    assert normalized["exit"]["rules"][0]["cross_indicator"] == "ema"
    assert normalized["exit"]["rules"][0]["cross_params"] == {"period": 25}
    assert normalized["exit"]["rules"][0]["direction"] == "crosses_below"
