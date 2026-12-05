import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Activity,
  Bot,
  ChevronRight,
  Code2,
  Cpu,
  Radar,
  Scale,
  ShieldAlert,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import CallChip from "@/components/CallChip";
import CometDial from "@/components/CometDial";
import ThoughtLine from "@/components/ThoughtLine";
import TextType from "@/components/reactbits/TextType/TextType";
import SpecularButton from "@/components/SpecularButton";
import { VoltButton } from "@/components/shell/VoltButton";
import { VoltCard } from "@/components/shell/VoltCard";
import { useResearchReport, useScannerHits } from "@/lib/hooks";
import { inferMarketFromSymbol, MARKET_METAS, symbolMatchesMarket, useMarketScope, type MarketScopeId } from "@/lib/market";
import type { AIResearchRun } from "@/lib/types";
import { useTheme } from "@/theme/ThemeProvider";
import { cn } from "@/lib/utils";
import {
  AgentExecutionGraph,
  type AgentNodeId,
  type AgentNodeStatus,
  type AgentNodeSummary,
  type ReasoningStageFilter,
} from "./AgentExecutionGraph";

function toNodeStance(stance: string | undefined): AgentNodeSummary["stance"] {
  const s = (stance || "").toLowerCase();
  if (s.includes("bull") || s.includes("buy") || s.includes("long")) return "bullish";
  if (s.includes("bear") || s.includes("sell") || s.includes("short")) return "bearish";
  if (s.includes("cautious") || s.includes("risk")) return "cautious";
  if (s) return "neutral";
  return undefined;
}

const STAGE_SCRUBBER: Array<{
  id: ReasoningStageFilter;
  label: string;
  leadNode?: AgentNodeId;
}> = [
  { id: "all", label: "全部总览" },
  { id: "evidence", label: "① 四席取证", leadNode: "market" },
  { id: "debate", label: "② 多空交锋", leadNode: "bull" },
  { id: "verdict", label: "③ 主理裁决", leadNode: "judge" },
];

interface AIReasoningTheaterProps {
  runs: AIResearchRun[];
  activeRunId: number | null;
  busy: boolean;
  effort: string;
  debateRounds: number;
  riskRounds?: number;
  analysts: string[];
  activePrompt?: string;
  activeModel?: string;
  embedded?: boolean;
  onRefillPrompt?: (promptText: string) => void;
  onTriggerRun: (symbol: string, promptText?: string) => void;
  onExpandRun: (runId: number) => void;
}

const NODE_META: Record<
  AgentNodeId,
  { title: string; role: string; desc: string }
> = {
  market: {
    title: "行情与结构分析师",
    role: "Market Analyst · L0 Snapshot",
    desc: "读取目标周期 K 线、ATR 波动率分位、Order Block / FVG 结构位及全市场相对强弱位置。",
  },
  news: {
    title: "新闻热点 & RAG 检索官",
    role: "News & RAG Memory · L1 Catalyst",
    desc: "关联突发财报/公告/ETF 催化事件，并在本地历史研报 RAG 向量库匹配同类行情剧本。",
  },
  social: {
    title: "X 舆情与情绪席位",
    role: "Social Sentiment · L2 Crowd",
    desc: "采集社媒讨论热度、多空拥挤度斜率与情绪拐点，辨别散户追高 vs 聪明钱提前建仓。",
  },
  radar: {
    title: "5维识庄 & 防骗炮护卫",
    role: "Manipulation Guard · L3 Audit",
    desc: "调用 5 层操纵检测矩阵，审计是否存在插针猎杀止损、假突破流动性陷阱与极端费率挤压。",
  },
  bull: {
    title: "Bull 多头研究员",
    role: "Bull Case · Adversarial Round",
    desc: "综合动量、结构支撑与催化因素构造正向赔率假设，计算顺势盈亏比与加仓验证条件。",
  },
  bear: {
    title: "Bear 空头风控研究员",
    role: "Bear Thesis · Stress Challenge",
    desc: "逐条质疑多头假设，模拟流动性枯竭、相关性同步回撤与诱多砸盘下的最大止损敞口。",
  },
  judge: {
    title: "主理裁决官 Judge",
    role: "Arbiter · Multi-Round Synthesis",
    desc: "加权双方在多轮辩论后的置信证据，给出冷静、可证伪的评级（BUY / HOLD / SELL）与校准置信度。",
  },
  dsl: {
    title: "四层隔离研报 + DSL 输出",
    role: "Executable Draft · v2.5 Schema",
    desc: "严格隔离「客观事实 / 模型解读 / 交易含义 / 风险警示」，生成可直接导入策略工坊回测的 Rule DSL。",
  },
};

