"""Multi-market execution capability registry & signal/manual order-ticket notification service.

Markets that do not support direct retail cloud auto-execution (notably China A-shares)
or markets where the tenant has not connected a live broker automatically fall back to
structured Signal + Manual Order Ticket notifications (instant on signal creation and/or
scheduled daily pre-market digest) via the tenant's chosen notification channels.
"""
from __future__ import annotations

import asyncio
import logging
import math
import re
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy.orm import Session

from app.domain.signal import Signal, SignalPayload
from app.models.strategy import NotificationRecord
from app.services.equity_market_data import infer_equity_market
from app.services.notification_dispatcher import dispatch_notification
from app.services.providers.base import ProviderCategory
from app.services.providers.config_service import ProviderConfigService
from app.services.system_settings import SystemSettingsService

logger = logging.getLogger(__name__)

SHANGHAI_TZ = timezone(timedelta(hours=8))
SIGNAL_PUSH_SETTING_PREFIX = "signal_push.config"
SIGNAL_PUSH_CATEGORY = "notifications"

SUPPORTED_MARKETS = ("crypto", "us_stock", "hk_stock", "a_share")
VALID_MODES = ("instant", "daily", "instant_and_daily", "off")
KNOWN_NOTIFICATION_CHANNELS = ("wecom", "dingtalk", "telegram", "webhook", "discord", "wxpusher", "email")

MARKET_EXECUTION_CAPABILITIES: dict[str, dict[str, Any]] = {
    "crypto": {
        "market_id": "crypto",
        "label": "加密货币",
        "auto_trade_supported": True,
        "retail_access": "direct_api",
        "recommended_brokers": ["binance", "okx", "bybit", "hyperliquid"],
        "currency": "USD",
        "currency_symbol": "$",
        "lot_size": 0,
        "summary": "个人零门槛支持 24/7 API 自动量化交易（现货/合约均支持模拟盘与实盘）。",
    },
    "us_stock": {
        "market_id": "us_stock",
        "label": "美股",
        "auto_trade_supported": True,
        "retail_access": "broker_api",
        "recommended_brokers": ["alpaca", "futu"],
        "currency": "USD",
        "currency_symbol": "$",
        "lot_size": 1,
        "summary": "个人支持 API 自动量化：推荐 Alpaca（免费模拟/实盘、0 入金门槛、支持非美个人 KYC，FINRA 已取消 PDT $25k 限制）或富途 OpenAPI。",
    },
    "hk_stock": {
        "market_id": "hk_stock",
        "label": "港股",
        "auto_trade_supported": True,
        "retail_access": "broker_gateway",
        "recommended_brokers": ["futu"],
        "currency": "HKD",
        "currency_symbol": "HK$",
        "lot_size": 100,
        "summary": "个人可通过富途牛牛 OpenAPI（需本地/Docker OpenD 网关）自动交易；未绑定时自动走信号+挂单推送。",
    },
    "a_share": {
        "market_id": "a_share",
        "label": "A 股",
        "auto_trade_supported": False,
        "retail_access": "signal_push_only",
        "recommended_brokers": [],
        "currency": "CNY",
        "currency_symbol": "¥",
        "lot_size": 100,
        "summary": "A 股不支持普通个人云端直连实盘 API（QMT/PTrade 需券商 10-50 万资金门槛、C4/C5 测评、本机客户端及程序化报备）；系统自动推送结构化信号与挂单指令，由您在券商 App 确认下单。",
    },
}

DEFAULT_SIGNAL_PUSH_CONFIG: dict[str, Any] = {
    "enabled": True,
    "mode": "instant_and_daily",
    "daily_time_utc8": "09:15",
    "channels": [],
    "markets": ["a_share", "hk_stock", "us_stock", "crypto"],
    "only_when_no_auto_broker": True,
    "default_order_amount_cny": 10000.0,
    "default_order_amount_usd": 1000.0,
    "last_daily_sent_date": None,
}


