"""Shared lightweight HTTP JSON client helpers for provider fetchers and live adapters."""
from __future__ import annotations

import logging
from typing import Any

import aiohttp

from app.services.system_trust import client_ssl_context

logger = logging.getLogger(__name__)


def base_asset(symbol: str) -> str:
    """Extract normalized base ticker from pairs like 'BTC/USDT' or 'BTCUSDT'."""
    s = symbol.strip().upper()
    if "/" in s:
        return s.split("/", 1)[0]
    for quote in ("USDT", "USDC", "FDUSD", "BUSD", "USD", "BTC", "ETH"):
        if s.endswith(quote) and len(s) > len(quote):
            return s[: -len(quote)]
    return s


def binance_pair(symbol: str) -> str:
    """Normalize 'BTC/USDT' -> 'BTCUSDT'."""
    s = symbol.strip().upper().replace("/", "")
    return s if s.endswith(("USDT", "USDC", "FDUSD", "BUSD")) else f"{s}USDT"


async def fetch_json(
    url: str,
    *,
    params: dict[str, Any] | None = None,
    headers: dict[str, str] | None = None,
    timeout_s: float = 10.0,
) -> tuple[int, Any]:
    """Fetch JSON over aiohttp with standard SSL trust and bounded timeout.

    Returns ``(status_code, parsed_json_or_none)``; returns ``(0, None)`` on transport error.
    """
    timeout = aiohttp.ClientTimeout(total=timeout_s)
    connector = aiohttp.TCPConnector(ssl=client_ssl_context())
    try:
        async with aiohttp.ClientSession(timeout=timeout, connector=connector) as session:
            async with session.get(url, params=params, headers=headers) as resp:
                if resp.status != 200:
                    return resp.status, None
                try:
                    data = await resp.json(content_type=None)
                except Exception:
                    return resp.status, None
                return resp.status, data
    except Exception as exc:
        logger.debug("fetch_json(%s) failed: %s", url, exc)
        return 0, None


async def fetch_text(
    url: str,
    *,
    params: dict[str, Any] | None = None,
    headers: dict[str, str] | None = None,
    timeout_s: float = 10.0,
) -> tuple[int, str | None]:
    """Fetch plain text/XML over aiohttp with bounded timeout."""
    timeout = aiohttp.ClientTimeout(total=timeout_s)
    connector = aiohttp.TCPConnector(ssl=client_ssl_context())
    try:
        async with aiohttp.ClientSession(timeout=timeout, connector=connector) as session:
            async with session.get(url, params=params, headers=headers) as resp:
                if resp.status != 200:
                    return resp.status, None
                return resp.status, await resp.text()
    except Exception as exc:
        logger.debug("fetch_text(%s) failed: %s", url, exc)
        return 0, None
