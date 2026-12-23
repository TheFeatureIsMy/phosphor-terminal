"""Tests for StrategyGroup domain, tenant isolation, netting previews, and 4-mode comparisons."""
from __future__ import annotations

import uuid

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database.base import Base
from app.domain.risk import CapitalPool
from app.domain.strategy import StrategyV2, StrategyVersion
from app.domain.strategy_group import (
    StrategyGroup,
    StrategyGroupMember,
    StrategyGroupRebalanceRun,
)
from app.models.tenant import Tenant
from app.schemas.strategy_group import (
    AddStrategyGroupMemberRequest,
    CompareModesRequest,
    CreateStrategyGroupRequest,
    RebalancePreviewRequest,
    StrategyIntentInput,
    UpdateStrategyGroupMemberRequest,
    UpdateStrategyGroupRequest,
)
from app.services.portfolio_router_service import PortfolioMerger, StrategyIntent
from app.services.strategy_group_service import (
    StrategyGroupConflictError,
    StrategyGroupService,
    StrategyGroupValidationError,
)


@pytest.fixture()
def db():
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    SessionLocal = sessionmaker(bind=engine)
    session = SessionLocal()
    try:
        t1 = Tenant(id=1, name="Alpha", slug="alpha")
        t2 = Tenant(id=2, name="Beta", slug="beta")
        session.add_all([t1, t2])
        session.commit()
        yield session
    finally:
        session.close()
        engine.dispose()


def _make_strategy(db, *, tenant_id: int, name: str, market_id: str, symbols: list[str]) -> StrategyV2:
    s = StrategyV2(
        name=name,
        strategy_type="rule_dsl",
        source_type="research",
        status="draft",
        tenant_id=tenant_id,
    )
    db.add(s)
    db.flush()
    v = StrategyVersion(
        strategy_id=s.id,
        version_no=1,
        status="draft",
        dsl_version="2.5",
        rule_dsl={
            "schema_version": "2.5",
            "timeframe": "1d",
            "symbols": symbols,
            "universe": {"mode": "static", "market_id": market_id},
        },
        dsl_hash=f"hash-{uuid.uuid4().hex[:8]}",
        created_by="test",
        tenant_id=tenant_id,
    )
    db.add(v)
    db.flush()
    return s


def test_crud_benchmark_inference_and_tenant_isolation(db):
    svc = StrategyGroupService(db)
    s_a = _make_strategy(db, tenant_id=1, name="Q-Mom", market_id="a_share", symbols=["600036.SH", "600519.SH"])
    s_crypto = _make_strategy(db, tenant_id=2, name="BTC-Mom", market_id="crypto", symbols=["BTC/USDT"])
    db.commit()

    pool_t2 = CapitalPool(
        tenant_id=2,
        name="Beta Pool",
        pool_type="paper",
        currency="USDT",
        total_budget=10000,
        max_position_pct_per_trade=0.1,
        max_total_exposure_pct=1.0,
        max_daily_loss_pct=0.05,
        max_drawdown_pct=0.2,
    )
    db.add(pool_t2)
    db.commit()

    # Cross-tenant capital pool rejected
    with pytest.raises(StrategyGroupValidationError):
        svc.create_group(
            CreateStrategyGroupRequest(name="Bad", capital_pool_id=pool_t2.id),
            tenant_id=1,
        )

    g1 = svc.create_group(
        CreateStrategyGroupRequest(name="A-Share Core", allocation_mode="shared_slot"),
        tenant_id=1,
    )
    assert g1.resolved_benchmark_symbol is None

    # Tenant 2 cannot view, update, or delete tenant 1's group
    assert svc.get_group(g1.id, tenant_id=2) is None
    assert svc.update_group(g1.id, UpdateStrategyGroupRequest(name="Hijack"), tenant_id=2) is None
    assert svc.delete_group(g1.id, tenant_id=2) is False

    # Cross-tenant strategy rejected
    with pytest.raises(StrategyGroupValidationError):
        svc.add_member(
            g1.id,
            AddStrategyGroupMemberRequest(strategy_id=s_crypto.id, role_key="core"),
            tenant_id=1,
        )

    # Same-tenant attach succeeds and infers 510300.SH benchmark
    m1 = svc.add_member(
        g1.id,
        AddStrategyGroupMemberRequest(strategy_id=s_a.id, role_key="core", base_weight=0.75),
        tenant_id=1,
    )
    assert m1 is not None
    db.commit()

    # Duplicate attach raises conflict
    with pytest.raises(StrategyGroupConflictError):
        svc.add_member(
            g1.id,
            AddStrategyGroupMemberRequest(strategy_id=s_a.id, role_key="core"),
            tenant_id=1,
        )

    fetched = svc.get_group(g1.id, tenant_id=1)
    assert fetched is not None
    assert fetched.resolved_benchmark_symbol == "510300.SH"
    assert fetched.member_count == 1
    assert fetched.enabled_member_count == 1

    # Tenant 2 group infers BTC/USDT
    g2 = svc.create_group(CreateStrategyGroupRequest(name="Crypto Core"), tenant_id=2)
    svc.add_member(g2.id, AddStrategyGroupMemberRequest(strategy_id=s_crypto.id, role_key="core"), tenant_id=2)
    db.commit()
    assert svc.get_group(g2.id, tenant_id=2).resolved_benchmark_symbol == "BTC/USDT"


