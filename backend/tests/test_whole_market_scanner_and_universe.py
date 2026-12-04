"""Tests for whole-market scanner funnel, DSL Universe validation, and multi-asset backtest engine."""
from __future__ import annotations

import uuid

from fastapi.testclient import TestClient

from app.domain.strategy import StrategyV2
from app.models.strategy import BacktestRun
from app.models.tenant import Membership, Tenant
from app.models.user import User
from app.services.auth import create_access_token
from app.services.dsl_validator import DSLValidator
from app.services.market_scanner_service import MarketScannerService, score_universe
from app.services.market_snapshot_service import (
    L0FilterConfig,
    apply_l0_filters,
    build_offline_benchmark_universe,
    normalize_ccxt_tickers,
)
from app.services.universe_backtest_service import (
    UniverseBacktestService,
    generate_synthetic_universe_ohlcv,
)


def _auth_headers(session, *, role: str = "owner"):
    suffix = uuid.uuid4().hex[:8]
    user = User(
        username=f"scanner-{suffix}",
        email=f"scanner-{suffix}@example.com",
        hashed_password="x",
        is_active=True,
        is_superuser=True,
    )
    tenant = Tenant(name=f"ts-{suffix}", slug=f"ts-{suffix}")
    session.add_all([user, tenant])
    session.flush()
    session.add(Membership(user_id=user.id, tenant_id=tenant.id, role=role))
    session.commit()
    token = create_access_token({"sub": str(user.id), "tid": str(tenant.id), "role": role})
    return user, tenant, {"Authorization": f"Bearer {token}"}


def test_normalize_and_l0_filters():
    raw = {
        "BTC/USDT:USDT": {
            "last": 95000.0,
            "bid": 94995.0,
            "ask": 95005.0,
            "quoteVolume": 2_000_000_000.0,
            "percentage": 2.4,
            "high": 96000.0,
            "low": 93000.0,
        },
        "USDC/USDT": {
            "last": 1.0,
            "bid": 0.9999,
            "ask": 1.0001,
            "quoteVolume": 500_000_000.0,
            "percentage": 0.01,
        },
        "BTCUP/USDT": {
            "last": 12.0,
            "bid": 11.9,
            "ask": 12.1,
            "quoteVolume": 50_000_000.0,
            "percentage": 18.0,
        },
        "ILLIQ/USDT": {
            "last": 0.25,
            "bid": 0.24,
            "ask": 0.26,
            "quoteVolume": 500_000.0,
            "percentage": 15.0,
        },
        "ETH/BTC": {
            "last": 0.035,
            "bid": 0.0349,
            "ask": 0.0351,
            "quoteVolume": 100_000_000.0,
            "percentage": 1.2,
        },
    }
    items = normalize_ccxt_tickers(raw, funding_rates={"BTCUSDT": -0.0004})
    cfg = L0FilterConfig(quote_asset="USDT", min_24h_volume=10_000_000.0, max_spread_bps=30.0)
    eligible = apply_l0_filters(items, cfg)
    assert [i["symbol"] for i in eligible] == ["BTC/USDT"]
    assert eligible[0]["funding_rate"] == -0.0004


def test_l1_scoring_and_l2_cooldown_and_signal_promotion(session):
    _, tenant, _ = _auth_headers(session)
    bench = build_offline_benchmark_universe()
    eligible = apply_l0_filters(bench, L0FilterConfig(min_24h_volume=10_000_000.0))

    # All 5 presets should rank without error
    for preset in ("volume_surge", "funding_squeeze", "rs_leaders", "oversold_reversal", "composite"):
        ranked = score_universe(eligible, preset_id=preset)
        assert len(ranked) == len(eligible)
        assert ranked[0]["score"] >= ranked[-1]["score"]

    svc = MarketScannerService()
    first = svc.run_scan(
        session,
        tenant_id=tenant.id,
        preset_id="volume_surge",
        top_k=5,
        cooldown_minutes=30,
        override_items=bench,
    )
    assert first["funnel"]["hits_emitted"] == 5
    assert first["funnel"]["cooldown_skipped"] == 0

    # Immediate rescan within cooldown window skips duplicates
    second = svc.run_scan(
        session,
        tenant_id=tenant.id,
        preset_id="volume_surge",
        top_k=5,
        cooldown_minutes=30,
        override_items=bench,
    )
    assert second["funnel"]["hits_emitted"] == 0
    assert second["funnel"]["cooldown_skipped"] == 5

    # Promote first hit to Signal + Paper position
    hit_id = uuid.UUID(first["hits"][0]["id"])
    promoted = svc.promote_hit(session, hit_id, tenant_id=tenant.id, open_paper=True)
    assert promoted["signal_id"]
    assert promoted["paper_position_id"]


