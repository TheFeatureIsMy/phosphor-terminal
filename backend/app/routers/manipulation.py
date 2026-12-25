"""Manipulation Radar API — live 5-layer scan, persistent cases, similarity & Signal push."""
from __future__ import annotations

import logging
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas.manipulation import (
    ManipulationPushSignalRequest,
    ManipulationScanRequest,
    ManipulationScoreResponse,
)
from app.security.deps import get_current_tenant_id, parse_tenant_int
from app.services.manipulation.classifier import ManipulationPatternClassifier
from app.services.manipulation.lifecycle import ManipulationLifecycleTracker
from app.services.manipulation.radar_service import (
    ManipulationRadarService,
    ProviderNotConfiguredError,
    build_evidence_layers,
    build_live_radar_service,
)
from app.services.manipulation.strategy_impact import compute_strategy_impact

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v2/manipulation", tags=["manipulation-radar"])

_case_repo = None
_LIFECYCLE_TRACKER = ManipulationLifecycleTracker()
_CLASSIFIER = ManipulationPatternClassifier()

LAYER_KEYS = ("A_price", "B_orderbook", "C_onchain", "D_social", "E_cross_market")


def _tenant_id_from_request(request: Request | None) -> int | None:
    if request is None:
        return None
    return parse_tenant_int(get_current_tenant_id(request))


def _get_case_repo(db: Session | None = None, tenant_id: int | None = None):
    """Return DB-backed repository when session passed, or legacy memory singleton."""
    from app.services.manipulation.case_repository import ManipulationCaseRepository

    if db is not None:
        return ManipulationCaseRepository(db=db, tenant_id=tenant_id)
    global _case_repo
    if _case_repo is None:
        _case_repo = ManipulationCaseRepository()
    return _case_repo


def _find_case(case_id: str, db: Session | None = None, tenant_id: int | None = None) -> tuple[dict | None, object]:
    """Lookup case in DB first, then memory singleton (supports legacy test fixtures)."""
    if db is not None:
        db_repo = _get_case_repo(db, tenant_id)
        found = db_repo.get_case(case_id)
        if found is not None:
            return found, db_repo
    mem_repo = _get_case_repo(None)
    return mem_repo.get_case(case_id), mem_repo


def _merged_cases(
    db: Session,
    tenant_id: int | None,
    *,
    stage: str | None = None,
    symbol: str | None = None,
    manipulation_type: str | None = None,
    active_only: bool = True,
) -> list[dict]:
    db_cases = _get_case_repo(db, tenant_id).list_cases(
        stage=stage, symbol=symbol, manipulation_type=manipulation_type, active_only=active_only,
    )
    mem_cases = _get_case_repo(None).list_cases(
        stage=stage, symbol=symbol, manipulation_type=manipulation_type, active_only=active_only,
    )
    seen: set[str] = {c["id"] for c in db_cases}
    merged = list(db_cases)
    for mc in mem_cases:
        if mc["id"] not in seen:
            merged.append(mc)
            seen.add(mc["id"])
    return sorted(merged, key=lambda c: c["created_at"], reverse=True)


def _infer_market_from_symbol(symbol: str) -> str:
    s = (symbol or "").strip().upper()
    if s.endswith((".SH", ".SZ", ".BJ")):
        return "a_share"
    if s.endswith(".HK"):
        return "hk_stock"
    if "/" in s or s.endswith(("USDT", "USDC", "FDUSD")):
        return "crypto"
    return "us_stock"


def _candle_ts_iso(candles: list[dict], idx: int) -> str:
    if not candles:
        return datetime.now(timezone.utc).isoformat()
    safe_idx = max(0, min(len(candles) - 1, int(idx)))
    raw_ts = candles[safe_idx].get("timestamp") or candles[safe_idx].get("time")
    if isinstance(raw_ts, (int, float)) and raw_ts > 0:
        sec = raw_ts / 1000.0 if raw_ts > 10_000_000_000 else float(raw_ts)
        return datetime.fromtimestamp(sec, tz=timezone.utc).isoformat()
    if isinstance(raw_ts, str) and raw_ts.strip():
        return raw_ts.strip()
    return datetime.now(timezone.utc).isoformat()


def _risk_level_from_stage(stage: str) -> str:
    if stage in ("distribute", "collapse"):
        return "high"
    if stage == "markup":
        return "medium"
    return "low"


_STABLE_QUOTE_CURRENCIES = ("USDT", "USDC", "FDUSD")


