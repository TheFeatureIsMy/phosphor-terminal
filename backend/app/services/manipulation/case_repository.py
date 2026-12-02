"""Manipulation case repository — CRUD, stage tracking & similarity search.

Supports PostgreSQL/SQLAlchemy persistence via ``db: Session`` while preserving an
in-memory mode when instantiated without a session (isolated unit tests).
"""
from __future__ import annotations

import logging
import math
import uuid
from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.domain.manipulation import ManipulationCaseRecord
from app.services.manipulation.lifecycle import ManipulationLifecycleTracker

logger = logging.getLogger(__name__)

LAYER_KEYS = ("A_price", "B_orderbook", "C_onchain", "D_social", "E_cross_market")
COMPLETED_STAGES = {"completed", "false_alarm"}
_TRACKER = ManipulationLifecycleTracker()


def _parse_uuid(raw: str) -> uuid.UUID | None:
    try:
        return uuid.UUID(str(raw))
    except (ValueError, TypeError):
        return None


def _row_to_dict(row: ManipulationCaseRecord) -> dict:
    return {
        "id": str(row.id),
        "tenant_id": row.tenant_id,
        "symbol": row.symbol,
        "market": row.market,
        "manipulation_type": row.manipulation_type,
        "lifecycle_stage": row.lifecycle_stage,
        "confidence": float(row.confidence),
        "evidence": row.evidence or {},
        "evidence_layers": row.evidence_layers,
        "timeline": list(row.timeline or []),
        "outcome": row.outcome or {},
        "similar_cases": list(row.similar_cases or []),
        "auto_discovered": bool(row.auto_discovered),
        "source": row.source,
        "created_at": row.created_at.isoformat() if row.created_at else datetime.now(timezone.utc).isoformat(),
        "updated_at": row.updated_at.isoformat() if row.updated_at else datetime.now(timezone.utc).isoformat(),
        "completed_at": row.completed_at.isoformat() if row.completed_at else None,
    }


