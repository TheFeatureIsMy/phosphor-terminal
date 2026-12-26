"""Tests for multi-market execution capabilities & manual order-ticket push / daily digest."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, patch

import pytest
from sqlalchemy.orm import sessionmaker

from app.services.order_ticket_notifier import (
    SHANGHAI_TZ,
    build_market_execution_matrix,
    build_order_ticket,
    format_order_ticket_markdown,
    get_signal_push_config,
    push_signal_order_ticket,
    save_signal_push_config,
    send_daily_order_digest,
)
from app.services.signal_service import SignalService
from app.services.workstation_schedulers import DailyOrderDigestScheduler


def test_market_capabilities_distinguish_auto_vs_a_share_push_only(session):
    matrix = build_market_execution_matrix(session, tenant_id=None)
    by_mkt = {m["market_id"]: m for m in matrix}
    assert by_mkt["crypto"]["auto_trade_supported"] is True
    assert by_mkt["us_stock"]["auto_trade_supported"] is True
    assert by_mkt["hk_stock"]["auto_trade_supported"] is True
    assert by_mkt["a_share"]["auto_trade_supported"] is False
    assert by_mkt["a_share"]["active_mode"] == "signal_push"


def test_a_share_order_ticket_uses_100_share_lots_and_short_warning(session):
    svc = SignalService(session)
    sig_long = svc.create_signal({
        "source_type": "market_scanner",
        "symbol": "600519.SH",
        "market": "a_share",
        "direction": "long",
        "confidence": 0.82,
        "score": 88.5,
        "reasoning": "量价齐升突破60日线",
        "structured_output": {"price": 150.0, "stop_loss": "4%", "take_profit": "10%"},
    })
    payload_long = svc._repo.get_payload(sig_long.id)
    ticket = build_order_ticket(
        sig_long,
        payload_long,
        config={"default_order_amount_cny": 35000.0, "default_order_amount_usd": 1000.0},
    )
    assert ticket["market_id"] == "a_share"
    assert ticket["currency"] == "CNY"
    assert ticket["suggested_qty"] == 200.0  # floor(35000 / 15000) = 2 lots = 200 shares
    assert "200 股（2 手）" in ticket["qty_label"]
    assert ticket["stop_loss"] == 144.0
    assert ticket["take_profit"] == 165.0

    title, md = format_order_ticket_markdown(ticket)
    assert "600519.SH" in title
    assert "200 股（2 手）" in md
    assert "T+1" in md

    sig_short = svc.create_signal({
        "source_type": "market_scanner",
        "symbol": "000001.SZ",
        "direction": "short",
        "structured_output": {"price": 12.0},
    })
    # Even when market is omitted on creation, SignalService infers a_share from .SZ
    assert sig_short.market == "a_share"
    t_short = build_order_ticket(sig_short, svc._repo.get_payload(sig_short.id))
    assert "不支持普通做空" in t_short["side_label"]


def test_order_ticket_handles_over_budget_hkd_fx_and_micro_crypto_precision(session):
    svc = SignalService(session)
    # 1. High-price A-share exceeding single-order budget flags over_budget warning
    sig_maotai = svc.create_signal({
        "source_type": "manual",
        "symbol": "600519.SH",
        "direction": "long",
        "structured_output": {"price": 1500.0},
    })
    t_maotai = build_order_ticket(
        sig_maotai,
        svc._repo.get_payload(sig_maotai.id),
        config={"default_order_amount_cny": 10000.0, "default_order_amount_usd": 1000.0},
    )
    assert t_maotai["over_budget"] is True
    assert "超单笔预算" in t_maotai["qty_label"]
    assert any("已高于您设置的单笔预算" in n for n in t_maotai["execution_notes"])

    # 2. HK stock converts USD budget to HKD (~7.8x) before estimating lots
    sig_hk = svc.create_signal({
        "source_type": "manual",
        "symbol": "01810.HK",
        "direction": "long",
        "structured_output": {"price": 30.0},
    })
    assert sig_hk.market == "hk_stock"
    t_hk = build_order_ticket(
        sig_hk,
        svc._repo.get_payload(sig_hk.id),
        config={"default_order_amount_cny": 10000.0, "default_order_amount_usd": 1000.0},
    )
    assert t_hk["budget_amount"] == 7800.0
    assert t_hk["suggested_qty"] == 200.0  # floor(7800 / 3000) = 2 lots = 200 shares

    # 3. Micro-price crypto does NOT round to 0.0
    sig_pepe = svc.create_signal({
        "source_type": "manual",
        "symbol": "PEPE/USDT",
        "direction": "long",
        "structured_output": {"price": 0.00001234},
    })
    t_pepe = build_order_ticket(sig_pepe, svc._repo.get_payload(sig_pepe.id))
    assert t_pepe["limit_price"] is not None and t_pepe["limit_price"] > 0
    assert t_pepe["stop_loss"] is not None and t_pepe["stop_loss"] > 0
    assert t_pepe["take_profit"] is not None and t_pepe["take_profit"] > t_pepe["limit_price"]


@pytest.mark.asyncio
async def test_push_signal_ticket_and_daily_digest_dedup(test_engine, session):
    save_signal_push_config(
        session,
        None,
        {
            "enabled": True,
            "mode": "instant_and_daily",
            "daily_time_utc8": "09:15",
            "channels": ["wecom"],
            "markets": ["a_share", "us_stock"],
            "default_order_amount_cny": 20000.0,
        },
    )
    svc = SignalService(session)
    sig = svc.create_signal({
        "source_type": "market_scanner",
        "symbol": "300750.SZ",
        "market": "a_share",
        "direction": "long",
        "confidence": 0.76,
        "score": 84.0,
        "reasoning": "宁德时代放量站稳均线",
        "structured_output": {"price": 200.0},
    })
    sig.status = "active"
    session.commit()

    TestSession = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)
    mock_dispatch = AsyncMock(return_value=[{"provider": "wecom", "ok": True, "latency_ms": 42}])
    with patch("app.services.order_ticket_notifier.dispatch_notification", mock_dispatch):
        res = await push_signal_order_ticket(session, sig, svc._repo.get_payload(sig.id), tenant_id=None)
        assert res["sent"] is True
        assert res["ticket"]["suggested_qty"] == 100.0
        assert mock_dispatch.await_args.kwargs["channels"] == ["wecom"]

        # Daily digest scheduler runs once at 09:20 UTC+8 and deduplicates the second tick
        sched = DailyOrderDigestScheduler(session_factory=TestSession)
        t_before = datetime(2026, 12, 26, 9, 10, tzinfo=SHANGHAI_TZ)
        assert await sched.run_once_async(now_utc8=t_before) == 0

        t_after = datetime(2026, 12, 26, 9, 20, tzinfo=SHANGHAI_TZ)
        assert await sched.run_once_async(now_utc8=t_after) == 1
        assert await sched.run_once_async(now_utc8=t_after) == 0

        session.expire_all()
        cfg = get_signal_push_config(session, tenant_id=None)
        assert cfg["last_daily_sent_date"] == "2026-12-26"

        manual_digest = await send_daily_order_digest(session, tenant_id=None, mark_sent=False)
        assert manual_digest["sent"] is True
        assert manual_digest["ticket_count"] >= 1


def test_signal_push_api_endpoints(client):
    resp = client.get("/api/v2/brokers/status")
    assert resp.status_code == 200
    body = resp.json()
    assert "market_capabilities" in body
    assert "signal_push" in body
    a_share = next(m for m in body["market_capabilities"] if m["market_id"] == "a_share")
    assert a_share["auto_trade_supported"] is False

    upd = client.put(
        "/api/v2/brokers/signal-push/config",
        json={
            "mode": "daily",
            "daily_time_utc8": "09:10",
            "channels": ["wecom", "dingtalk"],
            "markets": ["a_share", "hk_stock"],
            "default_order_amount_cny": 15000,
        },
    )
    assert upd.status_code == 200
    cfg = upd.json()["config"]
    assert cfg["mode"] == "daily"
    assert cfg["daily_time_utc8"] == "09:10"
    assert cfg["channels"] == ["wecom", "dingtalk"]
    assert cfg["default_order_amount_cny"] == 15000.0

    mock_dispatch = AsyncMock(return_value=[{"provider": "wecom", "ok": True}])
    with patch("app.services.order_ticket_notifier.dispatch_notification", mock_dispatch):
        expires = (datetime.now(timezone.utc) + timedelta(hours=24)).isoformat()
        created = client.post(
            "/api/v2/signals",
            json={
                "source_type": "manual",
                "symbol": "600519.SH",
                "market": "a_share",
                "direction": "long",
                "confidence": 0.8,
                "expires_at": expires,
                "reasoning": "A股信号测试",
                "structured_output": {"price": 100.0},
            },
        )
        assert created.status_code == 201
        sig_id = created.json()["id"]

        pushed = client.post(f"/api/v2/signals/{sig_id}/push-order-ticket", json={"entry_price": 100.0})
        assert pushed.status_code == 200
        assert pushed.json()["sent"] is True
        assert pushed.json()["ticket"]["market_id"] == "a_share"
        assert pushed.json()["ticket"]["suggested_qty"] == 100.0

        digest = client.post("/api/v2/brokers/signal-push/send-digest", json={"hours": 24})
        assert digest.status_code == 200
        assert digest.json()["sent"] is True