def normalize_market_id(market: str | None, symbol: str = "") -> str:
    raw = (market or "").strip().lower()
    if raw in ("a_share", "cn", "cn_stock", "ashare", "a-share"):
        return "a_share"
    if raw in ("hk_stock", "hk", "hkex"):
        return "hk_stock"
    if raw in ("us_stock", "us", "nasdaq", "nyse"):
        return "us_stock"
    if symbol:
        eq = infer_equity_market(symbol)
        if eq:
            return eq
    if raw in ("crypto", "spot", "perp", "futures"):
        return "crypto"
    return "crypto"


def _setting_key(tenant_id: int | None) -> str:
    return f"{SIGNAL_PUSH_SETTING_PREFIX}.tenant.{tenant_id}" if tenant_id is not None else SIGNAL_PUSH_SETTING_PREFIX


def _parse_pct(text: Any, default: float) -> float:
    if text is None:
        return default
    if isinstance(text, (int, float)):
        v = float(text)
        return v / 100.0 if v > 1.0 else max(0.005, min(v, 0.5))
    m = re.search(r"(\d+(?:\.\d+)?)\s*%", str(text))
    if not m:
        return default
    return max(0.005, min(float(m.group(1)) / 100.0, 0.5))


def _sanitize_time(raw: str | None) -> str:
    text = (raw or "").strip()
    m = re.fullmatch(r"([01]?\d|2[0-3]):([0-5]\d)", text)
    if not m:
        return DEFAULT_SIGNAL_PUSH_CONFIG["daily_time_utc8"]
    return f"{int(m.group(1)):02d}:{int(m.group(2)):02d}"


def get_signal_push_config(db: Session, tenant_id: int | None = None) -> dict[str, Any]:
    row = SystemSettingsService().get(db, _setting_key(tenant_id))
    stored = (row.value or {}) if row is not None and isinstance(row.value, dict) else {}
    merged = {**DEFAULT_SIGNAL_PUSH_CONFIG, **stored}
    merged["mode"] = merged["mode"] if merged["mode"] in VALID_MODES else "instant_and_daily"
    merged["daily_time_utc8"] = _sanitize_time(merged.get("daily_time_utc8"))
    merged["markets"] = [m for m in (merged.get("markets") or []) if m in SUPPORTED_MARKETS] or list(SUPPORTED_MARKETS)
    merged["channels"] = [
        str(c).strip().lower()
        for c in (merged.get("channels") or [])
        if str(c).strip().lower() in KNOWN_NOTIFICATION_CHANNELS
    ]
    merged["enabled"] = bool(merged.get("enabled", True)) and merged["mode"] != "off"
    merged["only_when_no_auto_broker"] = bool(merged.get("only_when_no_auto_broker", True))
    merged["default_order_amount_cny"] = max(1000.0, float(merged.get("default_order_amount_cny") or 10000.0))
    merged["default_order_amount_usd"] = max(50.0, float(merged.get("default_order_amount_usd") or 1000.0))
    return merged


def save_signal_push_config(
    db: Session,
    tenant_id: int | None,
    patch: dict[str, Any],
    *,
    updated_by: str = "api",
) -> dict[str, Any]:
    current = get_signal_push_config(db, tenant_id=tenant_id)
    next_cfg = {**current}
    if "enabled" in patch and patch["enabled"] is not None:
        next_cfg["enabled"] = bool(patch["enabled"])
    if "mode" in patch and patch["mode"] in VALID_MODES:
        next_cfg["mode"] = patch["mode"]
        if patch["mode"] == "off":
            next_cfg["enabled"] = False
        elif "enabled" not in patch:
            next_cfg["enabled"] = True
    if "daily_time_utc8" in patch and patch["daily_time_utc8"]:
        next_cfg["daily_time_utc8"] = _sanitize_time(patch["daily_time_utc8"])
    if "channels" in patch and isinstance(patch["channels"], list):
        next_cfg["channels"] = [
            str(c).strip().lower()
            for c in patch["channels"]
            if str(c).strip().lower() in KNOWN_NOTIFICATION_CHANNELS
        ]
    if "markets" in patch and isinstance(patch["markets"], list):
        filtered = [m for m in patch["markets"] if m in SUPPORTED_MARKETS]
        next_cfg["markets"] = filtered or ["a_share"]
    if "only_when_no_auto_broker" in patch and patch["only_when_no_auto_broker"] is not None:
        next_cfg["only_when_no_auto_broker"] = bool(patch["only_when_no_auto_broker"])
    if "default_order_amount_cny" in patch and patch["default_order_amount_cny"] is not None:
        next_cfg["default_order_amount_cny"] = max(1000.0, float(patch["default_order_amount_cny"]))
    if "default_order_amount_usd" in patch and patch["default_order_amount_usd"] is not None:
        next_cfg["default_order_amount_usd"] = max(50.0, float(patch["default_order_amount_usd"]))
    if "last_daily_sent_date" in patch:
        next_cfg["last_daily_sent_date"] = patch["last_daily_sent_date"]

    SystemSettingsService().upsert(
        db,
        _setting_key(tenant_id),
        next_cfg,
        SIGNAL_PUSH_CATEGORY,
        updated_by=updated_by,
    )
    db.flush()
    return next_cfg


