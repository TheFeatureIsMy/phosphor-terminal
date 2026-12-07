"""Unified Multi-Asset Broker Execution Service (Alpaca US, LongPort HK/US, miniQMT A-Share)."""
from __future__ import annotations

import asyncio
import logging
from typing import Any

from sqlalchemy.orm import Session

from app.models.provider_config import ProviderConfig
from app.services.account_risk_firewall import AccountRiskFirewall
from app.services.equity_market_data import infer_equity_market
from app.services.providers.base import ProviderCategory
from app.services.providers.config_service import ProviderConfigService
from app.services.providers.registry import registry

logger = logging.getLogger(__name__)

BROKER_MARKETS: dict[str, tuple[str, ...]] = {
    "alpaca": ("us_stock",),
    "longport": ("hk_stock", "us_stock"),
    "futu": ("hk_stock", "us_stock", "a_share"),
    "qmt_bridge": ("a_share",),
}


class BrokerNotConfiguredError(RuntimeError):
    pass


class BrokerRiskBlockedError(RuntimeError):
    pass


class BrokerExecutionService:
    """Routes equity order & account queries to configured tenant stock brokers."""

    def __init__(self, config_service: ProviderConfigService | None = None) -> None:
        self._cfg = config_service or ProviderConfigService()

    def list_broker_configs(self, db: Session, tenant_id: int | None = None) -> list[ProviderConfig]:
        rows = self._cfg.list(db, category="cex", enabled_only=True, tenant_id=tenant_id)
        return [r for r in rows if r.provider_name in BROKER_MARKETS]

    @staticmethod
    def _eligible(row: ProviderConfig) -> bool:
        if row.provider_name in ("qmt_bridge", "futu"):
            return True
        return row.credential_status == "configured"

    def resolve_broker(
        self,
        db: Session,
        symbol: str,
        *,
        tenant_id: int | None = None,
        provider_name: str | None = None,
    ) -> ProviderConfig:
        rows = [r for r in self.list_broker_configs(db, tenant_id=tenant_id) if self._eligible(r)]
        if provider_name:
            for r in rows:
                if r.provider_name == provider_name:
                    return r
            raise BrokerNotConfiguredError(f"Broker '{provider_name}' is not configured or disabled")

        mkt = infer_equity_market(symbol) or "us_stock"
        matching = [r for r in rows if mkt in BROKER_MARKETS.get(r.provider_name, ())]
        if not matching:
            raise BrokerNotConfiguredError(
                f"No active equity broker configured for market '{mkt}' (symbol: {symbol})"
            )
        matching.sort(
            key=lambda r: (1 if r.is_active else 0, int(r.priority or 0)),
            reverse=True,
        )
        return matching[0]

    def _decrypt_creds(self, row: ProviderConfig) -> dict[str, Any]:
        try:
            return self._cfg.decrypt_credentials(row) or {}
        except Exception:
            return {}

    async def get_status(self, db: Session, tenant_id: int | None = None) -> dict[str, Any]:
        rows = self.list_broker_configs(db, tenant_id=tenant_id)
        usable = [r for r in rows if self._eligible(r)]
        routes: dict[str, dict[str, Any] | None] = {}
        for mkt in ("a_share", "hk_stock", "us_stock"):
            cands = sorted(
                [r for r in usable if mkt in BROKER_MARKETS.get(r.provider_name, ())],
                key=lambda r: (1 if r.is_active else 0, int(r.priority or 0)),
                reverse=True,
            )
            routes[mkt] = (
                {
                    "provider_name": cands[0].provider_name,
                    "priority": int(cands[0].priority or 0),
                    "is_active": bool(cands[0].is_active),
                    "mode": (cands[0].config or {}).get("mode", "paper"),
                }
                if cands
                else None
            )

        return {
            "brokers": [
                {
                    "id": r.id,
                    "provider_name": r.provider_name,
                    "markets": list(BROKER_MARKETS.get(r.provider_name, ())),
                    "configured": self._eligible(r),
                    "is_active": bool(r.is_active),
                    "priority": int(r.priority or 0),
                    "status": r.status or "unknown",
                    "mode": (r.config or {}).get("mode") or (r.config or {}).get("region") or "bridge",
                }
                for r in rows
            ],
            "market_routes": routes,
        }

    async def get_overview(self, db: Session, tenant_id: int | None = None) -> dict[str, Any]:
        rows = [r for r in self.list_broker_configs(db, tenant_id=tenant_id) if self._eligible(r)]
        accounts: list[dict[str, Any]] = []
        positions: list[dict[str, Any]] = []
        orders: list[dict[str, Any]] = []
        errors: list[dict[str, str]] = []

        async def _pull(row: ProviderConfig) -> None:
            adapter = registry.get(ProviderCategory.CEX, row.provider_name)
            if adapter is None:
                return
            creds = self._decrypt_creds(row)
            cfg = row.config or {}
            try:
                acc, pos, ords = await asyncio.gather(
                    adapter.get_account(creds, cfg),
                    adapter.list_positions(creds, cfg),
                    adapter.list_orders(creds, cfg),
                )
                accounts.append(acc)
                positions.extend(pos)
                orders.extend(ords)
            except Exception as exc:
                logger.warning("Broker overview pull failed (%s): %s", row.provider_name, exc)
                errors.append({"provider": row.provider_name, "error": str(exc)[:180]})

        await asyncio.gather(*(_pull(r) for r in rows))
        return {
            "accounts": accounts,
            "positions": positions,
            "orders": orders,
            "errors": errors,
        }

    async def place_order(
        self,
        db: Session,
        *,
        tenant_id: int | None,
        symbol: str,
        side: str,
        qty: float,
        order_type: str = "market",
        limit_price: float | None = None,
        time_in_force: str = "day",
        provider_name: str | None = None,
    ) -> dict[str, Any]:
        fw = AccountRiskFirewall()
        state = await fw.check("default", tenant_id=tenant_id)
        if not state.allowed:
            raise BrokerRiskBlockedError(
                f"Risk firewall active ({state.reason_code or 'blocked'}); new broker entries refused"
            )
        row = self.resolve_broker(
            db,
            symbol,
            tenant_id=tenant_id,
            provider_name=provider_name,
        )
        adapter = registry.get(ProviderCategory.CEX, row.provider_name)
        if adapter is None or not hasattr(adapter, "place_order"):
            raise BrokerNotConfiguredError(f"Adapter '{row.provider_name}' does not support order placement")
        creds = self._decrypt_creds(row)
        return await adapter.place_order(
            creds,
            row.config or {},
            symbol=symbol,
            side=side,
            qty=qty,
            order_type=order_type,
            limit_price=limit_price,
            time_in_force=time_in_force,
        )

    async def cancel_order(
        self,
        db: Session,
        *,
        tenant_id: int | None,
        provider_name: str,
        order_id: str,
    ) -> dict[str, Any]:
        rows = self.list_broker_configs(db, tenant_id=tenant_id)
        target = next((r for r in rows if r.provider_name == provider_name and self._eligible(r)), None)
        if target is None:
            raise BrokerNotConfiguredError(f"Broker '{provider_name}' is not configured")
        adapter = registry.get(ProviderCategory.CEX, provider_name)
        if adapter is None or not hasattr(adapter, "cancel_order"):
            raise BrokerNotConfiguredError(f"Adapter '{provider_name}' does not support order cancellation")
        return await adapter.cancel_order(
            self._decrypt_creds(target),
            target.config or {},
            order_id,
        )