class ManipulationCaseRepository:
    """Case repository backed by SQLAlchemy (when db passed) or memory."""

    def __init__(self, db: Session | None = None, tenant_id: int | None = None):
        self._db = db
        self._tenant_id = tenant_id
        self._cases: dict[str, dict] = {}
        self._alerts: list[dict] = []

    def _base_query(self):
        assert self._db is not None
        q = self._db.query(ManipulationCaseRecord)
        if self._tenant_id is not None:
            q = q.filter(
                (ManipulationCaseRecord.tenant_id == self._tenant_id)
                | (ManipulationCaseRecord.tenant_id.is_(None))
            )
        return q

    def create_case(
        self,
        symbol: str,
        market: str,
        manipulation_type: str,
        confidence: float,
        evidence: dict,
        source: str = "rule_engine",
        evidence_layers: dict[str, dict] | None = None,
        initial_stage: str = "suspected",
        timeline: list[dict] | None = None,
        outcome: dict | None = None,
    ) -> dict:
        now_dt = datetime.now(timezone.utc)
        now = now_dt.isoformat()
        tl = timeline or [{"stage": initial_stage, "entered_at": now, "confidence": confidence}]
        completed_at_dt = now_dt if initial_stage in COMPLETED_STAGES else None

        if self._db is not None:
            row = ManipulationCaseRecord(
                tenant_id=self._tenant_id,
                symbol=symbol,
                market=market,
                manipulation_type=manipulation_type,
                lifecycle_stage=initial_stage,
                confidence=float(confidence),
                evidence=evidence or {},
                evidence_layers=evidence_layers,
                timeline=tl,
                outcome=outcome or {},
                similar_cases=[],
                auto_discovered=True,
                source=source,
                completed_at=completed_at_dt,
            )
            self._db.add(row)
            self._db.flush()
            case = _row_to_dict(row)
        else:
            case_id = str(uuid.uuid4())
            case = {
                "id": case_id,
                "tenant_id": self._tenant_id,
                "symbol": symbol,
                "market": market,
                "manipulation_type": manipulation_type,
                "lifecycle_stage": initial_stage,
                "confidence": confidence,
                "evidence": evidence,
                "evidence_layers": evidence_layers,
                "timeline": tl,
                "outcome": outcome or {},
                "similar_cases": [],
                "auto_discovered": True,
                "source": source,
                "created_at": now,
                "updated_at": now,
                "completed_at": now if initial_stage in COMPLETED_STAGES else None,
            }
            self._cases[case_id] = case

        self._add_alert(
            case["id"], "new_case", "info",
            f"New manipulation case: {symbol} ({manipulation_type})",
        )
        self._publish({
            "type": "new_case",
            "case_id": case["id"],
            "symbol": symbol,
            "manipulation_type": manipulation_type,
            "initial_stage": initial_stage,
            "confidence": confidence,
            "timestamp": now,
        })
        return case

    def get_case(self, case_id: str) -> dict | None:
        if self._db is not None:
            uid = _parse_uuid(case_id)
            if uid is None:
                return None
            row = self._base_query().filter(ManipulationCaseRecord.id == uid).first()
            return _row_to_dict(row) if row else None
        return self._cases.get(case_id)

    def list_cases(
        self,
        stage: str | None = None,
        symbol: str | None = None,
        manipulation_type: str | None = None,
        active_only: bool = True,
    ) -> list[dict]:
        if self._db is not None:
            q = self._base_query()
            if active_only:
                q = q.filter(~ManipulationCaseRecord.lifecycle_stage.in_(list(COMPLETED_STAGES)))
            if stage:
                q = q.filter(ManipulationCaseRecord.lifecycle_stage == stage)
            if symbol:
                q = q.filter(ManipulationCaseRecord.symbol.ilike(symbol))
            if manipulation_type:
                q = q.filter(ManipulationCaseRecord.manipulation_type == manipulation_type)
            rows = q.order_by(ManipulationCaseRecord.created_at.desc()).all()
            return [_row_to_dict(r) for r in rows]

        cases = list(self._cases.values())
        if active_only:
            cases = [c for c in cases if c["lifecycle_stage"] not in COMPLETED_STAGES]
        if stage:
            cases = [c for c in cases if c["lifecycle_stage"] == stage]
        if symbol:
            cases = [c for c in cases if c["symbol"].lower() == symbol.lower()]
        if manipulation_type:
            cases = [c for c in cases if c["manipulation_type"] == manipulation_type]
        return sorted(cases, key=lambda c: c["created_at"], reverse=True)

    def update_stage(
        self,
        case_id: str,
        new_stage: str,
        confidence: float = 0.0,
        features_snapshot: dict | None = None,
    ) -> dict | None:
        now_dt = datetime.now(timezone.utc)
        now = now_dt.isoformat()

        if self._db is not None:
            uid = _parse_uuid(case_id)
            if uid is None:
                return None
            row = self._base_query().filter(ManipulationCaseRecord.id == uid).first()
            if not row:
                return None
            old_stage = row.lifecycle_stage
            if old_stage == new_stage:
                return _row_to_dict(row)
            timeline = list(row.timeline or [])
            timeline.append({
                "stage": new_stage,
                "entered_at": now,
                "confidence": confidence,
                "features_snapshot": features_snapshot or {},
            })
            row.lifecycle_stage = new_stage
            row.confidence = float(confidence)
            row.timeline = timeline
            row.updated_at = now_dt
            if new_stage in COMPLETED_STAGES:
                row.completed_at = now_dt
            self._db.flush()
            case = _row_to_dict(row)
        else:
            case = self._cases.get(case_id)
            if not case:
                return None
            old_stage = case["lifecycle_stage"]
            if old_stage == new_stage:
                return case
            case["lifecycle_stage"] = new_stage
            case["confidence"] = confidence
            case["updated_at"] = now
            case["timeline"].append({
                "stage": new_stage,
                "entered_at": now,
                "confidence": confidence,
                "features_snapshot": features_snapshot or {},
            })
            if new_stage in COMPLETED_STAGES:
                case["completed_at"] = now

        severity = "critical" if new_stage in ("distribute", "collapse") else "warning"
        self._add_alert(
            case["id"], "stage_change", severity,
            f"{case['symbol']}: {old_stage} → {new_stage}",
        )
        self._publish({
            "type": "stage_change",
            "case_id": case["id"],
            "symbol": case["symbol"],
            "old_stage": old_stage,
            "new_stage": new_stage,
            "confidence": confidence,
            "timestamp": now,
        })
        logger.info("Case %s stage: %s → %s (confidence=%.2f)", case["id"], old_stage, new_stage, confidence)
        return case

    def set_outcome(self, case_id: str, outcome: dict) -> dict | None:
        if self._db is not None:
            uid = _parse_uuid(case_id)
            if uid is None:
                return None
            row = self._base_query().filter(ManipulationCaseRecord.id == uid).first()
            if not row:
                return None
            row.outcome = outcome
            row.updated_at = datetime.now(timezone.utc)
            self._db.flush()
            return _row_to_dict(row)
        case = self._cases.get(case_id)
        if not case:
            return None
        case["outcome"] = outcome
        case["updated_at"] = datetime.now(timezone.utc).isoformat()
        return case

    def get_alerts(self, limit: int = 20) -> list[dict]:
        return sorted(self._alerts, key=lambda a: a["created_at"], reverse=True)[:limit]

    def get_radar_overview(self) -> dict:
        active = self.list_cases(active_only=True)
        by_stage: dict[str, int] = {}
        high_risk: list[str] = []
        for c in active:
            stage = c["lifecycle_stage"]
            by_stage[stage] = by_stage.get(stage, 0) + 1
            if c["lifecycle_stage"] in ("distribute", "collapse") or c["confidence"] > 0.7:
                high_risk.append(c["symbol"])
        return {
            "active_cases": [self._to_summary(c) for c in active],
            "total_active": len(active),
            "by_stage": by_stage,
            "high_risk_symbols": list(set(high_risk)),
            "recent_alerts": self.get_alerts(limit=10),
        }

    def find_similar(self, case_id: str, top_n: int = 5) -> list[dict]:
        """Find top-N completed cases by cosine similarity over per-layer scores."""
        focal = self.get_case(case_id)
        if not focal or not focal.get("evidence_layers"):
            return []
        focal_vec = self._layer_vector(focal["evidence_layers"])
        if not any(focal_vec):
            return []

        candidates = self.list_cases(active_only=False)
        scored: list[tuple[float, dict]] = []
        for other in candidates:
            if other["id"] == case_id:
                continue
            if other["lifecycle_stage"] not in COMPLETED_STAGES:
                continue
            if not other.get("evidence_layers"):
                continue
            other_vec = self._layer_vector(other["evidence_layers"])
            sim = self._cosine(focal_vec, other_vec)
            scored.append((sim, other))
        scored.sort(key=lambda t: t[0], reverse=True)
        return [{
            "id": c["id"],
            "symbol": c["symbol"],
            "manipulation_type": c["manipulation_type"],
            "similarity": round(sim, 4),
            "outcome": c.get("outcome") or {},
            "completed_at": c.get("completed_at"),
        } for sim, c in scored[:top_n]]

    @staticmethod
    def _layer_vector(layers: dict[str, dict]) -> list[float]:
        vec = []
        for key in LAYER_KEYS:
            entry = layers.get(key) or {}
            score = entry.get("score")
            vec.append(float(score) if score is not None else 0.0)
        return vec

    @staticmethod
    def _cosine(a: list[float], b: list[float]) -> float:
        dot = sum(x * y for x, y in zip(a, b))
        na = math.sqrt(sum(x * x for x in a))
        nb = math.sqrt(sum(y * y for y in b))
        if na == 0 or nb == 0:
            return 0.0
        return dot / (na * nb)

    def _add_alert(
        self,
        case_id: str,
        alert_type: str,
        severity: str,
        title: str,
        detail: dict | None = None,
        trading_signal: dict | None = None,
    ):
        alert = {
            "id": str(uuid.uuid4()),
            "case_id": case_id,
            "alert_type": alert_type,
            "severity": severity,
            "title": title,
            "detail": detail or {},
            "trading_signal": trading_signal,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        self._alerts.append(alert)

    @staticmethod
    def _publish(event: dict) -> None:
        try:
            from app.services.manipulation.pubsub import publish_event
            publish_event(event)
        except Exception:
            pass

    def _to_summary(self, case: dict) -> dict:
        agg_sig = _TRACKER.generate_signal(case["lifecycle_stage"], "aggressive")
        return {
            "id": case["id"],
            "symbol": case["symbol"],
            "manipulation_type": case["manipulation_type"],
            "lifecycle_stage": case["lifecycle_stage"],
            "confidence": case["confidence"],
            "trading_signal_action": agg_sig.action,
            "created_at": case["created_at"],
        }
