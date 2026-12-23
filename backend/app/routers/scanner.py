"""Whole-Market Scanner & Dynamic Universe Backtest API (/api/v2/scanner/*)."""
from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.scanner import MarketScannerHit, MarketScannerProfile
from app.models.strategy import BacktestRun
from app.security.deps import get_current_tenant_id
from app.services.market_registry import market_registry
from app.services.market_scanner_service import MarketScannerService
from app.services.market_snapshot_service import (
    L0FilterConfig,
    MarketSnapshotService,
    apply_l0_filters,
)
from app.services.sector_catalog import (
    compute_breadth_and_heatmap,
    filter_items_by_sector,
    get_sectors_for_market,
)
from app.services.universe_backtest_service import UniverseBacktestService

router = APIRouter(prefix="/api/v2/scanner", tags=["scanner"])


def _tenant_int(raw: str | None) -> int | None:
    try:
        return int(raw) if raw is not None else None
    except (TypeError, ValueError):
        return None


class RunScanRequest(BaseModel):
    preset_id: str = Field(default="volume_surge")
    market_id: str = Field(default="crypto")
    sector_id: str = Field(default="all")
    exchange: str = Field(default="binance")
    quote_asset: str = Field(default="USDT")
    min_24h_volume: float = Field(default=10_000_000.0, ge=0.0)
    max_spread_bps: float = Field(default=35.0, gt=0.0)
    exclude_stables: bool = Field(default=True)
    top_k: int = Field(default=12, ge=1, le=100)
    cooldown_minutes: int = Field(default=0, ge=0, le=1440)
    auto_signal: bool = Field(default=False)
    auto_paper: bool = Field(default=False)
    force_refresh: bool = Field(default=False)
    allow_offline_benchmark: bool = Field(default=False)


class CreateScannerProfileRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    preset_id: str = Field(default="volume_surge")
    market_id: str = Field(default="crypto")
    exchange: str = Field(default="binance")
    quote_asset: str = Field(default="USDT")
    min_24h_volume: float = Field(default=10_000_000.0, ge=0.0)
    max_spread_bps: float = Field(default=25.0, gt=0.0)
    exclude_stables: bool = Field(default=True)
    top_k: int = Field(default=12, ge=1, le=100)
    cooldown_minutes: int = Field(default=30, ge=0, le=1440)
    auto_signal: bool = Field(default=False)
    auto_paper: bool = Field(default=False)
    enabled: bool = Field(default=True)


class PromoteHitRequest(BaseModel):
    open_paper: bool = Field(default=False)


class UniverseBacktestRequest(BaseModel):
    strategy_id: int = Field(default=0)
    strategy_version_id: Optional[str] = None
    dsl: Optional[dict[str, Any]] = None
    mode: Literal["dynamic_screener", "scanner_replay"] = "dynamic_screener"
    market_id: str = "crypto"
    sector_id: str = "all"
    exchange: str = "binance"
    quote_asset: str = "USDT"
    min_24h_volume: float = Field(default=10_000_000.0, ge=0.0)
    rank_by: Literal[
        "volume_surge",
        "momentum",
        "funding_squeeze",
        "rs_leaders",
        "oversold_reversal",
        "low_vol_quality_momentum",
        "composite",
    ] = "volume_surge"
    top_k: int = Field(default=8, ge=1, le=50)
    rebalance_interval: str = "4h"
    timeframe: str = "1h"
    initial_capital: float = Field(default=10_000.0, gt=0)
    stake_amount: Optional[float] = Field(default=None, gt=0)
    max_open_trades: int = Field(default=5, ge=1, le=30)
    fee: float = Field(default=0.001, ge=0, le=0.05)
    slippage_bps: float = Field(default=5.0, ge=0, le=100)
    symbols: list[str] = Field(default_factory=list)
    allow_offline_benchmark: bool = Field(default=False)
    persist: bool = Field(default=True)


def _default_universe_dsl(req: UniverseBacktestRequest) -> dict[str, Any]:
    return {
        "schema_version": "2.5",
        "timeframe": req.timeframe,
        "symbols": req.symbols or ["BTC/USDT"],
        "universe": {
            "mode": req.mode,
            "market_id": req.market_id,
            "sector_id": req.sector_id,
            "exchange": req.exchange,
            "filters": {
                "quote_asset": req.quote_asset,
                "min_24h_volume": req.min_24h_volume,
                "max_spread_bps": 35.0,
                "exclude_stables": True,
            },
            "rank_by": req.rank_by,
            "rank_direction": "desc",
            "top_k": req.top_k,
            "rebalance_interval": req.rebalance_interval,
            "max_open_trades": req.max_open_trades,
        },
        "entry": {
            "logic": "AND",
            "rules": [
                {
                    "type": "indicator_threshold",
                    "indicator": "rsi",
                    "params": {"period": 14},
                    "operator": "<" if req.rank_by == "oversold_reversal" else ">",
                    "value": 36 if req.rank_by == "oversold_reversal" else 48,
                },
            ],
        },
        "exit": {
            "logic": "OR",
            "rules": [
                {
                    "type": "indicator_threshold",
                    "indicator": "rsi",
                    "params": {"period": 14},
                    "operator": ">",
                    "value": 76,
                },
            ],
        },
        "position_sizing": {"type": "fixed_pct", "position_pct": 0.1},
        "risk": {
            "stoploss": -0.045,
            "minimal_roi": {"0": 0.08},
            "max_open_trades": req.max_open_trades,
        },
    }


