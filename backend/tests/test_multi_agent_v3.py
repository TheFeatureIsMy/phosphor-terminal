"""Tests for TradingAgents v3 multi-agent orchestrator, declarative specs, App-native tools, and MCP RPC."""
from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone

import pytest

from app.models.ai import KnowledgeChunk, KnowledgeDocument
from app.services.llm_service import LLMResponse
from app.services.research.multi_agent_orchestrator import run_multi_agent_research
from app.services.research.spec_loader import load_agent_specs, select_skills_for_market
from app.services.research.tool_registry import EvidenceLedger, ResearchToolRegistry
from app.services.signal_service import SignalService


def test_declarative_agent_and_skill_specs_load_cleanly():
    agents = load_agent_specs()
    for name in ("quant", "news_macro", "radar_risk", "bull_researcher", "bear_devil_advocate", "cio_judge"):
        assert name in agents
        assert len(agents[name].instructions) > 60

    a_share_skills = [s.name for s in select_skills_for_market("a_share")]
    assert "full-analysis" in a_share_skills
    assert "thesis-review" in a_share_skills
    assert "a-share-t1" in a_share_skills

    crypto_skills = [s.name for s in select_skills_for_market("crypto")]
    assert "crypto-perp" in crypto_skills


@pytest.mark.asyncio
async def test_rag_chinese_search_and_app_tools_record_evidence(session):
    doc = KnowledgeDocument(
        tenant_id=None,
        filename="a_share_playbook.md",
        content_hash="hash_cn_playbook_1",
        content_type="text/markdown",
        chunk_count=1,
    )
    session.add(doc)
    session.flush()
    session.add(
        KnowledgeChunk(
            tenant_id=None,
            document_id=doc.id,
            chunk_index=0,
            content="茅台与消费龙头在缩量回踩60日均线且不破前低时具备较高盈亏比，严禁尾盘追高防T+1套牢。",
            keywords=["茅台", "均线"],
        )
    )
    SignalService(session).create_signal({
        "source_type": "market_scanner",
        "symbol": "600519.SH",
        "market": "a_share",
        "direction": "long",
        "confidence": 0.78,
        "score": 85.0,
        "reasoning": "量价突破信号",
    })
    session.commit()

    ledger = EvidenceLedger()
    reg = ResearchToolRegistry(session, tenant_id=None, ledger=ledger)

    rag_res = await reg.execute("search_rag_knowledge", {"query": "茅台 60日均线 T+1"}, agent="news_macro")
    assert rag_res["evidence_id"] == "E1"
    assert len(rag_res["data"]["results"]) == 1
    assert rag_res["data"]["results"][0]["filename"] == "a_share_playbook.md"

    sig_res = await reg.execute("get_app_signals_and_scanner", {"symbol": "600519.SH", "market": "a_share"}, agent="quant")
    assert sig_res["evidence_id"] == "E2"
    assert len(sig_res["data"]["signals"]) >= 1

    radar_res = await reg.execute("get_manipulation_radar", {"symbol": "600519.SH"}, agent="radar_risk")
    assert radar_res["evidence_id"] == "E3"

    mem_res = await reg.execute("recall_past_decisions", {"symbol": "600519.SH"}, agent="radar_risk")
    assert mem_res["evidence_id"] == "E4"


def test_mcp_json_rpc_endpoint_exposes_and_executes_tools(client):
    init_resp = client.post("/api/mcp/rpc", json={"jsonrpc": "2.0", "id": 1, "method": "initialize"})
    assert init_resp.status_code == 200
    assert init_resp.json()["result"]["serverInfo"]["name"] == "alphaloop-quant-mcp"

    list_resp = client.post("/api/mcp/rpc", json={"jsonrpc": "2.0", "id": 2, "method": "tools/list"})
    assert list_resp.status_code == 200
    tool_names = [t["name"] for t in list_resp.json()["result"]["tools"]]
    for expected in (
        "get_price_and_technicals",
        "get_manipulation_radar",
        "get_app_signals_and_scanner",
        "get_factor_lab_scores",
        "search_rag_knowledge",
        "recall_past_decisions",
    ):
        assert expected in tool_names

    call_resp = client.post(
        "/api/mcp/rpc",
        json={
            "jsonrpc": "2.0",
            "id": 3,
            "method": "tools/call",
            "params": {"name": "get_manipulation_radar", "arguments": {"symbol": "BTC/USDT"}},
        },
    )
    assert call_resp.status_code == 200
    result = call_resp.json()["result"]
    assert result["isError"] is False
    parsed = json.loads(result["content"][0]["text"])
    assert parsed["evidence_id"] == "E1"


