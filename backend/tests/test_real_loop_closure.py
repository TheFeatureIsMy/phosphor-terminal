"""Tests for Phase 1 & Phase 2 real-data equity integration and unattended Paper/Growth loop."""
from __future__ import annotations

import uuid
from datetime import datetime, timezone

from app.domain.manipulation import ManipulationCaseRecord
from app.domain.strategy import StrategyV2, StrategyVersion
from app.models.dryrun import DryRunRun
from app.services.equity_market_data import (
    canonical_equity_tickers,
    eastmoney_secids,
    infer_equity_market,
    is_equity_symbol,
    tencent_codes,
)
from app.services.growth.growth_service import GrowthService
from app.services.market_data import MarketDataService
from app.services.market_snapshot_service import MarketSnapshotService
from app.services.paper_signal_service import PaperSignalService
from app.services.signal_service import SignalService
from app.services.workstation_schedulers import (
    PaperSignalMarkToMarketScheduler,
    ensure_default_scanner_profiles,
)
from app.workers.dryrun_handler import StartDryRunHandler, StopDryRunHandler
from app.domain.command import CommandBusCommand


def test_equity_symbol_helpers_and_codes():
    assert is_equity_symbol("600519.SH") is True
    assert is_equity_symbol("300750.SZ") is True
    assert is_equity_symbol("00700.HK") is True
    assert is_equity_symbol("NVDA") is True
    assert is_equity_symbol("BTC/USDT") is False

    assert infer_equity_market("600519.SH") == "a_share"
    assert infer_equity_market("00700.HK") == "hk_stock"
    assert infer_equity_market("NVDA") == "us_stock"

    assert eastmoney_secids("300750.SZ") == ["0.300750"]
    assert eastmoney_secids("00700.HK") == ["116.00700"]
    assert tencent_codes("600519.SH") == ["sh600519"]
    assert len(canonical_equity_tickers("a_share")) >= 10


def test_market_snapshot_uses_live_equity_fetch_when_available(monkeypatch, session):
    import app.services.market_snapshot_service as mss

    monkeypatch.delenv("PYTEST_CURRENT_TEST", raising=False)
    monkeypatch.setattr(mss, "_SNAPSHOT_CACHE", {})
    monkeypatch.setattr(mss, "_FAILED_FETCH_UNTIL", {})
    svc = MarketSnapshotService()
    monkeypatch.setattr(
        svc,
        "fetch_live_equity_tickers",
        lambda market_id="all": [
            {
                "market_id": "a_share",
                "exchange": "eastmoney",
                "symbol": "300750.SZ",
                "base_asset": "300750",
                "quote_asset": "CNY",
                "price": 272.5,
                "bid": 272.4,
                "ask": 272.6,
                "spread_bps": 7.3,
                "change_24h_pct": 4.2,
                "range_24h_pct": 5.5,
                "quote_volume_24h": 6_200_000_000.0,
                "funding_rate": None,
                "volume_ratio": 2.4,
                "ts": 1700000000000,
            }
        ],
    )
    snap = svc.get_or_refresh_snapshot(
        db=session,
        market_id="a_share",
        force_refresh=True,
        allow_offline_benchmark=False,
    )
    assert snap["source_mode"] == "live_exchange"
    assert len(snap["items"]) == 1
    assert snap["items"][0]["symbol"] == "300750.SZ"
    assert snap["items"][0]["sector_id"] == "a_nev_battery"


