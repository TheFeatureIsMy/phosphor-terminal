"""LongPort (长桥 OpenAPI) HK/US/CN Equities Broker Adapter."""
from __future__ import annotations

import hashlib
import hmac
import json
import time
from typing import Any

import aiohttp
from pydantic import BaseModel, Field

from app.services.providers.base import (
    HealthCheckResult,
    ProviderCategory,
    ProviderStatus,
    RateLimitInfo,
)
from app.services.system_trust import client_ssl_context


class LongPortConfig(BaseModel):
    base_url: str = Field(default="https://openapi.longportapp.com")
    region: str = Field(default="hk")
    timeout_s: float = Field(default=10.0)


def normalize_longport_symbol(symbol: str) -> str:
    clean = (symbol or "").strip().upper()
    if clean.endswith(".HK"):
        code = clean[:-3].lstrip("0") or "0"
        return f"{code}.HK"
    if clean.endswith(".SH") or clean.endswith(".SZ") or clean.endswith(".US"):
        return clean
    return f"{clean}.US" if clean else clean


def sign_longport_request(
    method: str,
    uri_path: str,
    query: str,
    body_str: str,
    timestamp: str,
    app_key: str,
    app_secret: str,
    access_token: str,
) -> str:
    """Compute LongPort OpenAPI HMAC-SHA256 request signature."""
    payload_hash = hashlib.sha1(body_str.encode("utf-8")).hexdigest() if body_str else ""
    canonical_headers = f"authorization:{access_token}\nx-api-key:{app_key}\nx-timestamp:{timestamp}\n"
    signed_headers = "authorization;x-api-key;x-timestamp"
    canonical = (
        f"{method.upper()}|{uri_path}|{query}|{canonical_headers}|{signed_headers}|{payload_hash}"
    )
    canonical_digest = hashlib.sha1(canonical.encode("utf-8")).hexdigest()
    sign_str = f"HMAC-SHA256|{canonical_digest}"
    sig = hmac.new(app_secret.encode("utf-8"), sign_str.encode("utf-8"), hashlib.sha256).hexdigest()
    return f"HMAC-SHA256 SignedHeaders={signed_headers}, Signature={sig}"


