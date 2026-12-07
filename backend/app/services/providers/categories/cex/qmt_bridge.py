"""China A-Share miniQMT / xtquant Local HTTP Bridge Broker Adapter."""
from __future__ import annotations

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


class QMTBridgeConfig(BaseModel):
    base_url: str = Field(default="http://127.0.0.1:18810")
    account_id: str = Field(default="")
    timeout_s: float = Field(default=8.0)


class QMTBridgeProvider:
    """Adapter communicating with user's compliant local miniQMT/xtquant bridge service."""

    category = ProviderCategory.CEX
    provider_name = "qmt_bridge"
    is_multi_instance = False
    config_schema = QMTBridgeConfig

    @staticmethod
    def _headers(credentials: dict | None) -> dict[str, str]:
        token = str((credentials or {}).get("bridge_token") or "").strip()
        if not token:
            return {"Content-Type": "application/json"}
        return {
            "Authorization": f"Bearer {token}",
            "X-Bridge-Token": token,
            "Content-Type": "application/json",
        }

    async def test_connection(self, credentials: dict, config: dict) -> HealthCheckResult:
        cfg = self.config_schema.model_validate(config or {})
        url = f"{cfg.base_url.rstrip('/')}/health"
        headers = self._headers(credentials)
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
                    text = await resp.text()
                    st = ProviderStatus.INACTIVE if resp.status in (401, 403) else ProviderStatus.ERROR
                    return HealthCheckResult(
                        success=False, status=st, latency_ms=latency, error=f"HTTP {resp.status}: {text[:120]}"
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
        payload: dict | None = None,
    ) -> Any:
        cfg = self.config_schema.model_validate(config or {})
        url = f"{cfg.base_url.rstrip('/')}{path}"
        headers = self._headers(credentials)
        timeout = aiohttp.ClientTimeout(total=cfg.timeout_s)
        connector = aiohttp.TCPConnector(ssl=client_ssl_context())
        async with aiohttp.ClientSession(timeout=timeout, connector=connector) as session:
            async with session.request(method, url, headers=headers, json=payload) as resp:
                data = await resp.json(content_type=None)
                if resp.status >= 400:
                    msg = data.get("detail") or data.get("error") if isinstance(data, dict) else str(data)
                    raise RuntimeError(f"QMT Bridge HTTP {resp.status}: {msg}")
                return data

    async def get_account(self, credentials: dict, config: dict) -> dict[str, Any]:
        cfg = self.config_schema.model_validate(config or {})
        raw = await self._call("GET", "/account", credentials, config)
        return {
            "provider": self.provider_name,
            "mode": "miniQMT",
            "account_id": str(raw.get("account_id") or cfg.account_id or "default"),
            "currency": "CNY",
            "equity": float(raw.get("total_asset") or raw.get("equity") or 0),
            "cash": float(raw.get("cash") or 0),
            "buying_power": float(raw.get("cash") or 0),
            "status": str(raw.get("status") or "ACTIVE"),
        }

    async def list_positions(self, credentials: dict, config: dict) -> list[dict[str, Any]]:
        rows = await self._call("GET", "/positions", credentials, config)
        items = rows.get("positions", []) if isinstance(rows, dict) else rows
        if not isinstance(items, list):
            return []
        return [
            {
                "provider": self.provider_name,
                "symbol": str(r.get("stock_code") or r.get("symbol") or ""),
                "side": "long",
                "qty": float(r.get("volume") or r.get("qty") or 0),
                "avg_entry_price": float(r.get("open_price") or r.get("avg_entry_price") or 0),
                "current_price": float(r.get("last_price") or r.get("current_price") or 0),
                "unrealized_pnl": float(r.get("float_profit") or r.get("unrealized_pnl") or 0),
                "market_value": float(r.get("market_value") or 0),
            }
            for r in items
            if isinstance(r, dict)
        ]

    async def list_orders(self, credentials: dict, config: dict) -> list[dict[str, Any]]:
        rows = await self._call("GET", "/orders", credentials, config)
        items = rows.get("orders", []) if isinstance(rows, dict) else rows
        if not isinstance(items, list):
            return []
        return [
            {
                "provider": self.provider_name,
                "order_id": str(r.get("order_id") or ""),
                "symbol": str(r.get("stock_code") or r.get("symbol") or ""),
                "side": str(r.get("side") or "").lower(),
                "order_type": str(r.get("order_type") or "limit").lower(),
                "qty": float(r.get("order_volume") or r.get("qty") or 0),
                "filled_qty": float(r.get("traded_volume") or r.get("filled_qty") or 0),
                "limit_price": float(r["price"]) if r.get("price") else None,
                "status": str(r.get("status") or "").lower(),
                "submitted_at": str(r.get("order_time") or ""),
            }
            for r in items
            if isinstance(r, dict)
        ]

    async def place_order(
        self,
        credentials: dict,
        config: dict,
        *,
        symbol: str,
        side: str,
        qty: float,
        order_type: str = "limit",
        limit_price: float | None = None,
        time_in_force: str = "day",
    ) -> dict[str, Any]:
        cfg = self.config_schema.model_validate(config or {})
        body = {
            "account_id": cfg.account_id,
            "symbol": symbol.strip().upper(),
            "side": side.lower(),
            "qty": qty,
            "order_type": order_type.lower(),
            "price": limit_price,
        }
        raw = await self._call("POST", "/orders", credentials, config, payload=body)
        return {
            "provider": self.provider_name,
            "order_id": str(raw.get("order_id") or ""),
            "symbol": body["symbol"],
            "side": body["side"],
            "order_type": body["order_type"],
            "qty": float(qty),
            "status": str(raw.get("status") or "submitted"),
        }

    async def cancel_order(self, credentials: dict, config: dict, order_id: str) -> dict[str, Any]:
        await self._call("DELETE", f"/orders/{order_id}", credentials, config)
        return {"provider": self.provider_name, "order_id": order_id, "cancelled": True}

    async def fetch_rate_limit(self, credentials: dict, config: dict) -> RateLimitInfo | None:
        return None

    def mask_config(self, config: dict) -> dict:
        return dict(config)