def _expand_affected_symbols(symbol: str) -> list[str]:
    if "/" not in symbol:
        return [symbol]
    base, _quote = symbol.split("/", 1)
    return [f"{base}/{q}" for q in _STABLE_QUOTE_CURRENCIES]


def _completeness(layers: dict | None) -> float:
    if not layers:
        return 0.0
    available = sum(1 for k in LAYER_KEYS if layers.get(k) and layers[k].get("available"))
    return round(available / len(LAYER_KEYS), 4)


def _build_case_detail_v2(case: dict) -> dict:
    from app.services.manipulation.model_interface import get_active_ml_predictor

    layers = case.get("evidence_layers")
    completeness = _completeness(layers)
    max_confidence = round(min(completeness * 1.2, 1.0), 4)
    dual = _LIFECYCLE_TRACKER.generate_dual_signal(case["lifecycle_stage"])

    ml_prediction = None
    timeline = case.get("timeline", [])
    latest_feats = {}
    if timeline:
        latest_feats = timeline[-1].get("features_snapshot") or timeline[-1].get("features") or {}
    if not latest_feats and isinstance(case.get("evidence"), dict):
        latest_feats = {k: float(v) for k, v in case["evidence"].items() if isinstance(v, (int, float))}
    if latest_feats:
        predictor = get_active_ml_predictor()
        pred = predictor.predict(latest_feats)
        ml_prediction = {
            **pred.to_dict(),
            "model_version": predictor.model_version,
            "model_type": predictor.model_type,
            "is_trained": predictor.is_trained,
        }

    return {
        "id": case["id"],
        "symbol": case["symbol"],
        "market": case["market"],
        "manipulation_type": case["manipulation_type"],
        "lifecycle_stage": case["lifecycle_stage"],
        "confidence": case["confidence"],
        "risk_level": _risk_level_from_stage(case["lifecycle_stage"]),
        "evidence": case.get("evidence", {}),
        "evidence_layers": layers,
        "completeness": completeness,
        "max_confidence": max_confidence,
        "timeline": timeline,
        "trading_signal": dual,
        "ml_prediction": ml_prediction,
        "affected_symbols": _expand_affected_symbols(case["symbol"]),
        "sources": [{
            "type": case.get("source", "rule_engine"),
            "rule_id": case["manipulation_type"],
            "version": "v1",
        }],
        "outcome": case.get("outcome") or {},
        "auto_discovered": case.get("auto_discovered", True),
        "source": case.get("source", "rule_engine"),
        "created_at": case["created_at"],
        "updated_at": case["updated_at"],
        "completed_at": case.get("completed_at"),
    }


def _sync_case_from_scan(
    db: Session,
    tenant_id: int | None,
    symbol: str,
    result,
) -> dict | None:
    """Create or advance persisted manipulation case from a scan result."""
    from app.services.manipulation.training_pipeline import ManipulationTrainingPipeline

    repo = _get_case_repo(db, tenant_id)
    layers = build_evidence_layers(result)
    existing = repo.list_cases(symbol=symbol, active_only=True)
    if existing:
        case = existing[0]
        next_stage = _LIFECYCLE_TRACKER.evaluate_transition(case["lifecycle_stage"], result.features)
        if next_stage != case["lifecycle_stage"]:
            conf = max(case["confidence"], min(result.manipulation_score / 100.0, 1.0))
            updated = repo.update_stage(
                case["id"], next_stage, confidence=conf, features_snapshot=result.features,
            )
            if updated and next_stage == "completed":
                pipeline = ManipulationTrainingPipeline(db=db, tenant_id=tenant_id)
                pipeline.persist_samples(pipeline.extract_samples_from_case(updated))
            return updated
        return case

    matches = _CLASSIFIER.classify(result.features)
    if not matches:
        return None
    primary = matches[0]
    if primary.confidence < 0.55:
        return None

    initial_stage = "suspected"
    if result.features.get("consolidation_score", 0) > 55:
        initial_stage = "accumulate"
    elif result.features.get("breakout_velocity", 0) > 60:
        initial_stage = "markup"

    return repo.create_case(
        symbol=symbol,
        market=_infer_market_from_symbol(symbol),
        manipulation_type=primary.manipulation_type,
        confidence=round(primary.confidence, 4),
        evidence=primary.evidence,
        source="rule_engine",
        evidence_layers=layers,
        initial_stage=initial_stage,
    )


# ---------------------------------------------------------------------------
# Scan + Score Retrieval
# ---------------------------------------------------------------------------

