from datetime import datetime, timezone
import logging

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.domain.order import ExecutionOrder
from app.models.user import User
from app.schemas.api import OrderResponse, PositionResponse
from app.security.deps import get_current_tenant_id, get_optional_user, parse_tenant_int
from app.services.freqtrade_db import freqtrade_db

router = APIRouter(prefix="/api", tags=["orders"])
logger = logging.getLogger(__name__)


def _tenant_execution_orders(db: Session, tenant_id: int | None, limit: int) -> list[ExecutionOrder]:
    if tenant_id is None:
        return []
    return (
        db.query(ExecutionOrder)
        .filter(ExecutionOrder.tenant_id == tenant_id)
        .order_by(ExecutionOrder.last_synced_at.desc())
        .limit(limit)
        .all()
    )


@router.get("/orders", response_model=list[OrderResponse])
def list_orders(
    limit: int = Query(default=50, ge=1, le=500),
    db: Session = Depends(get_db),
    user: User | None = Depends(get_optional_user),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    if settings.auth_required and (user is None or not user.is_superuser):
        tid = parse_tenant_int(tenant_raw)
        rows = _tenant_execution_orders(db, tid, limit)
        ds = {"source": "tenant_execution_orders", "simulated": False, "available": True, "detail": None}
        out: list[OrderResponse] = []
        for idx, r in enumerate(rows, start=1):
            px = float(r.price) if r.price is not None else None
            qty = float(r.amount) if r.amount is not None else 0.0
            fee_cost = float((r.fee or {}).get("cost") or 0.0) if isinstance(r.fee, dict) else 0.0
            out.append(OrderResponse(
                id=idx,
                strategy_id=1,
                symbol=r.symbol,
                side=r.side,
                order_type=r.order_type or "market",
                quantity=qty,
                price=px,
                filled_price=px,
                fee=fee_cost,
                slippage=0.0,
                timestamp=r.opened_at or r.last_synced_at or datetime.now(timezone.utc),
                status=r.status,
                profit=None,
                pnl_pct=None,
                data_source=ds,
            ))
        return out

    try:
        trades = freqtrade_db.get_trades(limit=limit)
    except Exception as e:
        logger.exception("freqtrade_db.get_trades failed: %s", e)
        raise HTTPException(
            status_code=503,
            detail={
                "state": "data_source_unavailable",
                "reason_codes": ["data_source_unavailable", type(e).__name__],
            },
        )

    if not trades:
        return []

    source = freqtrade_db.source_status()
    for trade in trades:
        trade["data_source"] = source

    result = []
    for t in trades:
        result.append(OrderResponse(
            id=t["id"],
            strategy_id=t.get("strategy_id", 1),
            symbol=t["symbol"],
            side=t["side"],
            order_type=t.get("order_type", "market"),
            quantity=t.get("quantity", 0),
            price=t.get("price"),
            filled_price=t.get("filled_price"),
            fee=t.get("fee", 0) or 0,
            slippage=t.get("slippage", 0) or 0,
            timestamp=t["timestamp"],
            status=t["status"],
            profit=t.get("profit"),
            pnl_pct=t.get("pnl_pct"),
            data_source=t.get("data_source"),
        ))
    return result


@router.get("/positions", response_model=list[PositionResponse])
def list_positions(
    db: Session = Depends(get_db),
    user: User | None = Depends(get_optional_user),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    if settings.auth_required and (user is None or not user.is_superuser):
        tid = parse_tenant_int(tenant_raw)
        rows = [r for r in _tenant_execution_orders(db, tid, 100) if r.status == "open"]
        ds = {"source": "tenant_execution_orders", "simulated": False, "available": True, "detail": None}
        out: list[PositionResponse] = []
        for idx, r in enumerate(rows, start=1):
            px = float(r.price) if r.price is not None else 0.0
            qty = float(r.filled_amount or r.amount or 0.0)
            out.append(PositionResponse(
                id=idx,
                user_id=user.id if user else 1,
                strategy_id=None,
                symbol=r.symbol,
                side="short" if r.side == "sell" else "long",
                quantity=qty,
                avg_price=px,
                unrealized_pnl=0.0,
                stop_loss_price=None,
                take_profit_price=None,
                status=r.status,
                opened_at=r.opened_at or r.last_synced_at or datetime.now(timezone.utc),
                closed_at=r.closed_at,
                data_source=ds,
            ))
        return out

    try:
        trades = freqtrade_db.get_open_trades()
    except Exception as e:
        logger.exception("freqtrade_db.get_open_trades failed: %s", e)
        raise HTTPException(
            status_code=503,
            detail={
                "state": "data_source_unavailable",
                "reason_codes": ["data_source_unavailable", type(e).__name__],
            },
        )

    if not trades:
        return []

    source = freqtrade_db.source_status()
    for trade in trades:
        trade["data_source"] = source

    result = []
    for t in trades:
        result.append(PositionResponse(
            id=t["id"],
            user_id=t.get("user_id", 1),
            strategy_id=t.get("strategy_id"),
            symbol=t["symbol"],
            side=t.get("side", "long"),
            quantity=t.get("quantity", 0),
            avg_price=t.get("avg_price", 0),
            unrealized_pnl=t.get("unrealized_pnl", 0) or 0,
            stop_loss_price=t.get("stop_loss_price"),
            take_profit_price=None,
            status=t.get("status", "open"),
            opened_at=t["opened_at"],
            closed_at=None,
            data_source=t.get("data_source"),
        ))
    return result
