"""Background loop lifecycle shared by the API and the worker process."""
from __future__ import annotations

import asyncio
import logging
import uuid

from app.config import settings
from app.services.providers.realtime.ccxt_ticker_stream import run_binance_ticker_stream
from app.workers.trade_sync_loop import TradeSyncLoop
from app.workers.worker_loop import CommandWorkerLoop

logger = logging.getLogger(__name__)

_LEADER_KEY = "alphaloop:worker:singleton_leader"
_LEADER_TTL_S = 60
_RENEW_INTERVAL_S = 20


class BackgroundLoops:
    def __init__(self) -> None:
        self._instance_id = str(uuid.uuid4())
        self._redis = None
        self._sched = None
        self._runtime_health = None
        self._session_cleanup = None
        self._audit_cleanup = None
        self._quota_warnings = None
        self._subscription_expiry = None
        self._cmd_worker = None
        self._trade_sync = None
        self._manip_watcher = None
        self._agent_scheduler = None
        self._market_scanner = None
        self._paper_mtm = None
        self._daily_order_digest = None
        self._ticker_task: asyncio.Task | None = None
        self._leader_task: asyncio.Task | None = None
        self._is_leader = False

    def _acquire_or_renew_leader(self) -> bool:
        """Acquire or renew the singleton leader lease in Redis.

        Without Redis (local single-process dev), always returns True.
        """
        if not settings.redis_url:
            return True
        try:
            if self._redis is None:
                import redis

                self._redis = redis.Redis.from_url(settings.redis_url, decode_responses=True)
            acquired = self._redis.set(
                _LEADER_KEY, self._instance_id, nx=True, ex=_LEADER_TTL_S,
            )
            if acquired:
                return True
            current = self._redis.get(_LEADER_KEY)
            if current == self._instance_id:
                self._redis.expire(_LEADER_KEY, _LEADER_TTL_S)
                return True
            return False
        except Exception as exc:
            logger.warning("Redis leader election failed (%s); skipping singleton loops", exc)
            return False

    def _release_leader(self) -> None:
        if self._redis is None or not self._is_leader:
            return
        try:
            if self._redis.get(_LEADER_KEY) == self._instance_id:
                self._redis.delete(_LEADER_KEY)
        except Exception:
            pass

    async def _start_singleton_loops(self) -> None:
        from app.services.audit_cleanup import AuditCleanupScheduler
        from app.services.providers.scheduler import ProviderHealthScheduler
        from app.services.quota_warnings import QuotaWarningScheduler
        from app.services.session_cleanup import SessionCleanupScheduler
        from app.services.subscriptions import SubscriptionExpiryScheduler
        from app.services.tenant_runtime_health import TenantRuntimeHealthScheduler
        from app.services.workstation_schedulers import (
            DailyOrderDigestScheduler,
            ManipulationWatcherScheduler,
            MarketScannerScheduler,
            PaperSignalMarkToMarketScheduler,
            ScheduledAgentRunner,
        )

        self._sched = ProviderHealthScheduler()
        await self._sched.start()
        self._runtime_health = TenantRuntimeHealthScheduler()
        await self._runtime_health.start()
        self._session_cleanup = SessionCleanupScheduler()
        await self._session_cleanup.start()
        self._audit_cleanup = AuditCleanupScheduler()
        await self._audit_cleanup.start()
        self._quota_warnings = QuotaWarningScheduler()
        await self._quota_warnings.start()
        self._subscription_expiry = SubscriptionExpiryScheduler()
        await self._subscription_expiry.start()
        self._manip_watcher = ManipulationWatcherScheduler()
        await self._manip_watcher.start()
        self._agent_scheduler = ScheduledAgentRunner()
        await self._agent_scheduler.start()
        self._market_scanner = MarketScannerScheduler()
        await self._market_scanner.start()
        self._paper_mtm = PaperSignalMarkToMarketScheduler()
        await self._paper_mtm.start()
        self._daily_order_digest = DailyOrderDigestScheduler()
        await self._daily_order_digest.start()
        self._trade_sync = TradeSyncLoop()
        await self._trade_sync.start()
        self._ticker_task = asyncio.create_task(run_binance_ticker_stream())
        logger.info("Singleton background loops started on leader %s", self._instance_id)

    async def _stop_singleton_loops(self) -> None:
        if self._trade_sync is not None:
            await self._trade_sync.stop()
            self._trade_sync = None
        if self._ticker_task is not None:
            self._ticker_task.cancel()
            try:
                await self._ticker_task
            except asyncio.CancelledError:
                pass
            self._ticker_task = None
        for attr in (
            "_sched", "_runtime_health", "_session_cleanup",
            "_audit_cleanup", "_quota_warnings", "_subscription_expiry",
            "_manip_watcher", "_agent_scheduler", "_market_scanner", "_paper_mtm", "_daily_order_digest",
        ):
            scheduler = getattr(self, attr)
            if scheduler is not None:
                await scheduler.stop()
                setattr(self, attr, None)

    async def _leader_loop(self) -> None:
        while True:
            await asyncio.sleep(_RENEW_INTERVAL_S)
            should_lead = self._acquire_or_renew_leader()
            if should_lead and not self._is_leader:
                self._is_leader = True
                await self._start_singleton_loops()
            elif not should_lead and self._is_leader:
                self._is_leader = False
                logger.warning("Lost singleton leadership (%s); stopping singleton loops", self._instance_id)
                await self._stop_singleton_loops()

    async def start(self) -> None:
        # CommandWorkerLoop uses FOR UPDATE SKIP LOCKED and scales across all replicas.
        self._cmd_worker = CommandWorkerLoop()
        await self._cmd_worker.start()

        self._is_leader = self._acquire_or_renew_leader()
        if self._is_leader:
            await self._start_singleton_loops()
        else:
            logger.info("Standby worker %s waiting for singleton leadership", self._instance_id)
        if settings.redis_url:
            self._leader_task = asyncio.create_task(self._leader_loop())

    async def stop(self) -> None:
        if self._leader_task is not None:
            self._leader_task.cancel()
            try:
                await self._leader_task
            except asyncio.CancelledError:
                pass
            self._leader_task = None
        if self._cmd_worker is not None:
            await self._cmd_worker.stop()
        await self._stop_singleton_loops()
        self._release_leader()
