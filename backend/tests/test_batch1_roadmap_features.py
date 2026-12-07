"""Tests for Batch 1 roadmap deliverables: DingTalk/WeCom/WxPusher, Grok/OpenRouter/LocalBridge, bulk-import/detect-local, SMC get_market_view."""
from __future__ import annotations

import asyncio
from datetime import datetime, timezone
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from app.services.providers.categories import register_all
from app.services.providers.categories.notification.dingtalk import DingTalkProvider, sign_dingtalk_url
from app.services.providers.categories.notification.wecom import WeComProvider
from app.services.providers.categories.notification.wxpusher import WxPusherProvider
from app.services.providers.registry import registry
from app.services.providers.base import ProviderCategory


register_all()


def test_new_providers_registered():
    llms = set(registry.list_providers(ProviderCategory.LLM))
    notifs = set(registry.list_providers(ProviderCategory.NOTIFICATION))
    assert {"xai_grok", "openrouter", "local_bridge"}.issubset(llms)
    assert {"dingtalk", "wecom", "wxpusher"}.issubset(notifs)


def test_dingtalk_signing_and_send():
    signed = sign_dingtalk_url("https://oapi.dingtalk.com/robot/send?access_token=abc", "SEC123", ts_ms=1700000000000)
    assert "timestamp=1700000000000" in signed
    assert "sign=" in signed

    resp = MagicMock()
    resp.status = 200
    resp.json = AsyncMock(return_value={"errcode": 0, "errmsg": "ok"})
    resp.__aenter__ = AsyncMock(return_value=resp)
    resp.__aexit__ = AsyncMock(return_value=False)
    session = MagicMock()
    session.post = MagicMock(return_value=resp)
    session.__aenter__ = AsyncMock(return_value=session)
    session.__aexit__ = AsyncMock(return_value=False)

    with patch("app.services.providers.categories.notification.dingtalk.aiohttp.ClientSession", return_value=session):
        res = asyncio.run(
            DingTalkProvider().test_connection(
                {"webhook_url": "https://oapi.dingtalk.com/robot/send?access_token=abc", "secret": "SEC123"},
                {"msg_type": "markdown"},
            )
        )
    assert res.success is True


def test_wecom_and_wxpusher_send():
    wecom_resp = MagicMock()
    wecom_resp.status = 200
    wecom_resp.json = AsyncMock(return_value={"errcode": 0, "errmsg": "ok"})
    wecom_resp.__aenter__ = AsyncMock(return_value=wecom_resp)
    wecom_resp.__aexit__ = AsyncMock(return_value=False)
    wecom_session = MagicMock()
    wecom_session.post = MagicMock(return_value=wecom_resp)
    wecom_session.__aenter__ = AsyncMock(return_value=wecom_session)
    wecom_session.__aexit__ = AsyncMock(return_value=False)

    with patch("app.services.providers.categories.notification.wecom.aiohttp.ClientSession", return_value=wecom_session):
        res = asyncio.run(
            WeComProvider().test_connection({"webhook_url": "https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=x"}, {})
        )
    assert res.success is True

    wx_resp = MagicMock()
    wx_resp.status = 200
    wx_resp.json = AsyncMock(return_value={"code": 1000, "msg": "ok"})
    wx_resp.__aenter__ = AsyncMock(return_value=wx_resp)
    wx_resp.__aexit__ = AsyncMock(return_value=False)
    wx_session = MagicMock()
    wx_session.post = MagicMock(return_value=wx_resp)
    wx_session.__aenter__ = AsyncMock(return_value=wx_session)
    wx_session.__aexit__ = AsyncMock(return_value=False)

    with patch("app.services.providers.categories.notification.wxpusher.aiohttp.ClientSession", return_value=wx_session):
        res2 = asyncio.run(WxPusherProvider().test_connection({"app_token": "AT_1", "uid": "UID_1"}, {}))
    assert res2.success is True


def test_local_bridge_selected_without_api_key(client):
    r = client.post(
        "/api/admin/providers",
        json={
            "category": "llm",
            "provider_name": "local_bridge",
            "instance_name": "local-cli",
            "enabled": True,
            "config": {"base_url": "http://127.0.0.1:4000/v1", "model": "qwen2.5"},
        },
    )
    assert r.status_code == 201
    from app.services.llm_service import LLMService
    from app.database import SessionLocal

    with SessionLocal() as db:
        picked = LLMService().select_provider(db, instance_name="local-cli")
    assert picked is not None
    assert picked.provider_name == "local_bridge"


def test_bulk_import_and_detect_local_endpoints(client):
    res = client.post(
        "/api/admin/providers/bulk-import",
        json={
            "raw_text": (
                "XAI_API_KEY=xai-test-123\n"
                "DINGTALK_WEBHOOK=https://oapi.dingtalk.com/robot/send?access_token=t1\n"
                "DINGTALK_SECRET=SEC999\n"
                "WECOM_WEBHOOK=https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=w1\n"
                "UNKNOWN_KEY=ignored\n"
            )
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["imported_count"] == 3
    assert "UNKNOWN_KEY" in data["skipped_keys"]

    listed = client.get("/api/admin/providers").json()
    names = {(row["category"], row["provider_name"]) for row in listed}
    assert ("llm", "xai_grok") in names
    assert ("notification", "dingtalk") in names
    assert ("notification", "wecom") in names

    det = client.post("/api/admin/providers/detect-local")
    assert det.status_code == 200
    assert "detected" in det.json()


def test_structure_engine_get_market_view_succeeds():
    from app.services.structure.engine import StructureEngine

    bars = [
        {
            "timestamp": datetime(2026, 12, 6, 0, i % 60, tzinfo=timezone.utc),
            "open": 100.0 + i * 0.2,
            "high": 101.0 + i * 0.2,
            "low": 99.5 + i * 0.2,
            "close": 100.5 + i * 0.2,
            "volume": 1200.0 + i * 10,
        }
        for i in range(60)
    ]
    with patch("app.services.market_data.MarketDataService.get_ohlcv_sync", return_value=bars):
        out = asyncio.run(StructureEngine().get_market_view(symbol="BTC/USDT", timeframe="5m"))
    assert out["state"] == "healthy"
    assert out["symbol"] == "BTC/USDT"
    assert out["premium_discount"] in ("premium", "discount", "equilibrium")
