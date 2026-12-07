"""Tests for Batch 2 roadmap deliverables:
- Whole-market Eastmoney active board normalization & merge
- Free equity/CN news adapters (cls_cn, finnhub, tiingo) + Hotspots CN merge
- Configurable manipulation radar background watchlist + scheduler resolution
- Multi-provider intelligent routing summary, set-primary, routing weights & LLM role failover
"""
from __future__ import annotations

import asyncio
import urllib.parse
from unittest.mock import AsyncMock, MagicMock, patch

from app.services import equity_market_data as emd
from app.services.llm_service import LLMResponse, LLMService
from app.services.providers.base import ProviderCategory
from app.services.providers.categories import register_all
from app.services.providers.categories.news.cls_cn import CLSNewsProvider
from app.services.providers.categories.news.finnhub import FinnhubProvider
from app.services.providers.categories.news.tiingo import TiingoProvider
from app.services.providers.registry import registry
from app.services.workstation_schedulers import ManipulationWatcherScheduler

register_all()


def test_eastmoney_active_board_normalization_and_merge(monkeypatch):
    def fake_http_get_json(url: str, timeout: float = 4.5):
        url = urllib.parse.unquote(url)
        if "clist/get" in url and "m:0+t:6" in url:
            return {
                "data": {
                    "diff": [
                        {"f12": "600519", "f13": 1, "f2": 1680.0, "f3": 2.4, "f6": 9.8e9, "f15": 1690.0, "f16": 1650.0},
                        {"f12": "300750", "f13": 0, "f2": 210.5, "f3": 4.1, "f6": 7.2e9, "f15": 212.0, "f16": 202.0},
                        {"f12": "835670", "f13": 0, "f2": 18.2, "f3": 1.1, "f6": 1.2e8, "f15": 18.5, "f16": 17.8},
                    ]
                }
            }
        if "clist/get" in url and "m:128" in url:
            return {
                "data": {
                    "diff": [
                        {"f12": "0700", "f13": 116, "f2": 420.0, "f3": 1.8, "f6": 8.4e9, "f15": 425.0, "f16": 414.0},
                    ]
                }
            }
        if "clist/get" in url and "m:105" in url:
            return {
                "data": {
                    "diff": [
                        {"f12": "PLTR", "f13": 105, "f2": 65.4, "f3": 5.2, "f6": 3.5e9, "f15": 66.0, "f16": 62.1},
                    ]
                }
            }
        return {"data": {"diff": []}}

    monkeypatch.setattr(emd, "_http_get_json", fake_http_get_json)

    a_rows = emd.fetch_eastmoney_active_board("a_share", limit=30)
    assert [r["symbol"] for r in a_rows] == ["600519.SH", "300750.SZ", "835670.BJ"]

    hk_rows = emd.fetch_eastmoney_active_board("hk_stock", limit=30)
    assert hk_rows[0]["symbol"] == "00700.HK"

    us_rows = emd.fetch_eastmoney_active_board("us_stock", limit=30)
    assert us_rows[0]["symbol"] == "PLTR"

    monkeypatch.delenv("PYTEST_CURRENT_TEST", raising=False)
    monkeypatch.setattr(emd, "canonical_equity_tickers", lambda market_id="all": [])
    # Wait: targets is non-empty for us_stock when canonical returns something, test merge when seed exists:
    monkeypatch.setattr(emd, "canonical_equity_tickers", lambda market_id="all": ["NVDA"])
    merged = emd.fetch_equity_batch_snapshots(market_id="us_stock", include_active_board=True)
    assert "PLTR" in [r["symbol"] for r in merged]


def test_batch2_news_adapters_registered_and_feeds():
    news_names = set(registry.list_providers(ProviderCategory.NEWS))
    assert {"cls_cn", "finnhub", "tiingo"}.issubset(news_names)

    # 1. cls_cn (zero-config)
    with patch(
        "app.services.providers.categories.news.cls_cn.fetch_json",
        new=AsyncMock(
            return_value=(
                200,
                {
                    "data": {
                        "roll_data": [
                            {"id": 101, "title": "央行宣布降准支持实体经济", "ctime": 1733000000},
                        ]
                    }
                },
            )
        ),
    ):
        cls_feed = asyncio.run(CLSNewsProvider().fetch_symbol_sentiment_feed({}, {}, "600519.SH"))
    assert cls_feed is not None
    assert cls_feed["post_count"] == 1
    assert "央行" in cls_feed["items"][0]["title"]

    # 2. finnhub
    with patch(
        "app.services.providers.categories.news.finnhub.fetch_json",
        new=AsyncMock(
            return_value=(
                200,
                [{"headline": "NVIDIA beats data-center guidance", "datetime": 1733000000, "source": "Reuters", "url": "https://x.test"}],
            )
        ),
    ):
        fh_feed = asyncio.run(FinnhubProvider().fetch_symbol_sentiment_feed({"api_key": "fk_1"}, {}, "NVDA"))
    assert fh_feed is not None
    assert fh_feed["items"][0]["title"] == "NVIDIA beats data-center guidance"

    # 3. tiingo
    with patch(
        "app.services.providers.categories.news.tiingo.fetch_json",
        new=AsyncMock(
            return_value=(
                200,
                [{"title": "Apple unveils edge AI silicon", "source": "Bloomberg", "url": "https://tiingo.test", "publishedDate": "2026-12-06T00:00:00Z"}],
            )
        ),
    ):
        tg_feed = asyncio.run(TiingoProvider().fetch_symbol_sentiment_feed({"api_key": "tk_1"}, {}, "AAPL"))
    assert tg_feed is not None
    assert tg_feed["items"][0]["source"] == "tiingo"