def list_configured_notification_channels(db: Session, tenant_id: int | None = None) -> list[dict[str, Any]]:
    rows = ProviderConfigService().list(
        db,
        category=ProviderCategory.NOTIFICATION.value,
        enabled_only=True,
        tenant_id=tenant_id,
    )
    out: list[dict[str, Any]] = []
    for row in rows:
        cfg = row.config or {}
        ready = row.credential_status == "configured" or bool(cfg.get("url"))
        out.append({
            "id": row.id,
            "provider_name": row.provider_name,
            "status": row.status or "unknown",
            "ready": ready,
            "dry_run": bool(cfg.get("dry_run", False)) if row.provider_name == "telegram" else False,
        })
    return out


def _round_price(price: float, market_id: str) -> float:
    if price <= 0:
        return 0.0
    if market_id in ("a_share", "hk_stock", "us_stock") and price >= 1.0:
        return round(price, 2)
    if price >= 100.0:
        return round(price, 2)
    if price >= 1.0:
        return round(price, 4)
    if price >= 0.01:
        return round(price, 5)
    if price >= 0.0001:
        return round(price, 6)
    return round(price, 8)


def _resolve_live_price(symbol: str) -> float:
    """Best-effort live price fallback when a signal lacks an explicit entry price."""
    try:
        from app.services.providers.realtime.ticker_cache import ticker_cache

        cached = ticker_cache.get(symbol)
        if isinstance(cached, dict) and float(cached.get("last") or 0) > 0:
            return float(cached["last"])
    except Exception:
        pass
    try:
        from app.services.equity_market_data import is_equity_symbol
        import app.services.manipulation.data_adapter as da

        tf = "1d" if is_equity_symbol(symbol) else "15m"
        candles = da.LiveMarketDataAdapter().get_ohlcv(symbol, tf, limit=2)
        if candles:
            last = candles[-1]
            px = float(last["close"] if isinstance(last, dict) else last.close)
            if px > 0:
                return px
    except Exception as exc:
        logger.debug("Live price fallback skipped for %s: %s", symbol, exc)
    return 0.0


def _is_live_broker_mode(row: Any) -> bool:
    cfg = row.config or {}
    mode = str(cfg.get("mode") or "").strip().lower()
    if mode in ("demo", "paper", "simulate", "sim", "dry_run", "testnet"):
        return False
    # Binance / Alpaca / Futu default to demo/paper unless explicitly switched to live/real
    if row.provider_name in ("binance", "alpaca", "futu") and mode not in ("live", "real"):
        return False
    return True


def market_has_auto_broker(
    db: Session,
    market_id: str,
    tenant_id: int | None = None,
    *,
    only_live: bool = False,
) -> bool:
    cap = MARKET_EXECUTION_CAPABILITIES.get(market_id)
    if not cap or not cap["auto_trade_supported"]:
        return False
    cfg_svc = ProviderConfigService()
    if market_id == "crypto":
        cex_rows = cfg_svc.list(db, category="cex", enabled_only=True, tenant_id=tenant_id)
        for r in cex_rows:
            if r.provider_name in ("binance", "okx", "bybit", "bitget") and r.credential_status == "configured":
                if not only_live or _is_live_broker_mode(r):
                    return True
        dex_rows = cfg_svc.list(db, category="dex", enabled_only=True, tenant_id=tenant_id)
        for r in dex_rows:
            if r.provider_name == "hyperliquid" and r.credential_status == "configured":
                return True
        return False

    from app.services.broker_execution_service import BROKER_MARKETS, BrokerExecutionService

    broker_rows = BrokerExecutionService(cfg_svc).list_broker_configs(db, tenant_id=tenant_id)
    for r in broker_rows:
        if market_id in BROKER_MARKETS.get(r.provider_name, ()) and BrokerExecutionService._eligible(r):
            if not only_live or _is_live_broker_mode(r):
                return True
    return False


