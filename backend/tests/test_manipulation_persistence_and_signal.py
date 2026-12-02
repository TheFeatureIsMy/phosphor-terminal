"""Tests for Manipulation DB persistence, Signal Center push (Route 1),
tenant admin access, and scheduled workstation runners."""
from __future__ import annotations

import uuid

from fastapi.testclient import TestClient

from app.config import settings
from app.domain.signal import Signal
from app.models.agent_signal import AgentProfile
from app.models.provider_config import ProviderConfig
from app.models.tenant import Membership, Tenant
from app.models.user import User
from app.services.auth import create_access_token
from app.services.manipulation.case_repository import ManipulationCaseRepository
from app.services.workstation_schedulers import (
    ManipulationWatcherScheduler,
    ScheduledAgentRunner,
)


def _create_user_with_tenant(session, *, role: str = "owner", is_superuser: bool = False):
    suffix = uuid.uuid4().hex[:8]
    user = User(
        username=f"u-{suffix}",
        email=f"{suffix}@example.com",
        hashed_password="x",
        is_active=True,
        is_superuser=is_superuser,
    )
    tenant = Tenant(name=f"t-{suffix}", slug=f"t-{suffix}")
    session.add_all([user, tenant])
    session.flush()
    session.add(Membership(user_id=user.id, tenant_id=tenant.id, role=role))
    session.commit()
    token = create_access_token({"sub": str(user.id), "tid": str(tenant.id), "role": role})
    return user, tenant, {"Authorization": f"Bearer {token}"}


def test_case_repository_persists_across_instances_and_computes_similarity(session):
    repo1 = ManipulationCaseRepository(db=session, tenant_id=1)
    c_hist = repo1.create_case(
        symbol="DOGE/USDT",
        market="crypto",
        manipulation_type="M2",
        confidence=0.82,
        evidence={"consolidation_score": 75},
        evidence_layers={
            "A_price": {"available": True, "score": 0.85, "quality": 0.9},
            "E_cross_market": {"available": True, "score": 0.70, "quality": 0.9},
        },
        initial_stage="completed",
        outcome={"peak_price_change_pct": 42.5, "collapse_depth_pct": -35.0},
    )
    c_active = repo1.create_case(
        symbol="PEPE/USDT",
        market="crypto",
        manipulation_type="M2",
        confidence=0.75,
        evidence={"consolidation_score": 72},
        evidence_layers={
            "A_price": {"available": True, "score": 0.80, "quality": 0.9},
            "E_cross_market": {"available": True, "score": 0.65, "quality": 0.9},
        },
        initial_stage="accumulate",
    )
    session.commit()

    # Fresh repository instance simulates process restart reading from SQLite/Postgres
    repo2 = ManipulationCaseRepository(db=session, tenant_id=1)
    fetched = repo2.get_case(c_active["id"])
    assert fetched is not None
    assert fetched["symbol"] == "PEPE/USDT"
    sims = repo2.find_similar(c_active["id"], top_n=5)
    assert len(sims) == 1
    assert sims[0]["id"] == c_hist["id"]
    assert sims[0]["similarity"] > 0.95