def test_dsl_validator_accepts_and_checks_universe_spec():
    validator = DSLValidator()
    dsl = {
        "schema_version": "2.5",
        "timeframe": "1h",
        "symbols": ["BTC/USDT"],
        "universe": {
            "mode": "dynamic_screener",
            "market_id": "crypto",
            "exchange": "binance",
            "filters": {"quote_asset": "USDT", "min_24h_volume": 15_000_000},
            "rank_by": "volume_surge",
            "top_k": 8,
            "rebalance_interval": "4h",
            "max_open_trades": 5,
        },
        "entry": {
            "logic": "AND",
            "rules": [{"type": "indicator_threshold", "indicator": "rsi", "params": {"period": 14}, "operator": ">", "value": 45}],
        },
        "exit": {
            "logic": "OR",
            "rules": [{"type": "indicator_threshold", "indicator": "rsi", "params": {"period": 14}, "operator": ">", "value": 75}],
        },
        "position_sizing": {"type": "fixed_pct", "position_pct": 0.15},
        "risk": {"stoploss": -0.04, "max_open_trades": 5},
    }
    report = validator.validate(dsl)
    assert report.valid, [e.message for e in report.errors]
    assert report.parsed.universe.top_k == 8

    bad = dict(dsl, universe={"mode": "dynamic_screener", "rebalance_interval": "99h", "top_k": 0})
    bad_report = validator.validate(bad)
    assert not bad_report.valid


def test_universe_backtest_walk_forward_and_scanner_replay():
    syms = ["BTC/USDT", "ETH/USDT", "SOL/USDT", "SUI/USDT", "TAO/USDT", "AVAX/USDT", "LINK/USDT", "PEPE/USDT"]
    candles = generate_synthetic_universe_ohlcv(syms, bars=180, timeframe="1h", seed=7)
    dsl = {
        "schema_version": "2.5",
        "timeframe": "1h",
        "symbols": ["BTC/USDT"],
        "universe": {
            "mode": "dynamic_screener",
            "rank_by": "volume_surge",
            "top_k": 4,
            "rebalance_interval": "4h",
            "max_open_trades": 3,
        },
        "entry": {
            "logic": "AND",
            "rules": [{"type": "indicator_threshold", "indicator": "rsi", "params": {"period": 14}, "operator": ">", "value": 48}],
        },
        "exit": {
            "logic": "OR",
            "rules": [{"type": "indicator_threshold", "indicator": "rsi", "params": {"period": 14}, "operator": ">", "value": 74}],
        },
        "position_sizing": {"type": "fixed_stake", "stake_amount": 1500},
        "risk": {"stoploss": -0.04, "minimal_roi": {"0": 0.08}, "max_open_trades": 3},
    }

    svc = UniverseBacktestService()
    wf = svc.run(
        dsl=dsl,
        mode="dynamic_screener",
        candles_by_symbol=candles,
        initial_capital=10_000.0,
        stake_amount=1_500.0,
        max_open_trades=3,
        data_source_mode="offline_benchmark",
    )
    assert wf.success
    assert len(wf.universe_windows) >= 10
    assert len(wf.equity_curve) == 160
    assert wf.metrics["universe_size"] == 8
    assert wf.metrics["total_trades"] > 0
    assert len(wf.symbol_breakdown) > 0

    replay = svc.run(
        dsl=dsl,
        mode="scanner_replay",
        candles_by_symbol=candles,
        initial_capital=10_000.0,
        stake_amount=1_500.0,
        max_open_trades=2,
        data_source_mode="offline_benchmark",
    )
    assert replay.success
    assert replay.scanner_events_summary["signals_triggered"] >= replay.scanner_events_summary["executed_trades"]


