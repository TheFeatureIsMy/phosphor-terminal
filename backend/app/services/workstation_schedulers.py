"""Periodic workstation background schedulers for Manipulation Radar & Scheduled Agents."""
from __future__ import annotations

import asyncio
import logging
from typing import Callable

from app.config import settings
from app.database import WorkerSessionLocal

logger = logging.getLogger(__name__)


class ManipulationWatcherScheduler:
    """Periodically scans watchlist Crypto Spot+Perp pairs and updates persistent cases."""

    def __init__(
        self,
        interval_s: int | None = None,
        symbols: list[str] | None = None,
        session_factory: Callable | None = None,
    ) -> None:
        self._interval = interval_s if interval_s is not None else settings.manipulation_scan_interval_s
        self._symbols = symbols or list(settings.manipulation_watch_symbols)
        self._session_factory = session_factory or WorkerSessionLocal
        self._stop = asyncio.Event()
        self._task: asyncio.Task | None = None

    async def start(self) -> None:
        if self._interval <= 0 or not self._symbols or self._task is not None:
            return
        self._task = asyncio.create_task(self._loop(), name="manipulation-watcher")
        logger.info("ManipulationWatcherScheduler started (interval=%ds, symbols=%s)", self._interval, self._symbols)

    async def stop(self) -> None:
        if self._task is None:
            return
        self._stop.set()
        try:
            await asyncio.wait_for(self._task, timeout=10.0)
        except asyncio.TimeoutError:
            self._task.cancel()
        self._task = None

    async def _loop(self) -> None:
        while not self._stop.is_set():
            try:
                await asyncio.to_thread(self.run_once)
            except Exception as exc:
                logger.warning("ManipulationWatcher tick failed: %s", exc)
            try:
                await asyncio.wait_for(self._stop.wait(), timeout=float(self._interval))
                return
            except asyncio.TimeoutError:
                pass

    def _resolve_symbols(self, db) -> list[str]:
        from app.services.system_settings import SystemSettingsService

        try:
            row = SystemSettingsService().get(db, "manipulation.watch_symbols")
            if row and isinstance(row.value, dict):
                raw = row.value.get("symbols")
                if isinstance(raw, list) and raw:
                    return [str(s).strip() for s in raw if str(s).strip()]
        except Exception:
            pass
        return list(self._symbols)

    def run_once(self) -> int:
        from app.routers.manipulation import _sync_case_from_scan
        from app.services.manipulation.radar_service import build_live_radar_service

        scanned = 0
        with self._session_factory() as db:
            svc = build_live_radar_service(db, tenant_id=None)
            for sym in self._resolve_symbols(db):
                try:
                    res = svc.scan_symbol(sym, "1h")
                    _sync_case_from_scan(db, None, sym, res)
                    scanned += 1
                except Exception as exc:
                    logger.debug("Watcher scan failed for %s: %s", sym, exc)
            db.commit()
        return scanned


