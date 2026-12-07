"""Futu OpenAPI / moomoo Broker Adapter (FutuOpenD TCP/SDK + REST Gateway)."""
from __future__ import annotations

import asyncio
import time
from typing import Any, Literal

import aiohttp
from pydantic import BaseModel, Field

from app.services.providers.base import (
    HealthCheckResult,
    ProviderCategory,
    ProviderStatus,
    RateLimitInfo,
)
from app.services.system_trust import client_ssl_context


class FutuConfig(BaseModel):
    mode: Literal["simulate", "real"] = Field(default="simulate")
    opend_host: str = Field(default="127.0.0.1")
    opend_port: int = Field(default=11111, ge=1, le=65535)
    trd_market: Literal["HK", "US", "CN"] = Field(default="HK")
    rest_base_url: str = Field(default="")
    timeout_s: float = Field(default=6.0)


def normalize_futu_code(symbol: str) -> str:
    clean = (symbol or "").strip().upper()
    if clean.startswith(("HK.", "US.", "SH.", "SZ.")):
        return clean
    if clean.endswith(".HK"):
        return f"HK.{clean[:-3].zfill(5)}"
    if clean.endswith(".SH"):
        return f"SH.{clean[:-3]}"
    if clean.endswith(".SZ"):
        return f"SZ.{clean[:-3]}"
    if clean.endswith(".US"):
        return f"US.{clean[:-3]}"
    return f"US.{clean}" if clean else clean


def _futu_trd_market(symbol: str, default_mkt: str = "HK") -> str:
    clean = (symbol or "").strip().upper()
    if clean.endswith(".HK") or clean.startswith("HK."):
        return "HK"
    if clean.endswith((".SH", ".SZ")) or clean.startswith(("SH.", "SZ.")):
        return "CN"
    if clean:
        return "US"
    return default_mkt