def test_historical_scan_persists_cases_and_samples(client: TestClient, session, monkeypatch):
    import app.services.manipulation.data_adapter as da

    class _PumpDumpAdapter:
        def get_ohlcv(self, symbol: str, timeframe: str, limit: int = 100):
            # Realistic 180h series: baseline (0-79) -> pump (80-95, +55%) -> dump (95-115, -45%) -> calm
            # Ensures window[80:110] captures 5 pump bars + 5 dump bars in its last-10 tail for M1.
            candles = []
            price = 100.0
            for i in range(180):
                vol = 100.0
                if 75 <= i < 85:
                    o = price
                    price = price * 1.05
                    c = price
                    h = c * 1.02
                    l = o * 0.99
                    vol = 2800.0
                elif 85 <= i < 95:
                    o = price
                    price = price * 0.94
                    c = price
                    h = o * 1.02
                    l = c * 0.98
                    vol = 3200.0 if i < 89 else 15000.0
                elif 95 <= i < 110:
                    o = price
                    price = price * 0.96
                    c = price
                    h = o * 1.06
                    l = c * 0.96
                    vol = 2600.0
                else:
                    o = price
                    c = price * 1.0005
                    h = max(o, c) * 1.002
                    l = min(o, c) * 0.998
                candles.append({
                    "open": o,
                    "high": h,
                    "low": l,
                    "close": c,
                    "volume": vol,
                })
            return candles

    monkeypatch.setattr(da, "LiveMarketDataAdapter", _PumpDumpAdapter)
    resp = client.post("/api/v2/manipulation/historical-scan?symbol=SOL/USDT&limit=180")
    assert resp.status_code == 200
    body = resp.json()
    assert body["scanned_candles"] == 180
    assert body["confirmed_cases"] >= 1
    assert body["persisted_cases"] >= 1

    cases_resp = client.get("/api/v2/manipulation/cases?active_only=false")
    assert cases_resp.status_code == 200
    assert any(c["symbol"] == "SOL/USDT" for c in cases_resp.json())

    stats_resp = client.get("/api/v2/manipulation/training/stats")
    assert stats_resp.status_code == 200
    assert stats_resp.json()["total_samples"] >= 1


def test_push_case_to_signal_route_1_aggressive_and_conservative(client: TestClient, session):
    repo = ManipulationCaseRepository(db=session)
    acc_case = repo.create_case(
        symbol="SOL/USDT",
        market="crypto",
        manipulation_type="M2",
        confidence=0.79,
        evidence={"consolidation_score": 76.0},
        initial_stage="accumulate",
    )
    dist_case = repo.create_case(
        symbol="PEPE/USDT",
        market="crypto",
        manipulation_type="M1",
        confidence=0.84,
        evidence={"distribution_signature": 81.0},
        initial_stage="distribute",
    )
    session.commit()

    r1 = client.post(
        f"/api/v2/manipulation/cases/{acc_case['id']}/push-to-signal",
        json={"profile": "aggressive", "timeframe": "1h", "note": "Follow accumulation breakout"},
    )
    assert r1.status_code == 201
    b1 = r1.json()
    assert b1["action"] == "AMBUSH"
    assert b1["direction"] == "long"
    assert b1["status"] == "active"

    r2 = client.post(
        f"/api/v2/manipulation/cases/{dist_case['id']}/push-to-signal",
        json={"profile": "aggressive", "timeframe": "1h"},
    )
    assert r2.status_code == 201
    assert r2.json()["action"] == "EXIT_OR_SHORT"
    assert r2.json()["direction"] == "short"

    r3 = client.post(
        f"/api/v2/manipulation/cases/{dist_case['id']}/push-to-signal",
        json={"profile": "conservative", "timeframe": "1h"},
    )
    assert r3.status_code == 201
    assert r3.json()["action"] == "EXIT"
    assert r3.json()["direction"] == "hold"

    signals = session.query(Signal).filter(Signal.source_type == "manipulation_radar").all()
    assert len(signals) == 3


def test_tenant_owner_can_manage_own_providers_while_viewer_is_blocked(client: TestClient, session, monkeypatch):
    monkeypatch.setattr(settings, "auth_required", True)
    _, tenant_a, owner_headers = _create_user_with_tenant(session, role="owner")
    _, tenant_b, viewer_headers = _create_user_with_tenant(session, role="viewer")

    session.add_all([
        ProviderConfig(
            tenant_id=tenant_a.id, category="cex", provider_name="binance",
            config={}, enabled=True, is_active=False, priority=0,
            status="unknown", credential_status="missing",
        ),
        ProviderConfig(
            tenant_id=tenant_b.id, category="cex", provider_name="okx",
            config={}, enabled=True, is_active=False, priority=0,
            status="unknown", credential_status="missing",
        ),
    ])
    session.commit()

    resp_owner = client.get("/api/admin/providers", headers=owner_headers)
    assert resp_owner.status_code == 200
    assert {item["provider_name"] for item in resp_owner.json()} == {"binance"}

    resp_viewer = client.get("/api/admin/providers", headers=viewer_headers)
    assert resp_viewer.status_code == 403