def test_tenant_autofill_and_delete_protection(db):
    g = StrategyGroup(tenant_id=1, name="Autofill Group", allocation_mode="shared_slot")
    db.add(g)
    db.flush()

    s = _make_strategy(db, tenant_id=1, name="Leg1", market_id="a_share", symbols=["600036.SH"])
    # Intentionally omit tenant_id to exercise before_insert backfill listener
    mem = StrategyGroupMember(group_id=g.id, strategy_id=s.id, role_key="core")
    run = StrategyGroupRebalanceRun(
        group_id=g.id,
        mode="paper",
        allocation_mode="shared_slot",
        as_of="2026-12-23",
    )
    db.add_all([mem, run])
    db.commit()

    assert mem.tenant_id == 1
    assert run.tenant_id == 1

    svc = StrategyGroupService(db)
    with pytest.raises(StrategyGroupConflictError):
        svc.delete_group(g.id, tenant_id=1)


def test_preview_compare_and_gross_exposure_scaling(db):
    svc = StrategyGroupService(db)
    s_bull = _make_strategy(db, tenant_id=1, name="Bull", market_id="a_share", symbols=["600036.SH", "600900.SH"])
    s_range = _make_strategy(db, tenant_id=1, name="Range", market_id="a_share", symbols=["600036.SH", "600519.SH"])
    s_bear = _make_strategy(db, tenant_id=1, name="Bear", market_id="a_share", symbols=["300750.SZ"])
    db.commit()

    g = svc.create_group(
        CreateStrategyGroupRequest(
            name="3-Leg Portfolio",
            allocation_mode="shared_slot",
            max_gross_exposure=0.5,
            max_symbol_weight=0.25,
            min_rebalance_delta=0.005,
        ),
        tenant_id=1,
    )
    m_bull = svc.add_member(g.id, AddStrategyGroupMemberRequest(strategy_id=s_bull.id, role_key="bull", base_weight=0.6), tenant_id=1)
    svc.add_member(g.id, AddStrategyGroupMemberRequest(strategy_id=s_range.id, role_key="range", base_weight=0.4), tenant_id=1)
    m_bear = svc.add_member(g.id, AddStrategyGroupMemberRequest(strategy_id=s_bear.id, role_key="bear", enabled=True, base_weight=0.0), tenant_id=1)
    db.commit()

    intents = [
        StrategyIntentInput(strategy_id=s_bull.id, symbol="600036.SH", target_weight=0.8),
        StrategyIntentInput(strategy_id=s_bull.id, symbol="600900.SH", target_weight=0.8),
        StrategyIntentInput(strategy_id=s_range.id, symbol="600036.SH", target_weight=0.6),
        StrategyIntentInput(strategy_id=s_range.id, symbol="600519.SH", target_weight=0.6),
        StrategyIntentInput(strategy_id=s_bear.id, symbol="300750.SZ", target_weight=0.5),
    ]

    # Bear enabled triggers empirical warning + gross exposure capped at 0.5
    prev = svc.preview_rebalance(
        g.id,
        RebalancePreviewRequest(as_of="2026-12-23", intents=intents, slot_scale=0.5),
        tenant_id=1,
    )
    assert prev is not None
    assert prev.net_exposure_total <= 0.5 + 1e-6
    assert prev.scaling_applied < 1.0
    assert any("Bear" in w for w in prev.warnings)

    # Disable bear leg -> 300750.SZ disappears
    svc.update_member(g.id, m_bear.id, UpdateStrategyGroupMemberRequest(enabled=False), tenant_id=1)
    db.commit()

    cmp_res = svc.compare_modes(
        g.id,
        CompareModesRequest(as_of="2026-12-23", macro_regime="BEAR", intents=intents, slot_scale=0.5),
        tenant_id=1,
    )
    assert cmp_res is not None
    assert [m.allocation_mode for m in cmp_res.modes] == [
        "shared_slot",
        "equal_weight",
        "soft_router",
        "custom_weight",
    ]
    by_mode = {m.allocation_mode: m for m in cmp_res.modes}
    # In BEAR regime, soft_router zeroes bull leg
    assert by_mode["soft_router"].applied_leg_weights["bull"] == 0.0
    # Custom weight reflects base_weight (bull=0.6, range=0.4)
    assert by_mode["custom_weight"].applied_leg_weights == {"bull": 0.6, "range": 0.4}
    # Bear excluded from merged orders
    assert all(o.symbol != "300750.SZ" for o in by_mode["shared_slot"].orders)
    assert len(cmp_res.leg_attribution) == 3

    # History persisted (1 preview + 1 compare)
    runs = svc.list_runs(g.id, tenant_id=1)
    assert runs is not None and len(runs) == 2

    # Sanity check direct PortfolioMerger custom_weight & scaling
    merger = PortfolioMerger()
    scaled = merger.merge(
        [
            StrategyIntent(strategy_id="a", symbol="S1", as_of="2026-12-23", target_weight=0.8),
            StrategyIntent(strategy_id="b", symbol="S2", as_of="2026-12-23", target_weight=0.8),
        ],
        mode="custom_weight",
        custom_weights={"a": 0.75, "b": 0.25},
        max_symbol_weight=0.5,
        max_gross_exposure=0.4,
    )
    assert abs(sum(o.net_target_weight for o in scaled) - 0.4) < 1e-5
    assert scaled[0].net_target_weight > scaled[1].net_target_weight


def test_soft_router_core_role_fallback(db):
    svc = StrategyGroupService(db)
    s_core = _make_strategy(db, tenant_id=1, name="Core QMom", market_id="a_share", symbols=["600036.SH", "600519.SH"])
    db.commit()
    g = svc.create_group(
        CreateStrategyGroupRequest(name="Core Group", allocation_mode="soft_router"),
        tenant_id=1,
    )
    svc.add_member(g.id, AddStrategyGroupMemberRequest(strategy_id=s_core.id, role_key="core"), tenant_id=1)
    db.commit()

    cmp_res = svc.compare_modes(
        g.id,
        CompareModesRequest(as_of="2026-12-23", macro_regime="RANGE"),
        tenant_id=1,
    )
    assert cmp_res is not None
    sr = {m.allocation_mode: m for m in cmp_res.modes}["soft_router"]
    assert sr.applied_leg_weights["core"] > 0.0
    assert sr.net_exposure_total > 0.0
