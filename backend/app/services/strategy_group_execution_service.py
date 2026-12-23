"""Phase 2 safety-gated execution service for StrategyGroup rebalance commands."""
from __future__ import annotations

import logging
import uuid
from datetime import datetime, timezone
from typing import Any, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.domain.execution import StrategyRun
from app.domain.risk import CapitalPool
from app.domain.strategy_group import (
    StrategyGroup,
    StrategyGroupRebalanceRun,
)
from app.repositories.strategy_group_repository import StrategyGroupRepository
from app.schemas.strategy_group import (
    RebalancePreviewRequest,
    StrategyGroupDispatchRequest,
    StrategyGroupDispatchResponse,
    StrategyGroupSafetyStatus,
)
from app.services.account_risk_firewall import AccountRiskFirewall
from app.services.command_bus import CommandBusService
from app.services.strategy_group_service import StrategyGroupService
from app.services.trade_intent_service import TradeIntentService

logger = logging.getLogger(__name__)


class StrategyGroupExecutionBlockedError(Exception):
    """Raised when safety gates reject a StrategyGroup rebalance dispatch."""

    def __init__(self, message: str, *, status_code: int = 409, safety: StrategyGroupSafetyStatus | None = None):
        super().__init__(message)
        self.status_code = status_code
        self.safety = safety


