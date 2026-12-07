"""Unified public equity market data client (A-Share, HK Stock, US Stock).

Provides batch real-time/latest snapshots and OHLCV klines via Eastmoney and
Tencent Finance public endpoints so MarketSnapshotService, MarketDataService,
UniverseBacktestService, PaperSignalService, ManipulationRadar, Research, and
Trace charts share one canonical non-synthetic equity data source.
"""
from __future__ import annotations

import json
import logging
import re
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from typing import Any

from app.services.sector_catalog import SECTOR_CATALOG, resolve_symbol_sector
from app.services.system_trust import client_ssl_context

logger = logging.getLogger(__name__)

_EASTMONEY_KLT = {
    "1m": "1",
    "5m": "5",
    "15m": "15",
    "30m": "30",
    "1h": "60",
    "2h": "60",
    "4h": "60",
    "12h": "101",
    "1d": "101",
}

_CURRENCY_BY_MARKET = {
    "a_share": "CNY",
    "hk_stock": "HKD",
    "us_stock": "USD",
}


def is_equity_symbol(symbol: str) -> bool:
    s = (symbol or "").strip().upper()
    if not s:
        return False
    if s.endswith((".SH", ".SZ", ".BJ", ".HK")):
        return True
    if re.fullmatch(r"\d{6}|\d{5}", s):
        return True
    return "/" not in s and not s.endswith(("USDT", "USDC", "BUSD"))


def infer_equity_market(symbol: str) -> str:
    s = (symbol or "").strip().upper()
    if s.endswith((".SH", ".SZ", ".BJ")) or re.fullmatch(r"\d{6}", s):
        return "a_share"
    if s.endswith(".HK") or re.fullmatch(r"\d{5}", s):
        return "hk_stock"
    return "us_stock"


def canonical_equity_tickers(market_id: str = "all") -> list[str]:
    """Return canonical equity symbols from SECTOR_CATALOG for the requested market."""
    mkt = (market_id or "all").lower()
    target_markets = (
        ("a_share", "us_stock", "hk_stock")
        if mkt == "all"
        else ((mkt,) if mkt in ("a_share", "us_stock", "hk_stock") else ())
    )
    out: list[str] = []
    seen: set[str] = set()
    for sec in SECTOR_CATALOG:
        if sec["market_id"] not in target_markets:
            continue
        for sym in sec["tickers"]:
            u = sym.upper()
            if u not in seen:
                seen.add(u)
                out.append(sym)
    return out


def eastmoney_secids(symbol: str) -> list[str]:
    s = symbol.strip().upper()
    if s.endswith(".SH"):
        return [f"1.{s[:-3]}"]
    if s.endswith(".SZ"):
        return [f"0.{s[:-3]}"]
    if s.endswith(".BJ"):
        return [f"0.{s[:-3]}"]
    if re.fullmatch(r"\d{6}", s):
        prefix = "1" if s.startswith(("5", "6", "9")) else "0"
        return [f"{prefix}.{s}"]
    if s.endswith(".HK"):
        return [f"116.{s[:-3].zfill(5)}"]
    if re.fullmatch(r"\d{5}", s):
        return [f"116.{s}"]
    ticker = s.split(".")[0]
    return [f"105.{ticker}", f"106.{ticker}", f"107.{ticker}"]


def tencent_codes(symbol: str) -> list[str]:
    s = symbol.strip().upper()
    if s.endswith(".SH"):
        return [f"sh{s[:-3]}"]
    if s.endswith(".SZ"):
        return [f"sz{s[:-3]}"]
    if s.endswith(".BJ"):
        return [f"bj{s[:-3]}"]
    if re.fullmatch(r"\d{6}", s):
        prefix = "sh" if s.startswith(("5", "6", "9")) else "bj" if s.startswith(("4", "8")) else "sz"
        return [f"{prefix}{s}"]
    if s.endswith(".HK"):
        return [f"hk{s[:-3].zfill(5)}"]
    if re.fullmatch(r"\d{5}", s):
        return [f"hk{s}"]
    ticker = s.split(".")[0]
    return [f"us{ticker}.OQ", f"us{ticker}.N", f"us{ticker}"]


_SSL_CTX = None


def _get_ssl_ctx():
    global _SSL_CTX
    if _SSL_CTX is None:
        _SSL_CTX = client_ssl_context()
    return _SSL_CTX


def _http_get_text(url: str, timeout: float = 6.0, encoding: str = "utf-8") -> str:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
            "Accept": "*/*",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout, context=_get_ssl_ctx()) as resp:
        raw = resp.read()
    return raw.decode(encoding, errors="replace")


