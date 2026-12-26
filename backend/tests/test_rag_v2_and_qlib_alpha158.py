"""Tests for RAG v2 (BM25 + notes + delete + reflection sync) and Qlib Alpha158 + LightGBM engine."""
from __future__ import annotations

import numpy as np
import pandas as pd
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.models.ai import KnowledgeChunk, KnowledgeDocument
from app.models.research_v2 import ResearchReport
from app.routers import factor_research as factor_router_mod
from app.routers import rag as rag_router_mod
from app.security.deps import get_current_tenant_id
from app.services import factor_research as fr
from app.services.factor_qlib import (
    ALPHA158_FEATURE_DESC,
    QlibAdapter,
    QlibAlpha158Engine,
    compute_alpha158_features,
)
from app.services.rag_retrieval import (
    chunk_document_text,
    extract_document_text,
    rank_chunks_bm25,
)


def _make_synthetic_ohlcv(n_days: int = 120, seed: int = 0, drift: float = 0.001) -> pd.DataFrame:
    rng = np.random.RandomState(seed)
    dates = pd.date_range("2025-01-01", periods=n_days, freq="D")
    rets = rng.normal(drift, 0.02, size=n_days)
    close = 100.0 * np.exp(np.cumsum(rets))
    open_p = close * (1.0 + rng.normal(0.0, 0.004, size=n_days))
    high = np.maximum(open_p, close) * (1.0 + rng.uniform(0.002, 0.015, size=n_days))
    low = np.minimum(open_p, close) * (1.0 - rng.uniform(0.002, 0.015, size=n_days))
    vol = rng.uniform(1e5, 5e6, size=n_days) * (1.0 + np.abs(rets) * 10.0)
    return pd.DataFrame(
        {"open": open_p, "high": high, "low": low, "close": close, "volume": vol},
        index=dates,
    )


def _build_test_db():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    return SessionLocal


class TestRagV2Retrieval:
    def test_paragraph_chunking_preserves_heading_and_financial_prose(self):
        md = (
            "# 贵州茅台深度复盘\n\n"
            "高端白酒渠道批价在淡季保持韧性，经销商库存处于健康区间，现金流表现优异。\n\n"
            "## 估值与仓位纪律\n\n"
            "当动态 PE 回落至 20 倍下方且量价背离收敛时，可分批建仓，单笔止损不超过 6%。"
        )
        chunks = chunk_document_text(md, chunk_size=120, overlap=25)
        assert len(chunks) >= 2
        assert any("贵州茅台" in c for c in chunks)
        assert any("估值与仓位纪律" in c for c in chunks)

    def test_bm25_ranks_chinese_and_english_accurately(self):
        corpus = [
            ("doc_btc", "BTC/USDT 永续合约资金费率飙升至 0.08%，短线多头拥挤需警惕插针洗盘。"),
            ("doc_maotai", "600519.SH 茅台批价企稳，自由现金流充沛，适合左侧低波配置。"),
            ("doc_nvda", "NVDA Blackwell GPU 出货加速，AI 算力资本开支持续超预期。"),
        ]
        hits = rank_chunks_bm25("BTC 资金费率 洗盘", corpus, top_k=3)
        assert hits
        assert hits[0][0] == "doc_btc"
        assert hits[0][1] > 0.3

        hits_cn = rank_chunks_bm25("600519 茅台 现金流", corpus, top_k=3)
        assert hits_cn[0][0] == "doc_maotai"

    def test_extract_document_text_utf8(self):
        text, engine = extract_document_text("# 纪律\n严禁追高".encode("utf-8"), "playbook.md")
        assert engine == "markdown"
        assert "严禁追高" in text