def build_market_execution_matrix(db: Session, tenant_id: int | None = None) -> list[dict[str, Any]]:
    push_cfg = get_signal_push_config(db, tenant_id=tenant_id)
    channels = list_configured_notification_channels(db, tenant_id=tenant_id)
    ready_channels = [c["provider_name"] for c in channels if c["ready"]]
    selected = push_cfg["channels"] or ready_channels

    matrix: list[dict[str, Any]] = []
    for market_id in SUPPORTED_MARKETS:
        base = MARKET_EXECUTION_CAPABILITIES[market_id]
        has_auto = market_has_auto_broker(db, market_id, tenant_id=tenant_id)
        if not base["auto_trade_supported"]:
            active_mode = "signal_push"
            mode_label = "信号 + 挂单推送（不支持个人云端直连）"
        elif has_auto:
            active_mode = "auto_broker"
            mode_label = "已接自动交易通道"
        else:
            active_mode = "signal_push"
            mode_label = "可开通自动交易 · 当前走信号推送"

        matrix.append({
            **base,
            "has_auto_broker": has_auto,
            "active_mode": active_mode,
            "mode_label": mode_label,
            "push_enabled": bool(push_cfg["enabled"] and market_id in push_cfg["markets"]),
            "push_channels": selected,
        })
    return matrix


