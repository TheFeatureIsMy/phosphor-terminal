"""Phase 2 tests: CommandBus rebalance dispatch, safety gates, and equity curve comparison."""
from __future__ import annotations

import uuid

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database.base import Base
from app.domain.command import CommandBusCommand
from app.domain.strategy import StrategyV2, StrategyVersion
from app.models.tenant import Tenant
from app.schemas.strategy_group import (
    AddStrategyGroupMemberRequest,
    CreateStrategyGroupRequest,
    EquityCompareRequest,
    StrategyGroupDispatchRequest,
    StrategyIntentInput,
    UpdateStrategyGroupRequest,
)
from app.services.account_risk_firewall import AccountRiskFirewall
from app.services.strategy_group_backtest_service import StrategyGroupBacktestService
from app.services.strategy_group_execution_service import (
    StrategyGroupExecutionBlockedError,
    StrategyGroupExecutionService,
)
from app.services.strategy_group_service import StrategyGroupService
from app.workers.handlers import get_handler


@pytest.fixture()
def db():
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    SessionLocal = sessionmaker(bind=engine)
    session = SessionLocal()
    try:
        session.add(Tenant(id=1, name="Alpha", slug="alpha"))
        session.commit()
        yield session
    finally:
        session.close()
        engine.dispose()


def _make_group_with_members(db):
    svc = StrategyGroupService(db)
    s_core = StrategyV2(name="Q-Mom Core", strategy_type="rule_dsl", source_type="research", status="active", tenant_id=1)
    s_range = StrategyV2(name="Range Leg", strategy_type="rule_dsl", source_type="research", status="active", tenant_id=1)
    db.add_all([s_core, s_range])
    db.flush()
    for s, syms in [
        (s_core, ["600036.SH", "600519.SH", "600900.SH"]),
        (s_range, ["600036.SH", "000100.SZ"]),
    ]:
        db.add(
            StrategyVersion(
                strategy_id=s.id,
                version_no=1,
                status="validated",
                dsl_version="2.5",
                rule_dsl={
                    "schema_version": "2.5",
                    "timeframe": "1d",
                    "symbols": syms,
                    "universe": {"mode": "static", "market_id": "a_share"},
                    "entry": {
                        "logic": "AND",
                        "rules": [
                            {"type": "indicator_cross", "indicator": "close", "params": {}, "cross_indicator": "sma", "cross_params": {"period": 10}, "direction": "crosses_above"},
                        ],
                    },
                    "exit": {
                        "logic": "OR",
                        "rules": [
                            {"type": "indicator_cross", "indicator": "close", "params": {}, "cross_indicator": "sma", "cross_params": {"period": 10}, "direction": "crosses_below"},
                        ],
                    },
                },
                dsl_hash=f"h-{uuid.uuid4().hex[:8]}",
                created_by="test",
                tenant_id=1,
            )
        )
    db.flush()
    g = svc.create_group(
        CreateStrategyGroupRequest(
            name="Phase 2 Test Group",
            allocation_mode="shared_slot",
            benchmark_symbol="510300.SH",
            status="active",
        ),
        tenant_id=1,
    )
    svc.add_member(g.id, AddStrategyGroupMemberRequest(strategy_id=s_core.id, role_key="core", base_weight=0.75), tenant_id=1)
    svc.add_member(g.id, AddStrategyGroupMemberRequest(strategy_id=s_range.id, role_key="range", base_weight=0.25), tenant_id=1)
    db.commit()
    return g, s_core, s_range


def test_dispatch_idempotency_worker_and_safety_gates(db):
    g, s_core, _ = _make_group_with_members(db)
    exec_svc = StrategyGroupExecutionService(db)
    group_svc = StrategyGroupService(db)

    # 1. Live mode blocked by default (LIVE_SMALL_ENABLED=false / no live_small pool)
    with pytest.raises(StrategyGroupExecutionBlockedError) as exc_live:
        exec_svc.dispatch_rebalance(
            g.id,
            StrategyGroupDispatchRequest(mode="live", as_of="2026-12-23"),
            tenant_id=1,
        )
    assert exc_live.value.status_code == 403

    # 2. Paper dispatch succeeds + idempotency deduplicates
    req = StrategyGroupDispatchRequest(
        mode="paper",
        as_of="2026-12-23",
        intents=[
            StrategyIntentInput(strategy_id=s_core.id, symbol="600036.SH", target_weight=0.2),
        ],
    )
    d1 = exec_svc.dispatch_rebalance(g.id, req, tenant_id=1)
    db.commit()
    d2 = exec_svc.dispatch_rebalance(g.id, req, tenant_id=1)
    db.commit()
    assert d1 is not None and d2 is not None
    assert d1.deduplicated is False
    assert d2.deduplicated is True
    assert d1.command_id == d2.command_id

    # 3. Worker handler executes command cleanly under manual block: BUY blocked, SELL allowed
    handler = get_handler("rebalance_strategy_group")
    assert handler is not None
    cmd = db.get(CommandBusCommand, d1.command_id)
    assert cmd is not None

    AccountRiskFirewall.activate_manual_block(reason="test-lock", tenant_id=1)
    try:
        out = handler.execute(cmd, db)
        db.commit()
        assert out["status"] == "blocked"
        assert "600036.SH" in out["blocked_entry_symbols"]
    finally:
        AccountRiskFirewall.deactivate_manual_block(tenant_id=1)

    # 4. Paused group blocks even paper dispatch (409)
    group_svc.update_group(g.id, UpdateStrategyGroupRequest(status="paused"), tenant_id=1)
    db.commit()
    with pytest.raises(StrategyGroupExecutionBlockedError) as exc_paused:
        exec_svc.dispatch_rebalance(
            g.id,
            StrategyGroupDispatchRequest(mode="paper", as_of="2026-12-24"),
            tenant_id=1,
        )
    assert exc_paused.value.status_code == 409


def test_equity_compare_four_modes_and_leg_metrics(db):
    g, _, _ = _make_group_with_members(db)
    bt_svc = StrategyGroupBacktestService(db)
    res = bt_svc.compare_equity_curves(
        g.id,
        EquityCompareRequest(bars=180, fee_per_side=0.0015, allow_offline_benchmark=True, seed=11, persist=True),
        tenant_id=1,
    )
    db.commit()
    assert res is not None
    assert res.data_source_mode in ("offline_benchmark", "live_cached")
    assert len(res.series) >= 10
    assert [m.allocation_mode for m in res.mode_metrics] == [
        "shared_slot",
        "equal_weight",
        "soft_router",
        "custom_weight",
    ]
    assert len(res.leg_metrics) == 2
    assert res.run_id is not None
    assert res.latest_regime in ("BULL", "RANGE", "BEAR")
    assert res.series[0].shared_slot == 1.0
