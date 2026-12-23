"""Multi-strategy portfolio container, member legs, and rebalance audit runs."""
from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    JSON as JSONB,
    String,
    Text,
    UniqueConstraint,
    event,
    func,
    select,
    text,
)
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base, TimestampMixin, UUIDMixin


class StrategyGroup(UUIDMixin, TimestampMixin, Base):
    """First-class multi-strategy portfolio container with pluggable allocation mode."""

    __tablename__ = "strategy_groups"

    tenant_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("tenants.id", ondelete="SET NULL"), nullable=True, index=True,
    )
    name: Mapped[str] = mapped_column(String(128), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    allocation_mode: Mapped[str] = mapped_column(
        String(24), nullable=False, server_default="shared_slot",
    )
    benchmark_symbol: Mapped[str | None] = mapped_column(String(32))
    capital_pool_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("capital_pools.id", ondelete="SET NULL"), nullable=True,
    )
    max_gross_exposure: Mapped[float] = mapped_column(
        Float, nullable=False, server_default="1.0",
    )
    max_symbol_weight: Mapped[float] = mapped_column(
        Float, nullable=False, server_default="0.25",
    )
    min_rebalance_delta: Mapped[float] = mapped_column(
        Float, nullable=False, server_default="0.005",
    )
    router_config: Mapped[dict | None] = mapped_column(JSONB)
    status: Mapped[str] = mapped_column(
        String(16), nullable=False, server_default="draft",
    )


class StrategyGroupMember(UUIDMixin, TimestampMixin, Base):
    """Independent sub-strategy leg belonging to a StrategyGroup."""

    __tablename__ = "strategy_group_members"

    tenant_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("tenants.id", ondelete="SET NULL"), nullable=True, index=True,
    )
    group_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("strategy_groups.id", ondelete="CASCADE"), nullable=False, index=True,
    )
    strategy_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("strategies_v2.id", ondelete="CASCADE"), nullable=False, index=True,
    )
    strategy_version_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("strategy_versions.id", ondelete="SET NULL"), nullable=True,
    )
    role_key: Mapped[str] = mapped_column(String(24), nullable=False, server_default="custom")
    enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))
    base_weight: Mapped[float] = mapped_column(Float, nullable=False, server_default="1.0")
    max_weight_cap: Mapped[float] = mapped_column(Float, nullable=False, server_default="1.0")
    priority: Mapped[int] = mapped_column(Integer, nullable=False, server_default="100")

    __table_args__ = (
        UniqueConstraint("group_id", "strategy_id", name="uq_strategy_group_member"),
    )


class StrategyGroupRebalanceRun(UUIDMixin, Base):
    """Audit snapshot of a preview, mode-comparison, paper, or live group rebalance."""

    __tablename__ = "strategy_group_rebalance_runs"

    tenant_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("tenants.id", ondelete="SET NULL"), nullable=True, index=True,
    )
    group_id: Mapped[uuid.UUID] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("strategy_groups.id", ondelete="CASCADE"), nullable=False, index=True,
    )
    mode: Mapped[str] = mapped_column(String(16), nullable=False)  # preview|compare|paper|live
    allocation_mode: Mapped[str] = mapped_column(String(24), nullable=False)
    as_of: Mapped[str] = mapped_column(String(32), nullable=False)
    macro_regime: Mapped[str | None] = mapped_column(String(16))
    regime_snapshot: Mapped[dict | None] = mapped_column(JSONB)
    intents_snapshot: Mapped[list] = mapped_column(JSONB, nullable=False, server_default="[]")
    merged_orders: Mapped[list] = mapped_column(JSONB, nullable=False, server_default="[]")
    metrics_summary: Mapped[dict] = mapped_column(JSONB, nullable=False, server_default="{}")
    status: Mapped[str] = mapped_column(String(16), nullable=False, server_default="completed")
    created_by: Mapped[str] = mapped_column(String(128), nullable=False, server_default="api")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(),
    )

    __table_args__ = (
        Index("ix_sg_runs_group_created", "group_id", created_at.desc()),
    )


def _backfill_group_tenant(mapper, connection, target) -> None:
    if target.tenant_id is not None or target.group_id is None:
        return
    target.tenant_id = connection.execute(
        select(StrategyGroup.tenant_id).where(StrategyGroup.id == target.group_id)
    ).scalar()


event.listen(StrategyGroupMember, "before_insert", _backfill_group_tenant)
event.listen(StrategyGroupRebalanceRun, "before_insert", _backfill_group_tenant)
