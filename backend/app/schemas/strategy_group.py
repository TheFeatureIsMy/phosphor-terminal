"""Pydantic v2 schemas for StrategyGroup, members, rebalance previews, and comparisons."""
from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Literal, Optional

from pydantic import BaseModel, Field

AllocationModeLiteral = Literal["shared_slot", "equal_weight", "soft_router", "custom_weight"]
GroupStatusLiteral = Literal["draft", "active", "paused", "archived"]
RoleKeyLiteral = Literal["bull", "range", "bear", "core", "satellite", "custom"]
RegimeLiteral = Literal["BULL", "RANGE", "BEAR"]


class RouterConfigSchema(BaseModel):
    confirm_weeks: int = Field(default=2, ge=1, le=12)
    weight_matrix: Optional[dict[RegimeLiteral, dict[str, float]]] = None
    bear_weight_cap: float = Field(default=0.5, ge=0.0, le=1.0)


class CreateStrategyGroupRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=128)
    description: Optional[str] = None
    allocation_mode: AllocationModeLiteral = "shared_slot"
    benchmark_symbol: Optional[str] = Field(default=None, max_length=32)
    capital_pool_id: Optional[uuid.UUID] = None
    max_gross_exposure: float = Field(default=1.0, gt=0.0, le=1.0)
    max_symbol_weight: float = Field(default=0.25, gt=0.0, le=1.0)
    min_rebalance_delta: float = Field(default=0.005, ge=0.0, le=0.5)
    router_config: Optional[RouterConfigSchema] = None
    status: GroupStatusLiteral = "draft"


class UpdateStrategyGroupRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=128)
    description: Optional[str] = None
    allocation_mode: Optional[AllocationModeLiteral] = None
    benchmark_symbol: Optional[str] = Field(default=None, max_length=32)
    capital_pool_id: Optional[uuid.UUID] = None
    max_gross_exposure: Optional[float] = Field(default=None, gt=0.0, le=1.0)
    max_symbol_weight: Optional[float] = Field(default=None, gt=0.0, le=1.0)
    min_rebalance_delta: Optional[float] = Field(default=None, ge=0.0, le=0.5)
    router_config: Optional[RouterConfigSchema] = None
    status: Optional[GroupStatusLiteral] = None


class AddStrategyGroupMemberRequest(BaseModel):
    strategy_id: uuid.UUID
    strategy_version_id: Optional[uuid.UUID] = None
    role_key: RoleKeyLiteral = "custom"
    enabled: bool = True
    base_weight: float = Field(default=1.0, ge=0.0, le=1.0)
    max_weight_cap: float = Field(default=1.0, ge=0.0, le=1.0)
    priority: int = Field(default=100, ge=0, le=1000)


class UpdateStrategyGroupMemberRequest(BaseModel):
    strategy_version_id: Optional[uuid.UUID] = None
    role_key: Optional[RoleKeyLiteral] = None
    enabled: Optional[bool] = None
    base_weight: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    max_weight_cap: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    priority: Optional[int] = Field(default=None, ge=0, le=1000)


class StrategyGroupMemberResponse(BaseModel):
    id: uuid.UUID
    group_id: uuid.UUID
    strategy_id: uuid.UUID
    strategy_name: str
    strategy_status: str
    strategy_version_id: Optional[uuid.UUID] = None
    version_no: Optional[int] = None
    role_key: str
    enabled: bool
    base_weight: float
    max_weight_cap: float
    priority: int
    market_id: Optional[str] = None
    symbols: list[str] = Field(default_factory=list)
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class RebalanceRunSummaryResponse(BaseModel):
    id: uuid.UUID
    group_id: uuid.UUID
    mode: str
    allocation_mode: str
    as_of: str
    macro_regime: Optional[str] = None
    regime_snapshot: Optional[dict[str, Any]] = None
    intents_snapshot: list[dict[str, Any]] = Field(default_factory=list)
    merged_orders: list[dict[str, Any]] = Field(default_factory=list)
    metrics_summary: dict[str, Any] = Field(default_factory=dict)
    status: str
    created_by: str
    created_at: Optional[datetime] = None


class StrategyGroupResponse(BaseModel):
    id: uuid.UUID
    name: str
    description: Optional[str] = None
    allocation_mode: str
    benchmark_symbol: Optional[str] = None
    resolved_benchmark_symbol: Optional[str] = None
    capital_pool_id: Optional[uuid.UUID] = None
    max_gross_exposure: float
    max_symbol_weight: float
    min_rebalance_delta: float
    router_config: Optional[dict[str, Any]] = None
    status: str
    member_count: int = 0
    enabled_member_count: int = 0
    members: list[StrategyGroupMemberResponse] = Field(default_factory=list)
    latest_run: Optional[RebalanceRunSummaryResponse] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class StrategyIntentInput(BaseModel):
    strategy_id: Optional[uuid.UUID] = None
    role_key: Optional[str] = None
    symbol: str = Field(..., min_length=1, max_length=32)
    target_weight: float = Field(..., ge=0.0, le=1.0)
    action: str = "HOLD"
    reason: str = ""
    stop_px: Optional[float] = None
    take_profit_px: Optional[float] = None