def test_paper_mtm_scheduler_closes_tp_and_feeds_case_and_growth(monkeypatch, session, tmp_path):
    # Create strategy version so GrowthService daily review can emit a review record
    strat = StrategyV2(name="Growth Anchor", strategy_type="rule_dsl", source_type="manual")
    session.add(strat)
    session.flush()
    ver = StrategyVersion(
        strategy_id=strat.id,
        version_no=1,
        dsl_version="2.5",
        dsl_hash="h1",
        created_by="test",
        rule_dsl={
            "schema_version": "2.5",
            "timeframe": "1d",
            "symbols": ["300750.SZ"],
            "entry": {"logic": "AND", "rules": [{"type": "indicator_threshold", "indicator": "rsi", "params": {"period": 14}, "operator": "<", "value": 35}]},
            "exit": {"logic": "OR", "rules": [{"type": "indicator_threshold", "indicator": "rsi", "params": {"period": 14}, "operator": ">", "value": 70}]},
        },
        status="draft",
    )
    session.add(ver)

    case = ManipulationCaseRecord(
        symbol="300750.SZ",
        market="a_share",
        manipulation_type="stop_hunt",
        lifecycle_stage="suspected",
        confidence=0.78,
        evidence_layers={},
    )
    session.add(case)
    session.flush()

    sig = SignalService(session).create_signal({
        "source_type": "manipulation_radar",
        "source_id": case.id,
        "source_name": "反庄雷达",
        "symbol": "300750.SZ",
        "market": "a_share",
        "direction": "long",
        "confidence": 0.8,
        "score": 80.0,
        "trigger_condition": {"stop_loss": "3%", "take_profit": "5%"},
        "structured_output": {"case_id": str(case.id)},
    })
    paper = PaperSignalService(session).open_from_signal(sig, entry_price=100.0, size_usdt=1000.0)
    session.commit()

    # Feed live price hitting +6% take-profit via ticker cache / batch snapshot
    monkeypatch.setattr(
        PaperSignalService,
        "_batch_fetch_prices",
        lambda self, syms: {s: 106.0 for s in syms},
    )

    class _SessionCtx:
        def __enter__(self):
            return session
        def __exit__(self, *args):
            pass

    sched = PaperSignalMarkToMarketScheduler(interval_s=0, session_factory=lambda: _SessionCtx())
    res = sched.run_once()
    assert res["updated"] == 1
    assert res["closed"] == 1

    session.refresh(paper)
    session.refresh(case)
    assert paper.status == "closed"
    assert paper.exit_reason == "take_profit"
    assert paper.pnl_pct == 6.0
    assert (case.outcome or {}).get("paper_verified") is True
    assert (case.outcome or {}).get("paper_pnl_pct") == 6.0

    # Growth daily review consumes closed PaperSignalPosition when ExecutionTrade is empty
    report = GrowthService(session).create_daily_review(days=1)
    assert report.metrics["total_trades"] == 1
    assert report.metrics["win_rate"] == 1.0


def test_native_paper_dryrun_for_equity_basket(monkeypatch, session):
    monkeypatch.setattr(PaperSignalService, "_fetch_live_price", lambda self, s: 250.0)
    cmd = CommandBusCommand(
        id=uuid.uuid4(),
        command_type="start_dryrun",
        aggregate_type="strategy_version",
        payload={
            "dsl": {
                "schema_version": "2.5",
                "timeframe": "1d",
                "symbols": ["300750.SZ", "NVDA"],
                "risk": {"stoploss": -0.04, "max_open_trades": 2},
                "metadata": {"name": "Equity Rotation"},
            },
            "dsl_hash": "eq123",
            "symbols": ["300750.SZ", "NVDA"],
            "stake_amount": 500,
            "max_open_trades": 2,
            "initial_wallet": 10000,
            "exchange": "binance",
            "strategy_id": 1,
        },
        status="running",
        idempotency_key=f"eq-dryrun-{uuid.uuid4()}",
        requested_by="test",
        timeout_sec=60,
        retry_count=0,
        max_retries=3,
    )
    session.add(cmd)
    session.flush()

    out = StartDryRunHandler().execute(cmd, session)
    assert out["mode"] == "paper_native"
    assert len(out["paper_position_ids"]) == 2
    run = session.get(DryRunRun, out["dryrun_run_id"])
    assert run is not None
    assert run.exchange == "paper_native"
    assert run.status == "running"

    stop_cmd = CommandBusCommand(
        id=uuid.uuid4(),
        command_type="stop_dryrun",
        aggregate_type="dryrun_run",
        payload={"dryrun_run_id": run.id},
        status="running",
        idempotency_key=f"eq-stop-{uuid.uuid4()}",
        requested_by="test",
        timeout_sec=60,
        retry_count=0,
        max_retries=3,
    )
    session.add(stop_cmd)
    session.flush()
    stopped = StopDryRunHandler().execute(stop_cmd, session)
    assert stopped["status"] == "stopped"


def test_scanner_profile_bootstrap_endpoint(client, session):
    from app.models.tenant import Membership, Tenant
    from app.models.user import User
    from app.services.auth import create_access_token

    u = User(username="boot", email="boot@example.com", hashed_password="x", is_active=True, is_superuser=True)
    t = Tenant(name="boot", slug="boot")
    session.add_all([u, t])
    session.flush()
    session.add(Membership(user_id=u.id, tenant_id=t.id, role="owner"))
    session.commit()
    token = create_access_token({"sub": str(u.id), "tid": str(t.id), "role": "owner"})

    resp = client.post(
        "/api/v2/scanner/profiles/bootstrap?auto_paper=true&run_now=false",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 200
    assert len(resp.json()["profiles"]) == 2
