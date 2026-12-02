"""Hotspots & X (Twitter) live catalyst feed router."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.security.deps import get_current_tenant_id
from app.services.hotspots_service import HotspotsService

router = APIRouter(prefix="/api/v2/hotspots", tags=["hotspots"])

_hotspots_svc = HotspotsService()


def _tenant_int(raw: str | None) -> int | None:
    try:
        return int(raw) if raw is not None else None
    except (TypeError, ValueError):
        return None


@router.get("/feed")
async def get_hotspots_feed(
    symbol: str | None = Query(None, description="Optional symbol filter e.g. SOL/USDT"),
    source: str | None = Query(None, description="Optional source prefix e.g. x_, cryptopanic"),
    limit: int = Query(30, ge=1, le=100),
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    """Return real-time breaking crypto news + X catalyst stream with FinBERT sentiment & heat scores."""
    return await _hotspots_svc.get_feed(
        db,
        _tenant_int(tenant_raw),
        symbol=symbol,
        source=source,
        limit=limit,
    )
