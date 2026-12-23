"""Canonical A-share strategy presets integrated into AlphaLoop.

Contains three validated StrategyRuleDSL v2.5 packages:
  1. qmom_csi300       — Primary winner: Low-Vol Quality Momentum (40% 6m mom + 35% low vol + 25% low MAX20)
  2. pool_rebound_ref  — Colleague's original Pool Rebound strategy (preserved as baseline/reference)
  3. regime_router_3leg — 3-leg Regime Router reference (Bull/Range/Bear + Meta-Router contract)
"""
from __future__ import annotations

from typing import Any

QMOM_CSI300_TOP10_SYMBOLS_20261223 = [
    "600036.SH",  # 招商银行
    "601169.SH",  # 北京银行
    "600018.SH",  # 上港集团
    "600900.SH",  # 长江电力
    "600674.SH",  # 川投能源
    "600019.SH",  # 宝钢股份
    "300498.SZ",  # 温氏股份
    "601318.SH",  # 中国平安
    "000538.SZ",  # 云南白药
    "600519.SH",  # 贵州茅台
]

QMOM_CSI300_DSL: dict[str, Any] = {
    "schema_version": "2.5",
    "timeframe": "1d",
    "symbols": list(QMOM_CSI300_TOP10_SYMBOLS_20261223),
    "universe": {
        "mode": "dynamic_screener",
        "market_id": "a_share",
        "exchange": "sse",
        "filters": {
            "quote_asset": "CNY",
            "min_24h_volume": 50_000_000.0,
            "max_spread_bps": 30.0,
            "exclude_stables": False,
            "exclude_leveraged_tokens": False,
            "min_listing_days": 180,
        },
        "rank_by": "low_vol_quality_momentum",
        "rank_direction": "desc",
        "top_k": 10,
        "hold_rank_buffer": 25,
        "max_per_sector": 2,
        "rebalance_interval": "1M",
        "max_open_trades": 10,
    },
    "entry": {
        "logic": "AND",
        "rules": [
            {
                "type": "indicator_cross",
                "indicator": "close",
                "params": {},
                "cross_indicator": "sma",
                "cross_params": {"period": 20},
                "direction": "crosses_above",
            },
        ],
    },
    "exit": {
        "logic": "OR",
        "rules": [
            {
                "type": "indicator_cross",
                "indicator": "close",
                "params": {},
                "cross_indicator": "sma",
                "cross_params": {"period": 120},
                "direction": "crosses_below",
            },
        ],
    },
    "filters": [],
    "position_sizing": {"type": "fixed_pct", "position_pct": 0.10},
    "risk": {
        "stoploss": -0.15,
        "trailing_stop": False,
        "max_open_trades": 10,
    },
    "metadata": {
        "name": "Q-Mom 低波质量动量 (沪深300核心)",
        "description": (
            "核心主力策略：40% 6月动量(RET120) + 35% 60日低波(-VOL60) + 25% 低MAX20妖股特征。"
            "月度调仓，Top 10买入、跌出Top 25卖出（缓冲带降换手），同行业最多2只。"
            "全市场沪深300(300/300)回测(2016-2026-12-23, 无前视, T+1, 0.15%/边)："
            "全年化+17.6% / MDD -22.1% / 夏普1.19 / OOS 2022-2026 +16.9%(MDD -12.7%) / 月胜65.6%。"
            "实盘扣除调样幸存者偏差建议保守预算10%-14%/年。"
        ),
        "tags": ["a_share", "csi300", "q_mom", "low_vol", "momentum", "production"],
        "author": "AlphaLoop Research",
        "factor_weights": {"ret_120": 0.40, "neg_vol_60": 0.35, "neg_max_20": 0.25},
        "backtest_summary": {
            "universe": "CSI300 (300/300)",
            "period": "2016-01-04~2026-12-23",
            "cost_per_side": 0.0015,
            "cagr_pct": 17.6,
            "max_drawdown_pct": -22.1,
            "sharpe": 1.19,
            "oos_cagr_pct": 16.9,
            "oos_mdd_pct": -12.7,
            "monthly_win_rate_pct": 65.6,
            "trade_win_rate_pct": 54.3,
        },
    },
}

