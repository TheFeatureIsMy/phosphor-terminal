"""ManipulationRadarService — orchestrates feature computation and persistence."""
from __future__ import annotations

from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.domain.manipulation import ManipulationScore
from app.services.manipulation.data_adapter import MarketDataAdapter
from app.services.manipulation.cross_market_adapter import CrossMarketAdapter
from app.services.manipulation.onchain_adapter import OnchainAdapter
from app.services.manipulation.orderbook_adapter import OrderbookAdapter
from app.services.manipulation.social_adapter import SocialAdapter
from app.services.manipulation.features import compute_all_features
from app.services.manipulation.scoring import ManipulationResult, compute_manipulation_scores
from app.services.manipulation.cross_market_features import compute_cross_market_features
from app.services.manipulation.onchain_features import compute_onchain_features
from app.services.manipulation.orderbook_features import compute_orderbook_features
from app.services.manipulation.social_features import compute_social_features

# INTERNAL: test fixture / dev only — production paths must inject real adapters
from app.services.manipulation.data_adapter import MockMarketDataAdapter  # noqa: F401
from app.services.manipulation.cross_market_adapter import MockCrossMarketAdapter  # noqa: F401
from app.services.manipulation.orderbook_adapter import MockOrderbookAdapter  # noqa: F401
from app.services.manipulation.social_adapter import MockSocialAdapter  # noqa: F401


class ProviderNotConfiguredError(Exception):
    """Raised when an adapter required for manipulation scanning is not configured."""
    pass


def _collect_provider_feeds(db: Session, tenant_id: int | None, categories: tuple[str, ...]) -> list[tuple[Any, dict, dict]]:
    """Resolve enabled provider adapters + decrypted tenant credentials safely."""
    try:
        from app.services.providers.config_service import ProviderConfigService
        from app.services.providers.registry import registry

        cfg_svc = ProviderConfigService()
        feeds: list[tuple[Any, dict, dict]] = []
        for cat in categories:
            rows = cfg_svc.list(db, category=cat, enabled_only=True, tenant_id=tenant_id)
            for row in rows:
                try:
                    adapter = registry.get(cat, row.provider_name)
                except Exception:
                    continue
                creds = cfg_svc.decrypt_credentials(row) or {}
                feeds.append((adapter, creds, row.config or {}))
        return feeds
    except Exception:
        return []


def build_live_radar_service(db: Session, tenant_id: int | None = None) -> "ManipulationRadarService":
    """Construct a ManipulationRadarService wired with real Crypto Spot+Perp adapters."""
    import app.services.manipulation.data_adapter as da
    from app.services.manipulation.live_adapters import (
        LiveCrossMarketAdapter,
        LiveOnchainAdapter,
        LiveOrderbookAdapter,
        LiveSocialAdapter,
    )

    ohlcv_adapter = da.LiveMarketDataAdapter()
    # In hermetic tests where LiveMarketDataAdapter is monkeypatched to MockMarketDataAdapter,
    # avoid slow live HTTP calls to Binance/GoPlus/CryptoPanic.
    if type(ohlcv_adapter).__name__ != "LiveMarketDataAdapter":
        return ManipulationRadarService(db, adapter=ohlcv_adapter)

    onchain_feeds = _collect_provider_feeds(db, tenant_id, ("onchain",))
    social_feeds = _collect_provider_feeds(db, tenant_id, ("news", "social"))
    return ManipulationRadarService(
        db,
        adapter=ohlcv_adapter,
        cross_market_adapter=LiveCrossMarketAdapter(),
        orderbook_adapter=LiveOrderbookAdapter(),
        social_adapter=LiveSocialAdapter(provider_feeds=social_feeds),
        onchain_adapter=LiveOnchainAdapter(provider_feeds=onchain_feeds),
    )


def build_evidence_layers(result: ManipulationResult) -> dict[str, dict]:
    """Summarize 5-layer evidence scores (0..1) and quality for case records & cosine similarity."""
    f = result.features or {}
    dq = result.data_quality or {}
    a_score = round(
        max(result.stop_hunt_score, result.pump_dump_score, result.liquidity_trap_score) / 100.0,
        4,
    )
    b_score = round(
        max(f.get("spoof_score", 0.0), f.get("depth_imbalance_score", 0.0), f.get("liquidity_void_score", 0.0)) / 100.0,
        4,
    ) if dq.get("layer_b") else 0.0
    c_score = round(result.holder_concentration_score / 100.0, 4) if dq.get("layer_c") else 0.0
    d_score = round(
        max(f.get("kol_pump_score", 0.0), f.get("retail_fomo_score", 0.0), f.get("sentiment_extreme_score", 0.0)) / 100.0,
        4,
    ) if dq.get("layer_d") else 0.0
    e_score = round(result.funding_squeeze_score / 100.0, 4) if dq.get("layer_e") else 0.0
    return {
        "A_price": {"available": bool(dq.get("layer_a", True)), "score": a_score, "quality": 0.9, "features": {}},
        "B_orderbook": {"available": bool(dq.get("layer_b")), "score": b_score, "quality": 0.85 if dq.get("layer_b") else 0.0, "features": {}},
        "C_onchain": {"available": bool(dq.get("layer_c")), "score": c_score, "quality": 0.75 if dq.get("layer_c") else 0.0, "features": {}},
        "D_social": {"available": bool(dq.get("layer_d")), "score": d_score, "quality": 0.65 if dq.get("layer_d") else 0.0, "features": {}},
        "E_cross_market": {"available": bool(dq.get("layer_e")), "score": e_score, "quality": 0.90 if dq.get("layer_e") else 0.0, "features": {}},
    }