@pytest.mark.asyncio
async def test_multi_agent_orchestrator_runs_tool_calling_and_bull_bear_debate(session, monkeypatch):
    class FakeLLM:
        _tenant_id = None

        def __init__(self) -> None:
            self.calls = 0

        async def chat(self, messages, **kwargs):
            self.calls += 1
            tools = kwargs.get("tools") or []
            sys_prompt = messages[0]["content"]
            # Simulate native tool-calling on first specialist turn
            if tools and not any(m.get("role") == "tool" for m in messages):
                first_tool = tools[0]["function"]["name"]
                return LLMResponse(
                    content="",
                    model="fake-fast",
                    provider="fake",
                    tokens_used=120,
                    tool_calls=[{"id": f"tc_{self.calls}", "name": first_tool, "arguments": {"symbol": "600519.SH"}}],
                )
            if "Chief Investment Officer" in sys_prompt:
                return LLMResponse(
                    content=json.dumps(
                        {
                            "rating": "Overweight",
                            "direction": "long",
                            "confidence": 0.72,
                            "uncertainty": 0.35,
                            "risk_level": "medium",
                            "summary": "综合多智体工具取证与多空质证 [E1]，建议逢低分批关注并严守 T+1 纪律。",
                            "facts": ["[E1] 信号中心与结构趋势偏多"],
                            "model_interpretation": "结构偏强但需防范缩量假突破。",
                            "trading_implication": "A 股建议采用限价挂单（整百股），跌破止损线次日离场。",
                            "risk_warning": "高价股单手资金门槛高且 T+1 隔夜波动不可忽视。",
                            "strategy_impact": "可加入模拟观察或推送钉钉挂单清单。",
                            "evidence": [{"source": "E1", "observation": "工具取证通过", "timestamp": "实时"}],
                            "agent_opinions": {
                                "market": {"role": "量化分析师", "stance": "bullish", "reasoning": "趋势向上 [E1]", "confidence": 0.7, "key_factors": ["动量"]},
                                "bull": {"role": "Bull", "stance": "bullish", "reasoning": "顺势赔率优 [E1]", "confidence": 0.75, "key_factors": ["突破"]},
                                "bear": {"role": "Bear", "stance": "cautious", "reasoning": "注意 T+1 追高风险", "confidence": 0.6, "key_factors": ["T+1"]},
                            },
                        },
                        ensure_ascii=False,
                    ),
                    model="fake-deep",
                    provider="fake",
                    tokens_used=350,
                )
            if "Bull Researcher" in sys_prompt:
                return LLMResponse(content="多头立论：结合 [E1] 信号共振，具备顺势上行空间。", model="fake-deep", provider="fake", tokens_used=150)
            if "Devil's Advocate" in sys_prompt:
                return LLMResponse(content="空头质证：针对多头立论，需警惕 A 股 T+1 次日低开风险。", model="fake-deep", provider="fake", tokens_used=160)
            return LLMResponse(content="专精简报：已核验工具数据 [E1]，结构健康。", model="fake-fast", provider="fake", tokens_used=100)

    # Avoid live network calls during unit test
    async def _fake_klines(symbol, timeframe):
        base = 100.0
        now_ms = int(datetime.now(timezone.utc).timestamp() * 1000)
        return [
            {
                "open_time": now_ms - (40 - i) * 86400000,
                "open": base + i * 0.5,
                "high": base + i * 0.5 + 1.0,
                "low": base + i * 0.5 - 0.8,
                "close": base + i * 0.5 + 0.3,
                "volume": 10000 + i * 100,
            }
            for i in range(40)
        ]

    monkeypatch.setattr("app.services.research.report_builder.fetch_public_klines", _fake_klines)

    stages = []
    report, llm_resp, _, _, trace = await run_multi_agent_research(
        session,
        FakeLLM(),
        symbol="600519.SH",
        market="a_share",
        timeframe="1d",
        analysis_date="2026-12-27",
        selected_analysts=["market", "news", "social", "fundamentals"],
        user_prompt="现在适合挂单低吸吗？",
        max_debate_rounds=1,
        max_risk_rounds=1,
        on_stage=stages.append,
    )

    assert report.rating == "Overweight"
    assert trace["engine"] == "tradingagents_v3_native"
    assert "a-share-t1" in trace["skills_applied"]
    assert len(trace["tool_calls"]) >= 3
    assert len(trace["debate_transcript"]) == 2
    assert trace["debate_transcript"][0]["speaker"] == "bull"
    assert trace["debate_transcript"][1]["speaker"] == "bear"
    assert any(s["stage"] == "adversarial_debate" for s in stages)
    assert llm_resp is not None and llm_resp.tokens_used > 0
