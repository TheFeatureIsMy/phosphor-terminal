"""Business logic for StrategyGroup CRUD, dry-run netting previews, and mode comparison."""
from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.domain.risk import CapitalPool
from app.domain.strategy import StrategyV2, StrategyVersion
from app.domain.strategy_group import (
    StrategyGroup,
    StrategyGroupMember,
    StrategyGroupRebalanceRun,
)
from app.repositories.strategy_group_repository import StrategyGroupRepository
from app.schemas.strategy_group import (
    AddStrategyGroupMemberRequest,
    AllocationModeLiteral,
    CompareModesRequest,
    CompareModesResponse,
    CreateStrategyGroupRequest,
    MergedOrderResponse,
    ModeComparisonItem,
    RebalancePreviewRequest,
    RebalancePreviewResponse,
    RebalanceRunSummaryResponse,
    RegimeLiteral,
    StrategyGroupMemberResponse,
    StrategyGroupResponse,
    StrategyIntentInput,
    UpdateStrategyGroupMemberRequest,
    UpdateStrategyGroupRequest,
)
from app.services.portfolio_router_service import (
    PortfolioMerger,
    SOFT_WEIGHT_MATRIX,
    StrategyIntent,
)

DEFAULT_BENCHMARK_BY_MARKET: dict[str, str] = {
    "a_share": "510300.SH",
    "crypto": "BTC/USDT",
    "us_stock": "SPY",
    "hk_stock": "02800.HK",
}

MODE_LABELS: dict[str, str] = {
    "shared_slot": "共享槽位（推荐）",
    "equal_weight": "等权对照",
    "soft_router": "宏观软路由（可选）",
    "custom_weight": "自定义权重",
}

MODE_NOTES: dict[str, str] = {
    "shared_slot": "互斥子腿共享标的槽位，避免固定1/3锁死现金；4票实测去熊腿后 +70.8% / Sh 0.44",
    "equal_weight": "启用腿等权拆分，结构简单稳健，适合作为对照基线",
    "soft_router": "可选叠加层：按基准宏观态调整权重。4票实测跑输等权(Sh 0.26 vs 0.35)，建议先对比再开启",
    "custom_weight": "按成员配置的 base_weight 手工分配，注意弱策略可能稀释核心 Alpha",
}


class StrategyGroupConflictError(Exception):
    """Raised when an operation violates a uniqueness or in-use constraint."""


class StrategyGroupValidationError(Exception):
    """Raised when an input fails domain or tenant-ownership validation."""


