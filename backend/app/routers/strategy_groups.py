"""Thin FastAPI router for StrategyGroup CRUD, member legs, netting preview, and comparisons."""
from __future__ import annotations

import uuid
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas.strategy_group import (
    AddStrategyGroupMemberRequest,
    CompareModesRequest,
    CompareModesResponse,
    CreateStrategyGroupRequest,
    EquityCompareRequest,
    EquityCompareResponse,
    RebalancePreviewRequest,
    RebalancePreviewResponse,
    RebalanceRunSummaryResponse,
    StrategyGroupDispatchRequest,
    StrategyGroupDispatchResponse,
    StrategyGroupMemberResponse,
    StrategyGroupResponse,
    UpdateStrategyGroupMemberRequest,
    UpdateStrategyGroupRequest,
)
from app.security.deps import get_current_tenant_id
from app.services.strategy_group_backtest_service import StrategyGroupBacktestService
from app.services.strategy_group_execution_service import (
    StrategyGroupExecutionBlockedError,
    StrategyGroupExecutionService,
)
from app.services.strategy_group_service import (
    StrategyGroupConflictError,
    StrategyGroupService,
    StrategyGroupValidationError,
)

router = APIRouter(prefix="/api/v2/strategy-groups", tags=["strategy-groups"])


def _tenant_int(raw: str | None) -> int | None:
    if raw is None:
        return None
    try:
        return int(raw)
    except (TypeError, ValueError):
        return None


