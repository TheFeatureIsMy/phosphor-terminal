"""ORM models for whole-market universe snapshots, saved scanners, and opportunity hits."""
from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Index, Integer, JSON, String, func
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base, TimestampMixin, UUIDMixin


class MarketUniverseSnapshot(UUIDMixin, Base):
    """Shared cross-market ticker & factor snapshot row (no tenant PII)."""

    __tablename__ = "market_universe_snapshots"

    market_id: Mapped[str] = mapped_column(String(24), nullable=False, default="crypto", index=True)
    exchange: Mapped[str] = mapped_column(String(32), nullable=False, default="binance", index=True)
    symbol: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    quote_asset: Mapped[str] = mapped_column(String(16), nullable=False, default="USDT")
    price: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    change_24h_pct: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    quote_volume_24h: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    spread_bps: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    funding_rate: Mapped[float | None] = mapped_column(Float, nullable=True)
    volume_ratio: Mapped[float] = mapped_column(Float, nullable=False, default=1.0)
    captured_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False, index=True,
    )

    __table_args__ = (
        Index("ix_universe_snap_mkt_ex_sym_ts", "market_id", "exchange", "symbol", "captured_at"),
    )


class MarketScannerProfile(UUIDMixin, TimestampMixin, Base):
    """Tenant-scoped continuous market scanner configuration."""

    __tablename__ = "market_scanner_profiles"

    tenant_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("tenants.id", ondelete="SET NULL"), nullable=True, index=True,
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    preset_id: Mapped[str] = mapped_column(String(48), nullable=False, default="volume_surge", index=True)
    market_id: Mapped[str] = mapped_column(String(24), nullable=False, default="crypto")
    exchange: Mapped[str] = mapped_column(String(32), nullable=False, default="binance")
    quote_asset: Mapped[str] = mapped_column(String(16), nullable=False, default="USDT")
    min_24h_volume: Mapped[float] = mapped_column(Float, nullable=False, default=10_000_000.0)
    max_spread_bps: Mapped[float] = mapped_column(Float, nullable=False, default=25.0)
    exclude_stables: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    top_k: Mapped[int] = mapped_column(Integer, nullable=False, default=12)
    cooldown_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=30)
    auto_signal: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    auto_paper: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, index=True)
    last_run_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_hit_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)


class MarketScannerHit(UUIDMixin, Base):
    """Persisted opportunity discovered by a full-market scanner pass."""

    __tablename__ = "market_scanner_hits"

    tenant_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("tenants.id", ondelete="SET NULL"), nullable=True, index=True,
    )
    profile_id: Mapped[uuid.UUID | None] = mapped_column(
        PG_UUID(as_uuid=True), ForeignKey("market_scanner_profiles.id", ondelete="SET NULL"),
        nullable=True, index=True,
    )
    preset_id: Mapped[str] = mapped_column(String(48), nullable=False, default="volume_surge", index=True)
    market_id: Mapped[str] = mapped_column(String(24), nullable=False, default="crypto")
    exchange: Mapped[str] = mapped_column(String(32), nullable=False, default="binance")
    symbol: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    direction: Mapped[str] = mapped_column(String(16), nullable=False, default="long")
    score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    price: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    change_24h_pct: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    quote_volume_24h: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    spread_bps: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    funding_rate: Mapped[float | None] = mapped_column(Float, nullable=True)
    volume_ratio: Mapped[float] = mapped_column(Float, nullable=False, default=1.0)
    tags: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    metrics: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    signal_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    detected_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False, index=True,
    )

    __table_args__ = (
        Index("ix_scanner_hits_tenant_detected", "tenant_id", "detected_at"),
        Index("ix_scanner_hits_symbol_preset", "symbol", "preset_id"),
    )
