"""Idempotent seeder creating the demo A-share StrategyGroup over seeded presets."""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from sqlalchemy import select  # noqa: E402

from app.database import SessionLocal, init_db  # noqa: E402
from app.domain.risk import CapitalPool  # noqa: E402, F401
from app.domain.strategy import StrategyV2, StrategyVersion  # noqa: E402
from app.domain.strategy_group import (  # noqa: E402, F401
    StrategyGroup,
    StrategyGroupMember,
    StrategyGroupRebalanceRun,
)
from app.models.tenant import Tenant  # noqa: E402, F401

GROUP_NAME = "A股核心组合 · Q-Mom + 三态参考"

MEMBER_SPECS = [
    ("Q-Mom 低波质量动量 (沪深300核心)", "core", True, 0.75, 1.0, 10),
    ("三态组合路由 · 牛震熊 (Meta-Router Ref)", "range", True, 0.25, 0.5, 20),
    ("同事参考 · 池化超跌反弹 (Pool Rebound Ref)", "bear", False, 0.0, 0.3, 30),
]


def seed_group(*, tenant_id: int) -> str:
    init_db()
    with SessionLocal() as db:
        existing = db.scalar(
            select(StrategyGroup).where(
                StrategyGroup.tenant_id == tenant_id,
                StrategyGroup.name == GROUP_NAME,
            )
        )
        if existing is not None:
            print(f"[exists] {existing.id} · {existing.name}")
            return str(existing.id)

        group = StrategyGroup(
            tenant_id=tenant_id,
            name=GROUP_NAME,
            description=(
                "演示组合：默认 shared_slot 共享槽位（规避1/3现金锁死），"
                "默认关闭独立亏损的参考腿(同事池化超跌反弹)，"
                "可在工作台一键切换 equal_weight / soft_router / custom_weight 对比轧差与敞口。"
            ),
            allocation_mode="shared_slot",
            benchmark_symbol="510300.SH",
            max_gross_exposure=1.0,
            max_symbol_weight=0.25,
            min_rebalance_delta=0.005,
            router_config={"confirm_weeks": 2, "bear_weight_cap": 0.5},
            status="active",
        )
        db.add(group)
        db.flush()

        attached = 0
        for name, role_key, enabled, base_w, cap_w, prio in MEMBER_SPECS:
            strat = db.scalar(
                select(StrategyV2).where(
                    StrategyV2.tenant_id == tenant_id,
                    StrategyV2.name == name,
                )
            )
            if not strat:
                print(f"[skip-missing-strategy] {name}")
                continue
            ver = db.scalar(
                select(StrategyVersion)
                .where(StrategyVersion.strategy_id == strat.id)
                .order_by(StrategyVersion.version_no.desc())
                .limit(1)
            )
            db.add(
                StrategyGroupMember(
                    tenant_id=tenant_id,
                    group_id=group.id,
                    strategy_id=strat.id,
                    strategy_version_id=ver.id if ver else None,
                    role_key=role_key,
                    enabled=enabled,
                    base_weight=base_w,
                    max_weight_cap=cap_w,
                    priority=prio,
                )
            )
            attached += 1

        db.commit()
        print(f"[created] {group.id} · {group.name} (members={attached})")
        return str(group.id)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--tenant-id", type=int, default=1)
    args = parser.parse_args()
    seed_group(tenant_id=args.tenant_id)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