POOL_REBOUND_REF_DSL: dict[str, Any] = {
    "schema_version": "2.5",
    "timeframe": "1w",
    "symbols": ["300750.SZ", "600298.SH", "600026.SH", "000100.SZ", "510300.SH"],
    "universe": {
        "mode": "dynamic_screener",
        "market_id": "a_share",
        "exchange": "sse",
        "filters": {
            "quote_asset": "CNY",
            "min_24h_volume": 20_000_000.0,
            "max_spread_bps": 30.0,
            "exclude_stables": False,
            "exclude_leveraged_tokens": False,
            "min_listing_days": 400,
        },
        "rank_by": "rs_leaders",
        "rank_direction": "desc",
        "top_k": 10,
        "rebalance_interval": "1w",
        "max_open_trades": 5,
    },
    "entry": {
        "logic": "AND",
        "rules": [
            {
                "type": "indicator_cross",
                "indicator": "close",
                "params": {},
                "cross_indicator": "sma",
                "cross_params": {"period": 30},
                "direction": "crosses_below",
            },
            {
                "type": "indicator_threshold",
                "indicator": "rsi",
                "params": {"period": 6},
                "operator": "<",
                "value": 35,
            },
        ],
    },
    "exit": {
        "logic": "OR",
        "rules": [
            {
                "type": "indicator_cross",
                "indicator": "close",
                "params": {},
                "cross_indicator": "sma",
                "cross_params": {"period": 30},
                "direction": "crosses_above",
            },
            {
                "type": "indicator_threshold",
                "indicator": "rsi",
                "params": {"period": 6},
                "operator": ">",
                "value": 65,
            },
        ],
    },
    "filters": [],
    "position_sizing": {"type": "fixed_pct", "position_pct": 0.20},
    "risk": {
        "stoploss": -0.05,
        "trailing_stop": False,
        "max_open_trades": 5,
        "cooldown": 2,
    },
    "metadata": {
        "name": "同事参考 · 池化超跌反弹 (Pool Rebound Ref)",
        "description": (
            "保留同事原始 pool_rebound 思路作为参考对照：周线收盘 < MA30、当周急跌 ≥ 3%、"
            "按相对510300 26周强弱排序，+10%止盈 / -5%止损 / 最多2周。"
            "审计警示：原脚本存在RS未来函数(MOM[s].get(d))与跳过入场周检查；"
            "彻底修复无前视+T+1后，全300股(2016-2026)为 +1.8%/年@0.15% (OOS -4.8%) / -3.3%/年@0.30%。仅作参考。"
        ),
        "tags": ["a_share", "reference", "colleague", "pool_rebound", "oversold"],
        "author": "Colleague Baseline (Audited)",
        "audit_warning": (
            "Original build_pool_report.py contained entry-week RS lookahead and skipped "
            "entry-week SL checks. Verified causal CSI300 CAGR: +1.8% (0.15%) / -3.3% (0.30%)."
        ),
        "original_rules": {
            "trend_filter": "close < weekly SMA(30)",
            "trigger": "weekly drop <= -3%",
            "rank": "26w_mom - 510300_26w_mom >= 0 (must use prior Friday close)",
            "tp_pct": 0.10,
            "sl_pct": -0.05,
            "max_hold_weeks": 2,
        },
    },
}

