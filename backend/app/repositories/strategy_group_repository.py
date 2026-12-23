"""Repository for tenant-scoped StrategyGroup, member legs, and rebalance audit runs."""
from __future__ import annotations

import uuid
from typing import Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.domain.strategy_group import (
    StrategyGroup,
    StrategyGroupMember,
    StrategyGroupRebalanceRun,
)


class StrategyGroupRepository:
    def __init__(self, db: Session) -> None:
        self._db = db

    def list_groups(
        self,
        *,
        tenant_id: Optional[int] = None,
        status: Optional[str] = None,
        limit: int = 50,
        offset: int = 0,
    ) -> list[StrategyGroup]:
        stmt = select(StrategyGroup)
        if tenant_id is None:
            stmt = stmt.where(StrategyGroup.tenant_id.is_(None))
        else:
            stmt = stmt.where(StrategyGroup.tenant_id == tenant_id)
        if status:
            stmt = stmt.where(StrategyGroup.status == status)
        stmt = stmt.order_by(StrategyGroup.created_at.desc()).offset(offset).limit(limit)
        return list(self._db.scalars(stmt).all())

    def get_group(
        self,
        group_id: uuid.UUID,
        *,
        tenant_id: Optional[int] = None,
        check_tenant: bool = True,
    ) -> Optional[StrategyGroup]:
        group = self._db.get(StrategyGroup, group_id)
        if not group:
            return None
        if check_tenant and group.tenant_id != tenant_id:
            return None
        return group

    def create_group(self, group: StrategyGroup) -> StrategyGroup:
        self._db.add(group)
        self._db.flush()
        return group

    def delete_group(self, group: StrategyGroup) -> None:
        self._db.delete(group)
        self._db.flush()

    def list_members(self, group_id: uuid.UUID) -> list[StrategyGroupMember]:
        stmt = (
            select(StrategyGroupMember)
            .where(StrategyGroupMember.group_id == group_id)
            .order_by(StrategyGroupMember.priority.asc(), StrategyGroupMember.created_at.asc())
        )
        return list(self._db.scalars(stmt).all())

    def get_member(
        self,
        group_id: uuid.UUID,
        member_id: uuid.UUID,
    ) -> Optional[StrategyGroupMember]:
        member = self._db.get(StrategyGroupMember, member_id)
        if not member or member.group_id != group_id:
            return None
        return member

    def get_member_by_strategy(
        self,
        group_id: uuid.UUID,
        strategy_id: uuid.UUID,
    ) -> Optional[StrategyGroupMember]:
        stmt = select(StrategyGroupMember).where(
            StrategyGroupMember.group_id == group_id,
            StrategyGroupMember.strategy_id == strategy_id,
        )
        return self._db.scalar(stmt)

    def add_member(self, member: StrategyGroupMember) -> StrategyGroupMember:
        self._db.add(member)
        self._db.flush()
        return member

    def delete_member(self, member: StrategyGroupMember) -> None:
        self._db.delete(member)
        self._db.flush()

    def add_run(self, run: StrategyGroupRebalanceRun) -> StrategyGroupRebalanceRun:
        self._db.add(run)
        self._db.flush()
        return run

    def list_runs(
        self,
        group_id: uuid.UUID,
        *,
        limit: int = 20,
        offset: int = 0,
    ) -> list[StrategyGroupRebalanceRun]:
        stmt = (
            select(StrategyGroupRebalanceRun)
            .where(StrategyGroupRebalanceRun.group_id == group_id)
            .order_by(StrategyGroupRebalanceRun.created_at.desc())
            .offset(offset)
            .limit(limit)
        )
        return list(self._db.scalars(stmt).all())

    def latest_run(self, group_id: uuid.UUID) -> Optional[StrategyGroupRebalanceRun]:
        stmt = (
            select(StrategyGroupRebalanceRun)
            .where(StrategyGroupRebalanceRun.group_id == group_id)
            .order_by(StrategyGroupRebalanceRun.created_at.desc())
            .limit(1)
        )
        return self._db.scalar(stmt)

    def has_execution_runs(self, group_id: uuid.UUID) -> bool:
        stmt = (
            select(StrategyGroupRebalanceRun.id)
            .where(
                StrategyGroupRebalanceRun.group_id == group_id,
                StrategyGroupRebalanceRun.mode.in_(("paper", "live")),
            )
            .limit(1)
        )
        return self._db.scalar(stmt) is not None
