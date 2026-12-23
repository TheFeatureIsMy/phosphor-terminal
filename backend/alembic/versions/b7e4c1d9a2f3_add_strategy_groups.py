"""add strategy groups, members, and rebalance runs tables with RLS

Revision ID: b7e4c1d9a2f3
Revises: a4c7e9f1b2d0
Create Date: 2026-12-23 15:22:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "b7e4c1d9a2f3"
down_revision: Union[str, Sequence[str], None] = "a4c7e9f1b2d0"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

RLS_TABLES = (
    ("strategy_groups", "tenant_isolation_strategy_groups"),
    ("strategy_group_members", "tenant_isolation_strategy_group_members"),
    ("strategy_group_rebalance_runs", "tenant_isolation_strategy_group_rebalance_runs"),
)


def upgrade() -> None:
    op.create_table(
        "strategy_groups",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Integer(), nullable=True),
        sa.Column("name", sa.String(length=128), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("allocation_mode", sa.String(length=24), nullable=False, server_default="shared_slot"),
        sa.Column("benchmark_symbol", sa.String(length=32), nullable=True),
        sa.Column("capital_pool_id", sa.Uuid(), nullable=True),
        sa.Column("max_gross_exposure", sa.Float(), nullable=False, server_default="1.0"),
        sa.Column("max_symbol_weight", sa.Float(), nullable=False, server_default="0.25"),
        sa.Column("min_rebalance_delta", sa.Float(), nullable=False, server_default="0.005"),
        sa.Column("router_config", sa.JSON(), nullable=True),
        sa.Column("status", sa.String(length=16), nullable=False, server_default="draft"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["capital_pool_id"], ["capital_pools.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_strategy_groups_tenant_id", "strategy_groups", ["tenant_id"])

    op.create_table(
        "strategy_group_members",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Integer(), nullable=True),
        sa.Column("group_id", sa.Uuid(), nullable=False),
        sa.Column("strategy_id", sa.Uuid(), nullable=False),
        sa.Column("strategy_version_id", sa.Uuid(), nullable=True),
        sa.Column("role_key", sa.String(length=24), nullable=False, server_default="custom"),
        sa.Column("enabled", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("base_weight", sa.Float(), nullable=False, server_default="1.0"),
        sa.Column("max_weight_cap", sa.Float(), nullable=False, server_default="1.0"),
        sa.Column("priority", sa.Integer(), nullable=False, server_default="100"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["group_id"], ["strategy_groups.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["strategy_id"], ["strategies_v2.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["strategy_version_id"], ["strategy_versions.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("group_id", "strategy_id", name="uq_strategy_group_member"),
    )
    op.create_index("ix_strategy_group_members_tenant_id", "strategy_group_members", ["tenant_id"])
    op.create_index("ix_strategy_group_members_group_id", "strategy_group_members", ["group_id"])
    op.create_index("ix_strategy_group_members_strategy_id", "strategy_group_members", ["strategy_id"])

    op.create_table(
        "strategy_group_rebalance_runs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Integer(), nullable=True),
        sa.Column("group_id", sa.Uuid(), nullable=False),
        sa.Column("mode", sa.String(length=16), nullable=False),
        sa.Column("allocation_mode", sa.String(length=24), nullable=False),
        sa.Column("as_of", sa.String(length=32), nullable=False),
        sa.Column("macro_regime", sa.String(length=16), nullable=True),
        sa.Column("regime_snapshot", sa.JSON(), nullable=True),
        sa.Column("intents_snapshot", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("merged_orders", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("metrics_summary", sa.JSON(), nullable=False, server_default="{}"),
        sa.Column("status", sa.String(length=16), nullable=False, server_default="completed"),
        sa.Column("created_by", sa.String(length=128), nullable=False, server_default="api"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["group_id"], ["strategy_groups.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_strategy_group_rebalance_runs_tenant_id", "strategy_group_rebalance_runs", ["tenant_id"])
    op.create_index("ix_strategy_group_rebalance_runs_group_id", "strategy_group_rebalance_runs", ["group_id"])
    op.create_index(
        "ix_sg_runs_group_created",
        "strategy_group_rebalance_runs",
        ["group_id", sa.text("created_at DESC")],
    )

    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        for table, policy in RLS_TABLES:
            op.execute(
                f"""
                CREATE POLICY {policy} ON {table}
                  USING (
                    tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::int
                  )
                  WITH CHECK (
                    tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::int
                  )
                """
            )
            op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        for table, policy in reversed(RLS_TABLES):
            op.execute(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY")
            op.execute(f"DROP POLICY IF EXISTS {policy} ON {table}")

    op.drop_index("ix_sg_runs_group_created", table_name="strategy_group_rebalance_runs")
    op.drop_index("ix_strategy_group_rebalance_runs_group_id", table_name="strategy_group_rebalance_runs")
    op.drop_index("ix_strategy_group_rebalance_runs_tenant_id", table_name="strategy_group_rebalance_runs")
    op.drop_table("strategy_group_rebalance_runs")

    op.drop_index("ix_strategy_group_members_strategy_id", table_name="strategy_group_members")
    op.drop_index("ix_strategy_group_members_group_id", table_name="strategy_group_members")
    op.drop_index("ix_strategy_group_members_tenant_id", table_name="strategy_group_members")
    op.drop_table("strategy_group_members")

    op.drop_index("ix_strategy_groups_tenant_id", table_name="strategy_groups")
    op.drop_table("strategy_groups")
