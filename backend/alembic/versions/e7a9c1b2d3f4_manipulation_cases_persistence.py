"""manipulation cases and training samples persistence

Revision ID: e7a9c1b2d3f4
Revises: fd21514d0c2c
Create Date: 2026-11-30 17:15:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "e7a9c1b2d3f4"
down_revision: Union[str, Sequence[str], None] = "fd21514d0c2c"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "manipulation_cases",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Integer(), nullable=True),
        sa.Column("symbol", sa.String(length=32), nullable=False),
        sa.Column("market", sa.String(length=16), nullable=False, server_default="crypto"),
        sa.Column("manipulation_type", sa.String(length=16), nullable=False),
        sa.Column("lifecycle_stage", sa.String(length=32), nullable=False, server_default="suspected"),
        sa.Column("confidence", sa.Float(), nullable=False, server_default="0"),
        sa.Column("evidence", sa.JSON(), nullable=False),
        sa.Column("evidence_layers", sa.JSON(), nullable=True),
        sa.Column("timeline", sa.JSON(), nullable=False),
        sa.Column("outcome", sa.JSON(), nullable=False),
        sa.Column("similar_cases", sa.JSON(), nullable=False),
        sa.Column("auto_discovered", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("source", sa.String(length=32), nullable=False, server_default="rule_engine"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_manipulation_cases_tenant_id", "manipulation_cases", ["tenant_id"])
    op.create_index("ix_manipulation_cases_symbol", "manipulation_cases", ["symbol"])
    op.create_index("ix_manipulation_cases_type", "manipulation_cases", ["manipulation_type"])
    op.create_index("ix_manipulation_cases_stage", "manipulation_cases", ["lifecycle_stage"])

    op.create_table(
        "manipulation_training_samples",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Integer(), nullable=True),
        sa.Column("case_id", sa.String(length=64), nullable=False),
        sa.Column("symbol", sa.String(length=32), nullable=False),
        sa.Column("market", sa.String(length=16), nullable=False, server_default="crypto"),
        sa.Column("manipulation_type", sa.String(length=16), nullable=False),
        sa.Column("lifecycle_stage", sa.String(length=32), nullable=False),
        sa.Column("next_stage", sa.String(length=32), nullable=False, server_default=""),
        sa.Column("feature_vector", sa.JSON(), nullable=False),
        sa.Column("available_layers", sa.JSON(), nullable=False),
        sa.Column("outcome", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_manipulation_samples_tenant_id", "manipulation_training_samples", ["tenant_id"])
    op.create_index("ix_manipulation_samples_case_id", "manipulation_training_samples", ["case_id"])

    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        for table in ("manipulation_cases", "manipulation_training_samples"):
            op.execute(
                f"""
                CREATE POLICY tenant_isolation_{table}
                  ON {table}
                  USING (
                    tenant_id IS NULL OR tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::int
                  )
                  WITH CHECK (
                    tenant_id IS NULL OR tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::int
                  )
                """
            )
            op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        for table in ("manipulation_training_samples", "manipulation_cases"):
            op.execute(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY")
            op.execute(f"DROP POLICY IF EXISTS tenant_isolation_{table} ON {table}")

    op.drop_index("ix_manipulation_samples_case_id", table_name="manipulation_training_samples")
    op.drop_index("ix_manipulation_samples_tenant_id", table_name="manipulation_training_samples")
    op.drop_table("manipulation_training_samples")

    op.drop_index("ix_manipulation_cases_stage", table_name="manipulation_cases")
    op.drop_index("ix_manipulation_cases_type", table_name="manipulation_cases")
    op.drop_index("ix_manipulation_cases_symbol", table_name="manipulation_cases")
    op.drop_index("ix_manipulation_cases_tenant_id", table_name="manipulation_cases")
    op.drop_table("manipulation_cases")