class RebalancePreviewRequest(BaseModel):
    as_of: Optional[str] = None
    allocation_mode: Optional[AllocationModeLiteral] = None
    macro_regime: Optional[RegimeLiteral] = None
    current_weights: dict[str, float] = Field(default_factory=dict)
    intents: list[StrategyIntentInput] = Field(default_factory=list)
    slot_scale: float = Field(default=1.0, gt=0.0, le=1.0)
    persist: bool = True


class MergedOrderResponse(BaseModel):
    symbol: str
    net_target_weight: float
    current_weight: float
    delta_weight: float
    action: Literal["BUY", "SELL", "HOLD"]
    gross_intent_weight: float
    netting_saved_weight: float
    contributors: dict[str, float]


class RebalancePreviewResponse(BaseModel):
    run_id: Optional[uuid.UUID] = None
    group_id: uuid.UUID
    allocation_mode: str
    as_of: str
    resolved_benchmark_symbol: Optional[str] = None
    macro_regime: Optional[str] = None
    applied_leg_weights: dict[str, float] = Field(default_factory=dict)
    orders: list[MergedOrderResponse] = Field(default_factory=list)
    gross_intent_total: float = 0.0
    net_exposure_total: float = 0.0
    netting_saved_total: float = 0.0
    netting_saved_pct: float = 0.0
    cash_reserve: float = 1.0
    scaling_applied: float = 1.0
    warnings: list[str] = Field(default_factory=list)


class CompareModesRequest(BaseModel):
    as_of: Optional[str] = None
    macro_regime: RegimeLiteral = "RANGE"
    current_weights: dict[str, float] = Field(default_factory=dict)
    intents: list[StrategyIntentInput] = Field(default_factory=list)
    slot_scale: float = Field(default=1.0, gt=0.0, le=1.0)
    persist: bool = True


class ModeComparisonItem(BaseModel):
    allocation_mode: AllocationModeLiteral
    label: str
    applied_leg_weights: dict[str, float] = Field(default_factory=dict)
    gross_intent_total: float
    net_exposure_total: float
    netting_saved_total: float
    netting_saved_pct: float
    cash_reserve: float
    scaling_applied: float
    action_counts: dict[str, int]
    orders: list[MergedOrderResponse] = Field(default_factory=list)
    note: str = ""


class CompareModesResponse(BaseModel):
    run_id: Optional[uuid.UUID] = None
    group_id: uuid.UUID
    as_of: str
    resolved_benchmark_symbol: Optional[str] = None
    macro_regime: str
    modes: list[ModeComparisonItem] = Field(default_factory=list)
    leg_attribution: list[dict[str, Any]] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)


# ── Phase 2: Safety-Gated Dispatch & Multi-Mode Equity Curve Comparison ──


class StrategyGroupSafetyStatus(BaseModel):
    allowed: bool
    new_entries_allowed: bool
    manual_block_active: bool
    live_gate_ok: bool
    active_member_runs: int = 0
    lock_details: list[dict[str, Any]] = Field(default_factory=list)
    reasons: list[str] = Field(default_factory=list)


class StrategyGroupDispatchRequest(BaseModel):
    mode: Literal["paper", "live"] = "paper"
    allocation_mode: Optional[AllocationModeLiteral] = None
    macro_regime: Optional[RegimeLiteral] = None
    as_of: Optional[str] = None
    current_weights: dict[str, float] = Field(default_factory=dict)
    intents: list[StrategyIntentInput] = Field(default_factory=list)
    slot_scale: float = Field(default=1.0, gt=0.0, le=1.0)
    idempotency_key: Optional[str] = Field(default=None, max_length=128)


class StrategyGroupDispatchResponse(BaseModel):
    command_id: uuid.UUID
    group_id: uuid.UUID
    mode: str
    status: str
    idempotency_key: str
    deduplicated: bool = False
    safety: StrategyGroupSafetyStatus


class EquityCompareRequest(BaseModel):
    bars: int = Field(default=260, ge=60, le=1500)
    fee_per_side: float = Field(default=0.0015, ge=0.0, le=0.02)
    allow_offline_benchmark: bool = True
    seed: int = 42
    persist: bool = False


class EquityCurvePoint(BaseModel):
    date: str
    shared_slot: float
    equal_weight: float
    soft_router: float
    custom_weight: float
    benchmark: Optional[float] = None
    regime: str


class ModeBacktestMetrics(BaseModel):
    allocation_mode: AllocationModeLiteral
    label: str
    total_return_pct: float
    cagr_pct: float
    max_drawdown_pct: float
    sharpe: float
    avg_exposure_pct: float
    turnover_x_per_year: float
    netting_saved_pct: float


class LegBacktestMetrics(BaseModel):
    leg_key: str
    strategy_id: str
    strategy_name: str
    role_key: str
    enabled: bool
    total_return_pct: float
    cagr_pct: float
    max_drawdown_pct: float
    sharpe: float
    avg_exposure_pct: float


class EquityCompareResponse(BaseModel):
    group_id: uuid.UUID
    run_id: Optional[uuid.UUID] = None
    data_source_mode: str
    benchmark_symbol: Optional[str] = None
    bars: int
    start_date: str
    end_date: str
    fee_per_side: float
    regime_counts: dict[str, int] = Field(default_factory=dict)
    latest_regime: Optional[str] = None
    series: list[EquityCurvePoint] = Field(default_factory=list)
    mode_metrics: list[ModeBacktestMetrics] = Field(default_factory=list)
    leg_metrics: list[LegBacktestMetrics] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
