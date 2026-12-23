"""RebalanceStrategyGroupHandler — executes a safety-gated StrategyGroup rebalance."""
from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy.orm import Session

from app.domain.command import CommandBusCommand
from app.services.strategy_group_execution_service import StrategyGroupExecutionService
from app.workers.handlers import CommandHandler


class RebalanceStrategyGroupHandler(CommandHandler):
    def execute(self, command: CommandBusCommand, session: Session) -> dict[str, Any]:
        payload = dict(command.payload or {})
        raw_gid = str(command.aggregate_id or payload.get("group_id") or "")
        if not raw_gid:
            raise RuntimeError("rebalance_strategy_group missing group_id")
        group_id = uuid.UUID(raw_gid)
        tenant_id = command.tenant_id if command.tenant_id is not None else payload.get("tenant_id")
        svc = StrategyGroupExecutionService(session)
        return svc.execute_rebalance_payload(
            group_id=group_id,
            payload=payload,
            tenant_id=tenant_id,
            created_by=f"worker:{command.id}",
        )