class LongPortProvider:
    """LongPort OpenAPI broker adapter covering HK (.HK), US (.US), and Stock Connect."""

    category = ProviderCategory.CEX
    provider_name = "longport"
    is_multi_instance = False
    config_schema = LongPortConfig

    def _headers(
        self,
        method: str,
        path: str,
        query: str,
        body_str: str,
        credentials: dict | None,
    ) -> dict[str, str]:
        creds = credentials or {}
        app_key = str(creds.get("app_key") or "").strip()
        app_secret = str(creds.get("app_secret") or "").strip()
        access_token = str(creds.get("access_token") or "").strip()
        if not (app_key and app_secret and access_token):
            raise ValueError("LongPort app_key, app_secret and access_token required")
        ts = f"{time.time():.6f}"
        sig = sign_longport_request(
            method, path, query, body_str, ts, app_key, app_secret, access_token
        )
        return {
            "Authorization": access_token,
            "X-Api-Key": app_key,
            "X-Timestamp": ts,
            "X-Api-Signature": sig,
            "Content-Type": "application/json; charset=utf-8",
        }

    async def test_connection(self, credentials: dict, config: dict) -> HealthCheckResult:
        cfg = self.config_schema.model_validate(config or {})
        path = "/v1/asset/account"
        try:
            headers = self._headers("GET", path, "", "", credentials)
        except ValueError as exc:
            return HealthCheckResult(
                success=False, status=ProviderStatus.ERROR, error=str(exc), latency_ms=None
            )
        url = f"{cfg.base_url.rstrip('/')}{path}"
        timeout = aiohttp.ClientTimeout(total=cfg.timeout_s)
        connector = aiohttp.TCPConnector(ssl=client_ssl_context())
        start = time.monotonic()
        try:
            async with aiohttp.ClientSession(timeout=timeout, connector=connector) as session:
                async with session.get(url, headers=headers) as resp:
                    latency = int((time.monotonic() - start) * 1000)
                    if resp.status == 200:
                        return HealthCheckResult(
                            success=True, status=ProviderStatus.ACTIVE, latency_ms=latency, rate_limit=None
                        )
                    body = await resp.text()
                    st = ProviderStatus.INACTIVE if resp.status in (401, 403) else ProviderStatus.ERROR
                    return HealthCheckResult(
                        success=False, status=st, latency_ms=latency, error=f"HTTP {resp.status}: {body[:120]}"
                    )
        except Exception as exc:
            return HealthCheckResult(
                success=False, status=ProviderStatus.ERROR, latency_ms=None, error=str(exc)[:200]
            )

    async def _call(
        self,
        method: str,
        path: str,
        credentials: dict | None,
        config: dict | None,
        query: str = "",
        payload: dict | None = None,
    ) -> Any:
        cfg = self.config_schema.model_validate(config or {})
        body_str = json.dumps(payload, separators=(",", ":")) if payload is not None else ""
        headers = self._headers(method, path, query, body_str, credentials)
        url = f"{cfg.base_url.rstrip('/')}{path}" + (f"?{query}" if query else "")
        timeout = aiohttp.ClientTimeout(total=cfg.timeout_s)
        connector = aiohttp.TCPConnector(ssl=client_ssl_context())
        async with aiohttp.ClientSession(timeout=timeout, connector=connector) as session:
            async with session.request(method, url, headers=headers, data=body_str or None) as resp:
                data = await resp.json(content_type=None)
                if resp.status >= 400 or (isinstance(data, dict) and data.get("code", 0) not in (0, None)):
                    msg = data.get("message") if isinstance(data, dict) else str(data)
                    raise RuntimeError(f"LongPort HTTP {resp.status}: {msg}")
                return data.get("data", data) if isinstance(data, dict) else data

    async def get_account(self, credentials: dict, config: dict) -> dict[str, Any]:
        cfg = self.config_schema.model_validate(config or {})
        data = await self._call("GET", "/v1/asset/account", credentials, config)
        rows = data.get("list") if isinstance(data, dict) else (data if isinstance(data, list) else [])
        first = rows[0] if rows else {}
        return {
            "provider": self.provider_name,
            "mode": cfg.region,
            "account_id": str(first.get("currency") or cfg.region),
            "currency": str(first.get("currency") or "HKD"),
            "equity": float(first.get("net_assets") or 0),
            "cash": float(first.get("total_cash") or 0),
            "buying_power": float(first.get("buy_power") or 0),
            "status": "ACTIVE",
        }

    async def list_positions(self, credentials: dict, config: dict) -> list[dict[str, Any]]:
        data = await self._call("GET", "/v1/asset/stock", credentials, config)
        rows = data.get("list") if isinstance(data, dict) else []
        out: list[dict[str, Any]] = []
        for acc in rows:
            for s in (acc.get("stock_info") or []):
                out.append({
                    "provider": self.provider_name,
                    "symbol": str(s.get("symbol") or ""),
                    "side": "long",
                    "qty": float(s.get("quantity") or 0),
                    "avg_entry_price": float(s.get("cost_price") or 0),
                    "current_price": float(s.get("cost_price") or 0),
                    "unrealized_pnl": 0.0,
                    "market_value": 0.0,
                })
        return out

    async def list_orders(self, credentials: dict, config: dict) -> list[dict[str, Any]]:
        data = await self._call("GET", "/v1/trade/order/today", credentials, config)
        rows = data.get("orders") if isinstance(data, dict) else []
        return [
            {
                "provider": self.provider_name,
                "order_id": str(o.get("order_id") or ""),
                "symbol": str(o.get("symbol") or ""),
                "side": str(o.get("side") or "").lower(),
                "order_type": str(o.get("order_type") or "MO").lower(),
                "qty": float(o.get("quantity") or 0),
                "filled_qty": float(o.get("executed_quantity") or 0),
                "limit_price": float(o["price"]) if o.get("price") else None,
                "status": str(o.get("status") or "").lower(),
                "submitted_at": str(o.get("submitted_at") or ""),
            }
            for o in rows
            if isinstance(o, dict)
        ]

    async def place_order(
        self,
        credentials: dict,
        config: dict,
        *,
        symbol: str,
        side: str,
        qty: float,
        order_type: str = "market",
        limit_price: float | None = None,
        time_in_force: str = "day",
    ) -> dict[str, Any]:
        lp_type = "LO" if order_type.lower() == "limit" else "MO"
        body: dict[str, Any] = {
            "symbol": normalize_longport_symbol(symbol),
            "order_type": lp_type,
            "side": "Buy" if side.lower() == "buy" else "Sell",
            "submitted_quantity": str(int(qty) if float(qty).is_integer() else qty),
            "time_in_force": "Day" if time_in_force.lower() == "day" else "GTC",
        }
        if lp_type == "LO" and limit_price is not None:
            body["submitted_price"] = str(limit_price)
        data = await self._call("POST", "/v1/trade/order", credentials, config, payload=body)
        return {
            "provider": self.provider_name,
            "order_id": str((data or {}).get("order_id") or ""),
            "symbol": body["symbol"],
            "side": side.lower(),
            "order_type": order_type.lower(),
            "qty": float(qty),
            "status": "submitted",
        }

    async def cancel_order(self, credentials: dict, config: dict, order_id: str) -> dict[str, Any]:
        await self._call("DELETE", "/v1/trade/order", credentials, config, payload={"order_id": order_id})
        return {"provider": self.provider_name, "order_id": order_id, "cancelled": True}

    async def fetch_rate_limit(self, credentials: dict, config: dict) -> RateLimitInfo | None:
        return None

    def mask_config(self, config: dict) -> dict:
        return dict(config)