def build_order_ticket(
    sig: Signal,
    payload: SignalPayload | None = None,
    *,
    config: dict[str, Any] | None = None,
    entry_price: float | None = None,
    fetch_live_price: bool = True,
) -> dict[str, Any]:
    """Compute a concrete, broker-ready manual order ticket from a signal."""
    cfg = config or DEFAULT_SIGNAL_PUSH_CONFIG
    market_id = normalize_market_id(getattr(sig, "market", None), sig.symbol)
    cap = MARKET_EXECUTION_CAPABILITIES.get(market_id, MARKET_EXECUTION_CAPABILITIES["crypto"])
    currency_symbol = cap["currency_symbol"]

    struct = (payload.structured_output if payload else None) or {}
    trig = (payload.trigger_condition if payload else None) or {}
    raw_price = (
        entry_price
        or struct.get("price")
        or struct.get("entry_price")
        or trig.get("entry_price")
        or 0.0
    )
    price = float(raw_price) if raw_price else 0.0
    if price <= 0 and fetch_live_price:
        price = _resolve_live_price(sig.symbol)

    raw_dir = str(sig.direction or "long").lower()
    if market_id == "a_share" and raw_dir == "short":
        side = "sell"
        side_label = "卖出平仓 / 避险观望（A 股不支持普通做空）"
    elif raw_dir == "short":
        side = "sell"
        side_label = "卖出 / 做空"
    else:
        side = "buy"
        side_label = "买入 / 做多"

    sl_pct = _parse_pct(trig.get("stop_loss") or struct.get("stop_loss"), 0.03)
    tp_pct = _parse_pct(trig.get("take_profit") or struct.get("take_profit"), 0.06)

    if price > 0:
        if side == "sell":
            limit_price = _round_price(price * 0.999, market_id)
            stop_loss = _round_price(price * (1.0 + sl_pct), market_id)
            take_profit = _round_price(price * (1.0 - tp_pct), market_id)
        else:
            limit_price = _round_price(price * 1.001, market_id)
            stop_loss = _round_price(price * (1.0 - sl_pct), market_id)
            take_profit = _round_price(price * (1.0 + tp_pct), market_id)
    else:
        limit_price = None
        stop_loss = None
        take_profit = None

    if market_id == "a_share":
        budget = float(cfg.get("default_order_amount_cny", 10000.0))
    elif market_id == "hk_stock":
        # Convert USD default budget into HKD (~7.8 peg) so HK share count matches intended USD sizing
        budget = round(float(cfg.get("default_order_amount_usd", 1000.0)) * 7.8, 2)
    else:
        budget = float(cfg.get("default_order_amount_usd", 1000.0))

    suggested_qty: float | None = None
    qty_label = "按风控仓位自定"
    over_budget = False
    if price > 0:
        if market_id in ("a_share", "hk_stock"):
            min_lot_cost = price * 100.0
            lots = max(1, int(math.floor(budget / min_lot_cost)))
            suggested_qty = float(lots * 100)
            over_budget = min_lot_cost > budget * 1.05
            if over_budget:
                qty_label = f"{int(suggested_qty)} 股（1 手 · 超单笔预算）"
            elif market_id == "hk_stock":
                qty_label = f"{int(suggested_qty)} 股（按 100 股/手估算 {lots} 手）"
            else:
                qty_label = f"{int(suggested_qty)} 股（{lots} 手）"
        elif market_id == "us_stock":
            shares = max(1, int(math.floor(budget / price))) if budget >= price else round(budget / price, 3)
            suggested_qty = float(shares)
            qty_label = f"{shares} 股"
        else:
            qty = round(budget / price, 4 if price >= 0.01 else 0)
            suggested_qty = qty
            qty_label = f"{qty:g} {sig.symbol.split('/')[0]}"

    estimated_amount = round(price * suggested_qty, 2) if (price > 0 and suggested_qty) else budget
    notes: list[str] = []
    if over_budget:
        notes.append(
            f"⚠️ 最低 1 手（100 股）约需 {currency_symbol}{estimated_amount:,.2f}，"
            f"已高于您设置的单笔预算 {currency_symbol}{budget:,.0f}，请谨慎核对资金再挂单。"
        )
    if market_id == "a_share":
        notes.append("A 股实行 T+1 交收与 100 股整数倍申报，请在券商 App 手动核对涨跌停价后挂单。")
    elif market_id == "hk_stock":
        notes.append("港股实行 T+0 回转且各股票每手股数不同（如 100/200/500 股），请以券商 App 实际每手为准。")
    elif market_id == "us_stock":
        notes.append("美股如未绑定 Alpaca 自动实盘，请按下方限价与止损止盈在券商手动委托。")
    else:
        notes.append("Crypto 可在「连接中心」绑定 Binance/OKX/Bybit 开启全自动执行，当前提供人工挂单参考。")

    return {
        "signal_id": str(sig.id),
        "symbol": sig.symbol,
        "market_id": market_id,
        "market_label": cap["label"],
        "side": side,
        "side_label": side_label,
        "order_type": "limit" if limit_price else "market",
        "order_type_label": "限价挂单" if limit_price else "市价/现价参考",
        "reference_price": _round_price(price, market_id) if price > 0 else None,
        "limit_price": limit_price,
        "stop_loss": stop_loss,
        "take_profit": take_profit,
        "suggested_qty": suggested_qty,
        "qty_label": qty_label,
        "currency": cap["currency"],
        "currency_symbol": currency_symbol,
        "budget_amount": budget,
        "over_budget": over_budget,
        "estimated_amount": estimated_amount,
        "confidence": round(float(sig.confidence or 0.0) * 100.0, 1) if sig.confidence is not None else None,
        "score": round(float(sig.score), 1) if sig.score is not None else None,
        "source_name": sig.source_name or sig.source_type,
        "reasoning": (payload.reasoning if payload else None) or "策略触发信号",
        "execution_notes": notes,
        "created_at": sig.created_at.isoformat() if sig.created_at else None,
    }


