"""Unified Stock & Multi-Asset Broker Execution API (/api/v2/brokers)."""
from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.security.deps import get_current_tenant_id, parse_tenant_int
from app.services.broker_execution_service import (
    BrokerExecutionService,
    BrokerNotConfiguredError,
    BrokerRiskBlockedError,
)

router = APIRouter(prefix="/api/v2/brokers", tags=["brokers"])


class BrokerOrderRequest(BaseModel):
    symbol: str = Field(min_length=1, max_length=32)
    side: Literal["buy", "sell"]
    qty: float = Field(gt=0)
    order_type: Literal["market", "limit"] = "market"
    limit_price: float | None = Field(default=None, gt=0)
    time_in_force: Literal["day", "gtc"] = "day"
    provider_name: str | None = Field(default=None, max_length=32)


@router.get("/status")
async def get_broker_status(
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    tenant_id = parse_tenant_int(tenant_raw)
    return await BrokerExecutionService().get_status(db, tenant_id=tenant_id)


@router.get("/overview")
async def get_broker_overview(
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    tenant_id = parse_tenant_int(tenant_raw)
    return await BrokerExecutionService().get_overview(db, tenant_id=tenant_id)


@router.post("/orders")
async def submit_broker_order(
    body: BrokerOrderRequest,
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    tenant_id = parse_tenant_int(tenant_raw)
    svc = BrokerExecutionService()
    try:
        return await svc.place_order(
            db,
            tenant_id=tenant_id,
            symbol=body.symbol,
            side=body.side,
            qty=body.qty,
            order_type=body.order_type,
            limit_price=body.limit_price,
            time_in_force=body.time_in_force,
            provider_name=body.provider_name,
        )
    except BrokerRiskBlockedError as exc:
        raise HTTPException(status_code=423, detail=str(exc))
    except BrokerNotConfiguredError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)[:240])


@router.delete("/orders/{provider_name}/{order_id}")
async def cancel_broker_order(
    provider_name: str,
    order_id: str,
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    tenant_id = parse_tenant_int(tenant_raw)
    svc = BrokerExecutionService()
    try:
        return await svc.cancel_order(
            db,
            tenant_id=tenant_id,
            provider_name=provider_name,
            order_id=order_id,
        )
    except BrokerNotConfiguredError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)[:240])
