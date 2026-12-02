"""paper signal positions table

Revision ID: f3b8d9a1c2e5
Revises: e7a9c1b2d3f4
Create Date: 2026-12-02 20:10:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "f3b8d9a1c2e5"
down_revision: Union[str, Sequence[str], None] = "e7a9c1b2d3f4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "paper_signal_positions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Integer(), nullable=True),
        sa.Column("signal_id", sa.Uuid(), nullable=False),
        sa.Column("symbol", sa.String(length=32), nullable=False),
        sa.Column("source_type", sa.String(length=64), nullable=False),
        sa.Column("case_id", sa.String(length=64), nullable=True),
        sa.Column("side", sa.String(length=16), nullable=False),
        sa.Column("entry_price", sa.Float(), nullable=False),
        sa.Column("current_price", sa.Float(), nullable=False),
        sa.Column("stop_loss", sa.Float(), nullable=True),
        sa.Column("take_profit", sa.Float(), nullable=True),
        sa.Column("size_usdt", sa.Float(), nullable=False, server_default="1000"),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="open"),
        sa.Column("exit_price", sa.Float(), nullable=True),
        sa.Column("exit_reason", sa.String(length=64), nullable=True),
        sa.Column("pnl_pct", sa.Float(), nullable=False, server_default="0"),
        sa.Column("pnl_usdt", sa.Float(), nullable=False, server_default="0"),
        sa.Column("opened_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("closed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["signal_id"], ["signal_identity.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_paper_signal_positions_tenant_id", "paper_signal_positions", ["tenant_id"])
    op.create_index("ix_paper_signal_positions_signal_id", "paper_signal_positions", ["signal_id"])
    op.create_index("ix_paper_signal_positions_symbol", "paper_signal_positions", ["symbol"])
    op.create_index("ix_paper_signal_positions_status", "paper_signal_positions", ["status"])
    op.create_index("ix_paper_signal_tenant_status", "paper_signal_positions", ["tenant_id", "status"])

    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute(
            """
            CREATE POLICY tenant_isolation_paper_signal_positions
              ON paper_signal_positions
              USING (
                tenant_id IS NULL OR tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::int
              )
              WITH CHECK (
                tenant_id IS NULL OR tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::int
              )
            """
        )
        op.execute("ALTER TABLE paper_signal_positions ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute("ALTER TABLE paper_signal_positions DISABLE ROW LEVEL SECURITY")
        op.execute("DROP POLICY IF EXISTS tenant_isolation_paper_signal_positions ON paper_signal_positions")
    op.drop_index("ix_paper_signal_tenant_status", table_name="paper_signal_positions")
    op.drop_index("ix_paper_signal_positions_status", table_name="paper_signal_positions")
    op.drop_index("ix_paper_signal_positions_symbol", table_name="paper_signal_positions")
    op.drop_index("ix_paper_signal_positions_signal_id", table_name="paper_signal_positions")
    op.drop_index("ix_paper_signal_positions_tenant_id", table_name="paper_signal_positions")
    op.drop_table("paper_signal_positions")
