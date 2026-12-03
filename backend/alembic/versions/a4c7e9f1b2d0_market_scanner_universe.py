"""market scanner universe snapshots, profiles, and hits

Revision ID: a4c7e9f1b2d0
Revises: f3b8d9a1c2e5
Create Date: 2026-12-03 22:08:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a4c7e9f1b2d0"
down_revision: Union[str, Sequence[str], None] = "f3b8d9a1c2e5"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "market_universe_snapshots",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("market_id", sa.String(length=24), nullable=False, server_default="crypto"),
        sa.Column("exchange", sa.String(length=32), nullable=False, server_default="binance"),
        sa.Column("symbol", sa.String(length=32), nullable=False),
        sa.Column("quote_asset", sa.String(length=16), nullable=False, server_default="USDT"),
        sa.Column("price", sa.Float(), nullable=False, server_default="0"),
        sa.Column("change_24h_pct", sa.Float(), nullable=False, server_default="0"),
        sa.Column("quote_volume_24h", sa.Float(), nullable=False, server_default="0"),
        sa.Column("spread_bps", sa.Float(), nullable=False, server_default="0"),
        sa.Column("funding_rate", sa.Float(), nullable=True),
        sa.Column("volume_ratio", sa.Float(), nullable=False, server_default="1"),
        sa.Column("captured_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_market_universe_snapshots_market_id", "market_universe_snapshots", ["market_id"])
    op.create_index("ix_market_universe_snapshots_exchange", "market_universe_snapshots", ["exchange"])
    op.create_index("ix_market_universe_snapshots_symbol", "market_universe_snapshots", ["symbol"])
    op.create_index("ix_market_universe_snapshots_captured_at", "market_universe_snapshots", ["captured_at"])
    op.create_index(
        "ix_universe_snap_mkt_ex_sym_ts",
        "market_universe_snapshots",
        ["market_id", "exchange", "symbol", "captured_at"],
    )

    op.create_table(
        "market_scanner_profiles",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Integer(), nullable=True),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("preset_id", sa.String(length=48), nullable=False, server_default="volume_surge"),
        sa.Column("market_id", sa.String(length=24), nullable=False, server_default="crypto"),
        sa.Column("exchange", sa.String(length=32), nullable=False, server_default="binance"),
        sa.Column("quote_asset", sa.String(length=16), nullable=False, server_default="USDT"),
        sa.Column("min_24h_volume", sa.Float(), nullable=False, server_default="10000000"),
        sa.Column("max_spread_bps", sa.Float(), nullable=False, server_default="25"),
        sa.Column("exclude_stables", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("top_k", sa.Integer(), nullable=False, server_default="12"),
        sa.Column("cooldown_minutes", sa.Integer(), nullable=False, server_default="30"),
        sa.Column("auto_signal", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("auto_paper", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("enabled", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("last_run_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_hit_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_market_scanner_profiles_tenant_id", "market_scanner_profiles", ["tenant_id"])
    op.create_index("ix_market_scanner_profiles_preset_id", "market_scanner_profiles", ["preset_id"])
    op.create_index("ix_market_scanner_profiles_enabled", "market_scanner_profiles", ["enabled"])

    op.create_table(
        "market_scanner_hits",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Integer(), nullable=True),
        sa.Column("profile_id", sa.Uuid(), nullable=True),
        sa.Column("preset_id", sa.String(length=48), nullable=False, server_default="volume_surge"),
        sa.Column("market_id", sa.String(length=24), nullable=False, server_default="crypto"),
        sa.Column("exchange", sa.String(length=32), nullable=False, server_default="binance"),
        sa.Column("symbol", sa.String(length=32), nullable=False),
        sa.Column("direction", sa.String(length=16), nullable=False, server_default="long"),
        sa.Column("score", sa.Float(), nullable=False, server_default="0"),
        sa.Column("price", sa.Float(), nullable=False, server_default="0"),
        sa.Column("change_24h_pct", sa.Float(), nullable=False, server_default="0"),
        sa.Column("quote_volume_24h", sa.Float(), nullable=False, server_default="0"),
        sa.Column("spread_bps", sa.Float(), nullable=False, server_default="0"),
        sa.Column("funding_rate", sa.Float(), nullable=True),
        sa.Column("volume_ratio", sa.Float(), nullable=False, server_default="1"),
        sa.Column("tags", sa.JSON(), nullable=False),
        sa.Column("metrics", sa.JSON(), nullable=False),
        sa.Column("signal_id", sa.String(length=64), nullable=True),
        sa.Column("detected_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["profile_id"], ["market_scanner_profiles.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_market_scanner_hits_tenant_id", "market_scanner_hits", ["tenant_id"])
    op.create_index("ix_market_scanner_hits_profile_id", "market_scanner_hits", ["profile_id"])
    op.create_index("ix_market_scanner_hits_preset_id", "market_scanner_hits", ["preset_id"])
    op.create_index("ix_market_scanner_hits_symbol", "market_scanner_hits", ["symbol"])
    op.create_index("ix_market_scanner_hits_signal_id", "market_scanner_hits", ["signal_id"])
    op.create_index("ix_market_scanner_hits_detected_at", "market_scanner_hits", ["detected_at"])
    op.create_index("ix_scanner_hits_tenant_detected", "market_scanner_hits", ["tenant_id", "detected_at"])
    op.create_index("ix_scanner_hits_symbol_preset", "market_scanner_hits", ["symbol", "preset_id"])

    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        for table in ("market_scanner_profiles", "market_scanner_hits"):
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
        for table in ("market_scanner_hits", "market_scanner_profiles"):
            op.execute(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY")
            op.execute(f"DROP POLICY IF EXISTS tenant_isolation_{table} ON {table}")

    op.drop_index("ix_scanner_hits_symbol_preset", table_name="market_scanner_hits")
    op.drop_index("ix_scanner_hits_tenant_detected", table_name="market_scanner_hits")
    op.drop_index("ix_market_scanner_hits_detected_at", table_name="market_scanner_hits")
    op.drop_index("ix_market_scanner_hits_signal_id", table_name="market_scanner_hits")
    op.drop_index("ix_market_scanner_hits_symbol", table_name="market_scanner_hits")
    op.drop_index("ix_market_scanner_hits_preset_id", table_name="market_scanner_hits")
    op.drop_index("ix_market_scanner_hits_profile_id", table_name="market_scanner_hits")
    op.drop_index("ix_market_scanner_hits_tenant_id", table_name="market_scanner_hits")
    op.drop_table("market_scanner_hits")

    op.drop_index("ix_market_scanner_profiles_enabled", table_name="market_scanner_profiles")
    op.drop_index("ix_market_scanner_profiles_preset_id", table_name="market_scanner_profiles")
    op.drop_index("ix_market_scanner_profiles_tenant_id", table_name="market_scanner_profiles")
    op.drop_table("market_scanner_profiles")

    op.drop_index("ix_universe_snap_mkt_ex_sym_ts", table_name="market_universe_snapshots")
    op.drop_index("ix_market_universe_snapshots_captured_at", table_name="market_universe_snapshots")
    op.drop_index("ix_market_universe_snapshots_symbol", table_name="market_universe_snapshots")
    op.drop_index("ix_market_universe_snapshots_exchange", table_name="market_universe_snapshots")
    op.drop_index("ix_market_universe_snapshots_market_id", table_name="market_universe_snapshots")
    op.drop_table("market_universe_snapshots")
