"""Shadow Strategy Validation Service — DSL validation + incremental backtest
for ShadowStrategyDraft instances.
"""
from __future__ import annotations

import logging
import uuid
from dataclasses import asdict
from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.domain.enums import ShadowStrategyStatus, CommandType
from app.domain.shadow_strategy import ShadowStrategyDraft
from app.domain.strategy import StrategyVersion
from app.services.command_bus import CommandBusService
from app.services.dsl_hasher import compute_dsl_hash
from app.services.dsl_patch import DSLPatchService
from app.services.dsl_validator import DSLValidator

logger = logging.getLogger(__name__)

_patch_svc = DSLPatchService()
_dsl_validator = DSLValidator()


class ShadowStrategyValidationService:
    """Validates shadow strategy drafts — static DSL checks + backtest."""

    def validate(
        self,
        db_session: Session,
        draft_id: uuid.UUID,
    ) -> dict:
        """Run static DSL validation on the patched DSL.

        1. Load draft + target version DSL
        2. Apply patch
        3. Recompute dsl_hash
        4. Run DSLValidator
        5. Update draft.validation_state and draft.status
        6. Return validation report
        """
        draft = db_session.get(ShadowStrategyDraft, draft_id)
        if draft is None:
            raise ValueError(f"ShadowStrategyDraft {draft_id} not found")

        target_version = db_session.get(StrategyVersion, draft.target_strategy_version_id)
        if target_version is None:
            raise ValueError(
                f"Target StrategyVersion {draft.target_strategy_version_id} not found"
            )

        # Apply patch
        target_dsl = target_version.rule_dsl or {}
        patch_ops = draft.dsl_patch or []
        patched_dsl = _patch_svc.apply_patch(target_dsl, patch_ops)

        # Recompute hash
        patched_dsl.pop("dsl_hash", None)
        patched_dsl["dsl_hash"] = compute_dsl_hash(patched_dsl)

        # Validate
        report = _dsl_validator.validate(patched_dsl)

        validation_state = {
            "valid": report.valid,
            "error_count": report.error_count,
            "warning_count": report.warning_count,
            "safe_hold_required": report.safe_hold_required,
            "safe_hold_reasons": report.safe_hold_reasons,
            "errors": [
                {"code": e.code, "path": e.path, "message": e.message, "severity": e.severity}
                for e in report.errors
            ],
            "warnings": [
                {"code": w.code, "path": w.path, "message": w.message, "severity": w.severity}
                for w in report.warnings
            ],
            "patched_dsl_hash": patched_dsl.get("dsl_hash", ""),
            "validated_at": datetime.now(timezone.utc).isoformat(),
        }

        draft.validation_state = validation_state
        if report.valid:
            draft.status = ShadowStrategyStatus.VALIDATED.value
        # If invalid, keep current status but store the report

        db_session.flush()

        logger.info(
            "Validated ShadowStrategyDraft %s — valid=%s, errors=%d, warnings=%d",
            draft_id, report.valid, report.error_count, report.warning_count,
        )

        return validation_state

    def run_incremental_backtest(
        self,
        db_session: Session,
        draft_id: uuid.UUID,
    ) -> dict:
        """Enqueue an incremental backtest for the patched DSL.

        1. Load draft, verify status is validated
        2. Apply patch to target DSL
        3. Create a backtest command via CommandBus
        4. Update draft.backtest_id
        5. Return backtest command info
        """
        draft = db_session.get(ShadowStrategyDraft, draft_id)
        if draft is None:
            raise ValueError(f"ShadowStrategyDraft {draft_id} not found")

        if draft.status not in (
            ShadowStrategyStatus.GENERATED.value,
            ShadowStrategyStatus.VALIDATED.value,
        ):
            raise ValueError(
                f"Draft {draft_id} status is '{draft.status}', "
                f"expected 'generated' or 'validated' for backtest"
            )

        target_version = db_session.get(StrategyVersion, draft.target_strategy_version_id)
        if target_version is None:
            raise ValueError(
                f"Target StrategyVersion {draft.target_strategy_version_id} not found"
            )

        # Apply patch
        target_dsl = target_version.rule_dsl or {}
        patch_ops = draft.dsl_patch or []
        patched_dsl = _patch_svc.apply_patch(target_dsl, patch_ops)
        patched_dsl.pop("dsl_hash", None)
        patched_dsl["dsl_hash"] = compute_dsl_hash(patched_dsl)

        # Enqueue backtest command
        cmd_bus = CommandBusService(db_session)
        idempotency_key = f"shadow_backtest:{draft_id}"

        payload = {
            "shadow_strategy_draft_id": str(draft_id),
            "strategy_id": str(draft.target_strategy_id),
            "source_version_id": str(draft.target_strategy_version_id),
            "patched_dsl": patched_dsl,
            "symbols": patched_dsl.get("symbols", []),
            "timerange": patched_dsl.get("backtest_timerange", "20240101-"),
        }

        cmd, created = cmd_bus.enqueue(
            command_type=CommandType.START_BACKTEST.value,
            aggregate_type="shadow_strategy_draft",
            aggregate_id=draft.id,
            payload=payload,
            idempotency_key=idempotency_key,
            requested_by="shadow_strategy_validation",
        )

        # Enqueue a matching baseline backtest if none exists yet for target_version
        from app.models.strategy import BacktestRun

        existing_baseline = db_session.query(BacktestRun).filter(
            (BacktestRun.strategy_version_uuid == draft.target_strategy_version_id)
            | (BacktestRun.dsl_hash == target_version.dsl_hash)
        ).first()
        baseline_cmd_id = None
        if existing_baseline is None:
            base_payload = {
                "strategy_id": str(draft.target_strategy_id),
                "source_version_id": str(draft.target_strategy_version_id),
                "patched_dsl": target_dsl,
                "symbols": target_dsl.get("symbols", []),
                "timerange": target_dsl.get("backtest_timerange", "20240101-"),
            }
            base_cmd, _ = cmd_bus.enqueue(
                command_type=CommandType.START_BACKTEST.value,
                aggregate_type="strategy_version",
                aggregate_id=target_version.id,
                payload=base_payload,
                idempotency_key=f"baseline_backtest:{draft.target_strategy_version_id}",
                requested_by="shadow_strategy_validation",
            )
            baseline_cmd_id = str(base_cmd.id)

        state = dict(draft.validation_state or {})
        if baseline_cmd_id:
            state["baseline_command_id"] = baseline_cmd_id
        draft.validation_state = state
        draft.backtest_id = cmd.id
        db_session.flush()

        logger.info(
            "Enqueued incremental backtest for ShadowStrategyDraft %s — command=%s (created=%s)",
            draft_id, cmd.id, created,
        )

        return {
            "draft_id": str(draft_id),
            "backtest_command_id": str(cmd.id),
            "command_created": created,
            "command_status": cmd.status,
            "idempotency_key": idempotency_key,
        }

    def get_comparison(
        self,
        db_session: Session,
        draft_id: uuid.UUID,
    ) -> dict:
        """Compare latest baseline vs shadow BacktestRun metrics for a draft."""
        from app.models.strategy import BacktestRun

        draft = db_session.get(ShadowStrategyDraft, draft_id)
        if draft is None:
            raise ValueError(f"ShadowStrategyDraft {draft_id} not found")

        target_version = db_session.get(StrategyVersion, draft.target_strategy_version_id)
        patched_hash = (draft.validation_state or {}).get("patched_dsl_hash")

        def _metrics(run: BacktestRun | None) -> dict | None:
            if run is None:
                return None
            return {
                "id": run.id,
                "status": run.status,
                "win_rate": float(run.win_rate or 0),
                "max_drawdown": float(run.max_drawdown or 0),
                "sharpe_ratio": float(run.sharpe_ratio or 0),
                "total_return": float(run.total_return or 0),
                "profit_factor": float(run.profit_factor or 0),
                "total_trades": int(run.total_trades or 0),
            }

        baseline_cmd_id = (draft.validation_state or {}).get("baseline_command_id")
        base_q = db_session.query(BacktestRun)
        if target_version is not None:
            filters = [
                BacktestRun.strategy_version_uuid == draft.target_strategy_version_id,
                BacktestRun.dsl_hash == target_version.dsl_hash,
            ]
            if baseline_cmd_id:
                filters.append(BacktestRun.command_id == baseline_cmd_id)
            from sqlalchemy import or_
            base_run = base_q.filter(or_(*filters)).order_by(BacktestRun.id.desc()).first()
        else:
            base_run = None

        shadow_run = None
        if draft.backtest_id or patched_hash:
            from sqlalchemy import or_
            s_filters = []
            if draft.backtest_id:
                s_filters.append(BacktestRun.command_id == str(draft.backtest_id))
            if patched_hash:
                s_filters.append(BacktestRun.dsl_hash == patched_hash)
            shadow_run = db_session.query(BacktestRun).filter(or_(*s_filters)).order_by(BacktestRun.id.desc()).first()

        base_m = _metrics(base_run)
        shadow_m = _metrics(shadow_run)
        deltas = None
        if base_m and shadow_m:
            deltas = {
                "win_rate": round(shadow_m["win_rate"] - base_m["win_rate"], 4),
                "max_drawdown": round(shadow_m["max_drawdown"] - base_m["max_drawdown"], 4),
                "sharpe_ratio": round(shadow_m["sharpe_ratio"] - base_m["sharpe_ratio"], 4),
                "total_return": round(shadow_m["total_return"] - base_m["total_return"], 4),
                "profit_factor": round(shadow_m["profit_factor"] - base_m["profit_factor"], 4),
            }

        return {
            "draft_id": str(draft_id),
            "baseline": base_m,
            "shadow": shadow_m,
            "deltas": deltas,
        }