def format_order_ticket_markdown(ticket: dict[str, Any]) -> tuple[str, str]:
    cur = ticket["currency_symbol"]
    title = f"【{ticket['market_label']}挂单指令】{ticket['symbol']} · {ticket['side_label']}"
    lines = [
        f"### {title}",
        f"- **标的 / 市场**：`{ticket['symbol']}`（{ticket['market_label']}）",
        f"- **方向 / 委托**：{ticket['side_label']} · {ticket['order_type_label']}",
    ]
    if ticket["limit_price"] is not None:
        lines.append(f"- **建议挂单价**：`{cur}{ticket['limit_price']}`（参考现价 {cur}{ticket['reference_price']}）")
    lines.append(f"- **建议数量**：`{ticket['qty_label']}`（约 {cur}{ticket['estimated_amount']:,.2f}）")
    if ticket["stop_loss"] is not None and ticket["take_profit"] is not None:
        lines.append(f"- **止损 / 止盈**：止损 `{cur}{ticket['stop_loss']}` ｜ 止盈 `{cur}{ticket['take_profit']}`")
    if ticket["score"] is not None or ticket["confidence"] is not None:
        score_txt = f"评分 {ticket['score']}" if ticket["score"] is not None else ""
        conf_txt = f"置信度 {ticket['confidence']}%" if ticket["confidence"] is not None else ""
        meta = " · ".join(x for x in (score_txt, conf_txt) if x)
        lines.append(f"- **信号强度**：{meta}（来源：{ticket['source_name']}）")
    lines.append(f"- **触发逻辑**：{ticket['reasoning']}")
    if ticket["execution_notes"]:
        for note in ticket["execution_notes"]:
            lines.append(f"- **操作提示**：{note}")
    return title, "\n".join(lines)


def format_daily_digest_markdown(
    tickets: list[dict[str, Any]],
    *,
    date_label: str,
) -> tuple[str, str]:
    title = f"【每日量化挂单清单 · {date_label}】共 {len(tickets)} 条待确认信号"
    if not tickets:
        body = (
            f"### {title}\n"
            "过去 24 小时暂无符合条件的待人工挂单信号，保持空仓观望或检查全市场扫描器是否已启用。"
        )
        return title, body

    lines = [f"### {title}", "以下标的需您在券商/交易所 App 确认挂单（按评分排序）：", ""]
    for idx, t in enumerate(tickets[:12], start=1):
        cur = t["currency_symbol"]
        px = f"{cur}{t['limit_price']}" if t["limit_price"] is not None else "现价"
        sl_tp = (
            f"止损 {cur}{t['stop_loss']} / 止盈 {cur}{t['take_profit']}"
            if t["stop_loss"] is not None and t["take_profit"] is not None
            else "请设保护止损"
        )
        lines.append(
            f"{idx}. **[{t['market_label']}] `{t['symbol']}`** · {t['side_label']}\n"
            f"   挂单：`{px}` × `{t['qty_label']}` ｜ {sl_tp}\n"
            f"   依据：{t['reasoning'][:90]}"
        )
    lines.append("")
    lines.append("> 以上为量化信号生成的挂单参考，不构成投资建议；A 股请注意 T+1 与整百股申报规则。")
    return title, "\n".join(lines)


def _record_inbox(db: Session, title: str, message: str, notif_type: str = "signal_order_ticket") -> None:
    try:
        db.add(NotificationRecord(type=notif_type, title=title[:200], message=message))
        db.flush()
    except Exception:
        logger.debug("Failed to persist in-app signal order ticket notification", exc_info=True)


async def push_signal_order_ticket(
    db: Session,
    sig: Signal,
    payload: SignalPayload | None = None,
    *,
    tenant_id: int | None = None,
    channels: list[str] | None = None,
    entry_price: float | None = None,
    force: bool = False,
) -> dict[str, Any]:
    """Build and dispatch a manual order ticket for a single signal."""
    cfg = get_signal_push_config(db, tenant_id=tenant_id)
    market_id = normalize_market_id(getattr(sig, "market", None), sig.symbol)
    has_live_auto = market_has_auto_broker(db, market_id, tenant_id=tenant_id, only_live=True)

    if not force:
        if not cfg["enabled"] or cfg["mode"] not in ("instant", "instant_and_daily"):
            return {"sent": False, "reason": "instant_push_disabled"}
        if market_id not in cfg["markets"]:
            return {"sent": False, "reason": "market_not_selected"}
        if cfg["only_when_no_auto_broker"] and has_live_auto:
            return {"sent": False, "reason": "auto_broker_configured"}

    ticket = build_order_ticket(sig, payload, config=cfg, entry_price=entry_price)
    title, md = format_order_ticket_markdown(ticket)
    target_channels = channels if channels is not None else (cfg["channels"] or None)
    _record_inbox(db, title, md)
    deliveries = await dispatch_notification(
        db,
        tenant_id,
        title=title,
        message=md,
        level="warning" if market_id == "a_share" else "info",
        channels=target_channels,
    )
    return {
        "sent": any(d.get("ok") for d in deliveries),
        "inbox_recorded": True,
        "ticket": ticket,
        "deliveries": deliveries,
    }


