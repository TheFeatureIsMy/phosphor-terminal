"""Batch 1 verification: Hotspots & X dual-track feed, dynamic Layer C contract discovery,
Alt-Data DSL evaluation, Signal Center Paper simulation loop, and tenant order isolation."""
from __future__ import annotations

import uuid
from datetime import datetime, timezone

import pandas as pd
import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.domain.manipulation import ManipulationCaseRecord
from app.domain.order import ExecutionOrder
from app.models.tenant import Membership, Tenant
from app.models.user import User
from app.services.auth import create_access_token
from app.services.dsl_interpreter import evaluate_filters, evaluate_group, evaluate_rule
from app.services.dsl_validator import DSLValidator
from app.services.manipulation.live_adapters import LiveOnchainAdapter
from app.services.providers.categories.social.x import XProvider, _parse_rss_items


def _make_df() -> pd.DataFrame:
    return pd.DataFrame([
        {
            "open": 100.0,
            "high": 102.0,
            "low": 99.0,
            "close": 101.0,
            "volume": 500.0,
            "sentiment_score": 0.45,
            "news_heat": 78.0,
            "funding_rate": 0.00005,
            "whale_netflow": 1500000.0,
            "structure_score": 82.0,
        },
        {
            "open": 101.0,
            "high": 103.0,
            "low": 100.0,
            "close": 102.0,
            "volume": 600.0,
            "sentiment_score": -0.35,
            "news_heat": 20.0,
            "funding_rate": 0.002,
            "whale_netflow": 10000.0,
            "structure_score": 40.0,
        },
    ])


def test_dsl_interpreter_evaluates_alt_data_and_manipulation_stages():
    df = _make_df()
    cache = {
        "__manipulation_score__": 0.72,
        "__manipulation_stage__": "accumulate",
        "__signal_confidence__": 0.85,
        "__signal_direction__": "long",
        "__hotspot_titles__": ["BREAKING: SOL ETF approval rumors spark surge on X"],
    }

    filters = [
        {"type": "sentiment_filter", "indicator": "sentiment_score", "operator": ">=", "value": 0.2},
        {
            "type": "news_heat_filter",
            "indicator": "news_heat",
            "params": {"keywords": ["ETF", "SOL"]},
            "operator": ">=",
            "value": 60.0,
        },
        {"type": "funding_filter", "indicator": "funding_rate", "operator": "<=", "value": 0.0001},
        {"type": "onchain_filter", "indicator": "whale_netflow", "operator": ">=", "value": 500000.0},
        {"type": "structure_signal_filter", "indicator": "structure_score", "operator": ">=", "value": 70.0},
        {"type": "signal_confirmation", "min_confidence": 0.7, "required_direction": "long"},
        {
            "type": "manipulation_score_filter",
            "min_score": 0.5,
            "max_score": 0.9,
            "allowed_stages": ["accumulate", "markup"],
        },
    ]
    res = evaluate_filters(df, filters, cache)
    assert list(res) == [True, False]

    # Missing keyword should block row 0 even when numeric heat is high
    bad_kw = {
        "type": "news_heat_filter",
        "indicator": "news_heat",
        "params": {"keywords": ["DOGE"]},
        "operator": ">=",
        "value": 60.0,
    }
    assert list(evaluate_rule(df, bad_kw, cache)) == [False, False]


def test_dsl_validator_accepts_composable_manipulation_entry():
    dsl = {
        "schema_version": "2.5",
        "timeframe": "1h",
        "symbols": ["SOL/USDT"],
        "entry": {
            "logic": "AND",
            "rules": [
                {"type": "news_heat_filter", "indicator": "news_heat", "operator": ">=", "value": 65},
                {
                    "type": "manipulation_score_filter",
                    "min_score": 0.6,
                    "max_score": 0.95,
                    "allowed_stages": ["accumulate"],
                },
            ],
        },
        "exit": {
            "logic": "OR",
            "rules": [{"type": "indicator_threshold", "indicator": "rsi", "params": {"period": 14}, "operator": ">", "value": 75}],
        },
        "filters": [
            {"type": "sentiment_filter", "indicator": "sentiment_score", "operator": ">=", "value": 0.1},
        ],
        "position_sizing": {"type": "fixed_pct", "position_pct": 0.03},
        "risk": {"stoploss": -0.04, "max_open_trades": 3},
    }
    report = DSLValidator().validate(dsl)
    assert report.valid is True


