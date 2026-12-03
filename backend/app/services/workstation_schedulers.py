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

    def run_once(self) -> int:
        from app.routers.manipulation import _sync_case_from_scan
        from app.services.manipulation.radar_service import build_live_radar_service

        scanned = 0
        with self._session_factory() as db:
            svc = build_live_radar_service(db, tenant_id=None)
            for sym in self._symbols:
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