@router.post("/scan", response_model=ManipulationScoreResponse, status_code=201)
def scan_symbol(
    req: ManipulationScanRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    tenant_id = _tenant_id_from_request(request)
    svc = build_live_radar_service(db, tenant_id=tenant_id)
    try:
        result = svc.scan_symbol(req.symbol, req.timeframe)
    except ProviderNotConfiguredError as e:
        raise HTTPException(status_code=503, detail={
            "state": "data_source_unavailable",
            "reason_codes": ["provider_not_configured"],
            "message": str(e),
        })
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail={
            "state": "data_source_unavailable",
            "reason_codes": ["market_data_unavailable"],
            "message": str(e),
        })

    _sync_case_from_scan(db, tenant_id, req.symbol, result)
    db.commit()

    record = svc.get_latest_score(req.symbol)
    if not record:
        raise HTTPException(status_code=500, detail="Failed to persist score")
    return ManipulationScoreResponse.from_orm_model(record)


@router.get("/scores", response_model=list[ManipulationScoreResponse])
def list_scores(
    risk_level: str | None = None,
    limit: int = Query(default=50, le=200),
    db: Session = Depends(get_db),
):
    svc = ManipulationRadarService(db)
    records = svc.list_scores(risk_level=risk_level, limit=limit)
    return [ManipulationScoreResponse.from_orm_model(r) for r in records]


@router.get("/scores/{symbol:path}", response_model=ManipulationScoreResponse)
def get_symbol_score(symbol: str, db: Session = Depends(get_db)):
    svc = ManipulationRadarService(db)
    record = svc.get_latest_score(symbol)
    if not record:
        raise HTTPException(status_code=404, detail=f"No score found for {symbol}")
    return ManipulationScoreResponse.from_orm_model(record)


# ---------------------------------------------------------------------------
# Radar, Cases, Similarity, Alerts, Signals, Historical Scan & Push-to-Signal
# ---------------------------------------------------------------------------

@router.get("/radar")
async def get_radar_overview(request: Request, db: Session = Depends(get_db)):
    try:
        tenant_id = _tenant_id_from_request(request)
        active = _merged_cases(db, tenant_id, active_only=True)
        mem_alerts = _get_case_repo(None).get_alerts(limit=10)
        by_stage: dict[str, int] = {}
        high_risk: list[str] = []
        summaries = []
        for c in active:
            st = c["lifecycle_stage"]
            by_stage[st] = by_stage.get(st, 0) + 1
            if st in ("distribute", "collapse") or c["confidence"] > 0.7:
                high_risk.append(c["symbol"])
            sig_action = _LIFECYCLE_TRACKER.generate_signal(st, "aggressive").action
            summaries.append({
                "id": c["id"],
                "symbol": c["symbol"],
                "manipulation_type": c["manipulation_type"],
                "lifecycle_stage": st,
                "confidence": c["confidence"],
                "trading_signal_action": sig_action,
                "created_at": c["created_at"],
            })
        return {
            "active_cases": summaries,
            "total_active": len(active),
            "by_stage": by_stage,
            "high_risk_symbols": list(set(high_risk)),
            "recent_alerts": mem_alerts,
        }
    except Exception as exc:
        logger.exception("Radar overview failed: %s", exc)
        return {
            "active_cases": [],
            "total_active": 0,
            "by_stage": {},
            "high_risk_symbols": [],
            "recent_alerts": [],
            "state": "data_source_unavailable",
            "reason_codes": ["data_source_unavailable", type(exc).__name__],
        }


@router.get("/cases")
async def list_cases(
    request: Request,
    stage: str | None = None,
    symbol: str | None = None,
    manipulation_type: str | None = None,
    active_only: bool = True,
    db: Session = Depends(get_db),
):
    try:
        tenant_id = _tenant_id_from_request(request)
        cases = _merged_cases(
            db, tenant_id,
            stage=stage, symbol=symbol, manipulation_type=manipulation_type, active_only=active_only,
        )
        for c in cases:
            if not c.get("trading_signal_action"):
                c["trading_signal_action"] = _LIFECYCLE_TRACKER.generate_signal(
                    c["lifecycle_stage"], "aggressive",
                ).action
        return cases
    except Exception as exc:
        logger.exception("List cases failed: %s", exc)
        return {
            "cases": [],
            "total": 0,
            "state": "data_source_unavailable",
            "reason_codes": ["data_source_unavailable", type(exc).__name__],
        }