def trigger_signal_order_push_sync(
    db: Session,
    sig: Signal,
    payload: SignalPayload | None = None,
    *,
    tenant_id: int | None = None,
    entry_price: float | None = None,
) -> dict[str, Any] | None:
    """Safe sync bridge used by sync services (e.g. MarketScannerService) to fire instant order push."""
    cfg = get_signal_push_config(db, tenant_id=tenant_id)
    if not cfg["enabled"] or cfg["mode"] not in ("instant", "instant_and_daily"):
        return None
    market_id = normalize_market_id(getattr(sig, "market", None), sig.symbol)
    if market_id not in cfg["markets"]:
        return None
    if cfg["only_when_no_auto_broker"] and market_has_auto_broker(
        db, market_id, tenant_id=tenant_id, only_live=True
    ):
        return None
    try:
        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            loop = None
        if loop and loop.is_running():
            # Inside an active event loop (e.g. FastAPI async route): only persist inbox synchronously
            # and avoid blocking the loop; explicit async endpoints call push_signal_order_ticket directly.
            ticket = build_order_ticket(sig, payload, config=cfg, entry_price=entry_price)
            title, md = format_order_ticket_markdown(ticket)
            _record_inbox(db, title, md)
            return {"sent": False, "deferred": True, "inbox_recorded": True, "ticket": ticket}
        return asyncio.run(
            push_signal_order_ticket(
                db,
                sig,
                payload,
                tenant_id=tenant_id,
                entry_price=entry_price,
                force=False,
            )
        )
    except Exception as exc:
        logger.debug("Instant order ticket push skipped: %s", exc)
        return None


def trigger_scanner_batch_order_push_sync(
    db: Session,
    items: list[tuple[Signal, SignalPayload | None, float | None]],
    *,
    tenant_id: int | None = None,
) -> dict[str, Any] | None:
    """Send ONE consolidated order-ticket push for a batch of scanner-emitted signals.

    Prevents spamming N back-to-back webhooks when a scan hits multiple symbols at once.
    """
    if not items:
        return None
    if len(items) == 1:
        sig, payload, price = items[0]
        return trigger_signal_order_push_sync(db, sig, payload, tenant_id=tenant_id, entry_price=price)

    cfg = get_signal_push_config(db, tenant_id=tenant_id)
    if not cfg["enabled"] or cfg["mode"] not in ("instant", "instant_and_daily"):
        return None

    selected_markets = set(cfg["markets"])
    auto_cache: dict[str, bool] = {}
    tickets: list[dict[str, Any]] = []
    for sig, payload, price in items:
        mkt = normalize_market_id(getattr(sig, "market", None), sig.symbol)
        if mkt not in selected_markets:
            continue
        if cfg["only_when_no_auto_broker"]:
            if mkt not in auto_cache:
                auto_cache[mkt] = market_has_auto_broker(db, mkt, tenant_id=tenant_id, only_live=True)
            if auto_cache[mkt]:
                continue
        tickets.append(build_order_ticket(sig, payload, config=cfg, entry_price=price, fetch_live_price=False))

    if not tickets:
        return None

    now_label = datetime.now(SHANGHAI_TZ).strftime("%m-%d %H:%M")
    title, md = format_daily_digest_markdown(tickets, date_label=f"实时扫描 {now_label}")
    _record_inbox(db, title, md)
    try:
        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            loop = None
        if loop and loop.is_running():
            return {"sent": False, "deferred": True, "ticket_count": len(tickets)}
        deliveries = asyncio.run(
            dispatch_notification(
                db,
                tenant_id,
                title=title,
                message=md,
                level="info",
                channels=cfg["channels"] or None,
            )
        )
        return {"sent": any(d.get("ok") for d in deliveries), "ticket_count": len(tickets), "deliveries": deliveries}
    except Exception as exc:
        logger.debug("Batch scanner order push skipped: %s", exc)
        return None