class ScheduledAgentRunner:
    """Enqueues Command Bus execution for active AgentProfile rows configured with trigger_type='schedule'."""

    def __init__(self, interval_s: int | None = None, session_factory: Callable | None = None) -> None:
        self._interval = interval_s if interval_s is not None else settings.agent_schedule_interval_s
        self._session_factory = session_factory or WorkerSessionLocal
        self._stop = asyncio.Event()
        self._task: asyncio.Task | None = None

    async def start(self) -> None:
        if self._interval <= 0 or self._task is not None:
            return
        self._task = asyncio.create_task(self._loop(), name="scheduled-agent-runner")
        logger.info("ScheduledAgentRunner started (interval=%ds)", self._interval)

    async def stop(self) -> None:
        if self._task is None:
            return
        self._stop.set()
        try:
            await asyncio.wait_for(self._task, timeout=10.0)
        except asyncio.TimeoutError:
            self._task.cancel()
        self._task = None

    async def _loop(self) -> None:
        while not self._stop.is_set():
            try:
                await asyncio.to_thread(self.run_once)
            except Exception as exc:
                logger.warning("ScheduledAgentRunner tick failed: %s", exc)
            try:
                await asyncio.wait_for(self._stop.wait(), timeout=float(self._interval))
                return
            except asyncio.TimeoutError:
                pass

    def run_once(self) -> int:
        import time
        from app.domain.enums import CommandType
        from app.models.agent_signal import AgentProfile
        from app.services.command_bus import CommandBusService

        enqueued = 0
        bucket = int(time.time() // max(self._interval, 60))
        with self._session_factory() as db:
            agents = (
                db.query(AgentProfile)
                .filter(AgentProfile.status == "active", AgentProfile.trigger_type == "schedule")
                .all()
            )
            bus = CommandBusService(db)
            for agent in agents:
                try:
                    bus.enqueue(
                        command_type=CommandType.RUN_AGENT_TASK.value,
                        aggregate_type="agent_profile",
                        payload={
                            "agent_id": agent.id,
                            "runtime_type": agent.runtime_type,
                            "symbol": "BTC/USDT",
                            "asset_type": "crypto",
                            "prompt": f"Scheduled workstation check for {agent.name}",
                        },
                        idempotency_key=f"sched-agent-{agent.id}-{bucket}",
                        requested_by="workstation_scheduler",
                    )
                    enqueued += 1
                except Exception as exc:
                    logger.warning("Schedule enqueue failed for agent %s: %s", agent.id, exc)
            db.commit()
        return enqueued


class MarketScannerScheduler:
    """Periodically runs enabled MarketScannerProfile whole-market scans across all tenants."""

    def __init__(self, interval_s: int = 60, session_factory: Callable | None = None) -> None:
        self._interval = interval_s
        self._session_factory = session_factory or WorkerSessionLocal
        self._stop = asyncio.Event()
        self._task: asyncio.Task | None = None

    async def start(self) -> None:
        if self._interval <= 0 or self._task is not None:
            return
        self._task = asyncio.create_task(self._loop(), name="market-scanner-scheduler")
        logger.info("MarketScannerScheduler started (interval=%ds)", self._interval)

    async def stop(self) -> None:
        if self._task is None:
            return
        self._stop.set()
        try:
            await asyncio.wait_for(self._task, timeout=10.0)
        except asyncio.TimeoutError:
            self._task.cancel()
        self._task = None

    async def _loop(self) -> None:
        while not self._stop.is_set():
            try:
                await asyncio.to_thread(self.run_once)
            except Exception as exc:
                logger.warning("MarketScannerScheduler tick failed: %s", exc)
            try:
                await asyncio.wait_for(self._stop.wait(), timeout=float(self._interval))
                return
            except asyncio.TimeoutError:
                pass

    def run_once(self) -> int:
        from sqlalchemy import inspect
        from app.models.scanner import MarketScannerProfile
        from app.services.market_scanner_service import MarketScannerService

        executed = 0
        svc = MarketScannerService()
        with self._session_factory() as db:
            if not inspect(db.get_bind()).has_table("market_scanner_profiles"):
                return 0
            profiles = (
                db.query(MarketScannerProfile)
                .filter(MarketScannerProfile.enabled.is_(True))
                .all()
            )
            for prof in profiles:
                try:
                    svc.run_scan(
                        db,
                        tenant_id=prof.tenant_id,
                        profile_id=prof.id,
                        preset_id=prof.preset_id,
                        market_id=prof.market_id,
                        exchange=prof.exchange,
                        quote_asset=prof.quote_asset,
                        min_24h_volume=prof.min_24h_volume,
                        max_spread_bps=prof.max_spread_bps,
                        exclude_stables=prof.exclude_stables,
                        top_k=prof.top_k,
                        cooldown_minutes=prof.cooldown_minutes,
                        auto_signal=prof.auto_signal,
                        auto_paper=prof.auto_paper,
                    )
                    executed += 1
                except Exception as exc:
                    logger.debug("Scanner profile %s skipped: %s", prof.id, exc)
            db.commit()
        return executed


class PaperSignalMarkToMarketScheduler:
    """Periodically marks open PaperSignalPosition rows to live market prices & triggers SL/TP exits."""

    def __init__(self, interval_s: int = 15, session_factory: Callable | None = None) -> None:
        self._interval = interval_s
        self._session_factory = session_factory or WorkerSessionLocal
        self._stop = asyncio.Event()
        self._task: asyncio.Task | None = None

    async def start(self) -> None:
        if self._interval <= 0 or self._task is not None:
            return
        self._task = asyncio.create_task(self._loop(), name="paper-signal-mtm")
        logger.info("PaperSignalMarkToMarketScheduler started (interval=%ds)", self._interval)

    async def stop(self) -> None:
        if self._task is None:
            return
        self._stop.set()
        try:
            await asyncio.wait_for(self._task, timeout=10.0)
        except asyncio.TimeoutError:
            self._task.cancel()
        self._task = None

    async def _loop(self) -> None:
        from app.routers.websocket import manager

        while not self._stop.is_set():
            try:
                res = await asyncio.to_thread(self.run_once)
                if (res.get("updated", 0) > 0 or res.get("closed", 0) > 0) and manager.subscriber_count("paper_positions") > 0:
                    await manager.broadcast("paper_positions", res)
            except Exception as exc:
                logger.warning("PaperSignalMarkToMarket tick failed: %s", exc)
            try:
                await asyncio.wait_for(self._stop.wait(), timeout=float(self._interval))
                return
            except asyncio.TimeoutError:
                pass

    def run_once(self) -> dict[str, int]:
        from sqlalchemy import inspect
        from app.services.paper_signal_service import PaperSignalService

        with self._session_factory() as db:
            if not inspect(db.get_bind()).has_table("paper_signal_positions"):
                return {"open": 0, "updated": 0, "closed": 0}
            res = PaperSignalService(db).refresh_open_positions()
            db.commit()
            return res


class DailyOrderDigestScheduler:
    """Checks every minute and sends each tenant's daily manual order-ticket digest at their configured UTC+8 time."""

    def __init__(self, interval_s: int = 60, session_factory: Callable | None = None) -> None:
        self._interval = interval_s
        self._session_factory = session_factory or WorkerSessionLocal
        self._stop = asyncio.Event()
        self._task: asyncio.Task | None = None

    async def start(self) -> None:
        if self._interval <= 0 or self._task is not None:
            return
        self._task = asyncio.create_task(self._loop(), name="daily-order-digest")
        logger.info("DailyOrderDigestScheduler started (interval=%ds)", self._interval)

    async def stop(self) -> None:
        if self._task is None:
            return
        self._stop.set()
        try:
            await asyncio.wait_for(self._task, timeout=10.0)
        except asyncio.TimeoutError:
            self._task.cancel()
        self._task = None

    async def _loop(self) -> None:
        while not self._stop.is_set():
            try:
                await self.run_once_async()
            except Exception as exc:
                logger.warning("DailyOrderDigestScheduler tick failed: %s", exc)
            try:
                await asyncio.wait_for(self._stop.wait(), timeout=float(self._interval))
                return
            except asyncio.TimeoutError:
                pass

    async def run_once_async(self, *, now_utc8=None) -> int:
        from datetime import datetime
        from sqlalchemy import inspect
        from app.services.order_ticket_notifier import (
            SHANGHAI_TZ,
            get_signal_push_config,
            list_configured_push_tenant_scopes,
            send_daily_order_digest,
        )

        now_cn = now_utc8 or datetime.now(SHANGHAI_TZ)
        today_str = now_cn.strftime("%Y-%m-%d")
        now_hhmm = now_cn.strftime("%H:%M")
        dispatched = 0

        with self._session_factory() as db:
            if not inspect(db.get_bind()).has_table("system_settings"):
                return 0
            scopes = list_configured_push_tenant_scopes(db)
            for tid in scopes:
                cfg = get_signal_push_config(db, tenant_id=tid)
                if not cfg["enabled"] or cfg["mode"] not in ("daily", "instant_and_daily"):
                    continue
                if cfg.get("last_daily_sent_date") == today_str:
                    continue
                if now_hhmm < str(cfg.get("daily_time_utc8") or "09:15"):
                    continue
                try:
                    await send_daily_order_digest(db, tenant_id=tid, hours=24, mark_sent=True)
                    dispatched += 1
                except Exception as exc:
                    logger.warning("Daily order digest failed for tenant %s: %s", tid, exc)
            db.commit()
        return dispatched


def ensure_default_scanner_profiles(
    db,
    *,
    tenant_id: int | None = None,
    auto_paper: bool = True,
) -> list[dict]:
    """Create default 24/7 scanner profiles for Crypto & Equities if none exist for this scope."""
    from app.models.scanner import MarketScannerProfile

    q = db.query(MarketScannerProfile)
    if tenant_id is not None:
        q = q.filter(MarketScannerProfile.tenant_id == tenant_id)
    else:
        q = q.filter(MarketScannerProfile.tenant_id.is_(None))
    existing = q.all()
    if existing:
        return [{"id": str(p.id), "name": p.name, "market_id": p.market_id, "enabled": p.enabled} for p in existing]

    defaults = [
        MarketScannerProfile(
            tenant_id=tenant_id,
            name="Crypto 24/7 放量异动巡检",
            preset_id="volume_surge",
            market_id="crypto",
            exchange="binance",
            quote_asset="USDT",
            min_24h_volume=10_000_000.0,
            max_spread_bps=35.0,
            exclude_stables=True,
            top_k=5,
            cooldown_minutes=60,
            auto_signal=True,
            auto_paper=auto_paper,
            enabled=True,
        ),
        MarketScannerProfile(
            tenant_id=tenant_id,
            name="全市场权益相对强弱巡检",
            preset_id="rs_leaders",
            market_id="all",
            exchange="binance",
            quote_asset="USDT",
            min_24h_volume=10_000_000.0,
            max_spread_bps=50.0,
            exclude_stables=True,
            top_k=5,
            cooldown_minutes=120,
            auto_signal=True,
            auto_paper=auto_paper,
            enabled=True,
        ),
    ]
    for p in defaults:
        db.add(p)
    db.flush()
    return [{"id": str(p.id), "name": p.name, "market_id": p.market_id, "enabled": p.enabled} for p in defaults]