@router.get("/presets")
def list_scanner_presets():
    return {
        "presets": MarketScannerService.list_presets(),
        "markets": market_registry.list(),
        "sectors": get_sectors_for_market("all"),
    }


@router.get("/sectors")
def list_scanner_sectors(market_id: str = Query(default="all")):
    return {
        "market_id": market_id,
        "sectors": get_sectors_for_market(market_id),
    }


@router.get("/snapshot")
def get_market_snapshot(
    market_id: str = Query(default="crypto"),
    sector_id: str = Query(default="all"),
    exchange: str = Query(default="binance"),
    quote_asset: str = Query(default="USDT"),
    min_24h_volume: float = Query(default=10_000_000.0, ge=0),
    max_spread_bps: float = Query(default=35.0, gt=0),
    exclude_stables: bool = Query(default=True),
    force_refresh: bool = Query(default=False),
    allow_offline_benchmark: bool = Query(default=False),
    limit: int = Query(default=40, ge=1, le=200),
    db: Session = Depends(get_db),
):
    snap_svc = MarketSnapshotService()
    snap = snap_svc.get_or_refresh_snapshot(
        db=db,
        market_id=market_id,
        exchange=exchange,
        quote_asset=quote_asset,
        force_refresh=force_refresh,
        allow_offline_benchmark=allow_offline_benchmark,
    )
    db.commit()
    l0 = L0FilterConfig(
        market_id=market_id,
        exchange=exchange,
        quote_asset=quote_asset,
        min_24h_volume=min_24h_volume,
        max_spread_bps=max_spread_bps,
        exclude_stables=exclude_stables,
    )
    eligible_market = apply_l0_filters(snap["items"], l0)
    _, sector_heatmap = compute_breadth_and_heatmap(eligible_market)
    filtered = filter_items_by_sector(eligible_market, sector_id)
    breadth, _ = compute_breadth_and_heatmap(filtered)
    filtered.sort(key=lambda x: float(x.get("quote_volume_24h") or 0.0), reverse=True)
    return {
        "market_id": market_id,
        "sector_id": sector_id or "all",
        "exchange": exchange,
        "source_mode": snap["source_mode"],
        "updated_at": snap["updated_at"],
        "total_pairs": len(snap["items"]),
        "l0_eligible_pairs": len(filtered),
        "breadth": breadth,
        "sector_heatmap": sector_heatmap,
        "items": filtered[:limit],
    }


