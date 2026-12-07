"""Tests for Futu OpenAPI (with 1-click FutuOpenD deploy) and Tonghuashun iFinD adapters."""
from __future__ import annotations

import asyncio
from unittest.mock import AsyncMock, MagicMock, patch

from app.services.providers.base import ProviderCategory
from app.services.providers.categories import register_all
from app.services.providers.categories.cex.futu import FutuProvider, normalize_futu_code
from app.services.providers.categories.market_data.ths_ifind import THSiFindProvider, normalize_ifind_code
from app.services.providers.registry import registry

register_all()


def _mock_aiohttp_response(status: int, json_payload):
    resp = MagicMock()
    resp.status = status
    resp.headers = {}
    resp.json = AsyncMock(return_value=json_payload)
    resp.text = AsyncMock(return_value=str(json_payload))
    resp.__aenter__ = AsyncMock(return_value=resp)
    resp.__aexit__ = AsyncMock(return_value=False)
    session = MagicMock()
    session.get = MagicMock(return_value=resp)
    session.post = MagicMock(return_value=resp)
    session.request = MagicMock(return_value=resp)
    session.delete = MagicMock(return_value=resp)
    session.__aenter__ = AsyncMock(return_value=session)
    session.__aexit__ = AsyncMock(return_value=False)
    return session


def test_futu_and_ths_ifind_registered():
    assert "futu" in registry.list_providers(ProviderCategory.CEX)
    assert "ths_ifind" in registry.list_providers(ProviderCategory.MARKET_DATA)


def test_futu_provider_code_normalization_and_rest_order(client):
    assert normalize_futu_code("00700.HK") == "HK.00700"
    assert normalize_futu_code("600519.SH") == "SH.600519"
    assert normalize_futu_code("NVDA") == "US.NVDA"

    futu = FutuProvider()
    with patch.object(futu, "_probe_tcp", new=AsyncMock(return_value=4)):
        hc = asyncio.run(futu.test_connection({}, {"mode": "simulate", "opend_host": "127.0.0.1", "opend_port": 11111}))
        assert hc.success is True
        assert hc.latency_ms == 4

    # Register futu and route HK equity order through REST bridge
    r = client.post(
        "/api/admin/providers",
        json={
            "category": "cex",
            "provider_name": "futu",
            "enabled": True,
            "priority": 95,
            "config": {"mode": "simulate", "rest_base_url": "http://127.0.0.1:22499"},
            "credentials": {"api_token": "futu-tok"},
        },
    )
    assert r.status_code == 201

    st = client.get("/api/v2/brokers/status")
    assert st.status_code == 200
    assert st.json()["market_routes"]["hk_stock"]["provider_name"] == "futu"

    sess_rest = _mock_aiohttp_response(200, {"order_id": "ft-101", "status": "submitted"})
    with patch("app.services.providers.categories.cex.futu.aiohttp.ClientSession", return_value=sess_rest):
        ord_res = client.post("/api/v2/brokers/orders", json={"symbol": "00700.HK", "side": "buy", "qty": 100})
        assert ord_res.status_code == 200
        assert ord_res.json()["provider"] == "futu"
        assert ord_res.json()["symbol"] == "HK.00700"


def test_ths_ifind_token_exchange_and_data():
    assert normalize_ifind_code("600519") == "600519.SH"
    assert normalize_ifind_code("300750") == "300750.SZ"

    ifind = THSiFindProvider()
    sess_tok = _mock_aiohttp_response(200, {"errorcode": 0, "data": {"access_token": "ACC_7DAY"}})
    with patch("app.services.providers.categories.market_data.ths_ifind.aiohttp.ClientSession", return_value=sess_tok):
        hc = asyncio.run(ifind.test_connection({"refresh_token": "REF_LONG"}, {}))
        assert hc.success is True

    sess_hf = _mock_aiohttp_response(200, {"errorcode": 0, "tables": [{"thscode": "600519.SH", "table": {"close": [1680.0]}}]})
    with (
        patch.object(ifind, "exchange_access_token", new=AsyncMock(return_value="ACC_7DAY")),
        patch("app.services.providers.categories.market_data.ths_ifind.aiohttp.ClientSession", return_value=sess_hf),
    ):
        hf = asyncio.run(
            ifind.fetch_high_frequency(
                {"refresh_token": "REF_LONG"},
                {},
                codes="600519",
                startdate="2026-12-07 09:30:00",
                enddate="2026-12-07 15:00:00",
            )
        )
        assert hf["errorcode"] == 0
        assert hf["tables"][0]["thscode"] == "600519.SH"


def test_futu_opend_deploy_endpoint_and_bulk_import(client):
    res_dry = client.post("/api/admin/providers/futu/deploy-opend", json={"dry_run": True, "port": 19999})
    assert res_dry.status_code == 200
    data = res_dry.json()
    assert data["status"] == "ready"
    assert "docker compose -f docker-compose.futu.yml" in data["command"]

    res_imp = client.post(
        "/api/admin/providers/bulk-import",
        json={
            "raw_text": (
                "THS_IFIND_REFRESH_TOKEN=ths_ref_123\n"
                "FUTU_LOGIN_ACCOUNT=1008600\n"
                "FUTU_TRD_PWD_MD5=0123456789abcdef0123456789abcdef\n"
            )
        },
    )
    assert res_imp.status_code == 200
    provs = {item["provider_name"] for item in res_imp.json()["imported"]}
    assert {"ths_ifind", "futu"}.issubset(provs)
