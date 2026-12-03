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
import StatusMark from "@/components/StatusMark";
import ThoughtLine from "@/components/ThoughtLine";
import TextType from "@/components/reactbits/TextType/TextType";
import SpecularButton from "@/components/SpecularButton";
import { VoltButton } from "@/components/shell/VoltButton";
import { VoltCard } from "@/components/shell/VoltCard";
import { useResearchReport, useScannerHits } from "@/lib/hooks";
import { symbolMatchesMarket, useMarketScope } from "@/lib/market";
import type { AIResearchRun } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  AgentExecutionGraph,
  type AgentNodeId,
  type AgentNodeStatus,
} from "./AgentExecutionGraph";

interface AIReasoningTheaterProps {
  runs: AIResearchRun[];
  activeRunId: number | null;
  busy: boolean;
  effort: string;
  debateRounds: number;
  analysts: string[];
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

export function AIReasoningTheater({
  runs,
  activeRunId,
  busy,
  effort,
  debateRounds,
  analysts,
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
    busy || focusedRun?.status === "running" || focusedRun?.status === "pending";

  const { data: report } = useResearchReport(
    focusedRun && focusedRun.status === "completed" ? focusedRun.id : null
  );

  const [selectedNodeId, setSelectedNodeId] = useState<AgentNodeId>("judge");
  const [liveTick, setLiveTick] = useState(0);

  useEffect(() => {
    if (!isRunWorking) {
      setLiveTick(focusedRun?.status === "completed" ? 4 : 0);
      if (focusedRun?.status === "completed") setSelectedNodeId("judge");
      return;
    }
    setLiveTick(1);
    const id = window.setInterval(() => {
      setLiveTick((prev) => {
        const next = prev >= 4 ? 4 : prev + 1;
        if (next === 1) setSelectedNodeId("market");
        else if (next === 2) setSelectedNodeId("bull");
        else if (next === 3) setSelectedNodeId("bear");
        else setSelectedNodeId("judge");
        return next;
      });
    }, 1100);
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

  const confPct = report
    ? Math.round((report.confidence ?? 0) * 100)
    : Math.round((focusedRun?.confidence ?? 0) * 100);

  const nodeSummaries = useMemo<
    Record<AgentNodeId, { status: AgentNodeStatus; metric: string }>
  >(() => {
    const isCompleted = focusedRun?.status === "completed";
    const isFailed = focusedRun?.status === "failed";
    const enabled = (key: string) => analysts.includes(key);

    const resolve = (
      activeAt: number,
      doneAt: number,
      agentKey?: string
    ): AgentNodeStatus => {
      if (agentKey && !enabled(agentKey)) return "muted";
      if (isFailed) return "error";
      if (isCompleted) return "done";
      if (isRunWorking) {
        if (liveTick >= doneAt) return "done";
        if (liveTick >= activeAt) return "running";
        return "standby";
      }
      return "standby";
    };

    const bullConf = bullOp ? `${Math.round((bullOp[1].confidence ?? 0.65) * 100)}%` : "Standby";
    const bearConf = bearOp ? `${Math.round((bearOp[1].confidence ?? 0.55) * 100)}%` : "Standby";
    const verdictRating = report?.rating || focusedRun?.rating || "WAIT";

    return {
      market: {
        status: resolve(1, 2, "market"),
        metric: report?.facts?.[0]?.slice(0, 26) || `${activeSymbol} · 结构/ATR 快照`,
      },
      news: {
        status: resolve(1, 2, "news"),
        metric: report?.evidence?.[0]?.slice(0, 26) || `${meta.shortLabel} 事件与 RAG 历史比对`,
      },
      social: {
        status: resolve(1, 2, "social"),
        metric: enabled("social") ? "X 舆情与拥挤度斜率跟踪" : "未勾选社交席位",
      },
      radar: {
        status: resolve(1, 2, "fundamentals"),
        metric: report?.risk_level ? `风险评级: ${report.risk_level}` : "5层操纵防骗炮扫描门禁",
      },
      bull: {
        status: resolve(2, 3),
        metric: bullOp ? `多头信念 ${bullConf} · 顺势论据` : `待验证顺势盈亏比 (${activeSymbol})`,
      },
      bear: {
        status: resolve(2, 3),
        metric: bearOp ? `空头挑战 ${bearConf} · 防御审视` : "流动性枯竭与回撤边界质询",
      },
      judge: {
        status: resolve(3, 4),
        metric: isCompleted
          ? `${verdictRating} · 校准置信 ${confPct}%`
          : `${debateRounds} 轮对抗辩论综合仲裁`,
      },
      dsl: {
        status: resolve(4, 5),
        metric: report?.direction
          ? `信号 ${report.direction.toUpperCase()} · 可导出回测`
          : "四层隔离研报 & Rule DSL 草案",
      },
    };
  }, [
    focusedRun,
    analysts,
    isRunWorking,
    liveTick,
    bullOp,
    bearOp,
    report,
    activeSymbol,
    meta.shortLabel,
    confPct,
    debateRounds,
  ]);

  const traceSteps = useMemo(() => {
    if (isRunWorking) {
      return [
        `[DAG Step 1] 并行唤醒 ${analysts.length} 席分析师抽取 ${activeSymbol} (${meta.shortLabel}) 多维证据…`,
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
      `DAG 执行图已就绪：点击左侧任意智能体节点可预览其职责与输入边界（当前域：${meta.label} · ${activeSymbol}）。`,
      `推理深度「${effort}」将驱动 ${analysts.length} 席并行取证 + ${debateRounds} 轮多空对抗 + Judge 仲裁。`,
    ];
  }, [isRunWorking, analysts.length, activeSymbol, meta.shortLabel, meta.label, debateRounds, effort, report, confPct]);

  const selectedDetailText = useMemo(() => {
    switch (selectedNodeId) {
      case "market":
        return (
          report?.facts?.[0] ||
          `检查 ${activeSymbol} 在 ${meta.label} 的关键 Order Block / FVG 结构位、ATR 波动分位及流动性深度，形成无偏客观事实底座。`
        );
      case "news":
        return (
          report?.evidence?.[0] ||
          `检索 ${meta.shortLabel} 板块近期突发新闻催化，并在 RAG 向量库比对历史上类似波动区间后的胜率分布。`
        );
      case "social":
        return (
          report?.evidence?.[1] ||
          `追踪 X/社媒对该标的的情绪极性与讨论斜率，区分早期温和建仓信号与尾部FOMO过热噪音。`
        );
      case "radar":
        return (
          report?.risk_warning ||
          `串联「全景雷达」A–E 5维特征，拦截存在假突破插针、盘口虚假挂单墙及资金费率极端拥挤的高危标的。`
        );
      case "bull":
        return (
          bullOp?.[1]?.reasoning ||
          `主张 ${activeSymbol} 顺势多头/突破收益空间，梳理突破确认位、分批止盈目标与最优盈亏比路径。`
        );
      case "bear":
        return (
          bearOp?.[1]?.reasoning ||
          `针对多头论据发起反证：核验失效止损距、突发黑天鹅相关性共振与 ${meta.settlement} 约束下的流动性折价。`
        );
      case "judge":
        return (
          report?.model_interpretation ||
          focusedRun?.final_decision ||
          `综合 ${debateRounds} 轮正反辩论得分后由主理裁决官仲裁，避免单一视角盲区，校准最终评级与置信区间。`
        );
      case "dsl":
        return (
          report?.trading_implication ||
          `输出严格隔离的四层结构化研报，并生成可点击「导入回测」的 JSON DSL 规则草案，人工确认后方可进场。`
        );
    }
  }, [selectedNodeId, report, activeSymbol, meta.label, meta.shortLabel, meta.settlement, bullOp, bearOp, focusedRun?.final_decision, debateRounds]);

  const toolStatus = (threshold: number) => {
    if (!focusedRun && !isRunWorking) return "idle" as const;
    if (focusedRun?.status === "failed") return "error" as const;
    if (focusedRun?.status === "completed") return "done" as const;
    return liveTick >= threshold ? ("done" as const) : ("running" as const);
  };

  const selectedMeta = NODE_META[selectedNodeId];

  return (
    <VoltCard className="overflow-hidden border-[#e5a93c]/25 bg-[#0d1017] p-5">
      {/* Top Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="relative flex h-2.5 w-2.5 items-center justify-center">
            {isRunWorking && (
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#e5a93c] opacity-75" />
            )}
            <span
              className={cn(
                "relative inline-flex h-2 w-2 rounded-full",
                isRunWorking
                  ? "bg-[#e5a93c]"
                  : focusedRun?.status === "completed"
                  ? "bg-[#14c878]"
                  : "bg-[#60a5fa]"
              )}
            />
          </span>
          <span className="font-mono text-[11px] font-bold uppercase tracking-[0.1em] text-white">
            Multi-Agent 拓扑推理执行图 (Live DAG)
          </span>
          <span className="rounded-md border border-[#e5a93c]/30 bg-[#e5a93c]/10 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[#f3c368]">
            {meta.shortLabel} · {activeSymbol}
          </span>
          <span className="rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 font-mono text-[10.5px] text-[#949ba6]">
            {effort} · {debateRounds}轮辩论 · 点击节点检视详情
          </span>
          <StatusMark
            status={isRunWorking ? "running" : focusedRun?.status === "failed" ? "failed" : "done"}
            size={15}
            color={isRunWorking ? "#e5a93c" : focusedRun?.status === "failed" ? "#ef455a" : "#14c878"}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#14c878]/35 bg-[#14c878]/10 px-3 py-1.5 font-mono text-[11px] font-semibold text-[#14c878] transition hover:bg-[#14c878]/20 disabled:opacity-50"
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

      {/* Live ThoughtLine Strip */}
      <div className="mt-3.5 rounded-xl border border-white/[0.07] bg-[#090b10] px-4 py-2.5">
        <ThoughtLine
          working={isRunWorking}
          label={`多智能体 DAG 并行协同：${analysts.length} 席取证 → 多空辩论 → 主理裁决 (${activeSymbol})…`}
          doneLabel={
            focusedRun
              ? `已完成 #${focusedRun.id} ${focusedRun.symbol} 多智能体 DAG 推理`
              : "Multi-Agent DAG 拓扑链路就绪"
          }
          steps={traceSteps}
          collapseOnSettle={false}
          color="#eef0f3"
          glyphColor="#e5a93c"
          fontSize={13}
          showTimer
        />
      </div>

      {/* Main 12-Col Layout: 7-Col @xyflow/react DAG + 5-Col Synchronized Agent Inspector */}
      <div className="mt-3.5 grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="space-y-2.5 xl:col-span-7">
          <AgentExecutionGraph
            selectedNodeId={selectedNodeId}
            onSelectNode={setSelectedNodeId}
            nodeSummaries={nodeSummaries}
          />
          <div className="flex flex-wrap items-center justify-between gap-2 px-1 font-mono text-[10.5px] text-[#949ba6]">
            <span className="flex items-center gap-1.5">
              <Cpu className="size-3.5 text-[#e5a93c]" />
              实时工具遥测：
            </span>
            <div className="flex flex-wrap gap-1.5">
              <CallChip
                icon="search"
                name="market_snapshot"
                argument={`${meta.shortLabel}:${activeSymbol}`}
                status={toolStatus(1)}
                expectedMs={900}
                size={24}
                surfaceColor="#141821"
                color="#cbd5e1"
              />
              <CallChip
                icon="terminal"
                name="manipulation_guard"
                argument="L1-L5-audit"
                status={toolStatus(2)}
                expectedMs={1200}
                size={24}
                surfaceColor="#141821"
                color="#cbd5e1"
              />
              <CallChip
                icon="file"
                name="rag_memory"
                argument={`rounds:${debateRounds}`}
                status={toolStatus(3)}
                expectedMs={1400}
                size={24}
                surfaceColor="#141821"
                color="#cbd5e1"
              />
            </div>
          </div>
        </div>

        {/* Synchronized Right 5-Col Agent Inspector */}
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#0a0d13] p-4 xl:col-span-5">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2 border-b border-white/[0.06] pb-3">
              <div>
                <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-[#e5a93c]">
                  <Bot className="size-3.5" />
                  NODE INSPECTOR · 节点详情检验
                </div>
                <div className="mt-1 font-display text-[17px] font-bold text-white">
                  {selectedMeta.title}
                </div>
                <div className="font-mono text-[10.5px] text-[#949ba6]">
                  {selectedMeta.role}
                </div>
              </div>
              <span className="rounded-md border border-white/[0.1] bg-[#141821] px-2.5 py-1 font-mono text-[10.5px] font-semibold text-[#e5a93c]">
                {nodeSummaries[selectedNodeId].status === "done"
                  ? "已产出结论"
                  : nodeSummaries[selectedNodeId].status === "running"
                  ? "推理运行中"
                  : nodeSummaries[selectedNodeId].status === "muted"
                  ? "席位未启用"
                  : "待命就绪"}
              </span>
            </div>

            <div className="rounded-xl border border-white/[0.07] bg-[#10141d] p-3.5">
              <div className="mb-1.5 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-[#949ba6]">
                <Activity className="size-3.5 text-[#e5a93c]" />
                当前节点推演依据 &amp; 结论摘要
              </div>
              <div className="min-h-[68px] text-[13px] leading-relaxed text-[#e2e8f0]">
                <TextType
                  key={`${selectedNodeId}-${focusedRun?.id ?? "idle"}`}
                  text={selectedDetailText}
                  typingSpeed={14}
                  loop={false}
                  showCursor={false}
                />
              </div>
              <p className="mt-2.5 border-t border-white/[0.05] pt-2 text-[11px] leading-snug text-[#949ba6]">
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
                    ? "border-[#14c878]/60 bg-[#0d1914]"
                    : "border-[#14c878]/20 bg-[#09120e] hover:border-[#14c878]/45"
                )}
              >
                <div className="flex items-center justify-between font-mono text-[10.5px] font-semibold text-[#14c878]">
                  <span className="flex items-center gap-1">
                    <TrendingUp className="size-3" /> BULL 多头
                  </span>
                  <span>
                    {bullOp ? `${Math.round((bullOp[1].confidence ?? 0.65) * 100)}%` : "WAIT"}
                  </span>
                </div>
                <div className="mt-1 truncate text-[11px] text-[#b8c4be]">
                  {bullOp?.[1]?.reasoning || "顺势突破与赔率评估"}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSelectedNodeId("bear")}
                className={cn(
                  "rounded-lg border p-2.5 text-left transition",
                  selectedNodeId === "bear"
                    ? "border-[#ef455a]/60 bg-[#1c0c12]"
                    : "border-[#ef455a]/20 bg-[#130a0d] hover:border-[#ef455a]/45"
                )}
              >
                <div className="flex items-center justify-between font-mono text-[10.5px] font-semibold text-[#ef455a]">
                  <span className="flex items-center gap-1">
                    <TrendingDown className="size-3" /> BEAR 空头
                  </span>
                  <span>
                    {bearOp ? `${Math.round((bearOp[1].confidence ?? 0.55) * 100)}%` : "GUARD"}
                  </span>
                </div>
                <div className="mt-1 truncate text-[11px] text-[#cbb6ba]">
                  {bearOp?.[1]?.reasoning || "回撤边界与骗炮质疑"}
                </div>
              </button>
            </div>
          </div>

          {/* Verdict & Action Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e5a93c]/20 bg-[#121620] p-3">
            <div className="flex items-center gap-3">
              <CometDial
                value={confPct || 68}
                min={0}
                max={100}
                size={60}
                thickness={5}
                accent="#14c878"
                ink="#eef0f3"
                unit="%"
                label="置信"
                disabled
              />
              <div>
                <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-[#949ba6]">
                  <Scale className="size-3 text-[#e5a93c]" /> 最终仲裁
                </div>
                <div className="mt-0.5 font-display text-[17px] font-bold text-[#e5a93c]">
                  {report?.rating || focusedRun?.rating || "STANDBY"}
                </div>
                <div className="font-mono text-[10px] text-[#949ba6]">
                  {focusedRun ? `Run #${focusedRun.id} · ${focusedRun.symbol}` : `待推演 · ${activeSymbol}`}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              {focusedRun && (
                <VoltButton size="sm" variant="primary" onClick={() => onExpandRun(focusedRun.id)}>
                  展开四层研报 <ChevronRight className="size-3.5" />
                </VoltButton>
              )}
              <VoltButton
                size="sm"
                variant="secondary"
                onClick={() => navigate(`/factory?tab=compose&keyword=${encodeURIComponent(activeSymbol)}`)}
              >
                <Code2 className="size-3.5" /> 转为 DSL 回测
              </VoltButton>
            </div>
          </div>

          <div className="flex items-center justify-between text-[10.5px] text-[#6b7280]">
            <span>AI 输出严格隔离事实与观点，需人工核验后入仓</span>
            <ShieldAlert className="size-3.5" />
          </div>
        </div>
      </div>
    </VoltCard>
  );
}