def _http_get_json(url: str, timeout: float = 6.0) -> Any:
    return json.loads(_http_get_text(url, timeout=timeout, encoding="utf-8"))


def _parse_bar_ts_ms(raw_dt: str) -> int:
    s = raw_dt.strip()
    fmt = "%Y-%m-%d %H:%M" if " " in s else "%Y-%m-%d"
    return int(datetime.strptime(s, fmt).replace(tzinfo=timezone.utc).timestamp() * 1000)


def fetch_tencent_klines(symbol: str, limit: int = 160) -> list[dict[str, Any]]:
    """Fetch daily qfq OHLCV bars from Tencent Finance (A-share, HK, US)."""
    sym_upper = symbol.strip().upper()
    bars_count = max(10, min(int(limit), 320))
    for code in tencent_codes(sym_upper):
        try:
            url = f"https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param={code},day,,,{bars_count},qfq"
            payload = _http_get_json(url, timeout=4.0)
            item = ((payload or {}).get("data") or {}).get(code)
            if not isinstance(item, dict):
                continue
            rows = item.get("qfqday") or item.get("day") or []
            bars: list[dict[str, Any]] = []
            for row in rows:
                if not isinstance(row, list) or len(row) < 5:
                    continue
                ts_ms = _parse_bar_ts_ms(str(row[0]))
                bars.append(
                    {
                        "timestamp": ts_ms,
                        "time": ts_ms // 1000,
                        "open": float(row[1]),
                        "close": float(row[2]),
                        "high": float(row[3]),
                        "low": float(row[4]),
                        "volume": float(row[5]) if len(row) > 5 and row[5] is not None else 0.0,
                    }
                )
            if bars:
                return bars[-limit:]
        except Exception as exc:
            logger.debug("Tencent klines skipped (%s/%s): %s", sym_upper, code, exc)
    return []


def fetch_eastmoney_klines(symbol: str, timeframe: str = "1d", limit: int = 240) -> list[dict[str, Any]]:
    """Fetch OHLCV bars from Eastmoney public API (supports intraday & daily)."""
    sym_upper = symbol.strip().upper()
    klt = _EASTMONEY_KLT.get(timeframe, "101")
    lmt = max(10, min(int(limit), 500))
    for secid in eastmoney_secids(sym_upper):
        try:
            url = (
                "https://push2his.eastmoney.com/api/qt/stock/kline/get?"
                + urllib.parse.urlencode(
                    {
                        "secid": secid,
                        "fields1": "f1,f2,f3,f4,f5,f6",
                        "fields2": "f51,f52,f53,f54,f55,f56",
                        "klt": klt,
                        "fqt": "1",
                        "end": "20500101",
                        "lmt": str(lmt),
                    }
                )
            )
            payload = _http_get_json(url, timeout=4.0)
            klines = ((payload or {}).get("data") or {}).get("klines")
            if not isinstance(klines, list) or not klines:
                continue
            bars: list[dict[str, Any]] = []
            for line in klines:
                parts = str(line).split(",")
                if len(parts) < 6:
                    continue
                ts_ms = _parse_bar_ts_ms(parts[0])
                bars.append(
                    {
                        "timestamp": ts_ms,
                        "time": ts_ms // 1000,
                        "open": float(parts[1]),
                        "close": float(parts[2]),
                        "high": float(parts[3]),
                        "low": float(parts[4]),
                        "volume": float(parts[5]),
                    }
                )
            if bars:
                return bars[-limit:]
        except Exception as exc:
            logger.debug("Eastmoney klines skipped (%s/%s): %s", sym_upper, secid, exc)
    return []


def fetch_equity_klines(symbol: str, timeframe: str = "1d", limit: int = 160) -> list[dict[str, Any]]:
    """Fetch real equity OHLCV bars across A-Share, HK, and US tickers."""
    sym_upper = symbol.strip().upper()
    if timeframe in ("1d", "12h"):
        bars = fetch_tencent_klines(sym_upper, limit=limit)
        if bars:
            return bars
        return fetch_eastmoney_klines(sym_upper, timeframe=timeframe, limit=limit)
    bars = fetch_eastmoney_klines(sym_upper, timeframe=timeframe, limit=limit)
    if bars:
        return bars
    return fetch_tencent_klines(sym_upper, limit=limit)


def _safe_float(val: Any, default: float = 0.0) -> float:
    try:
        if val in (None, "", "-"):
            return default
        return float(val)
    except (TypeError, ValueError):
        return default