async def send_daily_order_digest(
    db: Session,
    *,
    tenant_id: int | None = None,
    hours: int = 24,
    channels: list[str] | None = None,
    mark_sent: bool = True,
) -> dict[str, Any]:
    """Aggregate recent actionable signals into a daily manual order-ticket sheet and dispatch it."""
    cfg = get_signal_push_config(db, tenant_id=tenant_id)
    cutoff = datetime.now(timezone.utc) - timedelta(hours=max(1, min(hours, 168)))
    sigs = (
        db.query(Signal)
        .filter(
            Signal.created_at >= cutoff,
            Signal.status.in_(("pending", "active", "observed_in_paper", "used_in_strategy")),
        )
        .order_by(Signal.score.desc().nullslast(), Signal.created_at.desc())
        .limit(40)
        .all()
    )

    payload_map: dict[Any, SignalPayload] = {}
    if sigs:
        sig_ids = [s.id for s in sigs]
        for p in db.query(SignalPayload).filter(SignalPayload.signal_id.in_(sig_ids)).all():
            payload_map[p.signal_id] = p

    selected_markets = set(cfg["markets"])
    auto_cache: dict[str, bool] = {}
    tickets: list[dict[str, Any]] = []
    seen_symbols: set[str] = set()

    for s in sigs:
        mkt = normalize_market_id(getattr(s, "market", None), s.symbol)
        if mkt not in selected_markets:
            continue
        if cfg["only_when_no_auto_broker"]:
            if mkt not in auto_cache:
                auto_cache[mkt] = market_has_auto_broker(db, mkt, tenant_id=tenant_id, only_live=True)
            if auto_cache[mkt]:
                continue
        if s.symbol in seen_symbols:
            continue
        seen_symbols.add(s.symbol)
        tickets.append(build_order_ticket(s, payload_map.get(s.id), config=cfg))
        if len(tickets) >= 12:
            break

    now_cn = datetime.now(SHANGHAI_TZ)
    date_label = now_cn.strftime("%Y-%m-%d")
    title, md = format_daily_digest_markdown(tickets, date_label=date_label)
    _record_inbox(db, title, md, notif_type="daily_order_digest")

    target_channels = channels if channels is not None else (cfg["channels"] or None)
    deliveries = await dispatch_notification(
        db,
        tenant_id,
        title=title,
        message=md,
        level="info",
        channels=target_channels,
    )
    if mark_sent:
        save_signal_push_config(
            db,
            tenant_id,
            {"last_daily_sent_date": date_label},
            updated_by="daily_digest_scheduler",
        )
    return {
        "date": date_label,
        "ticket_count": len(tickets),
        "tickets": tickets,
        "title": title,
        "deliveries": deliveries,
        "sent": any(d.get("ok") for d in deliveries),
    }


def list_configured_push_tenant_scopes(db: Session) -> list[int | None]:
    """Return all tenant_ids (and None for global) that have signal_push settings or enabled notification channels."""
    from app.models.provider_config import ProviderConfig
    from app.models.system_settings import SystemSetting

    scopes: set[int | None] = set()
    setting_rows = (
        db.query(SystemSetting)
        .filter(SystemSetting.key.like(f"{SIGNAL_PUSH_SETTING_PREFIX}%"))
        .all()
    )
    prefix = f"{SIGNAL_PUSH_SETTING_PREFIX}.tenant."
    for row in setting_rows:
        if row.key == SIGNAL_PUSH_SETTING_PREFIX:
            scopes.add(None)
        elif row.key.startswith(prefix):
            try:
                scopes.add(int(row.key[len(prefix):]))
            except ValueError:
                continue

    notif_rows = (
        db.query(ProviderConfig.tenant_id)
        .filter(
            ProviderConfig.category == ProviderCategory.NOTIFICATION.value,
            ProviderConfig.enabled.is_(True),
        )
        .distinct()
        .all()
    )
    for (tid,) in notif_rows:
        scopes.add(tid)

    return sorted(scopes, key=lambda x: (-1 if x is None else x))
