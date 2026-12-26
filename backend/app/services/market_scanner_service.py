"""Multi-stage whole-market opportunity funnel service (L0 filters -> L1 scoring -> L2 cooldown & promotion)."""
from __future__ import annotations

import logging
import math
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy.orm import Session

from app.models.scanner import MarketScannerHit, MarketScannerProfile
from app.services.market_snapshot_service import (
    L0FilterConfig,
    MarketSnapshotService,
    apply_l0_filters,
)
from app.services.paper_signal_service import PaperSignalService
from app.services.sector_catalog import (
    compute_breadth_and_heatmap,
    filter_items_by_sector,
    resolve_symbol_sector,
)
from app.services.signal_service import SignalService

logger = logging.getLogger(__name__)


SCANNER_PRESETS: list[dict[str, Any]] = [
    {
        "id": "volume_surge",
        "name": "放量突破雷达",
        "eyebrow": "VOLUME SURGE",
        "description": "捕捉全市场量比骤升、盘口紧窄且价格正动能突破的高流动性标的。",
        "default_min_volume": 10_000_000,
        "default_top_k": 12,
        "default_direction": "long",
    },
    {
        "id": "funding_squeeze",
        "name": "极端费率挤压",
        "eyebrow": "FUNDING SQUEEZE",
        "description": "定位永续资金费率严重偏斜且伴随成交放大的逼空/多杀多窗口。",
        "default_min_volume": 15_000_000,
        "default_top_k": 10,
        "default_direction": "long",
    },
    {
        "id": "rs_leaders",
        "name": "相对强弱领涨",
        "eyebrow": "RS CROSS-SECTION",
        "description": "横截面对比 BTC 基准超额涨幅与换手强度，筛选板块领头羊。",
        "default_min_volume": 20_000_000,
        "default_top_k": 12,
        "default_direction": "long",
    },
    {
        "id": "oversold_reversal",
        "name": "超卖插针反抽",
        "eyebrow": "OVERSOLD BOUNCE",
        "description": "寻找短线急跌且振幅与流动性充足的高赔率均值回归反抽标的。",
        "default_min_volume": 10_000_000,
        "default_top_k": 10,
        "default_direction": "long",
    },
    {
        "id": "composite",
        "name": "全市场综合机会",
        "eyebrow": "MULTI-FACTOR ALPHA",
        "description": "加权融合量比、超额动量、流动性深度与资金费率偏度的综合榜。",
        "default_min_volume": 10_000_000,
        "default_top_k": 15,
        "default_direction": "long",
    },
]

_PRESET_MAP = {p["id"]: p for p in SCANNER_PRESETS}


def _safe(val: Any, default: float = 0.0) -> float:
    try:
        f = float(val)
        return f if math.isfinite(f) else default
    except (TypeError, ValueError):
        return default


def _btc_change(items: list[dict[str, Any]]) -> float:
    for item in items:
        if str(item.get("symbol", "")).startswith("BTC/"):
            return _safe(item.get("change_24h_pct"), 0.0)
    return 0.0