class TestRagV2Api:
    def _make_client(self, tenant_id: str | None = "7"):
        SessionLocal = _build_test_db()
        app = FastAPI()
        app.include_router(rag_router_mod.router, prefix="/api")

        def override_db():
            db = SessionLocal()
            try:
                yield db
            finally:
                db.close()

        app.dependency_overrides[get_db] = override_db
        app.dependency_overrides[get_current_tenant_id] = lambda: tenant_id
        return TestClient(app), SessionLocal

    def test_notes_search_sync_and_delete_lifecycle(self):
        client, SessionLocal = self._make_client("7")

        # 1. Create private note directly
        r_note = client.post(
            "/api/rag/notes",
            json={
                "title": "极端插针风控铁律",
                "category": "playbook",
                "content": "当资金费率超过 0.05% 且 4H RSI 高于 80 时，严禁开新多单并收紧止损至 3%。",
            },
        )
        assert r_note.status_code == 200
        note_body = r_note.json()
        assert note_body["persisted"] is True
        assert note_body["chunks_created"] >= 1
        note_id = note_body["doc_id"]

        # 2. Knowledge list includes preview + engine
        r_list = client.get("/api/rag/knowledge")
        assert r_list.status_code == 200
        list_data = r_list.json()
        assert list_data["engine"] == "rag_v2_bm25_cjk"
        assert len(list_data["documents"]) == 1
        assert "资金费率" in list_data["documents"][0]["preview"]

        # 3. BM25 search finds note
        r_search = client.post("/api/rag/search", json={"query": "资金费率 止损 铁律", "top_k": 5})
        assert r_search.status_code == 200
        s_data = r_search.json()
        assert s_data["retrieval_engine"] == "bm25_cjk_hybrid"
        assert s_data["total"] >= 1
        assert s_data["results"][0]["doc_id"] == note_id

        # 4. Seed a ResearchReport and sync reflections into RAG
        db = SessionLocal()
        db.add(
            ResearchReport(
                symbol="ETH/USDT",
                timeframe="1d",
                rating="HOLD",
                direction="neutral",
                confidence=0.68,
                risk_level="medium",
                agent_opinions={},
                evidence=[],
                facts=[],
                summary="ETH 汇率偏弱，等待 L2 生态回暖确认突破。",
                risk_warning="警惕大盘回调带动高贝塔山寨去杠杆。",
            )
        )
        db.commit()
        db.close()

        r_sync = client.post("/api/rag/sync-reflections", json={"limit": 10})
        assert r_sync.status_code == 200
        sync_data = r_sync.json()
        assert sync_data["synced"] == 1
        assert sync_data["doc_id"] is not None

        r_search2 = client.post("/api/rag/search", json={"query": "ETH 汇率 L2 去杠杆", "top_k": 5})
        assert r_search2.json()["total"] >= 1

        # 5. Delete note cascades chunks
        r_del = client.delete(f"/api/rag/knowledge/{note_id}")
        assert r_del.status_code == 200
        assert r_del.json()["deleted"] is True
        assert r_del.json()["chunks_deleted"] >= 1

        r_del_again = client.delete(f"/api/rag/knowledge/{note_id}")
        assert r_del_again.status_code == 404


class TestQlibAlpha158Engine:
    def test_all_10_alpha158_factors_registered_and_computable(self):
        alpha158_names = [
            "alpha158_kmid",
            "alpha158_klen",
            "alpha158_ksft",
            "alpha158_roc20",
            "alpha158_rsv20",
            "alpha158_ma_ratio20",
            "alpha158_std20",
            "alpha158_corr_pv20",
            "alpha158_vstd20",
            "alpha158_imxd20",
        ]
        for name in alpha158_names:
            assert name in fr.FACTOR_REGISTRY
            assert name in fr._FACTOR_INPUTS

        df = _make_synthetic_ohlcv(100, seed=42)
        feats = compute_alpha158_features(df)
        assert list(feats.columns) == list(ALPHA158_FEATURE_DESC.keys())
        # After 20-bar warmup, features should be non-null
        tail = feats.iloc[25:]
        assert tail["alpha158_rsv20"].notna().all()
        assert tail["alpha158_corr_pv20"].notna().all()
        assert tail["alpha158_imxd20"].notna().all()

    @pytest.mark.asyncio
    async def test_qlib_alpha158_lightgbm_cross_sectional_rank_oos(self):
        symbols = ["BTC/USDT", "ETH/USDT", "SOL/USDT", "BNB/USDT", "XRP/USDT", "AVAX/USDT"]
        ohlcv = {
            sym: _make_synthetic_ohlcv(110, seed=10 + i, drift=(i - 2) * 0.0008)
            for i, sym in enumerate(symbols)
        }
        engine = QlibAlpha158Engine()
        res = await engine.run_cross_sectional_rank(
            universe=symbols,
            market="crypto",
            period="6M",
            forward_days=5,
            train_ratio=0.7,
            ohlcv_override=ohlcv,
        )
        assert res["status"] == "ok"
        assert res["engine"] in ("qlib_alpha158_lightgbm", "qlib_alpha158_ridge")
        assert res["universe_size"] == 6
        assert res["train_days"] > 20
        assert res["test_days"] >= 6
        assert len(res["rankings"]) == 6
        assert len(res["feature_importances"]) == 8
        # Rankings are sorted descending by predicted_return_pct
        preds = [r["predicted_return_pct"] for r in res["rankings"]]
        assert preds == sorted(preds, reverse=True)
        # Metrics contain all required OOS fields
        for key in ("ic_mean", "ic_ir", "rank_ic_mean", "long_short_return", "long_short_sharpe"):
            assert key in res["metrics"]

    def test_qlib_status_and_factor_list_endpoints(self):
        app = FastAPI()
        app.include_router(factor_router_mod.router)
        client = TestClient(app)

        r_status = client.get("/api/factors/qlib/status")
        assert r_status.status_code == 200
        st = r_status.json()
        assert st["ready"] is True
        assert st["alpha158_feature_count"] == 13
        assert "a_share" in st["supported_markets"]

        r_list = client.get("/api/factors/list")
        assert r_list.status_code == 200
        names = {f["name"] for f in r_list.json()["factors"]}
        assert "alpha158_rsv20" in names
        assert "alpha158_corr_pv20" in names
        assert r_list.json()["total"] >= 27