class StrategyGroupService:
    def __init__(self, db: Session) -> None:
        self._db = db
        self._repo = StrategyGroupRepository(db)
        self._merger = PortfolioMerger()

    # ── Helpers ──────────────────────────────────────────────────────────

    def _latest_version(self, strategy_id: uuid.UUID) -> Optional[StrategyVersion]:
        stmt = (
            select(StrategyVersion)
            .where(StrategyVersion.strategy_id == strategy_id)
            .order_by(StrategyVersion.version_no.desc())
            .limit(1)
        )
        return self._db.scalar(stmt)

    def _extract_dsl_meta(self, version: Optional[StrategyVersion]) -> tuple[Optional[str], list[str]]:
        if not version or not isinstance(version.rule_dsl, dict):
            return None, []
        dsl = version.rule_dsl
        universe = dsl.get("universe") if isinstance(dsl.get("universe"), dict) else {}
        market_id = universe.get("market_id")
        raw_symbols = dsl.get("symbols") or []
        symbols = [str(s) for s in raw_symbols if isinstance(s, str)]
        if not market_id and symbols:
            first = symbols[0]
            if first.endswith((".SH", ".SZ")):
                market_id = "a_share"
            elif first.endswith(".HK"):
                market_id = "hk_stock"
            elif "/" in first:
                market_id = "crypto"
            else:
                market_id = "us_stock"
        return market_id, symbols

    def _infer_benchmark(
        self,
        group: StrategyGroup,
        member_responses: list[StrategyGroupMemberResponse],
    ) -> Optional[str]:
        if group.benchmark_symbol:
            return group.benchmark_symbol
        for m in member_responses:
            if m.enabled and m.market_id in DEFAULT_BENCHMARK_BY_MARKET:
                return DEFAULT_BENCHMARK_BY_MARKET[m.market_id]
        for m in member_responses:
            if m.market_id in DEFAULT_BENCHMARK_BY_MARKET:
                return DEFAULT_BENCHMARK_BY_MARKET[m.market_id]
        return None

    def _validate_capital_pool(self, pool_id: Optional[uuid.UUID], tenant_id: Optional[int]) -> None:
        if pool_id is None:
            return
        pool = self._db.get(CapitalPool, pool_id)
        if not pool or pool.tenant_id != tenant_id:
            raise StrategyGroupValidationError("capital_pool_id not found for tenant")

    def _validate_strategy(self, strategy_id: uuid.UUID, tenant_id: Optional[int]) -> StrategyV2:
        strategy = self._db.get(StrategyV2, strategy_id)
        if not strategy or strategy.tenant_id != tenant_id:
            raise StrategyGroupValidationError("strategy_id not found for tenant")
        return strategy

    def _serialize_member(self, member: StrategyGroupMember) -> StrategyGroupMemberResponse:
        strategy = self._db.get(StrategyV2, member.strategy_id)
        version = (
            self._db.get(StrategyVersion, member.strategy_version_id)
            if member.strategy_version_id
            else self._latest_version(member.strategy_id)
        )
        market_id, symbols = self._extract_dsl_meta(version)
        return StrategyGroupMemberResponse(
            id=member.id,
            group_id=member.group_id,
            strategy_id=member.strategy_id,
            strategy_name=strategy.name if strategy else "Unknown",
            strategy_status=strategy.status if strategy else "unknown",
            strategy_version_id=member.strategy_version_id or (version.id if version else None),
            version_no=version.version_no if version else None,
            role_key=member.role_key,
            enabled=member.enabled,
            base_weight=float(member.base_weight),
            max_weight_cap=float(member.max_weight_cap),
            priority=member.priority,
            market_id=market_id,
            symbols=symbols,
            created_at=member.created_at,
            updated_at=member.updated_at,
        )

    def _serialize_run(self, run: StrategyGroupRebalanceRun) -> RebalanceRunSummaryResponse:
        return RebalanceRunSummaryResponse(
            id=run.id,
            group_id=run.group_id,
            mode=run.mode,
            allocation_mode=run.allocation_mode,
            as_of=run.as_of,
            macro_regime=run.macro_regime,
            regime_snapshot=run.regime_snapshot,
            intents_snapshot=list(run.intents_snapshot or []),
            merged_orders=list(run.merged_orders or []),
            metrics_summary=dict(run.metrics_summary or {}),
            status=run.status,
            created_by=run.created_by,
            created_at=run.created_at,
        )

    def _serialize_group(self, group: StrategyGroup, *, include_members: bool = True) -> StrategyGroupResponse:
        raw_members = self._repo.list_members(group.id)
        member_responses = [self._serialize_member(m) for m in raw_members] if include_members else []
        latest = self._repo.latest_run(group.id)
        enabled_count = sum(1 for m in raw_members if m.enabled)
        return StrategyGroupResponse(
            id=group.id,
            name=group.name,
            description=group.description,
            allocation_mode=group.allocation_mode,
            benchmark_symbol=group.benchmark_symbol,
            resolved_benchmark_symbol=self._infer_benchmark(group, member_responses) if include_members else group.benchmark_symbol,
            capital_pool_id=group.capital_pool_id,
            max_gross_exposure=float(group.max_gross_exposure),
            max_symbol_weight=float(group.max_symbol_weight),
            min_rebalance_delta=float(group.min_rebalance_delta),
            router_config=group.router_config,
            status=group.status,
            member_count=len(raw_members),
            enabled_member_count=enabled_count,
            members=member_responses,
            latest_run=self._serialize_run(latest) if latest else None,
            created_at=group.created_at,
            updated_at=group.updated_at,
        )

    # ── CRUD ─────────────────────────────────────────────────────────────

    def list_groups(
        self,
        *,
        tenant_id: Optional[int],
        status: Optional[str] = None,
        limit: int = 50,
        offset: int = 0,
    ) -> list[StrategyGroupResponse]:
        groups = self._repo.list_groups(tenant_id=tenant_id, status=status, limit=limit, offset=offset)
        return [self._serialize_group(g, include_members=True) for g in groups]

    def get_group(self, group_id: uuid.UUID, *, tenant_id: Optional[int]) -> Optional[StrategyGroupResponse]:
        group = self._repo.get_group(group_id, tenant_id=tenant_id)
        if not group:
            return None
        return self._serialize_group(group, include_members=True)

    def create_group(
        self,
        req: CreateStrategyGroupRequest,
        *,
        tenant_id: Optional[int],
    ) -> StrategyGroupResponse:
        self._validate_capital_pool(req.capital_pool_id, tenant_id)
        group = StrategyGroup(
            tenant_id=tenant_id,
            name=req.name,
            description=req.description,
            allocation_mode=req.allocation_mode,
            benchmark_symbol=req.benchmark_symbol,
            capital_pool_id=req.capital_pool_id,
            max_gross_exposure=req.max_gross_exposure,
            max_symbol_weight=req.max_symbol_weight,
            min_rebalance_delta=req.min_rebalance_delta,
            router_config=req.router_config.model_dump() if req.router_config else None,
            status=req.status,
        )
        self._repo.create_group(group)
        return self._serialize_group(group, include_members=True)

    def update_group(
        self,
        group_id: uuid.UUID,
        req: UpdateStrategyGroupRequest,
        *,
        tenant_id: Optional[int],
    ) -> Optional[StrategyGroupResponse]:
        group = self._repo.get_group(group_id, tenant_id=tenant_id)
        if not group:
            return None
        updates = req.model_dump(exclude_unset=True)
        if "capital_pool_id" in updates:
            self._validate_capital_pool(updates["capital_pool_id"], tenant_id)
        if "router_config" in updates and req.router_config is not None:
            updates["router_config"] = req.router_config.model_dump()
        for key, value in updates.items():
            setattr(group, key, value)
        self._db.flush()
        return self._serialize_group(group, include_members=True)

    def delete_group(self, group_id: uuid.UUID, *, tenant_id: Optional[int]) -> bool:
        group = self._repo.get_group(group_id, tenant_id=tenant_id)
        if not group:
            return False
        if self._repo.has_execution_runs(group_id):
            raise StrategyGroupConflictError(
                "StrategyGroup has paper/live execution runs; archive it instead of deleting"
            )
        self._repo.delete_group(group)
        return True

    # ── Members ──────────────────────────────────────────────────────────

    def add_member(
        self,
        group_id: uuid.UUID,
        req: AddStrategyGroupMemberRequest,
        *,
        tenant_id: Optional[int],
    ) -> Optional[StrategyGroupMemberResponse]:
        group = self._repo.get_group(group_id, tenant_id=tenant_id)
        if not group:
            return None
        self._validate_strategy(req.strategy_id, tenant_id)
        existing = self._repo.get_member_by_strategy(group_id, req.strategy_id)
        if existing:
            raise StrategyGroupConflictError("Strategy is already a member of this group")
        version_id = req.strategy_version_id
        if version_id is not None:
            ver = self._db.get(StrategyVersion, version_id)
            if not ver or ver.strategy_id != req.strategy_id:
                raise StrategyGroupValidationError("strategy_version_id does not belong to strategy_id")
        else:
            latest = self._latest_version(req.strategy_id)
            version_id = latest.id if latest else None

        member = StrategyGroupMember(
            tenant_id=group.tenant_id,
            group_id=group_id,
            strategy_id=req.strategy_id,
            strategy_version_id=version_id,
            role_key=req.role_key,
            enabled=req.enabled,
            base_weight=req.base_weight,
            max_weight_cap=req.max_weight_cap,
            priority=req.priority,
        )
        self._repo.add_member(member)
        return self._serialize_member(member)

    def update_member(
        self,
        group_id: uuid.UUID,
        member_id: uuid.UUID,
        req: UpdateStrategyGroupMemberRequest,
        *,
        tenant_id: Optional[int],
    ) -> Optional[StrategyGroupMemberResponse]:
        group = self._repo.get_group(group_id, tenant_id=tenant_id)
        if not group:
            return None
        member = self._repo.get_member(group_id, member_id)
        if not member:
            return None
        updates = req.model_dump(exclude_unset=True)
        if "strategy_version_id" in updates and updates["strategy_version_id"] is not None:
            ver = self._db.get(StrategyVersion, updates["strategy_version_id"])
            if not ver or ver.strategy_id != member.strategy_id:
                raise StrategyGroupValidationError("strategy_version_id does not belong to strategy_id")
        for key, value in updates.items():
            setattr(member, key, value)
        self._db.flush()
        return self._serialize_member(member)

    def delete_member(
        self,
        group_id: uuid.UUID,
        member_id: uuid.UUID,
        *,
        tenant_id: Optional[int],
    ) -> bool:
        group = self._repo.get_group(group_id, tenant_id=tenant_id)
        if not group:
            return False
        member = self._repo.get_member(group_id, member_id)
        if not member:
            return False
        self._repo.delete_member(member)
        return True

    # ── Netting Preview & Mode Comparison ────────────────────────────────

    def _leg_key(self, member: StrategyGroupMemberResponse) -> str:
        # Use role_key when unique among enabled members; fall back to strategy_id string
        return member.role_key if member.role_key != "custom" else str(member.strategy_id)

    def _build_default_intents(
        self,
        members: list[StrategyGroupMemberResponse],
        as_of: str,
    ) -> list[StrategyIntentInput]:
        """Synthesize equal-per-symbol intents from enabled members' DSL baskets."""
        out: list[StrategyIntentInput] = []
        for m in members:
            if not m.enabled or not m.symbols:
                continue
            per_sym = min(1.0, max(0.0, 1.0 / len(m.symbols)))
            for sym in m.symbols:
                out.append(
                    StrategyIntentInput(
                        strategy_id=m.strategy_id,
                        role_key=m.role_key,
                        symbol=sym,
                        target_weight=round(per_sym, 6),
                        action="BUY",
                        reason="synthesized from member DSL symbols",
                    )
                )
        return out

    def _resolve_intents(
        self,
        raw_inputs: list[StrategyIntentInput],
        members: list[StrategyGroupMemberResponse],
        as_of: str,
    ) -> tuple[list[StrategyIntent], dict[str, StrategyGroupMemberResponse], list[str]]:
        by_sid = {str(m.strategy_id): m for m in members}
        by_role: dict[str, StrategyGroupMemberResponse] = {}
        role_counts: dict[str, int] = {}
        for m in members:
            role_counts[m.role_key] = role_counts.get(m.role_key, 0) + 1
            by_role[m.role_key] = m

        leg_key_for_sid: dict[str, str] = {}
        leg_map: dict[str, StrategyGroupMemberResponse] = {}
        for m in members:
            if m.role_key != "custom" and role_counts.get(m.role_key, 0) == 1:
                lk = m.role_key
            else:
                lk = str(m.strategy_id)
            leg_key_for_sid[str(m.strategy_id)] = lk
            leg_map[lk] = m

        warnings: list[str] = []
        inputs = raw_inputs if raw_inputs else self._build_default_intents(members, as_of)
        if not raw_inputs:
            warnings.append("未传入实时意图，已基于启用成员 DSL 标的池生成等权演示意图")

        resolved: list[StrategyIntent] = []
        for inp in inputs:
            member = None
            if inp.strategy_id is not None:
                member = by_sid.get(str(inp.strategy_id))
            elif inp.role_key:
                member = by_role.get(inp.role_key)
            if member is None:
                warnings.append(f"忽略未归属成员的意图: {inp.symbol} ({inp.strategy_id or inp.role_key})")
                continue
            if not member.enabled:
                continue
            lk = leg_key_for_sid[str(member.strategy_id)]
            capped = min(float(inp.target_weight), float(member.max_weight_cap))
            resolved.append(
                StrategyIntent(
                    strategy_id=lk,
                    symbol=inp.symbol,
                    as_of=as_of,
                    target_weight=capped,
                    action=inp.action,
                    reason=inp.reason,
                    stop_px=inp.stop_px,
                    take_profit_px=inp.take_profit_px,
                )
            )
        return resolved, leg_map, warnings

    def _compute_mode_merge(
        self,
        *,
        group: StrategyGroup,
        mode: AllocationModeLiteral,
        intents: list[StrategyIntent],
        leg_map: dict[str, StrategyGroupMemberResponse],
        current_weights: dict[str, float],
        macro_regime: RegimeLiteral,
        slot_scale: float,
    ) -> tuple[dict[str, float], list[MergedOrderResponse], dict[str, float]]:
        enabled_keys = {k for k, m in leg_map.items() if m.enabled}
        router_cfg = group.router_config or {}
        bear_cap = float(router_cfg.get("bear_weight_cap", 0.5))
        matrix = router_cfg.get("weight_matrix") or SOFT_WEIGHT_MATRIX

        regime_weights: dict[str, float] | None = None
        custom_weights: dict[str, float] | None = None
        if mode == "equal_weight":
            n = max(1, len(enabled_keys))
            applied = {k: round(1.0 / n, 6) for k in sorted(enabled_keys)}
        elif mode == "soft_router":
            raw_rw = matrix.get(macro_regime) or SOFT_WEIGHT_MATRIX[macro_regime]
            regime_weights = {}
            for k in enabled_keys:
                rk = leg_map[k].role_key
                if rk in raw_rw:
                    rw = float(raw_rw[rk])
                elif k in raw_rw:
                    rw = float(raw_rw[k])
                elif rk == "core":
                    rw = min(1.0, float(raw_rw.get("bull", 0.0)) + float(raw_rw.get("range", 0.0)))
                elif rk == "satellite":
                    rw = float(raw_rw.get("range", 0.0))
                else:
                    rw = float(raw_rw.get("range", 0.0))
                regime_weights[k] = rw
            applied = {k: round(v, 6) for k, v in sorted(regime_weights.items())}
        elif mode == "custom_weight":
            custom_weights = {k: float(leg_map[k].base_weight) for k in enabled_keys}
            applied = {k: round(v, 6) for k, v in sorted(custom_weights.items())}
        else:  # shared_slot
            applied = {
                k: round(bear_cap if leg_map[k].role_key == "bear" else 1.0, 6)
                for k in sorted(enabled_keys)
            }
            # Pass explicit custom map? PortfolioMerger handles bear=bear_cap & others=1.0
            # when keys aren't overridden, so wrap into custom bear_cap semantics below.
            custom_weights = None

        orders = self._merger.merge(
            intents,
            mode=mode,
            regime_weights=regime_weights,
            custom_weights=custom_weights,
            current_weights=current_weights,
            slot_scale=slot_scale,
            max_symbol_weight=float(group.max_symbol_weight),
            max_gross_exposure=float(group.max_gross_exposure),
            bear_weight_cap=bear_cap,
            min_delta=float(group.min_rebalance_delta),
            include_strategies=enabled_keys if enabled_keys else set(),
        )

        # Compute unscaled total to report whether max_gross_exposure triggered scaling
        unscaled_orders = self._merger.merge(
            intents,
            mode=mode,
            regime_weights=regime_weights,
            custom_weights=custom_weights,
            current_weights=current_weights,
            slot_scale=slot_scale,
            max_symbol_weight=float(group.max_symbol_weight),
            max_gross_exposure=10.0,
            bear_weight_cap=bear_cap,
            min_delta=float(group.min_rebalance_delta),
            include_strategies=enabled_keys if enabled_keys else set(),
        )
        unscaled_total = sum(o.net_target_weight for o in unscaled_orders)
        net_total = sum(o.net_target_weight for o in orders)
        scaling = (net_total / unscaled_total) if unscaled_total > 1e-9 else 1.0

        # Measure real delta-level netting savings when legs push opposite sides of cur_w
        gross_intent_total = sum(o.gross_intent_weight for o in orders)
        netting_saved_total = sum(o.netting_saved_weight for o in orders)
        if not netting_saved_total and current_weights:
            for o in orders:
                # Approximate leg-level delta vs current share
                if len(o.contributors) >= 2:
                    cur = o.current_weight
                    per_leg_cur = cur / len(o.contributors)
                    leg_gross_delta = sum(abs(v - per_leg_cur) for v in o.contributors.values())
                    netting_saved_total += max(0.0, leg_gross_delta - abs(o.delta_weight))
        saved_denom = gross_intent_total if gross_intent_total > 1e-9 else 1.0
        metrics = {
            "gross_intent_total": round(gross_intent_total, 6),
            "net_exposure_total": round(net_total, 6),
            "netting_saved_total": round(netting_saved_total, 6),
            "netting_saved_pct": round((netting_saved_total / saved_denom) * 100.0, 2) if gross_intent_total > 1e-9 else 0.0,
            "cash_reserve": round(max(0.0, 1.0 - net_total), 6),
            "scaling_applied": round(min(1.0, scaling), 6),
        }
        order_responses = [
            MergedOrderResponse(
                symbol=o.symbol,
                net_target_weight=o.net_target_weight,
                current_weight=o.current_weight,
                delta_weight=o.delta_weight,
                action=o.action,
                gross_intent_weight=o.gross_intent_weight,
                netting_saved_weight=o.netting_saved_weight,
                contributors=o.contributors,
            )
            for o in orders
        ]
        return applied, order_responses, metrics

    def preview_rebalance(
        self,
        group_id: uuid.UUID,
        req: RebalancePreviewRequest,
        *,
        tenant_id: Optional[int],
        created_by: str = "api",
    ) -> Optional[RebalancePreviewResponse]:
        group = self._repo.get_group(group_id, tenant_id=tenant_id)
        if not group:
            return None
        members = [self._serialize_member(m) for m in self._repo.list_members(group_id)]
        as_of = req.as_of or datetime.now(timezone.utc).strftime("%Y-%m-%d")
        mode: AllocationModeLiteral = req.allocation_mode or group.allocation_mode  # type: ignore[assignment]
        macro_regime: RegimeLiteral = req.macro_regime or "RANGE"
        benchmark = self._infer_benchmark(group, members)

        intents, leg_map, warnings = self._resolve_intents(req.intents, members, as_of)
        if any(m.enabled and m.role_key == "bear" for m in members):
            warnings.append("检测到启用了 Bear 抄底腿：4票历史回测中 Bear 腿独立亏损 -6.7%，建议对比关闭后的效果")
        if mode == "soft_router":
            warnings.append("宏观软路由为可选 Overlay，建议同时对比 shared_slot 与 equal_weight 模式")

        applied, orders, metrics = self._compute_mode_merge(
            group=group,
            mode=mode,
            intents=intents,
            leg_map=leg_map,
            current_weights=req.current_weights,
            macro_regime=macro_regime,
            slot_scale=req.slot_scale,
        )

        run_id: Optional[uuid.UUID] = None
        if req.persist:
            run = StrategyGroupRebalanceRun(
                tenant_id=group.tenant_id,
                group_id=group.id,
                mode="preview",
                allocation_mode=mode,
                as_of=as_of,
                macro_regime=macro_regime if mode == "soft_router" else None,
                regime_snapshot={"benchmark_symbol": benchmark, "macro_regime": macro_regime, "weights": applied}
                if mode == "soft_router"
                else None,
                intents_snapshot=[
                    {"strategy_id": it.strategy_id, "symbol": it.symbol, "target_weight": it.target_weight, "action": it.action}
                    for it in intents
                ],
                merged_orders=[o.model_dump() for o in orders],
                metrics_summary=metrics,
                status="completed",
                created_by=created_by,
            )
            self._repo.add_run(run)
            run_id = run.id

        return RebalancePreviewResponse(
            run_id=run_id,
            group_id=group.id,
            allocation_mode=mode,
            as_of=as_of,
            resolved_benchmark_symbol=benchmark,
            macro_regime=macro_regime if mode == "soft_router" else None,
            applied_leg_weights=applied,
            orders=orders,
            gross_intent_total=metrics["gross_intent_total"],
            net_exposure_total=metrics["net_exposure_total"],
            netting_saved_total=metrics["netting_saved_total"],
            netting_saved_pct=metrics["netting_saved_pct"],
            cash_reserve=metrics["cash_reserve"],
            scaling_applied=metrics["scaling_applied"],
            warnings=warnings,
        )

    def compare_modes(
        self,
        group_id: uuid.UUID,
        req: CompareModesRequest,
        *,
        tenant_id: Optional[int],
        created_by: str = "api",
    ) -> Optional[CompareModesResponse]:
        group = self._repo.get_group(group_id, tenant_id=tenant_id)
        if not group:
            return None
        members = [self._serialize_member(m) for m in self._repo.list_members(group_id)]
        as_of = req.as_of or datetime.now(timezone.utc).strftime("%Y-%m-%d")
        benchmark = self._infer_benchmark(group, members)
        intents, leg_map, warnings = self._resolve_intents(req.intents, members, as_of)

        all_modes: list[AllocationModeLiteral] = ["shared_slot", "equal_weight", "soft_router", "custom_weight"]
        items: list[ModeComparisonItem] = []
        for m in all_modes:
            applied, orders, metrics = self._compute_mode_merge(
                group=group,
                mode=m,
                intents=intents,
                leg_map=leg_map,
                current_weights=req.current_weights,
                macro_regime=req.macro_regime,
                slot_scale=req.slot_scale,
            )
            counts = {"BUY": 0, "SELL": 0, "HOLD": 0}
            for o in orders:
                counts[o.action] = counts.get(o.action, 0) + 1
            items.append(
                ModeComparisonItem(
                    allocation_mode=m,
                    label=MODE_LABELS[m],
                    applied_leg_weights=applied,
                    gross_intent_total=metrics["gross_intent_total"],
                    net_exposure_total=metrics["net_exposure_total"],
                    netting_saved_total=metrics["netting_saved_total"],
                    netting_saved_pct=metrics["netting_saved_pct"],
                    cash_reserve=metrics["cash_reserve"],
                    scaling_applied=metrics["scaling_applied"],
                    action_counts=counts,
                    orders=orders,
                    note=MODE_NOTES[m],
                )
            )

        leg_attribution: list[dict[str, Any]] = []
        for lk, mem in leg_map.items():
            leg_intents = [it for it in intents if it.strategy_id == lk]
            leg_attribution.append(
                {
                    "leg_key": lk,
                    "strategy_id": str(mem.strategy_id),
                    "strategy_name": mem.strategy_name,
                    "role_key": mem.role_key,
                    "enabled": mem.enabled,
                    "base_weight": mem.base_weight,
                    "max_weight_cap": mem.max_weight_cap,
                    "intent_count": len(leg_intents),
                    "raw_weight_sum": round(sum(it.target_weight for it in leg_intents), 4),
                    "symbols": sorted({it.symbol for it in leg_intents}),
                }
            )

        run_id: Optional[uuid.UUID] = None
        if req.persist:
            run = StrategyGroupRebalanceRun(
                tenant_id=group.tenant_id,
                group_id=group.id,
                mode="compare",
                allocation_mode=group.allocation_mode,
                as_of=as_of,
                macro_regime=req.macro_regime,
                regime_snapshot={"benchmark_symbol": benchmark, "macro_regime": req.macro_regime},
                intents_snapshot=[
                    {"strategy_id": it.strategy_id, "symbol": it.symbol, "target_weight": it.target_weight, "action": it.action}
                    for it in intents
                ],
                merged_orders=[it.model_dump(exclude={"orders"}) for it in items],
                metrics_summary={
                    "compared_modes": [it.allocation_mode for it in items],
                    "leg_count": len(leg_attribution),
                },
                status="completed",
                created_by=created_by,
            )
            self._repo.add_run(run)
            run_id = run.id

        return CompareModesResponse(
            run_id=run_id,
            group_id=group.id,
            as_of=as_of,
            resolved_benchmark_symbol=benchmark,
            macro_regime=req.macro_regime,
            modes=items,
            leg_attribution=leg_attribution,
            warnings=warnings,
        )

    def list_runs(
        self,
        group_id: uuid.UUID,
        *,
        tenant_id: Optional[int],
        limit: int = 20,
        offset: int = 0,
    ) -> Optional[list[RebalanceRunSummaryResponse]]:
        group = self._repo.get_group(group_id, tenant_id=tenant_id)
        if not group:
            return None
        runs = self._repo.list_runs(group_id, limit=limit, offset=offset)
        return [self._serialize_run(r) for r in runs]
