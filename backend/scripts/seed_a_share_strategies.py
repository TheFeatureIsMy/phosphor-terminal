"""Idempotently seed the 3 integrated A-share strategies into strategies_v2.

Usage (from phosphor-terminal/backend):
    .venv/bin/python scripts/seed_a_share_strategies.py [--tenant-id 1]
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.database import SessionLocal  # noqa: E402
from app.models.tenant import Tenant  # noqa: E402, F401  (register FK table)
from app.domain.strategy import StrategyV2, StrategyVersion  # noqa: E402
from app.services.dsl_hasher import compute_dsl_hash  # noqa: E402
from app.services.dsl_validator import DSLValidator  # noqa: E402
from app.services.strategy_presets import A_SHARE_STRATEGY_PRESETS  # noqa: E402


def seed(tenant_id: int | None = 1) -> list[dict]:
    validator = DSLValidator()
    db = SessionLocal()
    results = []
    try:
        for preset in A_SHARE_STRATEGY_PRESETS:
            dsl = preset["dsl"]
            report = validator.validate(dsl)
            if not report.valid:
                raise RuntimeError(
                    f"Preset '{preset['key']}' failed DSL validation: "
                    f"{[(e.code, e.path, e.message) for e in report.errors]}"
                )
            existing = (
                db.query(StrategyV2)
                .filter(StrategyV2.name == preset["name"])
                .filter(StrategyV2.tenant_id == tenant_id if tenant_id is not None else StrategyV2.tenant_id.is_(None))
                .first()
            )
            if existing is not None:
                results.append({"name": preset["name"], "id": str(existing.id), "action": "exists"})
                continue

            strategy = StrategyV2(
                name=preset["name"],
                description=preset["description"],
                strategy_type=preset["strategy_type"],
                source_type=preset["source_type"],
                status="draft",
                tenant_id=tenant_id,
            )
            db.add(strategy)
            db.flush()

            dsl_hash = compute_dsl_hash(dsl)
            version = StrategyVersion(
                strategy_id=strategy.id,
                version_no=1,
                status="draft",
                tenant_id=tenant_id,
                dsl_version=str(dsl["schema_version"]),
                rule_dsl=dsl,
                dsl_hash=dsl_hash,
                created_by="seed_a_share_strategies",
            )
            db.add(version)
            db.flush()
            results.append({"name": preset["name"], "id": str(strategy.id), "version_id": str(version.id), "dsl_hash": dsl_hash[:12], "action": "created"})

        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()
    return results


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--tenant-id", type=int, default=1)
    args = parser.parse_args()
    for r in seed(args.tenant_id):
        print(r)