def test_provider_routing_set_primary_and_summary(client):
    r1 = client.post(
        "/api/admin/providers",
        json={
            "category": "cex",
            "provider_name": "binance",
            "enabled": True,
            "priority": 10,
            "credentials": {"api_key": "k1", "api_secret": "s1"},
            "config": {"mode": "demo"},
        },
    )
    assert r1.status_code == 201
    p1 = r1.json()["id"]

    r2 = client.post(
        "/api/admin/providers",
        json={
            "category": "cex",
            "provider_name": "okx",
            "enabled": True,
            "priority": 50,
            "credentials": {"api_key": "k2", "api_secret": "s2", "passphrase": "pw2"},
            "config": {},
        },
    )
    assert r2.status_code == 201
    p2 = r2.json()["id"]

    # Set binance (p1) as active primary explicitly
    sp = client.post(f"/api/admin/providers/{p1}/set-primary")
    assert sp.status_code == 200
    assert sp.json()["is_active"] is True

    # Add two LLMs with roles
    l1 = client.post(
        "/api/admin/providers",
        json={
            "category": "llm",
            "provider_name": "deepseek",
            "instance_name": "ds-fast",
            "enabled": True,
            "priority": 80,
            "credentials": {"api_key": "sk-1"},
            "config": {"model": "deepseek-chat", "routing_role": "fast"},
        },
    )
    assert l1.status_code == 201
    l2 = client.post(
        "/api/admin/providers",
        json={
            "category": "llm",
            "provider_name": "xai_grok",
            "instance_name": "grok-deep",
            "enabled": True,
            "priority": 60,
            "credentials": {"api_key": "xai-1"},
            "config": {"model": "grok-3", "routing_role": "reasoning"},
        },
    )
    assert l2.status_code == 201
    l2_id = l2.json()["id"]

    upd = client.patch(
        f"/api/admin/providers/{l2_id}/routing",
        json={"priority": 95, "routing_role": "reasoning", "is_active": True},
    )
    assert upd.status_code == 200
    assert upd.json()["priority"] == 95

    summary = client.get("/api/admin/providers/routing-summary")
    assert summary.status_code == 200
    data = summary.json()
    assert data["execution"]["primary"]["id"] == p1
    assert any(b["id"] == p2 for b in data["execution"]["backups"])
    assert data["llm"]["routes"]["fast"]["instance_name"] == "ds-fast"
    assert data["llm"]["routes"]["reasoning"]["instance_name"] == "grok-deep"


def test_llm_role_routing_and_automatic_failover(client, session):
    r_fast = client.post(
        "/api/admin/providers",
        json={
            "category": "llm",
            "provider_name": "local_bridge",
            "instance_name": "cli-fast",
            "enabled": True,
            "priority": 100,
            "config": {"base_url": "http://127.0.0.1:4000/v1", "model": "fast-m", "routing_role": "fast"},
        },
    )
    assert r_fast.status_code == 201

    r_reason = client.post(
        "/api/admin/providers",
        json={
            "category": "llm",
            "provider_name": "local_bridge",
            "instance_name": "cli-reason",
            "enabled": True,
            "priority": 50,
            "config": {"base_url": "http://127.0.0.1:4001/v1", "model": "reason-m", "routing_role": "reasoning"},
        },
    )
    assert r_reason.status_code == 201

    svc = LLMService()
    reason_cands = svc.select_candidates(session, role="reasoning")
    assert reason_cands[0].instance_name == "cli-reason"

    calls: list[str] = []

    async def flaky_chat(messages, credentials, config, **kwargs):
        model_name = config.get("model", "")
        calls.append(model_name)
        if model_name == "fast-m":
            raise RuntimeError("upstream 429")
        return {
            "content": "failover ok",
            "model": model_name,
            "tokens_used": 8,
            "latency_ms": 12,
        }

    fake_adapter = MagicMock()
    fake_adapter.chat = flaky_chat
    with patch("app.services.llm_service.registry.get", return_value=fake_adapter):
        resp = asyncio.run(
            svc.chat(session, [{"role": "user", "content": "hi"}], role="fast")
        )
    assert isinstance(resp, LLMResponse)
    assert calls == ["fast-m", "reason-m"]
    assert resp.content == "failover ok"


def test_manipulation_watchlist_api_and_scheduler_resolution(client, session):
    r_get = client.get("/api/v2/manipulation/watchlist")
    assert r_get.status_code == 200
    assert isinstance(r_get.json()["symbols"], list)

    r_put = client.put(
        "/api/v2/manipulation/watchlist",
        json={"symbols": ["BTC/USDT", "600519.SH", "NVDA", "00700.HK", "nvda"], "run_now": False},
    )
    assert r_put.status_code == 200
    assert r_put.json()["symbols"] == ["BTC/USDT", "600519.SH", "NVDA", "00700.HK"]

    resolved = ManipulationWatcherScheduler()._resolve_symbols(session)
    assert resolved == ["BTC/USDT", "600519.SH", "NVDA", "00700.HK"]