REGIME_ROUTER_3LEG_DSL: dict[str, Any] = {
    "schema_version": "2.5",
    "timeframe": "1w",
    "symbols": ["600026.SH", "000100.SZ", "300750.SZ", "600298.SH"],
    "universe": {
        "mode": "dynamic_screener",
        "market_id": "a_share",
        "exchange": "sse",
        "filters": {
            "quote_asset": "CNY",
            "min_24h_volume": 20_000_000.0,
            "max_spread_bps": 30.0,
            "exclude_stables": False,
            "exclude_leveraged_tokens": False,
            "min_listing_days": 180,
        },
        "rank_by": "composite",
        "rank_direction": "desc",
        "top_k": 4,
        "max_per_sector": 2,
        "rebalance_interval": "1w",
        "max_open_trades": 4,
    },
    "entry": {
        "logic": "OR",
        "rules": [
            {
                "type": "indicator_cross",
                "indicator": "close",
                "params": {},
                "cross_indicator": "sma",
                "cross_params": {"period": 30},
                "direction": "crosses_above",
            },
            {
                "type": "indicator_threshold",
                "indicator": "rsi",
                "params": {"period": 6},
                "operator": "<",
                "value": 32,
            },
        ],
    },
    "exit": {
        "logic": "OR",
        "rules": [
            {
                "type": "indicator_cross",
                "indicator": "close",
                "params": {},
                "cross_indicator": "sma",
                "cross_params": {"period": 30},
                "direction": "crosses_below",
            },
            {
                "type": "indicator_threshold",
                "indicator": "rsi",
                "params": {"period": 6},
                "operator": ">",
                "value": 72,
            },
        ],
    },
    "filters": [],
    "position_sizing": {"type": "fixed_pct", "position_pct": 0.25},
    "risk": {
        "stoploss": -0.08,
        "trailing_stop": False,
        "max_open_trades": 4,
    },
    "metadata": {
        "name": "三态组合路由 · 牛震熊 (Meta-Router Ref)",
        "description": (
            "3个独立子策略(Bull滚仓/Range箱体/Bear反弹) + 极简宏观Meta-Router(510300滞后2周确认) + 等权/共享槽位对照。"
            "实证结论：产品当前StrategyV2仅支持单DSL+CapitalPool，上层路由器与净额下单层已在 "
            "backend/app/services/portfolio_router_service.py 提供无侵入服务契约。"
            "4票实测(2016-2026)：合并硬切A(+69.4%, 23+ -8.8%) vs 固定等权1/3死切B(+18.6%, Sh 0.35) "
            "vs 软权重Router C(+18.6%, Sh 0.26) vs 去熊腿共享槽位B++(+70.8%, 23+ +0.8%, 换手-20%)。"
        ),
        "tags": ["a_share", "meta_router", "multi_leg", "regime_switching", "architecture"],
        "author": "AlphaLoop Research",
        "architecture": "meta_router_3leg",
        "service_module": "app.services.portfolio_router_service",
        "sub_strategies": {
            "bull": "底仓60% + 回踩MA12企稳最多滚仓2次各+20%, 跌破MA30清仓 (独立+47.9%, 23+ -18.3%)",
            "range": "26周箱体下沿<=30%分位+企稳买, 上沿>=78%分位高抛 (独立+12.5%, 23+ +23.3%)",
            "bear": "空头态恐慌急跌抢反弹, +10%/-6%/最多3周 (独立-6.7%, 23+ -0.8% -> 建议默认关停)",
        },
        "soft_weight_matrix": {
            "BULL": {"bull": 0.65, "range": 0.30, "bear": 0.05},
            "RANGE": {"bull": 0.25, "range": 0.45, "bear": 0.15},
            "BEAR": {"bull": 0.00, "range": 0.15, "bear": 0.30},
        },
        "recommended_mode": "shared_slot",
    },
}

A_SHARE_STRATEGY_PRESETS: list[dict[str, Any]] = [
    {
        "key": "qmom_csi300",
        "name": "Q-Mom 低波质量动量 (沪深300核心)",
        "strategy_type": "rule_dsl",
        "source_type": "research",
        "description": QMOM_CSI300_DSL["metadata"]["description"],
        "dsl": QMOM_CSI300_DSL,
    },
    {
        "key": "pool_rebound_ref",
        "name": "同事参考 · 池化超跌反弹 (Pool Rebound Ref)",
        "strategy_type": "rule_dsl",
        "source_type": "manual",
        "description": POOL_REBOUND_REF_DSL["metadata"]["description"],
        "dsl": POOL_REBOUND_REF_DSL,
    },
    {
        "key": "regime_router_3leg",
        "name": "三态组合路由 · 牛震熊 (Meta-Router Ref)",
        "strategy_type": "rule_dsl",
        "source_type": "research",
        "description": REGIME_ROUTER_3LEG_DSL["metadata"]["description"],
        "dsl": REGIME_ROUTER_3LEG_DSL,
    },
]