def test_scanner_api_end_to_end(client: TestClient, session):
    _, _, headers = _auth_headers(session)

    # 1. Presets
    presets_resp = client.get("/api/v2/scanner/presets", headers=headers)
    assert presets_resp.status_code == 200
    assert len(presets_resp.json()["presets"]) == 5

    # 2. Scan with explicit offline benchmark
    scan_resp = client.post(
        "/api/v2/scanner/scan",
        headers=headers,
        json={
            "preset_id": "rs_leaders",
            "top_k": 6,
            "cooldown_minutes": 0,
            "allow_offline_benchmark": True,
        },
    )
    assert scan_resp.status_code == 200
    body = scan_resp.json()
    assert body["funnel"]["l1_shortlisted"] == 6
    hit_id = body["hits"][0]["id"]

    # 3. Snapshot + Hits + Promote
    snap_resp = client.get("/api/v2/scanner/snapshot?allow_offline_benchmark=true", headers=headers)
    assert snap_resp.status_code == 200
    assert snap_resp.json()["l0_eligible_pairs"] > 5

    hits_resp = client.get("/api/v2/scanner/hits", headers=headers)
    assert hits_resp.status_code == 200
    assert any(h["id"] == hit_id for h in hits_resp.json()["items"])

    promote_resp = client.post(
        f"/api/v2/scanner/hits/{hit_id}/promote",
        headers=headers,
        json={"open_paper": True},
    )
    assert promote_resp.status_code == 200
    assert promote_resp.json()["paper_position_id"] is not None

    # 4. Profiles CRUD
    prof_resp = client.post(
        "/api/v2/scanner/profiles",
        headers=headers,
        json={"name": "Spot Surge Watcher", "preset_id": "volume_surge", "top_k": 10},
    )
    assert prof_resp.status_code == 201
    prof_id = prof_resp.json()["id"]
    list_prof = client.get("/api/v2/scanner/profiles", headers=headers)
    assert any(p["id"] == prof_id for p in list_prof.json()["items"])
    del_prof = client.delete(f"/api/v2/scanner/profiles/{prof_id}", headers=headers)
    assert del_prof.status_code == 200

    # 5. Universe Backtest persistence
    strat = StrategyV2(name="Multi-Asset Surge", strategy_type="rule_dsl", source_type="manual")
    session.add(strat)
    session.commit()

    bt_resp = client.post(
        "/api/v2/scanner/universe-backtest",
        headers=headers,
        json={
            "mode": "dynamic_screener",
            "rank_by": "volume_surge",
            "top_k": 5,
            "max_open_trades": 3,
            "allow_offline_benchmark": True,
            "persist": True,
        },
    )
    assert bt_resp.status_code == 200
    bt_data = bt_resp.json()
    assert bt_data["backtest_run_id"] is not None
    assert len(bt_data["symbol_breakdown"]) > 0
    row = session.get(BacktestRun, bt_data["backtest_run_id"])
    assert row is not None
    assert row.status == "completed"

    # 6. Multi-market (hk_stock / a_share / us_stock / all) support
    hk_resp = client.post(
        "/api/v2/scanner/scan",
        headers=headers,
        json={
            "preset_id": "volume_surge",
            "market_id": "hk_stock",
            "top_k": 5,
            "cooldown_minutes": 0,
            "allow_offline_benchmark": True,
        },
    )
    assert hk_resp.status_code == 200
    assert any(h["symbol"].endswith(".HK") for h in hk_resp.json()["hits"])

    all_resp = client.post(
        "/api/v2/scanner/scan",
        headers=headers,
        json={
            "preset_id": "composite",
            "market_id": "all",
            "top_k": 25,
            "cooldown_minutes": 0,
            "allow_offline_benchmark": True,
        },
    )
    assert all_resp.status_code == 200
    all_body = all_resp.json()
    mkts = {h["market_id"] for h in all_body["hits"]}
    assert {"crypto", "a_share", "us_stock", "hk_stock"}.issubset(mkts)
    assert all_body["breadth"]["total"] > 10
    assert len(all_body["sector_heatmap"]) >= 4

    # 7. Sector catalog + sector-filtered scan + sector universe backtest
    sec_list = client.get("/api/v2/scanner/sectors?market_id=a_share", headers=headers)
    assert sec_list.status_code == 200
    assert any(s["id"] == "a_nev_battery" for s in sec_list.json()["sectors"])

    sec_scan = client.post(
        "/api/v2/scanner/scan",
        headers=headers,
        json={
            "preset_id": "volume_surge",
            "market_id": "a_share",
            "sector_id": "a_ai_semi",
            "top_k": 8,
            "cooldown_minutes": 0,
            "allow_offline_benchmark": True,
        },
    )
    assert sec_scan.status_code == 200
    sec_hits = sec_scan.json()["candidates"]
    assert len(sec_hits) >= 2
    assert all(c["sector_id"] == "a_ai_semi" for c in sec_hits)

    sec_bt = client.post(
        "/api/v2/scanner/universe-backtest",
        headers=headers,
        json={
            "mode": "dynamic_screener",
            "market_id": "a_share",
            "sector_id": "a_ai_semi",
            "rank_by": "volume_surge",
            "top_k": 3,
            "max_open_trades": 2,
            "allow_offline_benchmark": True,
            "persist": False,
        },
    )
    assert sec_bt.status_code == 200
    sec_bt_data = sec_bt.json()
    assert sec_bt_data["sector_id"] == "a_ai_semi"
    assert len(sec_bt_data["universe_symbols"]) >= 2
    assert any(sb["sector_id"] == "a_ai_semi" for sb in sec_bt_data["sector_breakdown"])


def test_sector_prompt_resolution():
    import asyncio
    from app.services.research.symbol_resolver import resolve_symbol_and_market

    sym, mkt = asyncio.run(
        resolve_symbol_and_market("分析沪深A股新能源与锂电行业轮动与龙头对比", explicit_symbol="", explicit_market="a_share")
    )
    assert sym == "SECTOR:a_nev_battery"
    assert mkt == "a_share"

    # Explicit @mention still resolves to single stock even if industry word appears
    sym2, mkt2 = asyncio.run(
        resolve_symbol_and_market("@NVDA 在AI半导体行业中的龙头优势", explicit_symbol="", explicit_market="us_stock")
    )
    assert sym2 == "NVDA"
    assert mkt2 == "us_stock"