@pytest.mark.asyncio
async def test_x_provider_dual_track_and_hotspots_feed(monkeypatch):
    rss_xml = """<rss><channel><item>
      <title>$SOL surging after major DEX announcement</title>
      <link>https://x.com/example/status/1</link>
      <pubDate>Tue, 02 Dec 2026 10:00:00 GMT</pubDate>
      <author>@solana_insider</author>
    </item></channel></rss>"""
    parsed = _parse_rss_items(rss_xml)
    assert len(parsed) == 1
    assert parsed[0]["source"] == "x_rsshub"

    async def _fake_fetch_json(url: str, params=None, headers=None, timeout_s=10.0):
        if "socialdata.tools" in url:
            return 200, {
                "tweets": [{
                    "id_str": "999",
                    "full_text": "Breaking $WIF whale accumulation detected alongside ETF talk",
                    "tweet_created_at": "2026-12-02T11:00:00Z",
                    "user": {"screen_name": "whale_radar"},
                }]
            }
        return 404, None

    monkeypatch.setattr("app.services.providers.categories.social.x.fetch_json", _fake_fetch_json)
    x = XProvider()
    res = await x.fetch_symbol_sentiment_feed(
        {"socialdata_api_key": "sd-key"}, {"mode": "auto"}, "WIF/USDT",
    )
    assert res is not None
    assert res["post_count"] == 1
    assert res["items"][0]["source"] == "x_socialdata"


def test_hotspots_endpoint_scores_and_extracts_tickers(client: TestClient, monkeypatch):
    async def _fake_public(self, symbol):
        return [
            {
                "source": "cryptopanic",
                "author": "CoinDesk",
                "title": "BREAKING: $SOL spot ETF filing sparks rally and short liquidation",
                "url": "https://example.com/1",
                "published_at": "2026-12-02T12:00:00Z",
                "votes": {"positive": 12, "important": 4},
            }
        ], ["cryptopanic"]

    from app.services import hotspots_service

    hotspots_service._CACHE.clear()
    monkeypatch.setattr(hotspots_service.HotspotsService, "_fetch_public_hotspots", _fake_public)
    resp = client.get("/api/v2/hotspots/feed?symbol=SOL/USDT")
    assert resp.status_code == 200
    data = resp.json()
    assert data["state"] == "healthy"
    assert len(data["items"]) == 1
    assert "SOL" in data["items"][0]["tickers"]
    assert data["items"][0]["heat_score"] >= 60.0


@pytest.mark.asyncio
async def test_live_onchain_adapter_dynamic_contract_resolution(monkeypatch):
    LiveOnchainAdapter._RESOLVED_CONTRACTS.clear()

    async def _fake_fetch_json(url: str, params=None, headers=None, timeout_s=10.0):
        if "dexscreener.com/latest/dex/search" in url:
            return 200, {
                "pairs": [{
                    "chainId": "base",
                    "baseToken": {"symbol": "AERO", "address": "0x940181a94a35a4569e4529a3cdfb74e38fd98631"},
                    "liquidity": {"usd": 8500000},
                    "volume": {"h24": 12000000},
                }]
            }
        if "gopluslabs.io" in url:
            return 200, {
                "result": {
                    "0x940181a94a35a4569e4529a3cdfb74e38fd98631": {
                        "holder_count": 42000,
                        "holders": [{"percent": 0.18}, {"percent": 0.12}, {"percent": 0.09}],
                    }
                }
            }
        return 0, None

    monkeypatch.setattr("app.services.manipulation.live_adapters.fetch_json", _fake_fetch_json)
    snap = await LiveOnchainAdapter()._fetch_snapshot_async("AERO/USDT")
    assert snap.data_quality > 0
    assert snap.top_10_holder_pct == pytest.approx(39.0, rel=1e-2)
    assert snap.dex_volume_24h == 12000000.0


