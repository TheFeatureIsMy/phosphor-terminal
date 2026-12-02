"""Manipulation Radar — v2.5 ERD §Phase07 + Case/Training Persistence."""
import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, Float, Integer, String, Text, func
from sqlalchemy import JSON as JSONB
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database.base import Base, UUIDMixin


class ManipulationScore(UUIDMixin, Base):
    __tablename__ = "manipulation_scores"

    symbol: Mapped[str] = mapped_column(String(32), nullable=False)
    timeframe: Mapped[str] = mapped_column(String(8), nullable=False)
    scores: Mapped[dict] = mapped_column(JSONB, nullable=False)
    risk_level: Mapped[str] = mapped_column(String(16), nullable=False)
    features: Mapped[dict | None] = mapped_column(JSONB)
    reasoning: Mapped[str | None] = mapped_column(Text)
    data_quality: Mapped[dict | None] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ManipulationCaseRecord(UUIDMixin, Base):
    __tablename__ = "manipulation_cases"

    tenant_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    symbol: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    market: Mapped[str] = mapped_column(String(16), nullable=False, default="crypto")
    manipulation_type: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    lifecycle_stage: Mapped[str] = mapped_column(String(32), nullable=False, default="suspected", index=True)
    confidence: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    evidence: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    evidence_layers: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    timeline: Mapped[list] = mapped_column(JSONB, nullable=False, default=list)
    outcome: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    similar_cases: Mapped[list] = mapped_column(JSONB, nullable=False, default=list)
    auto_discovered: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    source: Mapped[str] = mapped_column(String(32), nullable=False, default="rule_engine")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class ManipulationTrainingSampleRecord(UUIDMixin, Base):
    __tablename__ = "manipulation_training_samples"

    tenant_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    case_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    symbol: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    market: Mapped[str] = mapped_column(String(16), nullable=False, default="crypto")
    manipulation_type: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    lifecycle_stage: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    next_stage: Mapped[str] = mapped_column(String(32), nullable=False, default="")
    feature_vector: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    available_layers: Mapped[list] = mapped_column(JSONB, nullable=False, default=list)
    outcome: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