@router.get("/cases/{case_id}")
async def get_case(case_id: str, request: Request, db: Session = Depends(get_db)):
    try:
        tenant_id = _tenant_id_from_request(request)
        case, _ = _find_case(case_id, db, tenant_id)
        if not case:
            raise HTTPException(404, "Case not found")
        return _build_case_detail_v2(case)
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Get case failed: %s", exc)
        raise HTTPException(status_code=503, detail={
            "state": "data_source_unavailable",
            "reason_codes": ["data_source_unavailable", type(exc).__name__],
        })


@router.get("/cases/{case_id}/strategy-impact")
async def get_strategy_impact(case_id: str, request: Request, db: Session = Depends(get_db)):
    try:
        tenant_id = _tenant_id_from_request(request)
        case, _ = _find_case(case_id, db, tenant_id)
        if not case:
            raise HTTPException(404, "Case not found")
        return compute_strategy_impact(case, db)
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Strategy impact failed: %s", exc)
        return {
            "case_id": case_id,
            "affected_strategies": [],
            "total_affected": 0,
            "total_protected": 0,
            "state": "data_source_unavailable",
            "reason_codes": ["data_source_unavailable", type(exc).__name__],
        }


@router.get("/cases/{case_id}/similar")
async def get_similar(case_id: str, request: Request, top_n: int = 5, db: Session = Depends(get_db)):
    try:
        tenant_id = _tenant_id_from_request(request)
        case, repo = _find_case(case_id, db, tenant_id)
        if not case:
            raise HTTPException(404, "Case not found")
        similar = repo.find_similar(case_id, top_n=top_n)
        return {"case_id": case_id, "similar": similar, "total": len(similar)}
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Similar cases failed: %s", exc)
        return {
            "case_id": case_id,
            "similar": [],
            "total": 0,
            "state": "data_source_unavailable",
            "reason_codes": ["data_source_unavailable", type(exc).__name__],
        }