def test_scheduled_agent_and_watcher_runners(session, monkeypatch):
    import app.services.manipulation.data_adapter as da
    monkeypatch.setattr(da, "LiveMarketDataAdapter", da.MockMarketDataAdapter)

    agent = AgentProfile(
        name="sched-crypto-watch",
        kind="signal",
        status="active",
        runtime_type="native",
        trigger_type="schedule",
        output_target="signals",
    )
    session.add(agent)
    session.commit()

    watcher = ManipulationWatcherScheduler(
        interval_s=60,
        symbols=["BTC/USDT"],
        session_factory=lambda: session,
    )
    assert watcher.run_once() == 1

    runner = ScheduledAgentRunner(interval_s=60, session_factory=lambda: session)
    assert runner.run_once() == 1


def test_ws_snapshot_payload_includes_db_persisted_active_cases(session):
    from app.routers.manipulation_ws import _snapshot_payload

    repo = ManipulationCaseRepository(db=session, tenant_id=None)
    active = repo.create_case(
        symbol="SUI/USDT",
        market="crypto",
        manipulation_type="M2",
        confidence=0.81,
        evidence={"consolidation_score": 78},
        initial_stage="accumulate",
    )
    completed = repo.create_case(
        symbol="OLD/USDT",
        market="crypto",
        manipulation_type="M1",
        confidence=0.70,
        evidence={},
        initial_stage="completed",
    )
    session.commit()

    payload = _snapshot_payload(db=session)
    assert payload["type"] == "snapshot"
    ids = {item["id"] for item in payload["active_cases"]}
    assert active["id"] in ids
    assert completed["id"] not in ids


def test_failure_clustering_exposes_cluster_id_and_generates_shadow_draft(client: TestClient, session):
    from app.domain.shadow_strategy import FailureClusterRecord
    from app.domain.strategy import StrategyV2, StrategyVersion

    strategy = StrategyV2(name="Cluster Target Strategy", strategy_type="rule_dsl", source_type="manual")
    session.add(strategy)
    session.flush()
    session.add(
        StrategyVersion(
            strategy_id=strategy.id,
            version_no=1,
            status="validated",
            dsl_version="2.5",
            rule_dsl={"filters": {"cooldown_bars": 2}, "risk": {"stop_loss_pct": 2.0}},
            dsl_hash="hash-cluster-test",
            created_by="test",
        )
    )

    row = FailureClusterRecord(
        strategy_id=strategy.id,
        label="stop_hunt_whipsaw",
        sample_size=4,
        total_loss=-1250.0,
        avg_loss=-3.4,
        common_features={"suggested_fix": "Widen stop-loss outside liquidation cluster"},
    )
    session.add(row)
    session.commit()

    summary_resp = client.get("/api/growth/failure-summary")
    assert summary_resp.status_code == 200
    clusters = summary_resp.json()["clusters"]
    matched = [c for c in clusters if c["cluster_id"] == str(row.id)]
    assert len(matched) == 1
    assert matched[0]["cluster_name"] == "stop_hunt_whipsaw"

    gen_resp = client.post(f"/api/growth/failure-clusters/{row.id}/generate-shadow-strategy")
    assert gen_resp.status_code in (200, 201)
    assert gen_resp.json()["source_failure_cluster_id"] == str(row.id)
    assert gen_resp.json()["target_strategy_id"] == str(strategy.id)
    assert isinstance(gen_resp.json()["created_at"], str)

    list_resp = client.get("/api/shadow-strategies")
    assert list_resp.status_code == 200
    draft_id = gen_resp.json()["id"]
    assert any(item["id"] == draft_id for item in list_resp.json())

    # Validate & enqueue baseline + shadow comparison backtest
    from app.models.strategy import BacktestRun

    assert client.post(f"/api/shadow-strategies/{draft_id}/validate").status_code == 200
    bt_resp = client.post(f"/api/shadow-strategies/{draft_id}/backtest")
    assert bt_resp.status_code == 200
    shadow_cmd_id = bt_resp.json()["backtest_command_id"]

    # Insert matching completed BacktestRun records and verify comparison deltas
    version_row = session.query(StrategyVersion).filter(StrategyVersion.strategy_id == strategy.id).first()
    session.add_all([
        BacktestRun(
            strategy_id=1,
            strategy_uuid=strategy.id,
            strategy_version_uuid=version_row.id,
            dsl_hash=version_row.dsl_hash,
            status="completed",
            start_date="2025-01-01",
            end_date="2025-03-01",
            initial_capital=10000.0,
            win_rate=48.0,
            max_drawdown=12.5,
            sharpe_ratio=1.1,
            total_return=9.0,
            profit_factor=1.3,
            total_trades=40,
        ),
        BacktestRun(
            strategy_id=1,
            command_id=shadow_cmd_id,
            status="completed",
            start_date="2025-01-01",
            end_date="2025-03-01",
            initial_capital=10000.0,
            win_rate=58.0,
            max_drawdown=8.0,
            sharpe_ratio=1.75,
            total_return=16.5,
            profit_factor=1.9,
            total_trades=36,
        ),
    ])
    session.commit()

    comp_resp = client.get(f"/api/shadow-strategies/{draft_id}/comparison")
    assert comp_resp.status_code == 200
    comp = comp_resp.json()
    assert comp["deltas"]["win_rate"] == 10.0
    assert comp["deltas"]["max_drawdown"] == -4.5
    assert comp["deltas"]["sharpe_ratio"] == 0.65