@router.get("", response_model=list[StrategyGroupResponse])
def list_strategy_groups(
    status: Optional[str] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    svc = StrategyGroupService(db)
    return svc.list_groups(
        tenant_id=_tenant_int(tenant_raw),
        status=status,
        limit=limit,
        offset=offset,
    )


@router.post("", response_model=StrategyGroupResponse, status_code=201)
def create_strategy_group(
    req: CreateStrategyGroupRequest,
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    svc = StrategyGroupService(db)
    try:
        res = svc.create_group(req, tenant_id=_tenant_int(tenant_raw))
    except StrategyGroupValidationError as e:
        raise HTTPException(status_code=422, detail=str(e))
    db.commit()
    return res


@router.get("/{group_id}", response_model=StrategyGroupResponse)
def get_strategy_group(
    group_id: uuid.UUID,
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    svc = StrategyGroupService(db)
    res = svc.get_group(group_id, tenant_id=_tenant_int(tenant_raw))
    if not res:
        raise HTTPException(status_code=404, detail="StrategyGroup not found")
    return res


@router.patch("/{group_id}", response_model=StrategyGroupResponse)
def update_strategy_group(
    group_id: uuid.UUID,
    req: UpdateStrategyGroupRequest,
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    svc = StrategyGroupService(db)
    try:
        res = svc.update_group(group_id, req, tenant_id=_tenant_int(tenant_raw))
    except StrategyGroupValidationError as e:
        raise HTTPException(status_code=422, detail=str(e))
    if not res:
        raise HTTPException(status_code=404, detail="StrategyGroup not found")
    db.commit()
    return res


@router.delete("/{group_id}", status_code=204)
def delete_strategy_group(
    group_id: uuid.UUID,
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    svc = StrategyGroupService(db)
    try:
        deleted = svc.delete_group(group_id, tenant_id=_tenant_int(tenant_raw))
    except StrategyGroupConflictError as e:
        raise HTTPException(status_code=409, detail=str(e))
    if not deleted:
        raise HTTPException(status_code=404, detail="StrategyGroup not found")
    db.commit()
    return None


@router.post("/{group_id}/members", response_model=StrategyGroupMemberResponse, status_code=201)
def add_strategy_group_member(
    group_id: uuid.UUID,
    req: AddStrategyGroupMemberRequest,
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    svc = StrategyGroupService(db)
    try:
        res = svc.add_member(group_id, req, tenant_id=_tenant_int(tenant_raw))
    except StrategyGroupConflictError as e:
        raise HTTPException(status_code=409, detail=str(e))
    except StrategyGroupValidationError as e:
        raise HTTPException(status_code=422, detail=str(e))
    if not res:
        raise HTTPException(status_code=404, detail="StrategyGroup not found")
    db.commit()
    return res


@router.patch("/{group_id}/members/{member_id}", response_model=StrategyGroupMemberResponse)
def update_strategy_group_member(
    group_id: uuid.UUID,
    member_id: uuid.UUID,
    req: UpdateStrategyGroupMemberRequest,
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    svc = StrategyGroupService(db)
    try:
        res = svc.update_member(group_id, member_id, req, tenant_id=_tenant_int(tenant_raw))
    except StrategyGroupValidationError as e:
        raise HTTPException(status_code=422, detail=str(e))
    if not res:
        raise HTTPException(status_code=404, detail="StrategyGroup member not found")
    db.commit()
    return res


@router.delete("/{group_id}/members/{member_id}", status_code=204)
def delete_strategy_group_member(
    group_id: uuid.UUID,
    member_id: uuid.UUID,
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    svc = StrategyGroupService(db)
    deleted = svc.delete_member(group_id, member_id, tenant_id=_tenant_int(tenant_raw))
    if not deleted:
        raise HTTPException(status_code=404, detail="StrategyGroup member not found")
    db.commit()
    return None


@router.post("/{group_id}/rebalance-preview", response_model=RebalancePreviewResponse)
def rebalance_preview(
    group_id: uuid.UUID,
    req: RebalancePreviewRequest,
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    svc = StrategyGroupService(db)
    res = svc.preview_rebalance(group_id, req, tenant_id=_tenant_int(tenant_raw), created_by="api")
    if not res:
        raise HTTPException(status_code=404, detail="StrategyGroup not found")
    db.commit()
    return res


@router.post("/{group_id}/compare", response_model=CompareModesResponse)
def compare_strategy_group_modes(
    group_id: uuid.UUID,
    req: CompareModesRequest,
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    svc = StrategyGroupService(db)
    res = svc.compare_modes(group_id, req, tenant_id=_tenant_int(tenant_raw), created_by="api")
    if not res:
        raise HTTPException(status_code=404, detail="StrategyGroup not found")
    db.commit()
    return res


@router.get("/{group_id}/runs", response_model=list[RebalanceRunSummaryResponse])
def list_strategy_group_runs(
    group_id: uuid.UUID,
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    svc = StrategyGroupService(db)
    res = svc.list_runs(group_id, tenant_id=_tenant_int(tenant_raw), limit=limit, offset=offset)
    if res is None:
        raise HTTPException(status_code=404, detail="StrategyGroup not found")
    return res


@router.post("/{group_id}/rebalance-runs", response_model=StrategyGroupDispatchResponse, status_code=202)
def dispatch_strategy_group_rebalance(
    group_id: uuid.UUID,
    req: StrategyGroupDispatchRequest,
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    """Phase 2: enqueue a safety-gated rebalance command onto the Command Bus."""
    svc = StrategyGroupExecutionService(db)
    try:
        res = svc.dispatch_rebalance(
            group_id, req, tenant_id=_tenant_int(tenant_raw), requested_by="api",
        )
    except StrategyGroupExecutionBlockedError as e:
        raise HTTPException(
            status_code=e.status_code,
            detail={
                "message": str(e),
                "safety": e.safety.model_dump() if e.safety else None,
            },
        )
    if res is None:
        raise HTTPException(status_code=404, detail="StrategyGroup not found")
    db.commit()
    return res


@router.post("/{group_id}/equity-compare", response_model=EquityCompareResponse)
def compare_strategy_group_equity(
    group_id: uuid.UUID,
    req: EquityCompareRequest,
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    """Phase 2: causal multi-mode equity curve comparison + standalone leg metrics."""
    svc = StrategyGroupBacktestService(db)
    res = svc.compare_equity_curves(
        group_id, req, tenant_id=_tenant_int(tenant_raw), created_by="api",
    )
    if res is None:
        raise HTTPException(status_code=404, detail="StrategyGroup not found")
    if req.persist:
        db.commit()
    return res