@router.post("/cases/{case_id}/push-to-signal", status_code=201)
async def push_case_to_signal(
    case_id: str,
    req: ManipulationPushSignalRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    """Convert a manipulation case (conservative avoid or aggressive ride) into a Signal Center entry (ADR-003)."""
    tenant_id = _tenant_id_from_request(request)
    case, repo = _find_case(case_id, db, tenant_id)
    if not case:
        raise HTTPException(404, "Case not found")

    from app.services.signal_service import SignalService

    sig_plan = _LIFECYCLE_TRACKER.generate_signal(case["lifecycle_stage"], req.profile)
    # Map lifecycle trading signal into Signal Center canonical direction
    direction = sig_plan.direction if sig_plan.direction in ("long", "short") else "hold"
    confidence = round(max(0.1, min(float(case.get("confidence") or 0.5), 1.0)), 4)
    score = round(confidence * 100.0, 2)
    similar = repo.find_similar(case_id, top_n=3)

    reasoning_parts = [
        f"[操纵雷达 · {case['manipulation_type']} · 阶段 {case['lifecycle_stage']}]",
        f"策略模式={req.profile}, 推荐动作={sig_plan.action}, 仓位={sig_plan.sizing}, 止损={sig_plan.stop_loss}",
        sig_plan.rationale,
    ]
    if req.note:
        reasoning_parts.append(f"人工备注: {req.note}")

    ev_items = [
        {
            "evidence_type": "manipulation_case",
            "evidence_ref": case["id"],
            "evidence_payload": {
                "manipulation_type": case["manipulation_type"],
                "lifecycle_stage": case["lifecycle_stage"],
                "evidence": case.get("evidence") or {},
                "evidence_layers": case.get("evidence_layers") or {},
                "similar_historical_cases": similar,
            },
            "quality_score": _completeness(case.get("evidence_layers")),
        }
    ]

    signal_service = SignalService(db)
    try:
        src_uuid = uuid.UUID(str(case["id"]))
    except (ValueError, TypeError):
        src_uuid = None

    sig = signal_service.create_signal({
        "source_type": "manipulation_radar",
        "source_id": src_uuid,
        "source_name": f"ManipulationRadar({case['manipulation_type']}/{sig_plan.action})",
        "symbol": case["symbol"],
        "market": case.get("market", "crypto"),
        "timeframe": req.timeframe,
        "direction": direction,
        "confidence": confidence,
        "score": score,
        "risk_level": sig_plan.risk_level,
        "expires_at": datetime.now(timezone.utc) + timedelta(hours=12),
        "can_live_trade": False,
        "reasoning": " | ".join(reasoning_parts),
        "structured_output": {
            "profile": req.profile,
            "action": sig_plan.action,
            "sizing": sig_plan.sizing,
            "stop_loss": sig_plan.stop_loss,
            "manipulation_type": case["manipulation_type"],
            "lifecycle_stage": case["lifecycle_stage"],
        },
        "current_state": case.get("evidence") or {},
        "evidence": ev_items,
    })
    # Transition pending -> active so Signal Center displays it immediately in the main active queue
    signal_service.transition_status(sig.id, "active", reason="radar push-to-signal")
    db.commit()

    return {
        "signal_id": str(sig.id),
        "case_id": case["id"],
        "symbol": case["symbol"],
        "profile": req.profile,
        "action": sig_plan.action,
        "direction": direction,
        "status": "active",
    }


@router.get("/alerts")
async def get_alerts(limit: int = 20):
    try:
        repo = _get_case_repo(None)
        return repo.get_alerts(limit=limit)
    except Exception as exc:
        logger.exception("Get alerts failed: %s", exc)
        return {
            "alerts": [],
            "total": 0,
            "state": "data_source_unavailable",
            "reason_codes": ["data_source_unavailable", type(exc).__name__],
        }


@router.post("/historical-scan")
async def historical_scan(
    request: Request,
    symbol: str = "BTC/USDT",
    market: str = "crypto",
    limit: int = 500,
    db: Session = Depends(get_db),
):
    """Scan real historical OHLCV data, persist confirmed cases and training samples."""
    tenant_id = _tenant_id_from_request(request)
    try:
        import app.services.manipulation.data_adapter as da
        from app.services.manipulation.historical_scanner import HistoricalManipulationScanner
        from app.services.manipulation.training_pipeline import ManipulationTrainingPipeline

        adapter = da.LiveMarketDataAdapter()
        candles = adapter.get_ohlcv(symbol, "1h", limit)
        scanner = HistoricalManipulationScanner()
        result = scanner.scan(candles, symbol=symbol, market=market)
        repo = _get_case_repo(db, tenant_id)
        pipeline = ManipulationTrainingPipeline(db=db, tenant_id=tenant_id)

        persisted = 0
        for case_data in result.cases:
            peak_features = case_data.get("peak_features") or {}
            base_idx = int(case_data.get("start_index") or 0)
            end_idx = int(case_data.get("end_index") or base_idx)
            timeline = []
            for st in case_data.get("timeline") or []:
                rel_idx = int(st.get("start_idx") or 0)
                ts_iso = _candle_ts_iso(candles, base_idx + rel_idx)
                timeline.append({
                    "stage": st.get("stage", "completed"),
                    "entered_at": ts_iso,
                    "timestamp": ts_iso,
                    "confidence": case_data["confidence"],
                    "features_snapshot": st.get("features") or peak_features,
                })
            outcome = dict(case_data.get("outcome") or {})
            outcome.setdefault("event_start_at", _candle_ts_iso(candles, base_idx))
            outcome.setdefault("event_end_at", _candle_ts_iso(candles, end_idx))
            created = repo.create_case(
                symbol=case_data["symbol"],
                market=case_data.get("market") or _infer_market_from_symbol(case_data["symbol"]),
                manipulation_type=case_data["manipulation_type"],
                confidence=case_data["confidence"],
                evidence=case_data["evidence"],
                source="historical_scan",
                evidence_layers={
                    "A_price": {
                        "available": True,
                        "score": round(min(float(case_data.get("peak_anomaly_score", 0.0)) / 100.0, 1.0), 4),
                        "quality": 0.9,
                        "features": {
                            k: round(float(v), 2)
                            for k, v in peak_features.items()
                            if isinstance(v, (int, float))
                        },
                    }
                },
                initial_stage="completed",
                timeline=timeline or None,
                outcome=outcome,
            )
            persisted += 1
            pipeline.persist_samples(pipeline.extract_samples_from_case(created))

        db.commit()
        return {
            "symbol": result.symbol,
            "scanned_candles": result.scanned_candles,
            "events_detected": result.events_detected,
            "confirmed_cases": result.confirmed_cases,
            "persisted_cases": persisted,
        }
    except Exception as exc:
        logger.exception("Historical scan failed: %s", exc)
        return {
            "symbol": symbol,
            "scanned_candles": 0,
            "events_detected": 0,
            "confirmed_cases": 0,
            "state": "data_source_unavailable",
            "reason_codes": ["data_source_unavailable", type(exc).__name__],
        }


@router.get("/signals")
async def get_signals(request: Request, user_profile: str = "conservative", db: Session = Depends(get_db)):
    try:
        tenant_id = _tenant_id_from_request(request)
        active = _merged_cases(db, tenant_id, active_only=True)
        signals = []
        for case in active:
            signal = _LIFECYCLE_TRACKER.generate_signal(case["lifecycle_stage"], user_profile)
            signals.append({
                "case_id": case["id"],
                "symbol": case["symbol"],
                "manipulation_type": case["manipulation_type"],
                "lifecycle_stage": case["lifecycle_stage"],
                "signal": signal.to_dict(),
            })
        return {
            "signals": signals,
            "total": len(signals),
            "state": "healthy",
        }
    except Exception as exc:
        logger.exception("Get signals failed: %s", exc)
        return {
            "signals": [],
            "total": 0,
            "state": "data_source_unavailable",
            "reason_codes": ["data_source_unavailable", type(exc).__name__],
        }


@router.get("/training/stats")
async def get_training_stats(request: Request, db: Session = Depends(get_db)):
    try:
        tenant_id = _tenant_id_from_request(request)
        from app.services.manipulation.training_pipeline import ManipulationTrainingPipeline
        pipeline = ManipulationTrainingPipeline(db=db, tenant_id=tenant_id)
        stats = pipeline.get_stats()
        stats["state"] = "healthy"
        return stats
    except Exception as exc:
        logger.exception("Training stats failed: %s", exc)
        return {
            "total_samples": 0,
            "version": 0,
            "by_type": {},
            "by_stage": {},
            "cases_since_last_train": 0,
            "retrain_threshold": 50,
            "state": "data_source_unavailable",
            "reason_codes": ["data_source_unavailable", type(exc).__name__],
        }


@router.post("/training/train")
async def train_manipulation_model(request: Request, db: Session = Depends(get_db)):
    """Train MLStagePredictor from accumulated persisted manipulation training samples."""
    from app.services.manipulation.training_pipeline import ManipulationTrainingPipeline

    tenant_id = _tenant_id_from_request(request)
    pipeline = ManipulationTrainingPipeline(db=db, tenant_id=tenant_id)
    result = pipeline.train_ml_predictor()
    return {
        **result,
        "state": "healthy",
    }


class RadarWatchlistUpdateRequest(BaseModel):
    symbols: list[str] = Field(min_length=1, max_length=30)
    run_now: bool = False


@router.get("/watchlist")
def get_radar_watchlist(db: Session = Depends(get_db)):
    """Return configured background deep-surveillance watchlist symbols (Crypto + Equities)."""
    from app.config import settings
    from app.services.system_settings import SystemSettingsService

    row = SystemSettingsService().get(db, "manipulation.watch_symbols")
    symbols = (
        [str(s).strip() for s in row.value.get("symbols", []) if str(s).strip()]
        if row and isinstance(row.value, dict) and isinstance(row.value.get("symbols"), list)
        else list(settings.manipulation_watch_symbols)
    )
    return {
        "symbols": symbols or list(settings.manipulation_watch_symbols),
        "interval_s": int(settings.manipulation_scan_interval_s or 0),
    }


@router.put("/watchlist")
def update_radar_watchlist(
    body: RadarWatchlistUpdateRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    """Persist background deep-surveillance watchlist and optionally trigger an immediate sweep."""
    from app.config import settings
    from app.services.manipulation.radar_service import build_live_radar_service
    from app.services.system_settings import SystemSettingsService

    clean = list(dict.fromkeys(s.strip().upper() for s in body.symbols if s.strip()))
    if not clean:
        raise HTTPException(status_code=400, detail="symbols must not be empty")
    SystemSettingsService().upsert(
        db,
        key="manipulation.watch_symbols",
        value={"symbols": clean},
        category="manipulation",
        updated_by=f"tenant:{parse_tenant_int(get_current_tenant_id(request)) or 'default'}",
    )
    db.commit()

    scanned: list[str] = []
    if body.run_now:
        tenant_id = _tenant_id_from_request(request)
        svc = build_live_radar_service(db, tenant_id=tenant_id)
        for sym in clean:
            try:
                res = svc.scan_symbol(sym, "1h")
                _sync_case_from_scan(db, tenant_id, sym, res)
                scanned.append(sym)
            except Exception as exc:
                logger.debug("Watchlist immediate scan skipped (%s): %s", sym, exc)
        db.commit()

    return {
        "symbols": clean,
        "interval_s": int(settings.manipulation_scan_interval_s or 0),
        "scanned": scanned,
    }