def score_universe(
    l0_items: list[dict[str, Any]],
    preset_id: str = "volume_surge",
) -> list[dict[str, Any]]:
    """Score all L0-eligible instruments cross-sectionally and sort descending."""
    if preset_id not in _PRESET_MAP:
        preset_id = "composite"

    btc_chg = _btc_change(l0_items)
    max_log_vol = max(
        (math.log10(max(_safe(i.get("quote_volume_24h"), 1.0), 1.0)) for i in l0_items),
        default=8.0,
    )
    min_log_vol = min(
        (math.log10(max(_safe(i.get("quote_volume_24h"), 1.0), 1.0)) for i in l0_items),
        default=6.0,
    )
    vol_span = max(max_log_vol - min_log_vol, 0.5)

    scored: list[dict[str, Any]] = []
    for item in l0_items:
        chg = _safe(item.get("change_24h_pct"))
        rng = _safe(item.get("range_24h_pct"), abs(chg))
        vol_ratio = _safe(item.get("volume_ratio"), 1.0)
        qvol = _safe(item.get("quote_volume_24h"), 0.0)
        spread = _safe(item.get("spread_bps"), 2.0)
        fr = item.get("funding_rate")
        fr_val = _safe(fr, 0.0) if fr is not None else 0.0

        alpha_btc = chg - btc_chg
        liq_norm = (math.log10(max(qvol, 1.0)) - min_log_vol) / vol_span
        tightness = max(0.0, 1.0 - min(spread, 30.0) / 30.0)

        direction = "long"
        tags: list[str] = []

        if preset_id == "volume_surge":
            vol_impulse = min(1.0, max(0.0, (vol_ratio - 1.0) / 3.0))
            momo = min(1.0, max(0.0, chg / 12.0))
            score = (0.50 * vol_impulse + 0.30 * momo + 0.20 * tightness) * 100.0
            if chg < -3.0 and vol_ratio >= 2.2:
                direction = "short"
                tags.append("放量下破")
            else:
                tags.append(f"VOL {vol_ratio:.1f}x")
        elif preset_id == "funding_squeeze":
            fr_abs = min(1.0, abs(fr_val) / 0.0008)
            vol_impulse = min(1.0, max(0.0, (vol_ratio - 1.0) / 3.0))
            score = (0.60 * fr_abs + 0.25 * vol_impulse + 0.15 * liq_norm) * 100.0
            if fr_val < -0.00015:
                direction = "long"
                tags.append("负费率逼空")
            elif fr_val > 0.0003:
                direction = "short"
                tags.append("高正费率过热")
            else:
                tags.append("费率中性")
        elif preset_id == "rs_leaders":
            alpha_score = min(1.0, max(0.0, (alpha_btc + 2.0) / 14.0))
            vol_impulse = min(1.0, max(0.0, (vol_ratio - 1.0) / 3.0))
            score = (0.55 * alpha_score + 0.25 * liq_norm + 0.20 * vol_impulse) * 100.0
            direction = "long" if alpha_btc >= 0 else "short"
            tags.append(f"RS {alpha_btc:+.1f}%")
        elif preset_id == "oversold_reversal":
            drop_depth = min(1.0, max(0.0, (-chg) / 12.0))
            range_elastic = min(1.0, rng / 15.0)
            score = (0.55 * drop_depth + 0.25 * range_elastic + 0.20 * liq_norm) * 100.0
            direction = "long"
            tags.append("超卖弹性" if chg < -2.0 else "震荡区间")
        else:  # composite
            vol_impulse = min(1.0, max(0.0, (vol_ratio - 1.0) / 3.0))
            alpha_score = min(1.0, max(0.0, abs(alpha_btc) / 12.0))
            fr_asym = min(1.0, abs(fr_val) / 0.0008)
            score = (0.35 * vol_impulse + 0.25 * alpha_score + 0.20 * liq_norm + 0.20 * fr_asym) * 100.0
            direction = "long" if chg >= -2.5 else "short"
            tags.append("多因子共振")

        if vol_ratio >= 2.2:
            tags.append(f"量比 {vol_ratio:.1f}x")
        if fr is not None and abs(fr_val) >= 0.0003:
            tags.append(f"FR {fr_val * 100:+.3f}%")
        if qvol >= 300_000_000:
            tags.append("头部流动性")

        sid = item.get("sector_id")
        sname = item.get("sector_name")
        if not sid or not sname:
            sid, sname = resolve_symbol_sector(str(item.get("symbol") or ""), str(item.get("market_id") or ""))

        scored.append({
            **item,
            "sector_id": sid,
            "sector_name": sname,
            "preset_id": preset_id,
            "score": round(min(99.5, max(1.0, score)), 1),
            "direction": direction,
            "tags": tags[:4],
            "metrics": {
                "alpha_vs_btc": round(alpha_btc, 3),
                "liquidity_norm": round(liq_norm, 3),
                "range_24h_pct": round(rng, 2),
                "tightness": round(tightness, 3),
            },
        })

    scored.sort(key=lambda r: (r["score"], _safe(r.get("quote_volume_24h"))), reverse=True)
    return scored