class FutuProvider:
    """Futu / moomoo broker adapter supporting Simulation & Live via FutuOpenD or HTTP bridge."""

    category = ProviderCategory.CEX
    provider_name = "futu"
    is_multi_instance = False
    config_schema = FutuConfig

    async def _probe_tcp(self, host: str, port: int, timeout_s: float) -> int:
        start = time.monotonic()
        reader, writer = await asyncio.wait_for(
            asyncio.open_connection(host, port),
            timeout=timeout_s,
        )
        writer.close()
        try:
            await writer.wait_closed()
        except Exception:
            pass
        return int((time.monotonic() - start) * 1000)

    async def test_connection(self, credentials: dict, config: dict) -> HealthCheckResult:
        cfg = self.config_schema.model_validate(config or {})
        rest = (cfg.rest_base_url or "").strip().rstrip("/")
        if rest:
            headers = {}
            tok = str((credentials or {}).get("api_token") or "").strip()
            if tok:
                headers["Authorization"] = f"Bearer {tok}"
            timeout = aiohttp.ClientTimeout(total=cfg.timeout_s)
            connector = aiohttp.TCPConnector(ssl=client_ssl_context())
            start = time.monotonic()
            try:
                async with aiohttp.ClientSession(timeout=timeout, connector=connector) as session:
                    async with session.get(f"{rest}/health", headers=headers) as resp:
                        latency = int((time.monotonic() - start) * 1000)
                        if resp.status < 400:
                            return HealthCheckResult(
                                success=True,
                                status=ProviderStatus.ACTIVE,
                                latency_ms=latency,
                                rate_limit=None,
                            )
                        body = await resp.text()
                        return HealthCheckResult(
                            success=False,
                            status=ProviderStatus.ERROR,
                            latency_ms=latency,
                            error=f"HTTP {resp.status}: {body[:120]}",
                        )
            except Exception as exc:
                return HealthCheckResult(
                    success=False, status=ProviderStatus.ERROR, latency_ms=None, error=str(exc)[:200]
                )

        try:
            latency = await self._probe_tcp(cfg.opend_host, cfg.opend_port, min(cfg.timeout_s, 4.0))
            return HealthCheckResult(
                success=True,
                status=ProviderStatus.ACTIVE,
                latency_ms=latency,
                rate_limit=None,
            )
        except Exception as exc:
            return HealthCheckResult(
                success=False,
                status=ProviderStatus.ERROR,
                latency_ms=None,
                error=f"FutuOpenD unreachable ({cfg.opend_host}:{cfg.opend_port}): {exc}"[:200],
            )

    async def _rest_call(
        self,
        method: str,
        path: str,
        credentials: dict | None,
        config: dict | None,
        payload: dict | None = None,
    ) -> Any:
        cfg = self.config_schema.model_validate(config or {})
        rest = (cfg.rest_base_url or "").strip().rstrip("/")
        if not rest:
            raise RuntimeError("Futu REST bridge URL not set and futu-api SDK unavailable")
        headers = {"Content-Type": "application/json"}
        tok = str((credentials or {}).get("api_token") or "").strip()
        if tok:
            headers["Authorization"] = f"Bearer {tok}"
        timeout = aiohttp.ClientTimeout(total=cfg.timeout_s)
        connector = aiohttp.TCPConnector(ssl=client_ssl_context())
        async with aiohttp.ClientSession(timeout=timeout, connector=connector) as session:
            async with session.request(method, f"{rest}{path}", headers=headers, json=payload) as resp:
                data = await resp.json(content_type=None)
                if resp.status >= 400:
                    raise RuntimeError(f"Futu bridge HTTP {resp.status}: {str(data)[:160]}")
                return data

    def _sdk_module(self):
        try:
            import futu  # type: ignore[import-not-found]

            return futu
        except ImportError:
            return None

    async def get_account(self, credentials: dict, config: dict) -> dict[str, Any]:
        cfg = self.config_schema.model_validate(config or {})
        ft = self._sdk_module()
        if ft is not None and not cfg.rest_base_url:
            def _sync_acc() -> dict[str, Any]:
                trd_env = ft.TrdEnv.REAL if cfg.mode == "real" else ft.TrdEnv.SIMULATE
                mkt_cls = getattr(ft.TrdMarket, cfg.trd_market, ft.TrdMarket.HK)
                ctx = ft.OpenSecTradeContext(
                    filter_trdmarket=mkt_cls, host=cfg.opend_host, port=cfg.opend_port, security_firm=ft.SecurityFirm.FUTUSECURITIES
                )
                try:
                    ret, df = ctx.accinfo_query(trd_env=trd_env)
                    if ret != ft.RET_OK or df.empty:
                        raise RuntimeError(str(df))
                    row = df.iloc[0].to_dict()
                    return {
                        "provider": self.provider_name,
                        "mode": cfg.mode,
                        "account_id": str(row.get("acc_id") or cfg.trd_market),
                        "currency": str(row.get("currency") or "HKD"),
                        "equity": float(row.get("total_assets") or 0),
                        "cash": float(row.get("cash") or 0),
                        "buying_power": float(row.get("power") or 0),
                        "status": "ACTIVE",
                    }
                finally:
                    ctx.close()

            return await asyncio.to_thread(_sync_acc)

        if cfg.rest_base_url:
            raw = await self._rest_call("GET", "/account", credentials, config)
            return {
                "provider": self.provider_name,
                "mode": cfg.mode,
                "account_id": str(raw.get("account_id") or cfg.trd_market),
                "currency": str(raw.get("currency") or "HKD"),
                "equity": float(raw.get("equity") or 0),
                "cash": float(raw.get("cash") or 0),
                "buying_power": float(raw.get("buying_power") or 0),
                "status": str(raw.get("status") or "ACTIVE"),
            }

        # TCP-only FutuOpenD running without optional `futu-api` pip package installed
        await self._probe_tcp(cfg.opend_host, cfg.opend_port, min(cfg.timeout_s, 3.0))
        return {
            "provider": self.provider_name,
            "mode": cfg.mode,
            "account_id": f"OpenD@{cfg.opend_host}:{cfg.opend_port}",
            "currency": "HKD" if cfg.trd_market == "HK" else "USD",
            "equity": 0.0,
            "cash": 0.0,
            "buying_power": 0.0,
            "status": "OPEND_ONLINE_INSTALL_FUTU_API",
        }

    async def list_positions(self, credentials: dict, config: dict) -> list[dict[str, Any]]:
        cfg = self.config_schema.model_validate(config or {})
        ft = self._sdk_module()
        if ft is not None and not cfg.rest_base_url:
            def _sync_pos() -> list[dict[str, Any]]:
                trd_env = ft.TrdEnv.REAL if cfg.mode == "real" else ft.TrdEnv.SIMULATE
                mkt_cls = getattr(ft.TrdMarket, cfg.trd_market, ft.TrdMarket.HK)
                ctx = ft.OpenSecTradeContext(
                    filter_trdmarket=mkt_cls, host=cfg.opend_host, port=cfg.opend_port, security_firm=ft.SecurityFirm.FUTUSECURITIES
                )
                try:
                    ret, df = ctx.position_list_query(trd_env=trd_env)
                    if ret != ft.RET_OK:
                        raise RuntimeError(str(df))
                    return [
                        {
                            "provider": self.provider_name,
                            "symbol": str(r.get("code") or ""),
                            "side": "long",
                            "qty": float(r.get("qty") or 0),
                            "avg_entry_price": float(r.get("cost_price") or 0),
                            "current_price": float(r.get("nominal_price") or 0),
                            "unrealized_pnl": float(r.get("pl_val") or 0),
                            "market_value": float(r.get("market_val") or 0),
                        }
                        for r in df.to_dict("records")
                    ]
                finally:
                    ctx.close()

            return await asyncio.to_thread(_sync_pos)

        if cfg.rest_base_url:
            raw = await self._rest_call("GET", "/positions", credentials, config)
            return raw.get("positions", []) if isinstance(raw, dict) else []
        return []

    async def list_orders(self, credentials: dict, config: dict) -> list[dict[str, Any]]:
        cfg = self.config_schema.model_validate(config or {})
        ft = self._sdk_module()
        if ft is not None and not cfg.rest_base_url:
            def _sync_ord() -> list[dict[str, Any]]:
                trd_env = ft.TrdEnv.REAL if cfg.mode == "real" else ft.TrdEnv.SIMULATE
                mkt_cls = getattr(ft.TrdMarket, cfg.trd_market, ft.TrdMarket.HK)
                ctx = ft.OpenSecTradeContext(
                    filter_trdmarket=mkt_cls, host=cfg.opend_host, port=cfg.opend_port, security_firm=ft.SecurityFirm.FUTUSECURITIES
                )
                try:
                    ret, df = ctx.order_list_query(trd_env=trd_env)
                    if ret != ft.RET_OK:
                        raise RuntimeError(str(df))
                    return [
                        {
                            "provider": self.provider_name,
                            "order_id": str(r.get("order_id") or ""),
                            "symbol": str(r.get("code") or ""),
                            "side": str(r.get("trd_side") or "").lower(),
                            "order_type": str(r.get("order_type") or "normal").lower(),
                            "qty": float(r.get("qty") or 0),
                            "filled_qty": float(r.get("dealt_qty") or 0),
                            "limit_price": float(r["price"]) if r.get("price") else None,
                            "status": str(r.get("order_status") or "").lower(),
                            "submitted_at": str(r.get("create_time") or ""),
                        }
                        for r in df.to_dict("records")
                    ]
                finally:
                    ctx.close()

            return await asyncio.to_thread(_sync_ord)

        if cfg.rest_base_url:
            raw = await self._rest_call("GET", "/orders", credentials, config)
            return raw.get("orders", []) if isinstance(raw, dict) else []
        return []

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
        cfg = self.config_schema.model_validate(config or {})
        futu_code = normalize_futu_code(symbol)
        ft = self._sdk_module()
        if ft is not None and not cfg.rest_base_url:
            def _sync_place() -> dict[str, Any]:
                trd_env = ft.TrdEnv.REAL if cfg.mode == "real" else ft.TrdEnv.SIMULATE
                mkt_name = _futu_trd_market(symbol, cfg.trd_market)
                mkt_cls = getattr(ft.TrdMarket, mkt_name, ft.TrdMarket.HK)
                ctx = ft.OpenSecTradeContext(
                    filter_trdmarket=mkt_cls, host=cfg.opend_host, port=cfg.opend_port, security_firm=ft.SecurityFirm.FUTUSECURITIES
                )
                try:
                    pwd_md5 = str((credentials or {}).get("trd_pwd_md5") or "").strip()
                    if cfg.mode == "real" and pwd_md5:
                        ret_u, msg_u = ctx.unlock_trade(password_md5=pwd_md5)
                        if ret_u != ft.RET_OK:
                            raise RuntimeError(f"unlock_trade failed: {msg_u}")
                    o_type = ft.OrderType.NORMAL if order_type.lower() == "limit" else ft.OrderType.MARKET
                    t_side = ft.TrdSide.BUY if side.lower() == "buy" else ft.TrdSide.SELL
                    ret, df = ctx.place_order(
                        price=float(limit_price or 0.0),
                        qty=float(qty),
                        code=futu_code,
                        trd_side=t_side,
                        order_type=o_type,
                        trd_env=trd_env,
                    )
                    if ret != ft.RET_OK or df.empty:
                        raise RuntimeError(str(df))
                    row = df.iloc[0].to_dict()
                    return {
                        "provider": self.provider_name,
                        "order_id": str(row.get("order_id") or ""),
                        "symbol": futu_code,
                        "side": side.lower(),
                        "order_type": order_type.lower(),
                        "qty": float(qty),
                        "status": str(row.get("order_status") or "submitted"),
                    }
                finally:
                    ctx.close()

            return await asyncio.to_thread(_sync_place)

        if cfg.rest_base_url:
            raw = await self._rest_call(
                "POST",
                "/orders",
                credentials,
                config,
                payload={
                    "mode": cfg.mode,
                    "symbol": futu_code,
                    "side": side.lower(),
                    "qty": qty,
                    "order_type": order_type.lower(),
                    "limit_price": limit_price,
                },
            )
            return {
                "provider": self.provider_name,
                "order_id": str(raw.get("order_id") or ""),
                "symbol": futu_code,
                "side": side.lower(),
                "order_type": order_type.lower(),
                "qty": float(qty),
                "status": str(raw.get("status") or "submitted"),
            }

        raise RuntimeError(
            "请先安装官方 `futu-api` SDK 并启动 FutuOpenD 网关，或填入 REST 网关地址"
        )

    async def cancel_order(self, credentials: dict, config: dict, order_id: str) -> dict[str, Any]:
        cfg = self.config_schema.model_validate(config or {})
        ft = self._sdk_module()
        if ft is not None and not cfg.rest_base_url:
            def _sync_cancel() -> dict[str, Any]:
                trd_env = ft.TrdEnv.REAL if cfg.mode == "real" else ft.TrdEnv.SIMULATE
                mkt_cls = getattr(ft.TrdMarket, cfg.trd_market, ft.TrdMarket.HK)
                ctx = ft.OpenSecTradeContext(
                    filter_trdmarket=mkt_cls, host=cfg.opend_host, port=cfg.opend_port, security_firm=ft.SecurityFirm.FUTUSECURITIES
                )
                try:
                    ret, df = ctx.modify_order(ft.ModifyOrderOp.CANCEL, order_id, 0, 0, trd_env=trd_env)
                    if ret != ft.RET_OK:
                        raise RuntimeError(str(df))
                    return {"provider": self.provider_name, "order_id": order_id, "cancelled": True}
                finally:
                    ctx.close()

            return await asyncio.to_thread(_sync_cancel)

        if cfg.rest_base_url:
            await self._rest_call("DELETE", f"/orders/{order_id}", credentials, config)
            return {"provider": self.provider_name, "order_id": order_id, "cancelled": True}
        raise RuntimeError("请先安装 `futu-api` 或配置 REST 网关地址")

    async def fetch_rate_limit(self, credentials: dict, config: dict) -> RateLimitInfo | None:
        return None

    def mask_config(self, config: dict) -> dict:
        return dict(config)