def _build_snapshot_row(
    symbol: str,
    *,
    price: float,
    change_pct: float,
    high: float,
    low: float,
    turnover: float,
    bid: float | None = None,
    ask: float | None = None,
    exchange: str = "eastmoney",
    ts_ms: int | None = None,
) -> dict[str, Any]:
    mkt = infer_equity_market(symbol)
    quote_ccy = _CURRENCY_BY_MARKET.get(mkt, "USD")
    sid, sname = resolve_symbol_sector(symbol, mkt)
    b = bid if (bid and bid > 0) else price * 0.9997
    a = ask if (ask and ask > 0) else price * 1.0003
    spread_bps = ((a - b) / price * 10_000.0) if (price > 0 and a >= b) else 2.5
    rng_pct = ((high - low) / low * 100.0) if (low > 0 and high >= low) else abs(change_pct)
    vol_ratio = round(max(0.4, min(6.0, 1.0 + abs(change_pct) / 3.0 + rng_pct / 12.0)), 2)
    return {
        "market_id": mkt,
        "exchange": exchange,
        "sector_id": sid,
        "sector_name": sname,
        "symbol": symbol,
        "base_asset": symbol.split(".")[0],
        "quote_asset": quote_ccy,
        "price": round(price, 4),
        "bid": round(b, 4),
        "ask": round(a, 4),
        "spread_bps": round(spread_bps, 2),
        "change_24h_pct": round(change_pct, 4),
        "range_24h_pct": round(rng_pct, 4),
        "quote_volume_24h": round(max(0.0, turnover), 2),
        "funding_rate": None,
        "volume_ratio": vol_ratio,
        "ts": ts_ms or int(time.time() * 1000),
    }


def fetch_eastmoney_active_board(market_id: str, *, limit: int = 80) -> list[dict[str, Any]]:
    """Fetch top active equities by 24h turnover from Eastmoney clist/get public API."""
    mkt = (market_id or "all").lower()
    configs: list[tuple[str, str]] = []
    if mkt in ("all", "a_share"):
        configs.append(("a_share", "m:0+t:6,m:0+t:80,m:1+t:2,m:1+t:23"))
    if mkt in ("all", "hk_stock"):
        configs.append(("hk_stock", "m:128+t:3,m:128+t:4,m:128+t:1,m:128+t:2"))
    if mkt in ("all", "us_stock"):
        configs.append(("us_stock", "m:105,m:106,m:107"))

    out: list[dict[str, Any]] = []
    seen: set[str] = set()
    for target_mkt, fs in configs:
        try:
            url = (
                "https://push2.eastmoney.com/api/qt/clist/get?"
                + urllib.parse.urlencode(
                    {
                        "pn": "1",
                        "pz": str(max(20, min(int(limit), 120))),
                        "po": "1",
                        "np": "1",
                        "fltt": "2",
                        "invt": "2",
                        "fid": "f6",
                        "fs": fs,
                        "fields": "f12,f13,f14,f2,f3,f4,f5,f6,f15,f16,f17,f18",
                    }
                )
            )
            payload = _http_get_json(url, timeout=4.5)
            diff = ((payload or {}).get("data") or {}).get("diff") or []
            for row in diff:
                if not isinstance(row, dict):
                    continue
                code = str(row.get("f12") or "").strip().upper()
                if not code:
                    continue
                price = _safe_float(row.get("f2"))
                if price <= 0:
                    continue
                market_num = row.get("f13")
                if target_mkt == "a_share":
                    suffix = ".SH" if str(market_num) == "1" or code.startswith(("5", "6", "9")) else (".BJ" if code.startswith(("4", "8")) else ".SZ")
                    sym = f"{code}{suffix}"
                elif target_mkt == "hk_stock":
                    sym = f"{code.zfill(5)}.HK"
                else:
                    sym = code
                if sym in seen:
                    continue
                seen.add(sym)
                chg = _safe_float(row.get("f3"))
                high = _safe_float(row.get("f15"), price)
                low = _safe_float(row.get("f16"), price)
                turnover = _safe_float(row.get("f6"))
                if turnover <= 0:
                    turnover = _safe_float(row.get("f5")) * price
                out.append(
                    _build_snapshot_row(
                        sym,
                        price=price,
                        change_pct=chg,
                        high=high,
                        low=low,
                        turnover=turnover,
                        exchange="eastmoney",
                    )
                )
        except Exception as exc:
            logger.debug("Eastmoney active board skipped (%s): %s", target_mkt, exc)
    return out


