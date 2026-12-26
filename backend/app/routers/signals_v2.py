"""Signal Center v2 API — create, list, detail, lifecycle, conflict, aggregate, & Paper positions."""
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.security.deps import get_current_tenant_id
from app.services.order_ticket_notifier import push_signal_order_ticket
from app.services.paper_signal_service import PaperSignalService
from app.services.signal_service import SignalService
from app.schemas.signal_v2 import (
    SignalCreate, SignalSummary, SignalView, SignalTransitionRequest,
    SignalConflictCheckRequest, SignalConflictCheckResponse,
    SignalAggregateRequest, SignalAggregateResponse,
)

router = APIRouter(prefix="/api/v2/signals", tags=["signals-v2"])


def _tenant_int(raw: str | None) -> int | None:
    try:
        return int(raw) if raw is not None else None
    except (TypeError, ValueError):
        return None


class ObservePaperRequest(BaseModel):
    entry_price: float | None = None
    size_usdt: float = 1000.0


class ClosePaperRequest(BaseModel):
    exit_price: float | None = None
    reason: str = "manual_close"


class PushOrderTicketRequest(BaseModel):
    channels: list[str] | None = None
    entry_price: float | None = None


@router.get("/paper-positions")
def list_paper_positions(
    status: str | None = Query(None, description="open | closed"),
    refresh: bool = Query(False, description="Mark-to-market open positions using live prices"),
    limit: int = Query(100, ge=1, le=200),
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    svc = PaperSignalService(db)
    positions = svc.list_positions(
        tenant_id=_tenant_int(tenant_raw),
        status=status,
        refresh_prices=refresh,
        limit=limit,
    )
    if refresh:
        db.commit()
    return {"positions": positions, "total": len(positions)}


@router.post("/paper-positions/refresh")
def refresh_paper_positions(
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    summary = PaperSignalService(db).refresh_open_positions(tenant_id=_tenant_int(tenant_raw))
    db.commit()
    return summary


@router.get("/source-stats")
def get_signal_source_stats(
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    return PaperSignalService(db).source_stats(tenant_id=_tenant_int(tenant_raw))


@router.post("", status_code=201, response_model=SignalSummary)
async def create_signal(
    body: SignalCreate,
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    svc = SignalService(db)
    signal = svc.create_signal(body.model_dump())
    try:
        payload = svc._repo.get_payload(signal.id)
        await push_signal_order_ticket(
            db,
            signal,
            payload,
            tenant_id=_tenant_int(tenant_raw),
            force=False,
        )
    except Exception:
        pass
    db.commit()
    return signal


@router.get("", response_model=list[SignalSummary])
def list_signals(
    source_type: str | None = None,
    symbol: str | None = None,
    direction: str | None = None,
    status: str | None = None,
    risk_level: str | None = None,
    days: int = Query(default=7, ge=1, le=90),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
):
    svc = SignalService(db)
    return svc.list_signals(
        source_type=source_type, symbol=symbol, direction=direction,
        status=status, risk_level=risk_level, days=days,
        limit=limit, offset=offset,
    )


@router.get("/{signal_id}", response_model=SignalView)
def get_signal(signal_id: uuid.UUID, db: Session = Depends(get_db)):
    svc = SignalService(db)
    result = svc.get_signal_detail(signal_id)
    if not result:
        raise HTTPException(status_code=404, detail="Signal not found")
    return result


@router.post("/{signal_id}/transition", response_model=SignalSummary)
def transition_signal(signal_id: uuid.UUID, body: SignalTransitionRequest, db: Session = Depends(get_db)):
    svc = SignalService(db)
    try:
        signal = svc.transition_status(signal_id, body.target_status, body.reason)
    except ValueError as e:
        raise HTTPException(status_code=409, detail=str(e))
    db.commit()
    return signal


@router.post("/{signal_id}/archive", response_model=SignalSummary)
def archive_signal(signal_id: uuid.UUID, db: Session = Depends(get_db)):
    svc = SignalService(db)
    try:
        signal = svc.archive_signal(signal_id)
    except ValueError as e:
        raise HTTPException(status_code=409, detail=str(e))
    db.commit()
    return signal


@router.post("/{signal_id}/publish-to-strategy", status_code=201)
def publish_to_strategy(signal_id: uuid.UUID, db: Session = Depends(get_db)):
    svc = SignalService(db)
    try:
        result = svc.publish_to_strategy(signal_id)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    db.commit()
    return result


@router.post("/{signal_id}/observe-paper", response_model=SignalSummary)
def observe_paper(
    signal_id: uuid.UUID,
    body: ObservePaperRequest | None = None,
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    svc = SignalService(db)
    try:
        signal = svc.observe_paper(
            signal_id,
            tenant_id=_tenant_int(tenant_raw),
            entry_price=body.entry_price if body else None,
            size_usdt=body.size_usdt if body else 1000.0,
        )
    except ValueError as e:
        raise HTTPException(status_code=409, detail=str(e))
    db.commit()
    return signal


@router.post("/{signal_id}/close-paper")
def close_paper_position(
    signal_id: uuid.UUID,
    body: ClosePaperRequest | None = None,
    db: Session = Depends(get_db),
):
    svc = PaperSignalService(db)
    try:
        pos = svc.close_position(
            signal_id,
            exit_price=body.exit_price if body else None,
            reason=body.reason if body else "manual_close",
        )
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    db.commit()
    return PaperSignalService.to_dict(pos)


@router.post("/conflict-check", response_model=SignalConflictCheckResponse)
def conflict_check(body: SignalConflictCheckRequest, db: Session = Depends(get_db)):
    svc = SignalService(db)
    result = svc.conflict_check(body.symbol, body.direction)
    return result


@router.post("/aggregate", response_model=SignalAggregateResponse)
def aggregate_signals(body: SignalAggregateRequest, db: Session = Depends(get_db)):
    svc = SignalService(db)
    result = svc.aggregate(symbols=body.symbols, group_by=body.group_by)
    return result


@router.post("/{signal_id}/push-order-ticket")
async def push_signal_ticket(
    signal_id: uuid.UUID,
    body: PushOrderTicketRequest | None = None,
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    """Build a structured manual order ticket for this signal and push via chosen notification channels."""
    svc = SignalService(db)
    sig = svc._repo.get_by_id(signal_id)
    if sig is None:
        raise HTTPException(status_code=404, detail="Signal not found")
    payload = svc._repo.get_payload(signal_id)
    res = await push_signal_order_ticket(
        db,
        sig,
        payload,
        tenant_id=_tenant_int(tenant_raw),
        channels=body.channels if body else None,
        entry_price=body.entry_price if body else None,
        force=True,
    )
    db.commit()
    return res


@router.get("/{signal_id}/next-actions")
def get_signal_next_actions(signal_id: uuid.UUID, db: Session = Depends(get_db)):
    """Return available next actions for a signal based on its current status."""
    svc = SignalService(db)
    detail = svc.get_signal_detail(signal_id)
    if not detail:
        raise HTTPException(status_code=404, detail="Signal not found")

    status = detail.get("status", "") if isinstance(detail, dict) else getattr(detail, "status", "")

    actions = []
    if status == "pending":
        actions = [
            {"type": "transition_active", "enabled": True, "label": "激活"},
            {"type": "reject", "enabled": True, "label": "拒绝"},
        ]
    elif status == "active":
        actions = [
            {"type": "create_strategy_draft", "enabled": True, "label": "生成策略草稿"},
            {"type": "observe_in_dryrun", "enabled": True, "label": "加入 dry-run 观察"},
            {"type": "publish_to_strategy", "enabled": True, "label": "发布到策略"},
            {"type": "reject", "enabled": True, "label": "拒绝"},
        ]
    elif status in ("used_in_strategy", "executed"):
        actions = [
            {"type": "archive", "enabled": True, "label": "归档"},
        ]

    return {"signal_id": str(signal_id), "status": status, "next_actions": actions}