class ManipulationRadarService:
    def __init__(
        self,
        session: Session,
        adapter: MarketDataAdapter | None = None,
        cross_market_adapter: CrossMarketAdapter | None = None,
        orderbook_adapter: OrderbookAdapter | None = None,
        social_adapter: SocialAdapter | None = None,
        onchain_adapter: OnchainAdapter | None = None,
    ):
        self._s = session
        self._adapter = adapter
        self._cm_adapter = cross_market_adapter
        self._ob_adapter = orderbook_adapter
        self._social_adapter = social_adapter
        self._oc_adapter = onchain_adapter

    def scan_symbol(self, symbol: str, timeframe: str = "1h") -> ManipulationResult:
        if self._adapter is None:
            raise ProviderNotConfiguredError("MarketDataAdapter is not configured — cannot fetch OHLCV data")

        candles = self._adapter.get_ohlcv(symbol, timeframe, limit=100)
        ohlcv_features = compute_all_features(candles)

        # Fetch cross-market data (Layer E; request 35 points so window=30 z-scores have >= 31 rows)
        cm_features: dict[str, Any] = {}
        if self._cm_adapter is not None:
            try:
                cm_snapshots = self._cm_adapter.get_history(symbol, limit=35)
                if cm_snapshots:
                    cm_features = compute_cross_market_features([s.to_dict() for s in cm_snapshots])
            except Exception:
                cm_features = {}

        # Fetch orderbook data (Layer B)
        ob_features: dict[str, Any] = {}
        if self._ob_adapter is not None:
            try:
                ob_snapshots = self._ob_adapter.get_history(symbol, limit=60)
                if ob_snapshots:
                    ob_features = compute_orderbook_features([s.to_dict() for s in ob_snapshots])
            except Exception:
                ob_features = {}

        # Fetch on-chain data (Layer C)
        oc_features: dict[str, Any] = {}
        if self._oc_adapter is not None:
            try:
                oc_snapshots = self._oc_adapter.get_history(symbol, limit=30)
                if oc_snapshots:
                    oc_features = compute_onchain_features([s.to_dict() for s in oc_snapshots])
            except Exception:
                oc_features = {}

        # Fetch social/news data (Layer D)
        social_features: dict[str, Any] = {}
        if self._social_adapter is not None:
            try:
                social_snapshots = self._social_adapter.get_history(symbol, limit=48)
                if social_snapshots:
                    social_features = compute_social_features([s.to_dict() for s in social_snapshots])
            except Exception:
                social_features = {}

        # Merge all features
        features = {**ohlcv_features, **cm_features, **ob_features, **oc_features, **social_features}

        result = compute_manipulation_scores(
            features,
            symbol=symbol,
            timeframe=timeframe,
            cross_market_features=cm_features,
            orderbook_features=ob_features,
            onchain_features=oc_features,
            social_features=social_features,
        )

        record = ManipulationScore(
            symbol=symbol,
            timeframe=timeframe,
            scores=result.to_scores_dict(),
            risk_level=result.risk_level,
            features=result.features,
            reasoning=result.reasoning,
            data_quality=result.data_quality,
        )
        self._s.add(record)
        self._s.flush()
        result.features["_record_id"] = str(record.id)
        return result

    def get_latest_score(self, symbol: str) -> ManipulationScore | None:
        stmt = (
            select(ManipulationScore)
            .where(ManipulationScore.symbol == symbol)
            .order_by(ManipulationScore.created_at.desc())
            .limit(1)
        )
        return self._s.scalar(stmt)

    def list_scores(
        self, *, risk_level: str | None = None, limit: int = 50,
    ) -> list[ManipulationScore]:
        stmt = select(ManipulationScore)
        if risk_level:
            stmt = stmt.where(ManipulationScore.risk_level == risk_level)
        stmt = stmt.order_by(ManipulationScore.created_at.desc()).limit(limit)
        return list(self._s.scalars(stmt).all())