def test_sync_case_publishes_ws_event_and_ml_training_endpoint(client: TestClient, session):
    from types import SimpleNamespace
    from app.domain.manipulation import ManipulationTrainingSampleRecord
    from app.routers.manipulation import _sync_case_from_scan
    from app.services.manipulation.pubsub import subscribe, unsubscribe

    q = subscribe()
    try:
        res = SimpleNamespace(
            manipulation_score=86.0,
            stop_hunt_score=82.0,
            pump_dump_score=20.0,
            liquidity_trap_score=30.0,
            funding_squeeze_score=40.0,
            holder_concentration_score=25.0,
            data_quality={"layer_a": True, "layer_b": False, "layer_c": False, "layer_d": False, "layer_e": False},
            features={
                "cross_market_squeeze_score": 78.0,
                "funding_rate_zscore": 3.1,
                "oi_surge_score": 72.0,
                "stop_hunt_score": 82.0,
                "wick_to_body_ratio": 4.2,
                "volume_zscore": 3.1,
                "consolidation_score": 68.0,
                "sweep_reversal_pct": 1.8,
            },
        )
        created = _sync_case_from_scan(session, None, "AVAX/USDT", res)
        session.commit()
        assert created is not None
        assert not q.empty()
        evt = q.get_nowait()
        assert evt["type"] == "new_case"
        assert evt["symbol"] == "AVAX/USDT"
        assert q.empty()  # no duplicate event published
    finally:
        unsubscribe(q)

    # Seed >= 20 training samples across 2 manipulation types and train MLStagePredictor via HTTP
    for i in range(24):
        mtype = "M1" if i % 2 == 0 else "M2"
        stage = "accumulate" if i % 2 == 0 else "markup"
        next_stage = "markup" if i % 2 == 0 else "distribute"
        session.add(
            ManipulationTrainingSampleRecord(
                case_id=created["id"],
                symbol="AVAX/USDT",
                market="crypto",
                manipulation_type=mtype,
                lifecycle_stage=stage,
                next_stage=next_stage,
                feature_vector={
                    "volume_zscore": 3.0 if mtype == "M1" else 1.2,
                    "consolidation_score": 25.0 if mtype == "M1" else 82.0,
                    "breakout_velocity": 75.0 if mtype == "M1" else 15.0,
                },
                available_layers=["A"],
                outcome={},
            )
        )
    session.commit()

    train_resp = client.post("/api/v2/manipulation/training/train")
    assert train_resp.status_code == 200
    body = train_resp.json()
    assert body["trained"] is True
    assert body["sample_count"] >= 24

    stats_resp = client.get("/api/v2/manipulation/training/stats")
    assert stats_resp.status_code == 200
    assert stats_resp.json()["ml_model_status"]["is_trained"] is True

    detail_resp = client.get(f"/api/v2/manipulation/cases/{created['id']}")
    assert detail_resp.status_code == 200
    assert detail_resp.json()["ml_prediction"] is not None
    assert detail_resp.json()["ml_prediction"]["is_trained"] is True