@router.post("/scan")
def run_market_scan(
    req: RunScanRequest,
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    svc = MarketScannerService()
    res = svc.run_scan(
        db,
        tenant_id=_tenant_int(tenant_raw),
        preset_id=req.preset_id,
        market_id=req.market_id,
        sector_id=req.sector_id,
        exchange=req.exchange,
        quote_asset=req.quote_asset,
        min_24h_volume=req.min_24h_volume,
        max_spread_bps=req.max_spread_bps,
        exclude_stables=req.exclude_stables,
        top_k=req.top_k,
        cooldown_minutes=req.cooldown_minutes,
        auto_signal=req.auto_signal,
        auto_paper=req.auto_paper,
        force_refresh=req.force_refresh,
        allow_offline_benchmark=req.allow_offline_benchmark,
    )
    db.commit()
    return res


@router.get("/hits")
def list_scanner_hits(
    preset_id: Optional[str] = Query(default=None),
    market_id: Optional[str] = Query(default=None),
    sector_id: Optional[str] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    tid = _tenant_int(tenant_raw)
    q = db.query(MarketScannerHit)
    if tid is not None:
        q = q.filter((MarketScannerHit.tenant_id == tid) | (MarketScannerHit.tenant_id.is_(None)))
    if preset_id:
        q = q.filter(MarketScannerHit.preset_id == preset_id)
    if market_id and market_id != "all":
        q = q.filter(MarketScannerHit.market_id == market_id)
    rows = q.order_by(MarketScannerHit.detected_at.desc()).limit(limit).all()
    items = [MarketScannerService.serialize_hit(r) for r in rows]
    if sector_id and sector_id.lower() != "all":
        items = [it for it in items if str(it.get("sector_id") or "").lower() == sector_id.lower()]
    return {"items": items}


@router.post("/hits/{hit_id}/promote")
def promote_scanner_hit(
    hit_id: uuid.UUID,
    req: PromoteHitRequest,
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    svc = MarketScannerService()
    try:
        res = svc.promote_hit(
            db,
            hit_id,
            tenant_id=_tenant_int(tenant_raw),
            open_paper=req.open_paper,
        )
        db.commit()
        return res
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/profiles")
def list_scanner_profiles(
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    tid = _tenant_int(tenant_raw)
    q = db.query(MarketScannerProfile)
    if tid is not None:
        q = q.filter((MarketScannerProfile.tenant_id == tid) | (MarketScannerProfile.tenant_id.is_(None)))
    rows = q.order_by(MarketScannerProfile.created_at.desc()).all()
    return {
        "items": [
            {
                "id": str(r.id),
                "name": r.name,
                "preset_id": r.preset_id,
                "market_id": r.market_id,
                "exchange": r.exchange,
                "quote_asset": r.quote_asset,
                "min_24h_volume": r.min_24h_volume,
                "max_spread_bps": r.max_spread_bps,
                "exclude_stables": r.exclude_stables,
                "top_k": r.top_k,
                "cooldown_minutes": r.cooldown_minutes,
                "auto_signal": r.auto_signal,
                "auto_paper": r.auto_paper,
                "enabled": r.enabled,
                "last_run_at": r.last_run_at.isoformat() if r.last_run_at else None,
                "last_hit_count": r.last_hit_count,
            }
            for r in rows
        ]
    }


@router.post("/profiles", status_code=201)
def create_scanner_profile(
    req: CreateScannerProfileRequest,
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    prof = MarketScannerProfile(
        tenant_id=_tenant_int(tenant_raw),
        name=req.name,
        preset_id=req.preset_id,
        market_id=req.market_id,
        exchange=req.exchange,
        quote_asset=req.quote_asset,
        min_24h_volume=req.min_24h_volume,
        max_spread_bps=req.max_spread_bps,
        exclude_stables=req.exclude_stables,
        top_k=req.top_k,
        cooldown_minutes=req.cooldown_minutes,
        auto_signal=req.auto_signal,
        auto_paper=req.auto_paper,
        enabled=req.enabled,
    )
    db.add(prof)
    db.commit()
    db.refresh(prof)
    return {"id": str(prof.id), "name": prof.name, "preset_id": prof.preset_id, "enabled": prof.enabled}


@router.post("/profiles/bootstrap")
def bootstrap_scanner_profiles(
    auto_paper: bool = Query(default=True),
    run_now: bool = Query(default=False),
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    from app.services.workstation_schedulers import ensure_default_scanner_profiles

    tid = _tenant_int(tenant_raw)
    profiles = ensure_default_scanner_profiles(db, tenant_id=tid, auto_paper=auto_paper)
    scans_executed = 0
    if run_now:
        svc = MarketScannerService()
        for p in profiles:
            if not p.get("enabled"):
                continue
            try:
                svc.run_scan(
                    db,
                    tenant_id=tid,
                    profile_id=uuid.UUID(p["id"]),
                    preset_id="volume_surge" if p["market_id"] == "crypto" else "rs_leaders",
                    market_id=p["market_id"],
                    top_k=5,
                    cooldown_minutes=60,
                    auto_signal=True,
                    auto_paper=auto_paper,
                )
                scans_executed += 1
            except Exception:
                pass
    db.commit()
    return {"profiles": profiles, "scans_executed": scans_executed}


@router.delete("/profiles/{profile_id}")
def delete_scanner_profile(
    profile_id: uuid.UUID,
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    tid = _tenant_int(tenant_raw)
    prof = db.get(MarketScannerProfile, profile_id)
    if prof is None or (tid is not None and prof.tenant_id not in (None, tid)):
        raise HTTPException(status_code=404, detail="Scanner profile not found")
    db.delete(prof)
    db.commit()
    return {"deleted": True, "id": str(profile_id)}


@router.post("/universe-backtest")
def run_universe_backtest(
    req: UniverseBacktestRequest,
    db: Session = Depends(get_db),
    tenant_raw: str | None = Depends(get_current_tenant_id),
):
    """Run an immediate Walk-Forward Dynamic Universe or Scanner Replay portfolio backtest."""
    dsl = dict(req.dsl) if req.dsl else _default_universe_dsl(req)
    # Merge explicit request universe params cleanly if dsl lacks universe
    if "universe" not in dsl or not isinstance(dsl.get("universe"), dict):
        dsl["universe"] = _default_universe_dsl(req)["universe"]
    elif req.sector_id and req.sector_id != "all" and not dsl["universe"].get("sector_id"):
        dsl["universe"] = {**dsl["universe"], "sector_id": req.sector_id}

    svc = UniverseBacktestService()
    candles_map, ds_mode = svc.resolve_universe_candles(
        db=db,
        dsl=dsl,
        timeframe=req.timeframe,
        explicit_symbols=req.symbols or None,
        allow_offline_benchmark=req.allow_offline_benchmark,
    )
    effective_stake = (
        float(req.stake_amount)
        if req.stake_amount is not None
        else round((float(req.initial_capital) * 0.99) / max(1, int(req.max_open_trades)), 2)
    )
    outcome = svc.run(
        dsl=dsl,
        mode=req.mode,
        candles_by_symbol=candles_map,
        initial_capital=req.initial_capital,
        stake_amount=effective_stake,
        max_open_trades=req.max_open_trades,
        fee=req.fee,
        slippage_bps=req.slippage_bps,
        data_source_mode=ds_mode,
    )
    if not outcome.success:
        raise HTTPException(status_code=422, detail=outcome.error_message)

    backtest_id: int | None = None
    if req.persist:
        now = datetime.now(timezone.utc).replace(tzinfo=None)
        start_ts = outcome.equity_curve[0]["timestamp"][:10] if outcome.equity_curve else now.strftime("%Y-%m-%d")
        end_ts = outcome.equity_curve[-1]["timestamp"][:10] if outcome.equity_curve else now.strftime("%Y-%m-%d")
        strategy_uuid: uuid.UUID | None = None
        strategy_version_uuid: uuid.UUID | None = None
        if req.strategy_version_id:
            try:
                from app.domain.strategy import StrategyVersion
                strategy_version_uuid = uuid.UUID(str(req.strategy_version_id))
                ver = db.get(StrategyVersion, strategy_version_uuid)
                if ver is not None:
                    strategy_uuid = ver.strategy_id
            except (TypeError, ValueError):
                strategy_version_uuid = None

        bt = BacktestRun(
            strategy_id=req.strategy_id,
            strategy_version_id=req.strategy_version_id,
            strategy_uuid=strategy_uuid,
            strategy_version_uuid=strategy_version_uuid,
            tenant_id=_tenant_int(tenant_raw),
            status="completed",
            start_date=start_ts,
            end_date=end_ts,
            initial_capital=req.initial_capital,
            symbols=outcome.universe_symbols,
            config={
                "universe_mode": outcome.mode,
                "rank_by": req.rank_by,
                "top_k": req.top_k,
                "rebalance_interval": req.rebalance_interval,
                "max_open_trades": req.max_open_trades,
                "stake_amount": effective_stake,
                "fee": req.fee,
                "slippage_bps": req.slippage_bps,
            },
            data_source={"mode": outcome.data_source_mode, "universe_mode": outcome.mode},
            sharpe_ratio=float(outcome.metrics.get("sharpe_ratio", 0.0)),
            max_drawdown=float(outcome.metrics.get("max_drawdown", 0.0)),
            win_rate=float(outcome.metrics.get("win_rate", 0.0)),
            total_return=float(outcome.metrics.get("total_return", 0.0)),
            profit_factor=(
                float(outcome.metrics["profit_factor"])
                if outcome.metrics.get("profit_factor") is not None
                else None
            ),
            total_trades=int(outcome.metrics.get("total_trades", 0)),
            completed_at=now,
            result={
                "universe_mode": outcome.mode,
                "sector_id": (dsl.get("universe") or {}).get("sector_id", req.sector_id),
                "data_source_mode": outcome.data_source_mode,
                "metrics": outcome.metrics,
                "benchmark_return_pct": outcome.metrics.get("benchmark_return_pct", 0.0),
                "alpha_pct": outcome.metrics.get("alpha_pct", 0.0),
                "equity_curve": outcome.equity_curve,
                "trades": outcome.trades,
                "symbol_breakdown": outcome.symbol_breakdown,
                "sector_breakdown": outcome.sector_breakdown,
                "universe_windows": outcome.universe_windows,
                "scanner_events_summary": outcome.scanner_events_summary,
            },
        )
        db.add(bt)
        db.commit()
        db.refresh(bt)
        backtest_id = bt.id

    return {
        "backtest_run_id": backtest_id,
        "mode": outcome.mode,
        "sector_id": (dsl.get("universe") or {}).get("sector_id", req.sector_id),
        "data_source_mode": outcome.data_source_mode,
        "universe_symbols": outcome.universe_symbols,
        "metrics": outcome.metrics,
        "equity_curve": outcome.equity_curve,
        "trades": outcome.trades,
        "symbol_breakdown": outcome.symbol_breakdown,
        "sector_breakdown": outcome.sector_breakdown,
        "universe_windows": outcome.universe_windows,
        "scanner_events_summary": outcome.scanner_events_summary,
    }