class MarketScannerService:
    """Executes whole-market L0->L1->L2 scans, cooldown persistence, and Signal/Paper dispatch."""

    def __init__(self, snapshot_service: MarketSnapshotService | None = None) -> None:
        self._snap = snapshot_service or MarketSnapshotService()

    @staticmethod
    def list_presets() -> list[dict[str, Any]]:
        return list(SCANNER_PRESETS)

    def run_scan(
        self,
        db: Session,
        *,
        tenant_id: int | None = None,
        profile_id: uuid.UUID | None = None,
        preset_id: str = "volume_surge",
        market_id: str = "crypto",
        sector_id: str = "all",
        exchange: str = "binance",
        quote_asset: str = "USDT",
        min_24h_volume: float = 10_000_000.0,
        max_spread_bps: float = 35.0,
        exclude_stables: bool = True,
        top_k: int = 12,
        cooldown_minutes: int = 30,
        auto_signal: bool = False,
        auto_paper: bool = False,
        force_refresh: bool = False,
        allow_offline_benchmark: bool = False,
        override_items: list[dict[str, Any]] | None = None,
    ) -> dict[str, Any]:
        if override_items is not None:
            raw_items = override_items
            source_mode = "override_input"
            updated_at = datetime.now(timezone.utc).isoformat()
        else:
            snap = self._snap.get_or_refresh_snapshot(
                db=db,
                market_id=market_id,
                exchange=exchange,
                quote_asset=quote_asset,
                force_refresh=force_refresh,
                allow_offline_benchmark=allow_offline_benchmark,
            )
            raw_items = snap["items"]
            source_mode = snap["source_mode"]
            updated_at = snap["updated_at"]

        l0_cfg = L0FilterConfig(
            market_id=market_id,
            exchange=exchange,
            quote_asset=quote_asset,
            min_24h_volume=min_24h_volume,
            max_spread_bps=max_spread_bps,
            exclude_stables=exclude_stables,
        )
        eligible_market = apply_l0_filters(raw_items, l0_cfg)
        _, sector_heatmap = compute_breadth_and_heatmap(eligible_market)
        eligible = filter_items_by_sector(eligible_market, sector_id)
        breadth, _ = compute_breadth_and_heatmap(eligible)
        k_limit = max(1, min(top_k, 100))
        all_ranked = score_universe(eligible, preset_id=preset_id)
        if market_id.lower() == "all":
            # Ensure cross-market scans keep balanced top picks per asset class
            by_mkt: dict[str, list[dict[str, Any]]] = {}
            for row in all_ranked:
                by_mkt.setdefault(str(row.get("market_id") or "crypto"), []).append(row)
            if len(by_mkt) > 1:
                balanced: list[dict[str, Any]] = []
                seen_syms: set[str] = set()
                idx_cursor = 0
                while len(balanced) < k_limit:
                    progressed = False
                    for mkt_rows in by_mkt.values():
                        if idx_cursor < len(mkt_rows) and len(balanced) < k_limit:
                            cand = mkt_rows[idx_cursor]
                            if cand["symbol"] not in seen_syms:
                                seen_syms.add(cand["symbol"])
                                balanced.append(cand)
                            progressed = True
                    if not progressed:
                        break
                    idx_cursor += 1
                ranked = balanced
            else:
                ranked = all_ranked[:k_limit]
        else:
            ranked = all_ranked[:k_limit]

        cutoff = datetime.now(timezone.utc) - timedelta(minutes=max(0, cooldown_minutes))
        emitted_rows: list[MarketScannerHit] = []
        promoted_for_push: list[tuple[Any, Any, float | None]] = []
        cooldown_skipped = 0

        for cand in ranked:
            sym = cand["symbol"]
            if cooldown_minutes > 0:
                recent = (
                    db.query(MarketScannerHit)
                    .filter(
                        MarketScannerHit.tenant_id == tenant_id,
                        MarketScannerHit.symbol == sym,
                        MarketScannerHit.preset_id == preset_id,
                        MarketScannerHit.detected_at >= cutoff,
                    )
                    .first()
                )
                if recent is not None:
                    cooldown_skipped += 1
                    continue

            hit = MarketScannerHit(
                tenant_id=tenant_id,
                profile_id=profile_id,
                preset_id=preset_id,
                market_id=str(cand.get("market_id") or market_id),
                exchange=str(cand.get("exchange") or exchange),
                symbol=sym,
                direction=cand["direction"],
                score=float(cand["score"]),
                price=float(cand["price"]),
                change_24h_pct=float(cand["change_24h_pct"]),
                quote_volume_24h=float(cand["quote_volume_24h"]),
                spread_bps=float(cand["spread_bps"]),
                funding_rate=cand.get("funding_rate"),
                volume_ratio=float(cand.get("volume_ratio", 1.0)),
                tags=cand["tags"],
                metrics=cand["metrics"],
            )
            db.add(hit)
            db.flush()

            if auto_signal or auto_paper:
                _, pushed_tuple = self._promote_hit_internal(
                    db,
                    hit,
                    tenant_id=tenant_id,
                    open_paper=auto_paper,
                    push_immediately=False,
                )
                if pushed_tuple is not None:
                    promoted_for_push.append(pushed_tuple)

            emitted_rows.append(hit)

        if promoted_for_push:
            try:
                from app.services.order_ticket_notifier import trigger_scanner_batch_order_push_sync

                trigger_scanner_batch_order_push_sync(
                    db,
                    promoted_for_push,
                    tenant_id=tenant_id,
                )
            except Exception:
                pass

        if profile_id is not None:
            prof = db.get(MarketScannerProfile, profile_id)
            if prof is not None:
                prof.last_run_at = datetime.now(timezone.utc)
                prof.last_hit_count = len(emitted_rows)

        db.flush()

        # Return ranked display list combining newly emitted + active candidate preview
        serialized_candidates = [self._serialize_candidate(c) for c in ranked]
        return {
            "preset_id": preset_id,
            "market_id": market_id,
            "sector_id": sector_id or "all",
            "exchange": exchange,
            "source_mode": source_mode,
            "updated_at": updated_at,
            "funnel": {
                "total_scanned": len(raw_items),
                "l0_passed": len(eligible),
                "l1_shortlisted": len(ranked),
                "hits_emitted": len(emitted_rows),
                "cooldown_skipped": cooldown_skipped,
            },
            "breadth": breadth,
            "sector_heatmap": sector_heatmap,
            "hits": [self.serialize_hit(h) for h in emitted_rows],
            "candidates": serialized_candidates,
        }

    def promote_hit(
        self,
        db: Session,
        hit_id: uuid.UUID,
        *,
        tenant_id: int | None = None,
        open_paper: bool = False,
    ) -> dict[str, Any]:
        hit = db.get(MarketScannerHit, hit_id)
        if hit is None or (tenant_id is not None and hit.tenant_id not in (None, tenant_id)):
            raise ValueError("Scanner hit not found")
        res, _ = self._promote_hit_internal(
            db, hit, tenant_id=tenant_id, open_paper=open_paper, push_immediately=True
        )
        db.flush()
        return res

    def _promote_hit_internal(
        self,
        db: Session,
        hit: MarketScannerHit,
        *,
        tenant_id: int | None,
        open_paper: bool,
        push_immediately: bool = True,
    ) -> tuple[dict[str, Any], tuple[Any, Any, float | None] | None]:
        preset_label = _PRESET_MAP.get(hit.preset_id, {}).get("name", hit.preset_id)
        sig_svc = SignalService(db)
        sig = sig_svc.create_signal({
            "tenant_id": tenant_id,
            "source_type": "market_scanner",
            "source_id": hit.id,
            "source_name": f"全市场雷达·{preset_label}",
            "symbol": hit.symbol,
            "market": hit.market_id,
            "direction": hit.direction if hit.direction in ("long", "short") else "neutral",
            "confidence": round(min(0.99, max(0.05, hit.score / 100.0)), 3),
            "score": round(hit.score, 2),
            "risk_level": "high" if hit.spread_bps > 20 else "medium",
            "timeframe": "15m",
            "reasoning": (
                f"[{preset_label}] {hit.symbol} 评分 {hit.score:.1f} · 24h涨跌 {hit.change_24h_pct:+.2f}% · "
                f"24h成交额 ${hit.quote_volume_24h / 1e6:.1f}M · 量比 {hit.volume_ratio:.1f}x"
            ),
            "structured_output": {
                "preset_id": hit.preset_id,
                "price": hit.price,
                "quote_volume_24h": hit.quote_volume_24h,
                "spread_bps": hit.spread_bps,
                "funding_rate": hit.funding_rate,
                "tags": hit.tags,
            },
        })
        hit.signal_id = str(sig.id)

        paper_id: str | None = None
        if open_paper and hit.direction in ("long", "short") and hit.price > 0:
            sig.status = "active"
            paper_svc = PaperSignalService(db)
            pos = paper_svc.open_from_signal(
                sig,
                tenant_id=tenant_id,
                entry_price=hit.price,
                size_usdt=1000.0,
            )
            paper_id = str(pos.id)

        payload = sig_svc._repo.get_payload(sig.id)
        entry_px = hit.price if hit.price and hit.price > 0 else None
        if push_immediately:
            try:
                from app.services.order_ticket_notifier import trigger_signal_order_push_sync

                trigger_signal_order_push_sync(
                    db,
                    sig,
                    payload,
                    tenant_id=tenant_id,
                    entry_price=entry_px,
                )
            except Exception:
                pass

        return (
            {
                "hit_id": str(hit.id),
                "signal_id": str(sig.id),
                "paper_position_id": paper_id,
                "symbol": hit.symbol,
            },
            (sig, payload, entry_px),
        )

    @staticmethod
    def _serialize_candidate(c: dict[str, Any]) -> dict[str, Any]:
        sid = c.get("sector_id")
        sname = c.get("sector_name")
        if not sid or not sname:
            sid, sname = resolve_symbol_sector(str(c["symbol"]), str(c.get("market_id", "crypto")))
        return {
            "symbol": c["symbol"],
            "market_id": c.get("market_id", "crypto"),
            "exchange": c.get("exchange", "binance"),
            "sector_id": sid,
            "sector_name": sname,
            "preset_id": c.get("preset_id", "composite"),
            "direction": c.get("direction", "long"),
            "score": c.get("score", 0.0),
            "price": c.get("price", 0.0),
            "change_24h_pct": c.get("change_24h_pct", 0.0),
            "quote_volume_24h": c.get("quote_volume_24h", 0.0),
            "spread_bps": c.get("spread_bps", 0.0),
            "funding_rate": c.get("funding_rate"),
            "volume_ratio": c.get("volume_ratio", 1.0),
            "tags": c.get("tags", []),
            "metrics": c.get("metrics", {}),
        }

    @staticmethod
    def serialize_hit(h: MarketScannerHit) -> dict[str, Any]:
        sid, sname = resolve_symbol_sector(str(h.symbol), str(h.market_id))
        return {
            "id": str(h.id),
            "profile_id": str(h.profile_id) if h.profile_id else None,
            "preset_id": h.preset_id,
            "market_id": h.market_id,
            "exchange": h.exchange,
            "sector_id": sid,
            "sector_name": sname,
            "symbol": h.symbol,
            "direction": h.direction,
            "score": h.score,
            "price": h.price,
            "change_24h_pct": h.change_24h_pct,
            "quote_volume_24h": h.quote_volume_24h,
            "spread_bps": h.spread_bps,
            "funding_rate": h.funding_rate,
            "volume_ratio": h.volume_ratio,
            "tags": h.tags or [],
            "metrics": h.metrics or {},
            "signal_id": h.signal_id,
            "detected_at": h.detected_at.isoformat() if h.detected_at else None,
        }
