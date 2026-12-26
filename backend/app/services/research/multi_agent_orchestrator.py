"""Multi-Agent Research Orchestrator v3 (TradingAgents 2026 Kernel + AlphaLoop Native Tools/MCP).

Pipeline:
  Stage 1 (Parallel Specialists): quant / news_macro / radar_risk each run a real
          multi-step Tool-Calling Loop against AlphaLoop's EvidenceLedger (klines+compute,
          realtime news, sentiment/onchain, anti-manipulation radar, signals/scanner,
          factor lab, RAG knowledge base, past decision reflection memory).
  Stage 2 (Adversarial Debate): Bull Researcher -> Bear Devil's Advocate (Thesis-Review
          & Pre-Mortem) arguing over the exact same [E#] EvidenceLedger across 1..2 rounds.
  Stage 3 (CIO Judge): Synthesizes all specialist reports, debate transcript, and mounted
          market Skills into a strictly validated ResearchReportData + orchestration trace.
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import time
from typing import Any, Callable

from sqlalchemy.orm import Session

from app.schemas.research_v2 import ResearchReportData
from app.services.llm_service import LLMResponse, LLMService
from app.services.research import report_builder
from app.services.research.report_builder import (
    _build_degraded_report,
    _compute_kline_metrics,
    _fetch_macro_anchor_summary,
    _fetch_sector_anchor_summary,
    _parse_report_json,
    report_from_klines,
)
from app.services.research.spec_loader import (
    AgentSpec,
    load_agent_specs,
    select_skills_for_market,
)
from app.services.research.tool_registry import (
    EvidenceLedger,
    ResearchToolRegistry,
    openai_tools_for,
)

logger = logging.getLogger(__name__)


def _sha256(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()[:32]


def _default_args_for_tool(
    tool_name: str,
    *,
    symbol: str,
    market: str,
    timeframe: str,
    user_prompt: str,
) -> dict[str, Any]:
    if tool_name == "get_price_and_technicals":
        return {"symbol": symbol, "timeframe": timeframe}
    if tool_name == "get_factor_lab_scores":
        return {"symbol": symbol, "timeframe": timeframe}
    if tool_name == "get_realtime_news":
        return {"symbol": symbol, "market": market, "limit": 8}
    if tool_name == "get_sentiment_and_onchain":
        return {"symbol": symbol, "market": market}
    if tool_name == "get_manipulation_radar":
        return {"symbol": symbol, "market": market}
    if tool_name == "get_app_signals_and_scanner":
        return {"symbol": symbol, "market": market}
    if tool_name == "search_rag_knowledge":
        q = f"{symbol} {user_prompt}".strip() if user_prompt else f"{symbol} {market} 策略 风险"
        return {"query": q[:160], "top_k": 4}
    if tool_name == "recall_past_decisions":
        return {"symbol": symbol, "limit": 4}
    return {"symbol": symbol}


async def _run_specialist_loop(
    spec: AgentSpec,
    *,
    llm_service: LLMService,
    registry: ResearchToolRegistry,
    symbol: str,
    market: str,
    timeframe: str,
    analysis_date: str,
    user_prompt: str,
    skills_block: str,
    extra_context: str,
    llm_provider: str | None,
) -> tuple[str, int]:
    """Run one specialist agent with real multi-step Tool-Calling + deterministic recovery."""
    total_tokens = 0
    tool_schemas = openai_tools_for(spec.tools)
    system_content = f"{spec.instructions}\n\nMOUNTED MARKET SKILLS:\n{skills_block}".strip()
    user_content = (
        f"标的：{symbol}（市场：{market}，周期：{timeframe}，日期：{analysis_date}）\n"
        f"{('用户追问：' + user_prompt + chr(10)) if user_prompt else ''}"
        f"{('前置行情/宏观上下文：' + extra_context + chr(10)) if extra_context else ''}"
        "请先调用你的工具收集真实数据，然后输出简明、带 [E#] 引用的中文专业简报。"
    )
    messages: list[dict[str, Any]] = [
        {"role": "system", "content": system_content},
        {"role": "user", "content": user_content},
    ]

    called_tools: set[str] = set()
    native_tools_failed = False

    if tool_schemas:
        for _step in range(min(spec.steps, 4)):
            try:
                resp = await llm_service.chat(
                    messages,
                    temperature=0.2,
                    max_tokens=1200,
                    provider_name=llm_provider,
                    role=spec.tier,
                    tools=tool_schemas,
                    tool_choice="auto",
                )
                total_tokens += resp.tokens_used
            except Exception as exc:
                logger.info("Specialist %s native tool-calling fallback (%s)", spec.name, exc)
                native_tools_failed = True
                break

            if resp.tool_calls:
                messages.append({
                    "role": "assistant",
                    "content": resp.content or "",
                    "tool_calls": [
                        {
                            "id": tc["id"],
                            "type": "function",
                            "function": {
                                "name": tc["name"],
                                "arguments": json.dumps(tc.get("arguments") or {}, ensure_ascii=False),
                            },
                        }
                        for tc in resp.tool_calls
                    ],
                })
                for tc in resp.tool_calls[:4]:
                    tname = str(tc.get("name") or "")
                    if tname not in spec.tools:
                        tool_res = {"error": f"Tool '{tname}' not allowed for specialist {spec.name}"}
                    else:
                        called_tools.add(tname)
                        targs = tc.get("arguments") if isinstance(tc.get("arguments"), dict) else {}
                        if not targs:
                            targs = _default_args_for_tool(
                                tname, symbol=symbol, market=market, timeframe=timeframe, user_prompt=user_prompt
                            )
                        tool_res = await registry.execute(tname, targs, agent=spec.name)
                    messages.append({
                        "role": "tool",
                        "tool_call_id": str(tc["id"]),
                        "content": json.dumps(tool_res, ensure_ascii=False)[:3500],
                    })
                continue

            # Model responded with final text; if it called at least one tool, we're done!
            if resp.content and called_tools:
                return resp.content.strip(), total_tokens
            # Otherwise model skipped tools — run deterministic recovery below so it's grounded!
            break

    # Deterministic recovery: execute any uncalled tools for this specialist, then synthesize once
    missing_tools = [t for t in spec.tools if t not in called_tools]
    evidence_blocks: list[str] = []
    for tname in missing_tools:
        targs = _default_args_for_tool(
            tname, symbol=symbol, market=market, timeframe=timeframe, user_prompt=user_prompt
        )
        res = await registry.execute(tname, targs, agent=spec.name)
        evidence_blocks.append(f"[{res.get('evidence_id')}] {tname}: {res.get('summary')}\n{json.dumps(res.get('data'), ensure_ascii=False)[:1400]}")

    if evidence_blocks:
        synth_messages = [
            {"role": "system", "content": system_content},
            {
                "role": "user",
                "content": (
                    f"{user_content}\n\n"
                    "以下为系统为你采集并编号的真实工具证据（严禁编造外部数字，必须引用 [E#]）：\n"
                    + "\n\n".join(evidence_blocks)
                ),
            },
        ]
        try:
            resp = await llm_service.chat(
                synth_messages,
                temperature=0.25,
                max_tokens=1000,
                provider_name=llm_provider,
                role=spec.tier,
            )
            total_tokens += resp.tokens_used
            if resp.content:
                return resp.content.strip(), total_tokens
        except Exception as exc:
            logger.warning("Specialist %s synthesis fallback failed: %s", spec.name, exc)

    # Pure deterministic evidence summary if LLM completely failed
    fallback_lines = [e.summary for e in registry.ledger.entries if e.agent == spec.name]
    return ("；".join(fallback_lines) or f"{spec.label} 暂无可用证据"), total_tokens


async def run_multi_agent_research(
    db: Session,
    llm_service: LLMService,
    *,
    symbol: str,
    market: str,
    timeframe: str,
    analysis_date: str,
    selected_analysts: list[str],
    user_prompt: str | None = None,
    llm_provider: str | None = None,
    max_debate_rounds: int = 1,
    max_risk_rounds: int = 1,
    tenant_id: int | None = None,
    on_stage: Callable[[dict[str, Any]], None] | None = None,
) -> tuple[ResearchReportData, LLMResponse | None, str, str, dict[str, Any]]:
    """Execute the full TradingAgents v3 multi-agent research pipeline."""
    run_start = time.monotonic()
    clean_q = (user_prompt or "").strip()
    sym_u = symbol.strip().upper()
    is_sector = sym_u.startswith("SECTOR:")
    is_macro = sym_u in ("MACRO", "ALL-MARKET") or market.strip().lower() == "macro"

    specs = load_agent_specs()
    skills = select_skills_for_market(market)
    skills_block = "\n\n".join(f"### Skill: {s.name}\n{s.instructions}" for s in skills)

    ledger = EvidenceLedger()
    tool_reg = ResearchToolRegistry(db, tenant_id=tenant_id, ledger=ledger)

    # ── Stage 0: Prefetch baseline market snapshot for UI header strip ──
    market_metrics: dict[str, Any] | None = None
    extra_context = ""
    prefetched_rows: list | None = None
    try:
        if is_sector:
            extra_context, market_metrics = await _fetch_sector_anchor_summary(symbol, timeframe)
        elif is_macro:
            extra_context, market_metrics = await _fetch_macro_anchor_summary(timeframe)
        else:
            prefetched_rows = await report_builder.fetch_public_klines(symbol, timeframe)
            if prefetched_rows:
                tool_reg._kline_cache[(sym_u, timeframe)] = prefetched_rows
                market_metrics = _compute_kline_metrics(symbol, timeframe, prefetched_rows)
    except Exception:
        prefetched_rows = None
        market_metrics = None

    def _emit_stage(stage: str, detail: str, extra: dict[str, Any] | None = None) -> None:
        if on_stage is None:
            return
        payload: dict[str, Any] = {
            "stage": stage,
            "detail": detail,
            "market_snapshot": market_metrics,
            "skills_applied": [s.name for s in skills],
            "tool_calls": ledger.to_trace_list(),
        }
        if extra:
            payload.update(extra)
        on_stage(payload)

    # ── Stage 1: Parallel Specialist Tool-Calling Research ──
    _emit_stage("specialists_gathering", "专精分析师并发调用行情、快讯、反操纵雷达、因子库与 RAG 工具…")

    active_specialists: list[AgentSpec] = []
    if "quant" in specs and (not selected_analysts or "market" in selected_analysts):
        active_specialists.append(specs["quant"])
    if "news_macro" in specs and (
        not selected_analysts or "news" in selected_analysts or "social" in selected_analysts
    ):
        active_specialists.append(specs["news_macro"])
    if "radar_risk" in specs:
        active_specialists.append(specs["radar_risk"])
    if not active_specialists:
        active_specialists = [specs[k] for k in ("quant", "news_macro", "radar_risk") if k in specs]

    specialist_results = await asyncio.gather(
        *(
            _run_specialist_loop(
                sp,
                llm_service=llm_service,
                registry=tool_reg,
                symbol=symbol,
                market=market,
                timeframe=timeframe,
                analysis_date=analysis_date,
                user_prompt=clean_q,
                skills_block=skills_block,
                extra_context=extra_context,
                llm_provider=llm_provider,
            )
            for sp in active_specialists
        ),
        return_exceptions=True,
    )

    total_tokens = 0
    specialist_briefs: dict[str, dict[str, str]] = {}
    for sp, res in zip(active_specialists, specialist_results):
        if isinstance(res, Exception):
            brief_text = f"{sp.label} 执行降级：{str(res)[:120]}"
        else:
            brief_text, tok = res
            total_tokens += tok
        specialist_briefs[sp.name] = {"label": sp.label, "content": brief_text}

    evidence_summary_text = "\n".join(ledger.to_citation_strings()) or "暂无外部工具证据"
    briefs_compiled = "\n\n".join(
        f"## {info['label']} ({key})\n{info['content']}" for key, info in specialist_briefs.items()
    )

    # ── Stage 2: Genuine Multi-Round Adversarial Bull vs Bear Debate ──
    rounds = max(1, min(int(max_debate_rounds or 1), 2))
    debate_transcript: list[dict[str, Any]] = []
    bull_spec = specs.get("bull_researcher")
    bear_spec = specs.get("bear_devil_advocate")

    _emit_stage(
        "adversarial_debate",
        f"Bull 多头研究员与 Bear 反方质证官正在进行 {rounds} 轮对抗辩论（含事前验尸）…",
        {"specialist_briefs": specialist_briefs},
    )

    prior_bull = ""
    prior_bear = ""
    for rd in range(1, rounds + 1):
        # Bull turn
        if bull_spec is not None:
            bull_user = (
                f"标的：{symbol}（市场：{market}，周期：{timeframe}）\n"
                f"{('用户问题：' + clean_q + chr(10)) if clean_q else ''}"
                f"### 专精分析师简报\n{briefs_compiled}\n\n"
                f"### 证据索引\n{evidence_summary_text}\n"
            )
            if prior_bear:
                bull_user += f"\n### 上一轮 Bear 反方质证（请正面回应其最强质疑）\n{prior_bear}\n"
            try:
                b_resp = await llm_service.chat(
                    [
                        {"role": "system", "content": f"{bull_spec.instructions}\n\n{skills_block}"},
                        {"role": "user", "content": bull_user},
                    ],
                    temperature=0.35,
                    max_tokens=1100,
                    provider_name=llm_provider,
                    role=bull_spec.tier,
                )
                prior_bull = b_resp.content.strip()
                total_tokens += b_resp.tokens_used
            except Exception as exc:
                prior_bull = f"多头立论降级（{type(exc).__name__}）：请参考专精分析师证据。"
            debate_transcript.append({
                "round": rd,
                "speaker": "bull",
                "label": bull_spec.label,
                "stance": "bullish",
                "content": prior_bull,
            })

        # Bear Devil's Advocate turn (receives Bull's actual verbatim thesis!)
        if bear_spec is not None:
            bear_user = (
                f"标的：{symbol}（市场：{market}，周期：{timeframe}）\n"
                f"{('用户问题：' + clean_q + chr(10)) if clean_q else ''}"
                f"### 专精分析师简报\n{briefs_compiled}\n\n"
                f"### 证据索引\n{evidence_summary_text}\n\n"
                f"### 第 {rd} 轮 Bull 多头原话立论（请逐条拆解漏洞并做事前验尸）\n{prior_bull}\n"
            )
            try:
                r_resp = await llm_service.chat(
                    [
                        {"role": "system", "content": f"{bear_spec.instructions}\n\n{skills_block}"},
                        {"role": "user", "content": bear_user},
                    ],
                    temperature=0.3,
                    max_tokens=1200,
                    provider_name=llm_provider,
                    role=bear_spec.tier,
                )
                prior_bear = r_resp.content.strip()
                total_tokens += r_resp.tokens_used
            except Exception as exc:
                prior_bear = f"空头质证降级（{type(exc).__name__}）：请务必严守止损与仓位上限。"
            debate_transcript.append({
                "round": rd,
                "speaker": "bear",
                "label": bear_spec.label,
                "stance": "bearish",
                "content": prior_bear,
            })

    # ── Stage 3: CIO Judge Final Synthesis ──
    _emit_stage(
        "cio_judging",
        "投委会主席（CIO）正在综合证据账本与多空辩论实录给出最终裁决…",
        {"specialist_briefs": specialist_briefs, "debate_transcript": debate_transcript},
    )

    debate_text = "\n\n".join(
        f"【第 {t['round']} 轮 · {t['label']}】\n{t['content']}" for t in debate_transcript
    )
    cio_spec = specs["cio_judge"]
    cio_user = (
        f"请对标的 {symbol}（市场：{market}，周期：{timeframe}，日期：{analysis_date}）作出最终投委会裁决。\n"
        f"{('用户核心问题：' + clean_q + chr(10)) if clean_q else ''}"
        f"风控审查深度：{max_risk_rounds} 轮。\n\n"
        f"=== 挂载的市场技能规则 ===\n{skills_block}\n\n"
        f"=== 证据账本（所有事实必须引用 [E#]） ===\n{evidence_summary_text}\n\n"
        f"=== 专精分析师简报 ===\n{briefs_compiled}\n\n"
        f"=== Bull vs Bear 真对抗辩论实录 ===\n{debate_text}\n\n"
        "请严格按 System Prompt 定义的 JSON Schema 输出完整中文裁决（不要输出 Markdown 代码块标记）。"
    )
    input_hash = _sha256(cio_user)

    final_llm_resp: LLMResponse | None = None
    try:
        final_llm_resp = await llm_service.chat(
            [
                {"role": "system", "content": cio_spec.instructions},
                {"role": "user", "content": cio_user},
            ],
            temperature=0.25,
            max_tokens=4096,
            provider_name=llm_provider,
            role="default",
        )
        total_tokens += final_llm_resp.tokens_used
        final_llm_resp.tokens_used = total_tokens
        final_llm_resp.latency_ms = int((time.monotonic() - run_start) * 1000)
        output_hash = _sha256(final_llm_resp.content)
        report = _parse_report_json(final_llm_resp.content, symbol, market, timeframe)
    except Exception as exc:
        logger.warning("CIO judge synthesis failed (%s): %s", type(exc).__name__, exc)
        output_hash = ""
        if is_macro or is_sector:
            report = _build_degraded_report(symbol, market, timeframe, f"LLM call failed: {exc}")
        else:
            try:
                rows = (
                    prefetched_rows
                    if prefetched_rows is not None
                    else await report_builder.fetch_public_klines(symbol, timeframe)
                )
                report = report_from_klines(symbol, market, timeframe, rows)
                report.model_interpretation = (
                    f"Public kline & tool snapshot fallback (LLM error: {type(exc).__name__}: {str(exc)[:140]})."
                )
            except Exception as market_exc:
                report = _build_degraded_report(symbol, market, timeframe, f"{exc}; market: {market_exc}")

    # Guarantee ledger citations are always preserved in report.evidence
    ledger_cites = ledger.to_citation_strings()
    existing_ev = list(report.evidence or [])
    for cite in ledger_cites:
        eid_prefix = cite.split("]", 1)[0] + "]"
        if not any(eid_prefix in str(x) for x in existing_ev):
            existing_ev.append(cite)
    report.evidence = existing_ev[:16]

    orchestration_trace = {
        "engine": "tradingagents_v3_native",
        "skills_applied": [s.name for s in skills],
        "specialists": [sp.name for sp in active_specialists],
        "tool_calls": ledger.to_trace_list(),
        "specialist_briefs": specialist_briefs,
        "debate_transcript": debate_transcript,
        "total_tokens": total_tokens,
        "total_latency_ms": int((time.monotonic() - run_start) * 1000),
    }
    return report, final_llm_resp, input_hash, output_hash, orchestration_trace
