"""Paper Signal Simulation Service — real simulated position ledger for Signal Center."""
from __future__ import annotations

import logging
import re
import uuid
from datetime import datetime, timezone
from typing import Any

from sqlalchemy.orm import Session

from app.domain.paper_signal import PaperSignalPosition
from app.domain.signal import Signal, SignalPayload

logger = logging.getLogger(__name__)


def _parse_pct(text: str | None, default: float) -> float:
    if not text:
        return default
    m = re.search(r"(\d+(?:\.\d+)?)\s*%", str(text))
    if not m:
        return default
    val = float(m.group(1))
    return max(0.005, min(val / 100.0, 0.5))


class PaperSignalService:
    """Manages paper simulated positions opened from Signal Center signals."""

    def __init__(self, db: Session) -> None:
        self._db = db

    def _fetch_live_price(self, symbol: str) -> float | None:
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
            adapter = da.LiveMarketDataAdapter()
            candles = adapter.get_ohlcv(symbol, tf, limit=2)
            if candles:
                return float(candles[-1]["close"] if isinstance(candles[-1], dict) else candles[-1].close)
        except Exception as exc:
            logger.debug("Live price fetch skipped for %s: %s", symbol, exc)
        return None

    def open_from_signal(
        self,
        sig: Signal,
        payload: SignalPayload | None = None,
        *,
        tenant_id: int | None = None,
        entry_price: float | None = None,
        size_usdt: float = 1000.0,
    ) -> PaperSignalPosition:
        existing = (
            self._db.query(PaperSignalPosition)
            .filter(
                PaperSignalPosition.signal_id == sig.id,
                PaperSignalPosition.status == "open",
            )
            .first()
        )
        if existing is not None:
            return existing

        trig = (payload.trigger_condition if payload else None) or {}
        struct = (payload.structured_output if payload else None) or {}
        price = entry_price or self._fetch_live_price(sig.symbol) or float(
            trig.get("entry_price") or struct.get("entry_price") or 100.0
        )

        side = "short" if str(sig.direction).lower() == "short" else "long"
        sl_pct = _parse_pct(trig.get("stop_loss") or struct.get("stop_loss"), 0.03)
        tp_pct = _parse_pct(trig.get("take_profit") or struct.get("take_profit"), 0.06)

        if side == "short":
            stop_loss = round(price * (1.0 + sl_pct), 6)
            take_profit = round(price * (1.0 - tp_pct), 6)
        else:
            stop_loss = round(price * (1.0 - sl_pct), 6)
            take_profit = round(price * (1.0 + tp_pct), 6)

        case_id = str(struct.get("case_id") or trig.get("case_id") or (sig.source_id or "")) or None
        pos = PaperSignalPosition(
            tenant_id=tenant_id,
            signal_id=sig.id,
            symbol=sig.symbol,
            source_type=sig.source_type,
            case_id=case_id,
            side=side,
            entry_price=float(price),
            current_price=float(price),
            stop_loss=stop_loss,
            take_profit=take_profit,
            size_usdt=float(size_usdt),
            status="open",
            pnl_pct=0.0,
            pnl_usdt=0.0,
        )
        self._db.add(pos)
        self._db.flush()
        return pos

    @staticmethod
    def _calc_pnl(side: str, entry: float, current: float, size_usdt: float) -> tuple[float, float]:
        if entry <= 0:
            return 0.0, 0.0
        raw_ret = (current - entry) / entry
        signed = -raw_ret if side == "short" else raw_ret
        pnl_pct = round(signed * 100.0, 4)
        pnl_usdt = round(signed * size_usdt, 2)
        return pnl_pct, pnl_usdt

    def mark_to_market(self, pos: PaperSignalPosition, market_price: float) -> PaperSignalPosition:
        if pos.status != "open" or market_price <= 0:
            return pos
        pos.current_price = float(market_price)
        pos.pnl_pct, pos.pnl_usdt = self._calc_pnl(pos.side, pos.entry_price, market_price, pos.size_usdt)

        hit_reason = None
        if pos.side == "long":
            if pos.stop_loss and market_price <= pos.stop_loss:
                hit_reason = "stop_loss"
            elif pos.take_profit and market_price >= pos.take_profit:
                hit_reason = "take_profit"
        else:
            if pos.stop_loss and market_price >= pos.stop_loss:
                hit_reason = "stop_loss"
            elif pos.take_profit and market_price <= pos.take_profit:
                hit_reason = "take_profit"

        if hit_reason:
            self._finalize_close(pos, market_price, hit_reason)
        self._db.flush()
        return pos

    def close_position(
        self,
        signal_id: uuid.UUID,
        *,
        exit_price: float | None = None,
        reason: str = "manual_close",
    ) -> PaperSignalPosition:
        pos = (
            self._db.query(PaperSignalPosition)
            .filter(
                PaperSignalPosition.signal_id == signal_id,
                PaperSignalPosition.status == "open",
            )
            .first()
        )
        if pos is None:
            raise ValueError(f"No open paper position for signal {signal_id}")

        px = exit_price or self._fetch_live_price(pos.symbol) or pos.current_price
        self._finalize_close(pos, float(px), reason)
        self._db.flush()
        return pos

    def _finalize_close(self, pos: PaperSignalPosition, exit_price: float, reason: str) -> None:
        pos.status = "closed"
        pos.current_price = exit_price
        pos.exit_price = exit_price
        pos.exit_reason = reason
        pos.pnl_pct, pos.pnl_usdt = self._calc_pnl(pos.side, pos.entry_price, exit_price, pos.size_usdt)
        pos.closed_at = datetime.now(timezone.utc)

        # Feed outcome back into ManipulationCaseRecord when originating from radar
        if pos.source_type == "manipulation_radar" and pos.case_id:
            try:
                from app.domain.manipulation import ManipulationCaseRecord

                case_row = self._db.get(ManipulationCaseRecord, uuid.UUID(pos.case_id))
                if case_row is not None:
                    outcome = dict(case_row.outcome or {})
                    outcome["paper_verified"] = True
                    outcome["paper_pnl_pct"] = pos.pnl_pct
                    outcome["paper_pnl_usdt"] = pos.pnl_usdt
                    outcome["paper_exit_reason"] = reason
                    case_row.outcome = outcome
            except Exception as exc:
                logger.debug("Case outcome feedback skipped for %s: %s", pos.case_id, exc)

    def list_positions(
        self,
        *,
        tenant_id: int | None = None,
        status: str | None = None,
        refresh_prices: bool = False,
        limit: int = 100,
    ) -> list[dict[str, Any]]:
        q = self._db.query(PaperSignalPosition)
        if tenant_id is not None:
            q = q.filter(
                (PaperSignalPosition.tenant_id == tenant_id)
                | (PaperSignalPosition.tenant_id.is_(None))
            )
        if status:
            q = q.filter(PaperSignalPosition.status == status)
        rows = q.order_by(PaperSignalPosition.opened_at.desc()).limit(limit).all()

        if refresh_prices:
            price_cache = self._batch_fetch_prices([r.symbol for r in rows if r.status == "open"])
            for r in rows:
                if r.status == "open" and price_cache.get(r.symbol):
                    self.mark_to_market(r, float(price_cache[r.symbol]))

        return [self.to_dict(r) for r in rows]

    def _batch_fetch_prices(self, symbols: list[str]) -> dict[str, float]:
        from app.services.equity_market_data import fetch_equity_batch_snapshots, is_equity_symbol
        from app.services.providers.realtime.ticker_cache import ticker_cache

        unique_syms = list(dict.fromkeys(s for s in symbols if s))
        price_map: dict[str, float] = {}
        missing_equities: list[str] = []
        missing_crypto: list[str] = []

        for sym in unique_syms:
            cached = ticker_cache.get(sym)
            if isinstance(cached, dict) and float(cached.get("last") or 0) > 0:
                price_map[sym] = float(cached["last"])
            elif is_equity_symbol(sym):
                missing_equities.append(sym)
            else:
                missing_crypto.append(sym)

        if missing_equities:
            try:
                for row in fetch_equity_batch_snapshots(missing_equities):
                    px = float(row.get("price") or 0)
                    if px > 0:
                        price_map[row["symbol"]] = px
                        ticker_cache.set(row["symbol"], {"last": px, "ts": row.get("ts")})
            except Exception as exc:
                logger.debug("Batch equity price fetch skipped: %s", exc)

        for sym in missing_crypto:
            px = self._fetch_live_price(sym)
            if px and px > 0:
                price_map[sym] = float(px)

        return price_map

    def refresh_open_positions(self, *, tenant_id: int | None = None, limit: int = 200) -> dict[str, int]:
        """Mark-to-market all open PaperSignalPosition rows using real prices and trigger SL/TP closes."""
        q = self._db.query(PaperSignalPosition).filter(PaperSignalPosition.status == "open")
        if tenant_id is not None:
            q = q.filter(
                (PaperSignalPosition.tenant_id == tenant_id)
                | (PaperSignalPosition.tenant_id.is_(None))
            )
        rows = q.order_by(PaperSignalPosition.opened_at.desc()).limit(limit).all()
        if not rows:
            return {"open": 0, "updated": 0, "closed": 0}

        price_map = self._batch_fetch_prices([r.symbol for r in rows])
        updated = 0
        closed = 0
        for r in rows:
            px = price_map.get(r.symbol)
            if px and px > 0:
                self.mark_to_market(r, px)
                updated += 1
                if r.status == "closed":
                    closed += 1
        return {"open": len(rows), "updated": updated, "closed": closed}

    def source_stats(self, *, tenant_id: int | None = None) -> dict[str, Any]:
        q = self._db.query(PaperSignalPosition)
        if tenant_id is not None:
            q = q.filter(
                (PaperSignalPosition.tenant_id == tenant_id)
                | (PaperSignalPosition.tenant_id.is_(None))
            )
        rows = q.all()
        by_src: dict[str, dict[str, Any]] = {}
        for r in rows:
            bucket = by_src.setdefault(
                r.source_type,
                {"source_type": r.source_type, "total": 0, "open": 0, "closed": 0, "wins": 0, "pnl_sum_pct": 0.0, "total_pnl_usdt": 0.0},
            )
            bucket["total"] += 1
            if r.status == "open":
                bucket["open"] += 1
            else:
                bucket["closed"] += 1
                if r.pnl_pct > 0:
                    bucket["wins"] += 1
                bucket["pnl_sum_pct"] += float(r.pnl_pct)
            bucket["total_pnl_usdt"] = round(bucket["total_pnl_usdt"] + float(r.pnl_usdt), 2)

        summary = []
        for s in by_src.values():
            closed = s["closed"]
            summary.append({
                "source_type": s["source_type"],
                "total": s["total"],
                "open": s["open"],
                "closed": closed,
                "wins": s["wins"],
                "win_rate_pct": round((s["wins"] / closed) * 100.0, 2) if closed > 0 else 0.0,
                "avg_pnl_pct": round(s["pnl_sum_pct"] / closed, 2) if closed > 0 else 0.0,
                "total_pnl_usdt": s["total_pnl_usdt"],
            })
        summary.sort(key=lambda x: x["total_pnl_usdt"], reverse=True)
        return {"sources": summary, "total_positions": len(rows)}

    @staticmethod
    def to_dict(r: PaperSignalPosition) -> dict[str, Any]:
        return {
            "id": str(r.id),
            "signal_id": str(r.signal_id),
            "symbol": r.symbol,
            "source_type": r.source_type,
            "case_id": r.case_id,
            "side": r.side,
            "entry_price": r.entry_price,
            "current_price": r.current_price,
            "stop_loss": r.stop_loss,
            "take_profit": r.take_profit,
            "size_usdt": r.size_usdt,
            "status": r.status,
            "exit_price": r.exit_price,
            "exit_reason": r.exit_reason,
            "pnl_pct": r.pnl_pct,
            "pnl_usdt": r.pnl_usdt,
            "opened_at": r.opened_at.isoformat() if r.opened_at else None,
            "closed_at": r.closed_at.isoformat() if r.closed_at else None,
        }