def test_signal_paper_lifecycle_and_case_outcome_feedback(client: TestClient, session):
    case = ManipulationCaseRecord(
        symbol="SOL/USDT",
        market="crypto",
        manipulation_type="M2",
        lifecycle_stage="markup",
        confidence=0.84,
        evidence={},
    )
    session.add(case)
    session.commit()

    create_resp = client.post(
        "/api/v2/signals",
        json={
            "source_type": "manipulation_radar",
            "symbol": "SOL/USDT",
            "direction": "long",
            "confidence": 0.84,
            "score": 4.5,
            "risk_level": "medium",
            "expires_at": "2026-12-10T00:00:00Z",
            "reasoning": "Markup phase detected with L2 ask void and cross-market squeeze",
            "trigger_condition": {"stop_loss": "3%", "take_profit": "8%", "case_id": str(case.id)},
            "structured_output": {"case_id": str(case.id)},
        },
    )
    assert create_resp.status_code == 201
    sig_id = create_resp.json()["id"]

    # Transition pending -> active, then open Paper observation
    assert client.post(f"/api/v2/signals/{sig_id}/transition", json={"target_status": "active"}).status_code == 200
    obs = client.post(f"/api/v2/signals/{sig_id}/observe-paper", json={"entry_price": 150.0, "size_usdt": 1000.0})
    assert obs.status_code == 200
    assert obs.json()["status"] == "observed_in_paper"

    pos_resp = client.get("/api/v2/signals/paper-positions?status=open")
    assert pos_resp.status_code == 200
    assert len(pos_resp.json()["positions"]) == 1
    assert pos_resp.json()["positions"][0]["entry_price"] == 150.0

    # Close at +10% profit and verify manipulation case outcome updated + source stats reflect win
    close_resp = client.post(f"/api/v2/signals/{sig_id}/close-paper", json={"exit_price": 165.0, "reason": "take_profit"})
    assert close_resp.status_code == 200
    assert close_resp.json()["pnl_pct"] == 10.0
    assert close_resp.json()["pnl_usdt"] == 100.0

    session.expire_all()
    refreshed_case = session.get(ManipulationCaseRecord, case.id)
    assert refreshed_case.outcome["paper_verified"] is True
    assert refreshed_case.outcome["paper_pnl_pct"] == 10.0

    stats_resp = client.get("/api/v2/signals/source-stats")
    assert stats_resp.status_code == 200
    radar_stats = [s for s in stats_resp.json()["sources"] if s["source_type"] == "manipulation_radar"][0]
    assert radar_stats["win_rate_pct"] == 100.0
    assert radar_stats["total_pnl_usdt"] == 100.0


def test_tenant_owner_can_view_own_orders_and_trade_review_only(client: TestClient, session, monkeypatch):
    monkeypatch.setattr(settings, "auth_required", True)
    u_a = User(username="ord-a", email="ord-a@example.com", hashed_password="x", is_active=True, is_superuser=False)
    u_b = User(username="ord-b", email="ord-b@example.com", hashed_password="x", is_active=True, is_superuser=False)
    t_a = Tenant(name="ord-ta", slug="ord-ta")
    t_b = Tenant(name="ord-tb", slug="ord-tb")
    session.add_all([u_a, u_b, t_a, t_b])
    session.flush()
    session.add_all([
        Membership(user_id=u_a.id, tenant_id=t_a.id, role="owner"),
        Membership(user_id=u_b.id, tenant_id=t_b.id, role="owner"),
        ExecutionOrder(
            tenant_id=t_a.id,
            latest_ledger_event_id=uuid.uuid4(),
            source_system="freqtrade",
            source_order_id="ord-a-1",
            exchange="binance",
            symbol="SOL/USDT",
            side="buy",
            price=150.0,
            amount=2.0,
            status="filled",
            opened_at=datetime.now(timezone.utc),
        ),
        ExecutionOrder(
            tenant_id=t_b.id,
            latest_ledger_event_id=uuid.uuid4(),
            source_system="freqtrade",
            source_order_id="ord-b-1",
            exchange="binance",
            symbol="DOGE/USDT",
            side="buy",
            price=0.2,
            amount=1000.0,
            status="filled",
            opened_at=datetime.now(timezone.utc),
        ),
    ])
    session.commit()

    tok_a = create_access_token({"sub": str(u_a.id), "tid": str(t_a.id), "role": "owner"})
    headers_a = {"Authorization": f"Bearer {tok_a}"}
    resp_orders = client.get("/api/orders", headers=headers_a)
    assert resp_orders.status_code == 200
    assert [o["symbol"] for o in resp_orders.json()] == ["SOL/USDT"]

    resp_review = client.get("/api/execution/trades/nonexistent/review", headers=headers_a)
    assert resp_review.status_code == 200