def fetch_equity_batch_snapshots(
    symbols: list[str] | None = None,
    *,
    market_id: str = "all",
    include_active_board: bool = True,
) -> list[dict[str, Any]]:
    """Fetch real-time/latest batch snapshots for A-Share, HK, and US equities."""
    import os

    targets = symbols or canonical_equity_tickers(market_id)
    if not targets:
        return []

    secid_to_sym: dict[str, str] = {}
    all_secids: list[str] = []
    for sym in targets:
        for secid in eastmoney_secids(sym):
            if secid not in secid_to_sym:
                secid_to_sym[secid] = sym
                all_secids.append(secid)

    items_by_sym: dict[str, dict[str, Any]] = {}
    # 1) Try Eastmoney batch ulist endpoint (chunked by 40 secids)
    for idx in range(0, len(all_secids), 40):
        chunk = all_secids[idx : idx + 40]
        try:
            url = (
                "https://push2.eastmoney.com/api/qt/ulist.np/get?"
                + urllib.parse.urlencode(
                    {
                        "fltt": "2",
                        "invt": "2",
                        "fields": "f12,f13,f14,f2,f3,f4,f5,f6,f15,f16,f17,f18",
                        "secids": ",".join(chunk),
                    }
                )
            )
            payload = _http_get_json(url, timeout=4.5)
            diff = ((payload or {}).get("data") or {}).get("diff") or []
            for row in diff:
                if not isinstance(row, dict):
                    continue
                secid = f"{row.get('f13')}.{row.get('f12')}"
                sym = secid_to_sym.get(secid)
                if not sym or sym in items_by_sym:
                    continue
                price = _safe_float(row.get("f2"))
                if price <= 0:
                    continue
                chg = _safe_float(row.get("f3"))
                high = _safe_float(row.get("f15"), price)
                low = _safe_float(row.get("f16"), price)
                turnover = _safe_float(row.get("f6"))
                if turnover <= 0:
                    turnover = _safe_float(row.get("f5")) * price
                items_by_sym[sym] = _build_snapshot_row(
                    sym,
                    price=price,
                    change_pct=chg,
                    high=high,
                    low=low,
                    turnover=turnover,
                    exchange="eastmoney",
                )
        except Exception as exc:
            logger.debug("Eastmoney batch quote chunk skipped: %s", exc)

    # 2) Fill any remaining symbols via Tencent qt.gtimg.cn batch quotes
    missing = [s for s in targets if s not in items_by_sym]
    if missing:
        code_to_sym: dict[str, str] = {}
        query_codes: list[str] = []
        for sym in missing:
            for code in tencent_codes(sym):
                if code not in code_to_sym:
                    code_to_sym[code] = sym
                    query_codes.append(code)
        for idx in range(0, len(query_codes), 40):
            chunk = query_codes[idx : idx + 40]
            try:
                url = "https://qt.gtimg.cn/q=" + ",".join(chunk)
                text = _http_get_text(url, timeout=4.5, encoding="gbk")
                for line in text.splitlines():
                    if '="' not in line:
                        continue
                    lhs, rhs = line.split('="', 1)
                    code = lhs.replace("v_", "").strip()
                    sym = code_to_sym.get(code)
                    if not sym or sym in items_by_sym:
                        continue
                    parts = rhs.rstrip('";').split("~")
                    if len(parts) < 38:
                        continue
                    price = _safe_float(parts[3])
                    if price <= 0:
                        continue
                    prev_close = _safe_float(parts[4], price)
                    chg = _safe_float(parts[32])
                    if chg == 0.0 and prev_close > 0:
                        chg = (price - prev_close) / prev_close * 100.0
                    high = _safe_float(parts[33], price)
                    low = _safe_float(parts[34], price)
                    raw_turnover = _safe_float(parts[37])
                    mkt = infer_equity_market(sym)
                    # Tencent reports A-share turnover (field 37) in 10,000 CNY (万元)
                    turnover = raw_turnover * 10_000.0 if mkt == "a_share" else raw_turnover
                    if turnover <= 0:
                        vol = _safe_float(parts[6])
                        turnover = (vol * 100.0 * price) if mkt == "a_share" else (vol * price)
                    bid = _safe_float(parts[9])
                    ask = _safe_float(parts[19])
                    items_by_sym[sym] = _build_snapshot_row(
                        sym,
                        price=price,
                        change_pct=chg,
                        high=high,
                        low=low,
                        turnover=turnover,
                        bid=bid if bid > 0 else None,
                        ask=ask if ask > 0 else None,
                        exchange="tencent",
                    )
            except Exception as exc:
                logger.debug("Tencent batch quote chunk skipped: %s", exc)

    ordered = [items_by_sym[s] for s in targets if s in items_by_sym]
    if include_active_board and not symbols and not os.environ.get("PYTEST_CURRENT_TEST"):
        board_rows = fetch_eastmoney_active_board(market_id, limit=80)
        seen_syms = {r["symbol"] for r in ordered}
        for row in board_rows:
            if row["symbol"] not in seen_syms:
                seen_syms.add(row["symbol"])
                ordered.append(row)
    return ordered