export function timeframeDisplay(run: AIResearchRun | null | undefined): string {
  const tf = run?.runtime_config?.timeframe;
  return typeof tf === "string" && tf ? tf : "1d";
}

export function AIReasoningTheater({
  runs,
  activeRunId,
  busy,
  effort,
  debateRounds,
  riskRounds = 1,
  analysts,
  activePrompt,
  activeModel,
  embedded = false,
  onRefillPrompt,
  onTriggerRun,
  onExpandRun,
}: AIReasoningTheaterProps) {
  const navigate = useNavigate();
  const { market, meta } = useMarketScope();
  const { data: hitsData } = useScannerHits(undefined, 8, market);

  const scopedRuns = useMemo(
    () =>
      [...runs]
        .filter((r) => market === "all" || symbolMatchesMarket(r.symbol, market))
        .sort((a, b) => b.id - a.id),
    [runs, market]
  );

  const focusedRun = useMemo(() => {
    if (activeRunId != null) {
      const found = runs.find((r) => r.id === activeRunId);
      if (found) return found;
    }
    return scopedRuns[0] ?? null;
  }, [runs, scopedRuns, activeRunId]);

  const isRunWorking =
    focusedRun?.status === "running" ||
    focusedRun?.status === "pending" ||
    (busy && !focusedRun);

  const { data: report } = useResearchReport(
    focusedRun && (focusedRun.status === "completed" || focusedRun.status === "degraded")
      ? focusedRun.id
      : null
  );

  const [selectedNodeId, setSelectedNodeId] = useState<AgentNodeId>("judge");
  const [stageFilter, setStageFilter] = useState<ReasoningStageFilter>("all");
  const [liveTick, setLiveTick] = useState(0);

  useEffect(() => {
    if (!isRunWorking) {
      setLiveTick(focusedRun?.status === "completed" ? 4 : 0);
      if (focusedRun?.status === "completed") setSelectedNodeId("judge");
      return;
    }
    setLiveTick(1);
    const id = window.setInterval(() => {
      setLiveTick((prev) => (prev >= 3 ? 3 : prev + 1));
    }, 2400);
    return () => window.clearInterval(id);
  }, [isRunWorking, focusedRun?.status]);

  const scopedHits = useMemo(
    () =>
      (hitsData?.items ?? []).filter(
        (h) => market === "all" || h.market_id === market || symbolMatchesMarket(h.symbol, market)
      ),
    [hitsData, market]
  );
  const topScannerHit = scopedHits[0];
  const activeSymbol = focusedRun?.symbol ?? topScannerHit?.symbol ?? meta.defaultSymbol;
  const focusMarketId: MarketScopeId =
    focusedRun?.asset_type && focusedRun.asset_type in MARKET_METAS
      ? (focusedRun.asset_type as MarketScopeId)
      : focusedRun?.symbol
      ? inferMarketFromSymbol(focusedRun.symbol)
      : market;
  const focusMeta = MARKET_METAS[focusMarketId] ?? meta;

  const opinions = useMemo(
    () => Object.entries(report?.agent_opinions ?? {}),
    [report]
  );
  const bullOp = opinions.find(
    ([role, op]) =>
      role.toLowerCase().includes("bull") ||
      String(op.stance).toLowerCase().includes("bull")
  );
  const bearOp = opinions.find(
    ([role, op]) =>
      role.toLowerCase().includes("bear") ||
      String(op.stance).toLowerCase().includes("bear")
  );

  const marketOp = opinions.find(([role]) => role.toLowerCase().includes("market"))?.[1];
  const newsOp = opinions.find(([role]) => role.toLowerCase().includes("news"))?.[1];
  const socialOp = opinions.find(([role]) => role.toLowerCase().includes("social"))?.[1];
  const fundOp = opinions.find(([role]) => role.toLowerCase().includes("fund"))?.[1];

  const resolvedPrompt =
    activePrompt ||
    (typeof focusedRun?.runtime_config?.user_prompt === "string" ? focusedRun.runtime_config.user_prompt : "");
  const resolvedModel =
    activeModel ||
    (typeof focusedRun?.runtime_config?.llm_provider === "string" ? focusedRun.runtime_config.llm_provider : "LLM");

  const confPct = report
    ? Math.round((report.confidence ?? 0) * 100)
    : Math.round((focusedRun?.confidence ?? 0) * 100);

  const nodeSummaries = useMemo<Record<AgentNodeId, AgentNodeSummary>>(() => {
    const isCompleted = !busy && focusedRun?.status === "completed";
    const isFailed = !busy && (focusedRun?.status === "failed" || focusedRun?.status === "degraded");
    const enabled = (key: string) => analysts.includes(key);

    const resolve = (
      stage: "analyst" | "debate" | "verdict",
      agentKey?: string
    ): AgentNodeStatus => {
      if (agentKey && !enabled(agentKey)) return "muted";
      if (isFailed) return "error";
      if (isCompleted) return "done";
      if (isRunWorking) {
        if (stage === "analyst" && liveTick <= 1) return "running";
        if (stage === "debate" && liveTick === 2) return "running";
        if (stage === "verdict" && liveTick >= 3) return "running";
        return "standby";
      }
      return "standby";
    };

    const verdictRating = isRunWorking ? "待裁决" : report?.rating || focusedRun?.rating || "WAIT";
    const verdictStance: AgentNodeSummary["stance"] =
      verdictRating === "Buy" || verdictRating === "Overweight"
        ? "bullish"
        : verdictRating === "Sell" || verdictRating === "Underweight"
        ? "bearish"
        : report
        ? "cautious"
        : undefined;

    return {
      market: {
        status: resolve("analyst", "market"),
        stance: toNodeStance(marketOp?.stance),
        confidence: marketOp?.confidence,
        metric: isRunWorking
          ? `拉取 ${activeSymbol} 实时 K 线与技术快照…`
          : marketOp?.reasoning?.slice(0, 56) || report?.facts?.[0]?.slice(0, 56) || `${activeSymbol} · 结构/ATR 快照`,
      },
      news: {
        status: resolve("analyst", "news"),
        stance: toNodeStance(newsOp?.stance),
        confidence: newsOp?.confidence,
        metric: isRunWorking
          ? `比对 ${focusMeta.shortLabel} 催化与上下文…`
          : newsOp?.reasoning?.slice(0, 56) || report?.evidence?.[0]?.slice(0, 56) || `${focusMeta.shortLabel} 事件与 RAG 历史比对`,
      },
      social: {
        status: resolve("analyst", "social"),
        stance: toNodeStance(socialOp?.stance),
        confidence: socialOp?.confidence,
        metric: !enabled("social")
          ? "未勾选社交席位"
          : isRunWorking
          ? "评估情绪拥挤度斜率…"
          : socialOp?.reasoning?.slice(0, 56) || "X 舆情与拥挤度斜率跟踪",
      },
      radar: {
        status: resolve("analyst", "fundamentals"),
        stance: toNodeStance(fundOp?.stance) ?? (report?.risk_level === "high" || report?.risk_level === "extreme" ? "bearish" : undefined),
        confidence: fundOp?.confidence,
        metric: isRunWorking
          ? "审计 5 维识庄风险边界…"
          : fundOp?.reasoning?.slice(0, 56) ||
            (report?.risk_level ? `风险评级 ${report.risk_level} · ${(report.risk_warning || "").slice(0, 36)}` : "5层操纵防骗炮扫描门禁"),
      },
      bull: {
        status: resolve("debate"),
        stance: "bullish",
        confidence: bullOp?.[1]?.confidence,
        metric: isRunWorking
          ? `${resolvedModel} 构造多头论据 (${debateRounds}轮)…`
          : bullOp?.[1]?.reasoning?.slice(0, 56) || `待验证顺势盈亏比 (${activeSymbol})`,
      },
      bear: {
        status: resolve("debate"),
        stance: "bearish",
        confidence: bearOp?.[1]?.confidence,
        metric: isRunWorking
          ? `${resolvedModel} 反证与压力质询…`
          : bearOp?.[1]?.reasoning?.slice(0, 56) || "流动性枯竭与回撤边界质询",
      },
      judge: {
        status: resolve("verdict"),
        stance: verdictStance,
        confidence: report?.confidence ?? focusedRun?.confidence ?? undefined,
        metric: isRunWorking
          ? "等待模型汇总多空仲裁…"
          : isCompleted
          ? `${verdictRating} · ${(report?.summary || "").slice(0, 44)}`
          : `${debateRounds} 轮对抗辩论综合仲裁`,
      },
      dsl: {
        status: resolve("verdict"),
        stance: verdictStance,
        confidence: report?.confidence,
        metric: isRunWorking
          ? "等待输出四层结构化研报…"
          : report?.trading_implication?.slice(0, 56) ||
            (report?.direction ? `方向 ${report.direction.toUpperCase()} · 可转为策略规则` : "四层隔离研报 & 策略规则草案"),
      },
    };
  }, [
    busy,
    focusedRun,
    analysts,
    isRunWorking,
    liveTick,
    marketOp,
    newsOp,
    socialOp,
    fundOp,
    bullOp,
    bearOp,
    report,
    activeSymbol,
    focusMeta.shortLabel,
    debateRounds,
    resolvedModel,
  ]);

  const traceSteps = useMemo(() => {
    if (isRunWorking) {
      return [
        `[DAG Step 1] 并行唤醒 ${analysts.length} 席分析师抽取 ${activeSymbol} (${focusMeta.shortLabel}) 多维证据…`,
        `[DAG Step 2] Bull vs Bear 开启 ${debateRounds} 轮交叉辩论（深度: ${effort}）…`,
        `[DAG Step 3] Judge 仲裁校准置信度，并同步生成四层隔离研报与 DSL 草案…`,
      ];
    }
    if (report) {
      return [
        `[事实基线] ${report.facts?.[0] || `完成 ${report.symbol} ${report.timeframe} 行情检验`}`,
        `[模型解读] ${(report.model_interpretation || report.summary || "多智能体结构化归因完成").slice(0, 110)}`,
        `[风控裁决] 评级 ${report.rating} · 置信 ${confPct}% · 风险等级 ${report.risk_level}`,
      ];
    }
    return [
      `DAG 执行图已就绪：点击左侧任意智能体节点可预览其职责与输入边界（当前域：${focusMeta.label} · ${activeSymbol}）。`,
      `推理深度「${effort}」（风控复核 ${riskRounds} 轮）+ ${analysts.length} 席并行取证 + ${debateRounds} 轮多空对抗辩论。`,
    ];
  }, [isRunWorking, analysts.length, activeSymbol, focusMeta.shortLabel, focusMeta.label, debateRounds, riskRounds, effort, report, confPct]);

  const selectedDetailText = useMemo(() => {
    if (isRunWorking) {
      const q = resolvedPrompt || `${activeSymbol} 综合多空辩论与风险审计`;
      switch (selectedNodeId) {
        case "market":
          return `正在抽取 ${activeSymbol} (${timeframeDisplay(focusedRun)}) 实时 K 线与 EMA/RSI/成交量结构，为「${q}」建立客观事实基线。`;
        case "news":
        case "social":
        case "radar":
          return `当前节点正在配合主模型（${resolvedModel}）校验「${q}」所需的催化事件、情绪拥挤度与流动性风险边界。`;
        case "bull":
        case "bear":
          return `多空席位将围绕「${q}」完成 ${debateRounds} 轮正反举证，并校验主要盈亏比与回撤失效位置。`;
        case "judge":
        case "dsl":
          return `主理裁决官将在分析师取证与 ${debateRounds} 轮多空对抗后（风控复核 ${riskRounds} 轮），输出「${q}」的最终评级与四层结构化研报。`;
      }
    }
    if (focusedRun?.status === "failed" || focusedRun?.status === "degraded") {
      return (
        report?.summary ||
        focusedRun?.error_message ||
        focusedRun?.final_decision ||
        `Run #${focusedRun.id} 推演异常降级，请检查模型配置或重试。`
      );
    }
    switch (selectedNodeId) {
      case "market":
        return (
          marketOp?.reasoning ||
          report?.facts?.join("；") ||
          `检查 ${activeSymbol} 在 ${meta.label} 的关键结构位、EMA/RSI 动量与流动性深度，形成无偏客观事实底座。`
        );
      case "news":
        return (
          newsOp?.reasoning ||
          report?.evidence?.[0] ||
          `检索 ${focusMeta.shortLabel} 板块近期突发新闻催化，并在历史研报比对同类波动区间后的胜率分布。`
        );
      case "social":
        return (
          socialOp?.reasoning ||
          report?.evidence?.[1] ||
          `追踪社媒与情绪面对该标的的拥挤度斜率，区分早期温和建仓与尾部过热噪音。`
        );
      case "radar":
        return (
          fundOp?.reasoning ||
          report?.risk_warning ||
          `审计 ${activeSymbol} 操纵陷阱与异常风险边界，拦截高危假突破标的。`
        );
      case "bull":
        return (
          bullOp?.[1]?.reasoning ||
          `主张 ${activeSymbol} 顺势多头/突破收益空间，梳理突破确认位、分批止盈目标与最优盈亏比路径。`
        );
      case "bear":
        return (
          bearOp?.[1]?.reasoning ||
          `针对多头论据发起反证：核验失效止损距、突发黑天鹅相关性共振与 ${focusMeta.settlement} 约束下的流动性折价。`
        );
      case "judge":
        return (
          report?.summary ||
          report?.model_interpretation ||
          focusedRun?.final_decision ||
          `综合 ${debateRounds} 轮正反辩论得分与 ${riskRounds} 轮风控复核后由主理裁决官仲裁，校准最终评级与置信区间。`
        );
      case "dsl":
        return (
          report?.trading_implication ||
          `输出严格隔离的四层结构化研报，并生成可点击「导入回测」的 JSON DSL 规则草案，人工确认后方可进场。`
        );
    }
  }, [
    isRunWorking,
    resolvedModel,
    resolvedPrompt,
    focusedRun,
    selectedNodeId,
    marketOp,
    newsOp,
    socialOp,
    fundOp,
    report,
    activeSymbol,
    meta.label,
    meta.shortLabel,
    meta.settlement,
    bullOp,
    bearOp,
    debateRounds,
    riskRounds,
  ]);

  const toolStatus = (threshold: number) => {
    if (!focusedRun && !isRunWorking) return "idle" as const;
    if (focusedRun?.status === "failed" || focusedRun?.status === "degraded") return "error" as const;
    if (!isRunWorking && focusedRun?.status === "completed") return "done" as const;
    return liveTick >= threshold ? ("running" as const) : ("idle" as const);
  };

  const selectedMeta = NODE_META[selectedNodeId];
  const { isDark } = useTheme();

  return (
    <VoltCard className="overflow-hidden border-accent/25 bg-card p-5">
      {!embedded && (
        <>
          {/* Top Status Strip — Unified Mission Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3.5">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
              <span
                className={cn(
                  "inline-flex h-2 w-2 shrink-0 rounded-full",
                  isRunWorking
                    ? "bg-accent"
                    : focusedRun?.status === "completed"
                    ? "bg-bull"
                    : focusedRun?.status === "failed" || focusedRun?.status === "degraded"
                    ? "bg-bear"
                    : "bg-info"
                )}
              />
              <span className="font-mono text-[11px] font-bold uppercase tracking-[0.1em] text-text">
                Multi-Agent 拓扑推理工作区
              </span>
              <span className="rounded-md border border-accent/30 bg-accent-soft px-2 py-0.5 font-mono text-[10.5px] font-semibold text-accent-text">
                {focusedRun ? `#${focusedRun.id} · ` : ""}
                {activeSymbol} · {resolvedModel}
              </span>
              <span className="rounded-md border border-border bg-surface px-2 py-0.5 font-mono text-[10.5px] text-text-2">
                {effort} · 对抗{debateRounds}轮 · 风控{riskRounds}轮
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!isRunWorking && resolvedPrompt && onRefillPrompt && (
                <button
                  type="button"
                  onClick={() => onRefillPrompt(resolvedPrompt)}
                  className="rounded-lg border border-border bg-surface px-2.5 py-1.5 font-mono text-[11px] text-text-2 transition hover:border-accent/45 hover:text-accent-text"
                >
                  填回问题重跑
                </button>
              )}
              {topScannerHit && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    onTriggerRun(
                      topScannerHit.symbol,
                      `@${topScannerHit.symbol} 雷达发现 ${topScannerHit.tags?.[0] || topScannerHit.preset_id || "全市场异动"} (放量 ${topScannerHit.volume_ratio.toFixed(1)}x)，请评估 4H 突破持续性与回测可行性`
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-bull/35 bg-bull-soft px-3 py-1.5 font-mono text-[11px] font-semibold text-bull transition hover:bg-bull/20 disabled:opacity-50"
                >
                  <Radar className="size-3.5" />
                  辩论雷达Top ({topScannerHit.symbol})
                </button>
              )}
              <SpecularButton
                size="sm"
                tint="#e5a93c"
                tintOpacity={0.28}
                disabled={busy}
                onClick={() =>
                  onTriggerRun(
                    activeSymbol,
                    `@${activeSymbol} 基于 ${meta.label} 规则与当前结构，启动多 Agent 交叉辩论并输出 DSL 策略`
                  )
                }
              >
                <Sparkles className="size-3.5" />
                立即推演 {activeSymbol}
              </SpecularButton>
            </div>
          </div>

          {/* Unified Active Mission Question + Single Master Progress Strip */}
          <div className="mt-3.5 space-y-2 rounded-xl border border-border bg-surface px-4 py-3">
            {resolvedPrompt && (
              <div className="flex items-baseline gap-2 border-b border-border pb-2 text-xs">
                <span className="shrink-0 font-mono text-[10.5px] uppercase tracking-[0.06em] text-accent-text">
                  研究议题
                </span>
                <span className="min-w-0 flex-1 text-text">{resolvedPrompt}</span>
              </div>
            )}
            <ThoughtLine
              working={isRunWorking}
              label={`多智能体协同推演中 · ${activeSymbol} (${resolvedModel} · ${analysts.length} 席取证 + ${debateRounds} 轮对抗)…`}
              doneLabel={
                focusedRun
                  ? focusedRun.status === "failed" || focusedRun.status === "degraded"
                    ? `推演异常 #${focusedRun.id} ${focusedRun.symbol}（模型返回降级或失败）`
                    : `已完成 #${focusedRun.id} ${focusedRun.symbol} 多智能体 DAG 推理`
                  : "Multi-Agent DAG 拓扑链路就绪"
              }
              steps={traceSteps}
              collapseOnSettle={false}
              color={isDark ? "#eef0f3" : "#0f172a"}
              glyphColor={isDark ? "#e5a93c" : "#c26d0b"}
              fontSize={13}
              showTimer
            />
          </div>
        </>
      )}

      {/* Main 12-Col Layout: 7-Col @xyflow/react DAG + 5-Col Synchronized Agent Inspector */}
      <div className={cn("grid grid-cols-1 gap-4 xl:grid-cols-12", !embedded && "mt-3.5")}>
        <div className="space-y-2.5 xl:col-span-7">
          {/* Interactive Reasoning Stage Scrubber */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface px-3 py-2">
            <span className="font-mono text-[10.5px] text-text-2">
              推演阶段焦点（点击节点或切换阶段高亮因果数据流）：
            </span>
            <div className="flex flex-wrap items-center gap-1 font-mono text-[10.5px]">
              {STAGE_SCRUBBER.map((st) => {
                const active = stageFilter === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      setStageFilter(st.id);
                      if (st.leadNode) setSelectedNodeId(st.leadNode);
                    }}
                    className={cn(
                      "rounded-md px-2.5 py-1 transition",
                      active
                        ? "bg-accent font-semibold text-on-accent"
                        : "border border-border bg-card text-text-2 hover:border-accent/45 hover:text-accent-text"
                    )}
                  >
                    {st.label}
                  </button>
                );
              })}
            </div>
          </div>

          <AgentExecutionGraph
            selectedNodeId={selectedNodeId}
            onSelectNode={setSelectedNodeId}
            nodeSummaries={nodeSummaries}
            stageFilter={stageFilter}
          />
          <div className="flex flex-wrap items-center justify-between gap-2 px-1 font-mono text-[10.5px] text-text-2">
            <span className="flex items-center gap-1.5">
              <Cpu className="size-3.5 text-accent-text" />
              实时工具遥测：
            </span>
            <div className="flex flex-wrap gap-1.5">
              <CallChip
                icon="search"
                name="market_snapshot"
                argument={`${focusMeta.shortLabel}:${activeSymbol}`}
                status={toolStatus(1)}
                expectedMs={900}
                showTimer={false}
                size={24}
                surfaceColor={isDark ? "#141821" : "#f0f2f5"}
                color={isDark ? "#cbd5e1" : "#334155"}
              />
              <CallChip
                icon="terminal"
                name="manipulation_guard"
                argument="L1-L5-audit"
                status={toolStatus(2)}
                expectedMs={1200}
                showTimer={false}
                size={24}
                surfaceColor={isDark ? "#141821" : "#f0f2f5"}
                color={isDark ? "#cbd5e1" : "#334155"}
              />
              <CallChip
                icon="file"
                name="rag_memory"
                argument={`rounds:${debateRounds}`}
                status={toolStatus(3)}
                expectedMs={1400}
                showTimer={false}
                size={24}
                surfaceColor={isDark ? "#141821" : "#f0f2f5"}
                color={isDark ? "#cbd5e1" : "#334155"}
              />
            </div>
          </div>
        </div>

        {/* Synchronized Right 5-Col Agent Inspector */}
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-surface p-4 xl:col-span-5">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2 border-b border-border pb-3">
              <div>
                <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-accent-text">
                  <Bot className="size-3.5" />
                  NODE INSPECTOR · 节点详情检验
                </div>
                <div className="mt-1 font-display text-[17px] font-bold text-text">
                  {selectedMeta.title}
                </div>
                <div className="font-mono text-[10.5px] text-text-2">
                  {selectedMeta.role}
                </div>
              </div>
              <span className="rounded-md border border-border bg-card px-2.5 py-1 font-mono text-[10.5px] font-semibold text-text-2">
                {nodeSummaries[selectedNodeId].status === "done"
                  ? "已产出结论"
                  : nodeSummaries[selectedNodeId].status === "running"
                  ? "当前阶段"
                  : isRunWorking
                  ? "待上游汇总"
                  : nodeSummaries[selectedNodeId].status === "error"
                  ? "推演异常"
                  : nodeSummaries[selectedNodeId].status === "muted"
                  ? "席位未启用"
                  : "待命就绪"}
              </span>
            </div>

            <div className="rounded-xl border border-border bg-card p-3.5">
              <div className="mb-1.5 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-text-2">
                <Activity className="size-3.5 text-accent-text" />
                当前节点推演依据 &amp; 结论摘要
              </div>
              <div className="min-h-[68px] text-[13px] leading-relaxed text-text">
                <TextType
                  key={`${selectedNodeId}-${focusedRun?.id ?? "idle"}-${focusedRun?.status ?? "none"}-${report?.summary?.slice(0, 24) ?? "noreport"}`}
                  text={selectedDetailText}
                  typingSpeed={14}
                  loop={false}
                  showCursor={false}
                />
              </div>
              <p className="mt-2.5 border-t border-border pt-2 text-[11px] leading-snug text-text-2">
                {selectedMeta.desc}
              </p>
            </div>

            {/* Compact Dual Stance Strip */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setSelectedNodeId("bull")}
                className={cn(
                  "rounded-lg border p-2.5 text-left transition",
                  selectedNodeId === "bull"
                    ? "border-bull/60 bg-bull-soft/75"
                    : "border-bull/25 bg-card hover:border-bull/50"
                )}
              >
                <div className="flex items-center justify-between font-mono text-[10.5px] font-semibold text-bull">
                  <span className="flex items-center gap-1">
                    <TrendingUp className="size-3" /> BULL 多头
                  </span>
                  <span>
                    {bullOp ? `${Math.round((bullOp[1].confidence ?? 0.65) * 100)}%` : "WAIT"}
                  </span>
                </div>
                <div className="mt-1 truncate text-[11px] text-text-2">
                  {bullOp?.[1]?.reasoning || "顺势突破与赔率评估"}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSelectedNodeId("bear")}
                className={cn(
                  "rounded-lg border p-2.5 text-left transition",
                  selectedNodeId === "bear"
                    ? "border-bear/60 bg-bear-soft/75"
                    : "border-bear/25 bg-card hover:border-bear/50"
                )}
              >
                <div className="flex items-center justify-between font-mono text-[10.5px] font-semibold text-bear">
                  <span className="flex items-center gap-1">
                    <TrendingDown className="size-3" /> BEAR 空头
                  </span>
                  <span>
                    {bearOp ? `${Math.round((bearOp[1].confidence ?? 0.55) * 100)}%` : "GUARD"}
                  </span>
                </div>
                <div className="mt-1 truncate text-[11px] text-text-2">
                  {bearOp?.[1]?.reasoning || "回撤边界与骗炮质疑"}
                </div>
              </button>
            </div>
          </div>

          {/* Verdict & Action Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/25 bg-card p-3">
            <div className="flex items-center gap-3">
              <CometDial
                value={isRunWorking ? 0 : confPct}
                min={0}
                max={100}
                size={60}
                thickness={5}
                accent={isRunWorking ? (isDark ? "#e5a93c" : "#c26d0b") : (isDark ? "#14c878" : "#059669")}
                ink={isDark ? "#eef0f3" : "#0f172a"}
                trackColor={isDark ? "#1c222e" : "#e2e6ed"}
                unit="%"
                label="置信"
                disabled
              />
              <div>
                <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-text-2">
                  <Scale className="size-3 text-accent-text" /> 最终仲裁
                </div>
                <div className="mt-0.5 font-display text-[17px] font-bold text-accent-text">
                  {isRunWorking ? "等待裁决" : report?.rating || focusedRun?.rating || "STANDBY"}
                </div>
                <div className="font-mono text-[10px] text-text-2">
                  {focusedRun ? `Run #${focusedRun.id} · ${focusedRun.symbol} (${resolvedModel})` : `待推演 · ${activeSymbol}`}
                </div>
              </div>
            </div>

            {!embedded && (
              <div className="flex flex-col gap-1.5">
                {focusedRun && (focusedRun.status === "completed" || focusedRun.status === "degraded") && (
                  <VoltButton size="sm" variant="primary" onClick={() => onExpandRun(focusedRun.id)}>
                    展开四层研报 <ChevronRight className="size-3.5" />
                  </VoltButton>
                )}
                <VoltButton
                  size="sm"
                  variant="secondary"
                  onClick={() => navigate(`/factory?tab=compose&keyword=${encodeURIComponent(activeSymbol)}`)}
                >
                  <Code2 className="size-3.5" /> 前往策略工坊
                </VoltButton>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between text-[10.5px] text-text-3">
            <span>AI 输出严格隔离事实与观点，需人工核验后入仓</span>
            <ShieldAlert className="size-3.5" />
          </div>
        </div>
      </div>
    </VoltCard>
  );
}
