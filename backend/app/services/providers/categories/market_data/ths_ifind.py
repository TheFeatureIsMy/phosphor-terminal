"""Tonghuashun (同花顺) iFinD HTTP API Data & Market Intelligence Adapter.

Supports A-Share/HK/Global quotes, high-frequency bars, financials & EDB macro data
via quantapi.51ifind.com using long-lived refresh_token -> 7-day access_token flow.
Note: Market data & financial intelligence only (does not execute A-Share retail orders).
"""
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


class THSiFindConfig(BaseModel):
    base_url: str = Field(default="https://quantapi.51ifind.com")
    timeout_s: float = Field(default=10.0)


def normalize_ifind_code(symbol: str) -> str:
    clean = (symbol or "").strip().upper()
    if clean.endswith((".SH", ".SZ", ".BJ", ".HK")):
        return clean
    if clean.isdigit() and len(clean) == 6:
        suffix = ".SH" if clean.startswith(("5", "6", "9")) else (".BJ" if clean.startswith(("4", "8")) else ".SZ")
        return f"{clean}{suffix}"
    return clean


class THSiFindProvider:
    """Tonghuashun iFinD HTTP API adapter (quantapi.51ifind.com)."""

    category = ProviderCategory.MARKET_DATA
    provider_name = "ths_ifind"
    is_multi_instance = False
    config_schema = THSiFindConfig

    async def exchange_access_token(self, refresh_token: str, base_url: str, timeout_s: float = 10.0) -> str:
        url = f"{base_url.rstrip('/')}/api/v1/get_access_token"
        headers = {
            "Content-Type": "application/json",
            "refresh_token": refresh_token.strip(),
        }
        timeout = aiohttp.ClientTimeout(total=timeout_s)
        connector = aiohttp.TCPConnector(ssl=client_ssl_context())
        async with aiohttp.ClientSession(timeout=timeout, connector=connector) as session:
            async with session.post(url, headers=headers) as resp:
                data = await resp.json(content_type=None)
                if resp.status >= 400 or not isinstance(data, dict):
                    raise RuntimeError(f"iFinD HTTP {resp.status}: {str(data)[:160]}")
                errcode = data.get("errorcode")
                if errcode not in (0, None):
                    raise RuntimeError(f"iFinD error {errcode}: {data.get('errmsg') or 'token rejected'}")
                tok = str(((data.get("data") or {}).get("access_token")) or "").strip()
                if not tok:
                    raise RuntimeError("iFinD get_access_token returned empty access_token")
                return tok

    async def test_connection(self, credentials: dict, config: dict) -> HealthCheckResult:
        refresh_token = str((credentials or {}).get("refresh_token") or "").strip()
        if not refresh_token:
            return HealthCheckResult(
                success=False,
                status=ProviderStatus.ERROR,
                error="refresh_token required",
                latency_ms=None,
                rate_limit=None,
            )
        cfg = self.config_schema.model_validate(config or {})
        start = time.monotonic()
        try:
            await self.exchange_access_token(refresh_token, cfg.base_url, timeout_s=cfg.timeout_s)
            latency = int((time.monotonic() - start) * 1000)
            return HealthCheckResult(
                success=True,
                status=ProviderStatus.ACTIVE,
                latency_ms=latency,
                rate_limit=None,
            )
        except Exception as exc:
            latency = int((time.monotonic() - start) * 1000)
            msg = str(exc)[:200]
            st = ProviderStatus.INACTIVE if ("401" in msg or "403" in msg or "token" in msg.lower()) else ProviderStatus.ERROR
            return HealthCheckResult(
                success=False,
                status=st,
                latency_ms=latency,
                error=msg,
            )

    async def fetch_high_frequency(
        self,
        credentials: dict,
        config: dict,
        *,
        codes: str,
        indicators: str = "open,high,low,close,volume",
        startdate: str,
        enddate: str,
    ) -> dict[str, Any]:
        refresh_token = str((credentials or {}).get("refresh_token") or "").strip()
        if not refresh_token:
            raise ValueError("iFinD refresh_token required")
        cfg = self.config_schema.model_validate(config or {})
        token = await self.exchange_access_token(refresh_token, cfg.base_url, timeout_s=cfg.timeout_s)
        url = f"{cfg.base_url.rstrip('/')}/api/v1/high_frequency"
        timeout = aiohttp.ClientTimeout(total=cfg.timeout_s)
        connector = aiohttp.TCPConnector(ssl=client_ssl_context())
        async with aiohttp.ClientSession(timeout=timeout, connector=connector) as session:
            async with session.post(
                url,
                headers={"Content-Type": "application/json", "access_token": token},
                json={
                    "codes": ",".join(normalize_ifind_code(c) for c in codes.split(",") if c.strip()),
                    "indicators": indicators,
                    "startdate": startdate,
                    "enddate": enddate,
                },
            ) as resp:
                data = await resp.json(content_type=None)
                if resp.status >= 400 or (isinstance(data, dict) and data.get("errorcode") not in (0, None)):
                    msg = data.get("errmsg") if isinstance(data, dict) else str(data)
                    raise RuntimeError(f"iFinD HTTP {resp.status}: {msg}")
                return data

    async def fetch_edb(
        self,
        credentials: dict,
        config: dict,
        *,
        indicators: str,
        startdate: str,
        enddate: str,
    ) -> dict[str, Any]:
        refresh_token = str((credentials or {}).get("refresh_token") or "").strip()
        if not refresh_token:
            raise ValueError("iFinD refresh_token required")
        cfg = self.config_schema.model_validate(config or {})
        token = await self.exchange_access_token(refresh_token, cfg.base_url, timeout_s=cfg.timeout_s)
        url = f"{cfg.base_url.rstrip('/')}/api/v1/edb_service"
        timeout = aiohttp.ClientTimeout(total=cfg.timeout_s)
        connector = aiohttp.TCPConnector(ssl=client_ssl_context())
        async with aiohttp.ClientSession(timeout=timeout, connector=connector) as session:
            async with session.post(
                url,
                headers={"Content-Type": "application/json", "access_token": token},
                json={"indicators": indicators, "startdate": startdate, "enddate": enddate},
            ) as resp:
                data = await resp.json(content_type=None)
                if resp.status >= 400 or (isinstance(data, dict) and data.get("errorcode") not in (0, None)):
                    msg = data.get("errmsg") if isinstance(data, dict) else str(data)
                    raise RuntimeError(f"iFinD HTTP {resp.status}: {msg}")
                return data

    async def fetch_rate_limit(self, credentials: dict, config: dict) -> RateLimitInfo | None:
        return None

    def mask_config(self, config: dict) -> dict:
        return dict(config)