class StrategyGroupExecutionService:
    def __init__(self, db: Session) -> None:
        self._db = db
        self._repo = StrategyGroupRepository(db)
        self._group_svc = StrategyGroupService(db)

    def evaluate_safety_gates(
        self,
        group: StrategyGroup,
        *,
        mode: str,
        tenant_id: Optional[int],
    ) -> StrategyGroupSafetyStatus:
        reasons: list[str] = []
        locks = AccountRiskFirewall.current_locks(tenant_id=tenant_id)
        manual_block_active = bool(locks)
        if manual_block_active:
            reasons.append("AccountRiskFirewall manual block active: BUY/ADD entries will be blocked; SELL/de-risk allowed")

        group_paused_or_archived = group.status in ("paused", "archived")
        if group_paused_or_archived:
            reasons.append(f"StrategyGroup status is '{group.status}'; resume/activate before dispatching")

        # Check active member StrategyRuns in case EmergencyStop paused versions/stopped runs
        members = self._repo.list_members(group.id)
        enabled_version_ids = [m.strategy_version_id for m in members if m.enabled and m.strategy_version_id]
        active_runs = 0
        if enabled_version_ids:
            active_runs = len(
                list(
                    self._db.scalars(
                        select(StrategyRun.id).where(
                            StrategyRun.strategy_version_id.in_(enabled_version_ids),
                            StrategyRun.status.in_(("created", "starting", "running")),
                        )
                    ).all()
                )
            )

        live_gate_ok = True
        if mode == "live":
            if not settings.live_small_enabled:
                live_gate_ok = False
                reasons.append("LIVE_SMALL_ENABLED is false; live rebalance dispatch is disabled")
            if not group.capital_pool_id:
                live_gate_ok = False
                reasons.append("Live dispatch requires a bound capital_pool_id (pool_type=live_small)")
            else:
                pool = self._db.get(CapitalPool, group.capital_pool_id)
                if not pool or pool.pool_type != "live_small":
                    live_gate_ok = False
                    reasons.append("Bound capital_pool_id must have pool_type='live_small'")

        blocked_all = group_paused_or_archived or (mode == "live" and not live_gate_ok)
        new_entries_allowed = (not blocked_all) and (not manual_block_active)
        return StrategyGroupSafetyStatus(
            allowed=not blocked_all,
            new_entries_allowed=new_entries_allowed,
            manual_block_active=manual_block_active,
            live_gate_ok=live_gate_ok,
            active_member_runs=active_runs,
            lock_details=locks,
            reasons=reasons,
        )

    def dispatch_rebalance(
        self,
        group_id: uuid.UUID,
        req: StrategyGroupDispatchRequest,
        *,
        tenant_id: Optional[int],
        requested_by: str = "api",
    ) -> Optional[StrategyGroupDispatchResponse]:
        group = self._repo.get_group(group_id, tenant_id=tenant_id)
        if not group:
            return None
        safety = self.evaluate_safety_gates(group, mode=req.mode, tenant_id=tenant_id)
        if not safety.allowed:
            code = 403 if req.mode == "live" and not safety.live_gate_ok else 409
            raise StrategyGroupExecutionBlockedError(
                "; ".join(safety.reasons) or "Safety gate blocked rebalance dispatch",
                status_code=code,
                safety=safety,
            )

        as_of = req.as_of or datetime.now(timezone.utc).strftime("%Y-%m-%d")
        idem_key = req.idempotency_key or (
            f"sg-rebalance:{group.id}:{req.mode}:{as_of}:{req.allocation_mode or group.allocation_mode}"
        )
        payload: dict[str, Any] = {
            "group_id": str(group.id),
            "mode": req.mode,
            "allocation_mode": req.allocation_mode or group.allocation_mode,
            "macro_regime": req.macro_regime,
            "as_of": as_of,
            "current_weights": req.current_weights,
            "intents": [i.model_dump(mode="json") for i in req.intents],
            "slot_scale": req.slot_scale,
            "tenant_id": tenant_id,
        }
        bus = CommandBusService(self._db)
        cmd, created = bus.enqueue(
            command_type="rebalance_strategy_group",
            aggregate_type="strategy_group",
            aggregate_id=group.id,
            payload=payload,
            idempotency_key=idem_key,
            requested_by=requested_by,
            tenant_id=tenant_id,
        )
        return StrategyGroupDispatchResponse(
            command_id=cmd.id,
            group_id=group.id,
            mode=req.mode,
            status=cmd.status,
            idempotency_key=idem_key,
            deduplicated=not created,
            safety=safety,
        )

    def execute_rebalance_payload(
        self,
        *,
        group_id: uuid.UUID,
        payload: dict[str, Any],
        tenant_id: Optional[int],
        created_by: str = "command_worker",
    ) -> dict[str, Any]:
        """Worker-side execution: safety check -> net -> TradeIntent submission / audit run."""
        group = self._repo.get_group(group_id, tenant_id=tenant_id, check_tenant=(tenant_id is not None))
        if not group:
            raise RuntimeError(f"StrategyGroup {group_id} not found")

        mode = str(payload.get("mode") or "paper")
        safety = self.evaluate_safety_gates(group, mode=mode, tenant_id=group.tenant_id)
        as_of = str(payload.get("as_of") or datetime.now(timezone.utc).strftime("%Y-%m-%d"))
        alloc_mode = str(payload.get("allocation_mode") or group.allocation_mode)

        if not safety.allowed:
            run = StrategyGroupRebalanceRun(
                tenant_id=group.tenant_id,
                group_id=group.id,
                mode=mode,
                allocation_mode=alloc_mode,
                as_of=as_of,
                macro_regime=payload.get("macro_regime"),
                intents_snapshot=[],
                merged_orders=[],
                metrics_summary={
                    "safety": safety.model_dump(),
                    "blocked_reason": "; ".join(safety.reasons),
                },
                status="blocked",
                created_by=created_by,
            )
            self._repo.add_run(run)
            return {
                "run_id": str(run.id),
                "group_id": str(group.id),
                "status": "blocked",
                "reasons": safety.reasons,
            }

        prev_req = RebalancePreviewRequest(
            as_of=as_of,
            allocation_mode=alloc_mode,  # type: ignore[arg-type]
            macro_regime=payload.get("macro_regime"),
            current_weights=payload.get("current_weights") or {},
            intents=payload.get("intents") or [],
            slot_scale=float(payload.get("slot_scale") or 1.0),
            persist=False,
        )
        preview = self._group_svc.preview_rebalance(
            group.id, prev_req, tenant_id=group.tenant_id, created_by=created_by,
        )
        if preview is None:
            raise RuntimeError(f"Failed to compute preview for StrategyGroup {group_id}")

        # Pick an active StrategyRun belonging to an enabled member (never fabricate fake FreqtradeRuns)
        members = self._repo.list_members(group.id)
        active_run: StrategyRun | None = None
        for m in members:
            if not m.enabled or not m.strategy_version_id:
                continue
            found = self._db.scalars(
                select(StrategyRun)
                .where(
                    StrategyRun.strategy_version_id == m.strategy_version_id,
                    StrategyRun.status.in_(("created", "starting", "running")),
                )
                .limit(1)
            ).first()
            if found:
                active_run = found
                break

        intent_svc = TradeIntentService(self._db)
        submitted_intents: list[dict[str, Any]] = []
        blocked_entries: list[str] = []
        skipped_no_run: list[str] = []
        intent_mode = "live_small" if mode == "live" else "dry_run"

        for order in preview.orders:
            if order.action == "HOLD" or abs(order.delta_weight) < float(group.min_rebalance_delta):
                continue
            if order.action == "BUY" and not safety.new_entries_allowed:
                blocked_entries.append(order.symbol)
                continue
            if active_run is None:
                skipped_no_run.append(order.symbol)
                continue
            try:
                res = intent_svc.submit_intent(
                    strategy_run_id=active_run.id,
                    strategy_version_id=active_run.strategy_version_id,
                    symbol=order.symbol,
                    side=order.action.lower(),
                    requested_position_pct=round(abs(order.delta_weight), 6),
                    mode=intent_mode,
                    reasoning=f"StrategyGroup({group.name}) {alloc_mode} net rebalance",
                )
                submitted_intents.append({
                    "symbol": order.symbol,
                    "side": order.action.lower(),
                    "intent_id": str(res.intent.id),
                    "decision": res.decision.decision,
                    "final_position_pct": float(res.decision.final_position_pct),
                    "order_id": str(res.order.id) if res.order else None,
                })
            except Exception as exc:  # pragma: no cover - defensive logging per order
                logger.exception("Failed submitting TradeIntent for %s in group %s", order.symbol, group.id)
                skipped_no_run.append(f"{order.symbol}:{exc}")

        metrics = {
            "gross_intent_total": preview.gross_intent_total,
            "net_exposure_total": preview.net_exposure_total,
            "netting_saved_total": preview.netting_saved_total,
            "netting_saved_pct": preview.netting_saved_pct,
            "cash_reserve": preview.cash_reserve,
            "scaling_applied": preview.scaling_applied,
            "submitted_intent_count": len(submitted_intents),
            "blocked_entry_symbols": blocked_entries,
            "skipped_no_active_run": skipped_no_run,
            "safety": safety.model_dump(),
        }
        run_status = "completed"
        if blocked_entries and not submitted_intents and not skipped_no_run:
            run_status = "blocked"

        run = StrategyGroupRebalanceRun(
            tenant_id=group.tenant_id,
            group_id=group.id,
            mode=mode,
            allocation_mode=alloc_mode,
            as_of=as_of,
            macro_regime=preview.macro_regime,
            regime_snapshot={"benchmark_symbol": preview.resolved_benchmark_symbol, "weights": preview.applied_leg_weights},
            intents_snapshot=submitted_intents,
            merged_orders=[o.model_dump() for o in preview.orders],
            metrics_summary=metrics,
            status=run_status,
            created_by=created_by,
        )
        self._repo.add_run(run)
        return {
            "run_id": str(run.id),
            "group_id": str(group.id),
            "status": run_status,
            "submitted_intent_count": len(submitted_intents),
            "blocked_entry_symbols": blocked_entries,
            "skipped_no_active_run": skipped_no_run,
            "netting_saved_pct": preview.netting_saved_pct,
        }
