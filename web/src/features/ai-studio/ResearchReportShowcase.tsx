import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import {
 Activity,
 ArrowRight,
 ArrowUpRight,
 CheckCircle2,
 ChevronDown,
 ChevronRight,
 Code2,
 Network,
 Newspaper,
 Radio,
 RotateCcw,
 Scale,
 ShieldAlert,
 Sparkles,
 TrendingDown,
 TrendingUp,
} from "lucide-react";
import { ObsidianModal } from "@/components/shell/ObsidianModal";
import { SymbolIcon } from "@/components/shell/SymbolIcon";
import { VoltButton } from "@/components/shell/VoltButton";
import {
 useConfirmStrategyDraft,
 useGenerateStrategyDraft,
 usePublishResearchSignal,
 useResearchCandidates,
 useResearchReport,
} from "@/lib/hooks";
import { inferMarketFromSymbol, MARKET_METAS, type MarketScopeId } from "@/lib/market";
import { useToast } from "@/lib/toast";
import { useTheme } from "@/theme/ThemeProvider";
import type { AIResearchRun, AgentOpinion, StrategyDraftResponse } from "@/lib/types";
import { cn } from "@/lib/utils";
import { AIReasoningTheater } from "./AIReasoningTheater";
import { LiveReasoningPipeline, ReasoningReplayTimeline } from "./ReasoningProcessPanel";

interface ResearchReportShowcaseProps {
 runs: AIResearchRun[];
 focusedRun: AIResearchRun | null;
 busy: boolean;
 effort: string;
 debateRounds: number;
 riskRounds: number;
 analysts: string[];
 activePrompt: string;
 activeModel: string;
 onRefillPrompt: (promptText: string) => void;
 onTriggerRun: (symbol: string, promptText?: string) => void;
}

const RATING_LABEL: Record<string, { zh: string; tone: "bull" | "bear" | "warn" }> = {
 buy: { zh: "买入做多", tone: "bull" },
 overweight: { zh: "偏多增持", tone: "bull" },
 hold: { zh: "观望持有", tone: "warn" },
 underweight: { zh: "偏空减持", tone: "bear" },
 sell: { zh: "卖出避险", tone: "bear" },
};

const STANCE_BADGE: Record<string, { label: string; cls: string }> = {
 bullish: { label: "看多", cls: "border-bull/35 bg-bull-soft text-bull" },
 buy: { label: "看多", cls: "border-bull/35 bg-bull-soft text-bull" },
 long: { label: "看多", cls: "border-bull/35 bg-bull-soft text-bull" },
 bearish: { label: "看空", cls: "border-bear/35 bg-bear-soft text-bear" },
 sell: { label: "看空", cls: "border-bear/35 bg-bear-soft text-bear" },
 short: { label: "看空", cls: "border-bear/35 bg-bear-soft text-bear" },
 cautious: { label: "谨慎", cls: "border-accent/35 bg-accent-soft text-accent-text" },
 neutral: { label: "中性", cls: "border-border bg-surface text-text-2" },
};

function getStanceMeta(stance: string) {
 const k = (stance || "neutral").toLowerCase();
 for (const [key, val] of Object.entries(STANCE_BADGE)) {
 if (k.includes(key)) return val;
  }
 return STANCE_BADGE.neutral;
}

export function ResearchReportShowcase({
 runs,
 focusedRun,
 busy,
 effort,
 debateRounds,
 riskRounds,
 analysts,
 activePrompt,
 activeModel,
 onRefillPrompt,
 onTriggerRun,
}: ResearchReportShowcaseProps) {
 const navigate = useNavigate();
 const { notify } = useToast();
 const { isDark } = useTheme();
 const [viewMode, setViewMode] = useState<"brief" | "dag">("brief");
 const [draft, setDraft] = useState<StrategyDraftResponse | null>(null);
 const [confirmedStrategyId, setConfirmedStrategyId] = useState<string | null>(null);
 const [showDraftJson, setShowDraftJson] = useState(false);

 const isRunWorking =
 focusedRun?.status === "running" ||
 focusedRun?.status === "pending" ||
    (busy && !focusedRun);

 const shouldLoadReport =
 focusedRun != null && (focusedRun.status === "completed" || focusedRun.status === "degraded");
 const { data: report, isLoading: reportLoading } = useResearchReport(
 shouldLoadReport ? focusedRun.id : null
  );
 const { data: candidates } = useResearchCandidates(
 focusedRun?.status === "completed" ? focusedRun.id : null
  );

 const publishSignal = usePublishResearchSignal();
 const generateDraft = useGenerateStrategyDraft();
 const confirmDraft = useConfirmStrategyDraft();

 const resolvedSymbol = focusedRun?.symbol ?? "—";
 const isMacroRun = resolvedSymbol === "MACRO" || resolvedSymbol === "ALL-MARKET" || focusedRun?.asset_type === "macro";
 const marketId: MarketScopeId =
 focusedRun?.asset_type && focusedRun.asset_type in MARKET_METAS
      ? (focusedRun.asset_type as MarketScopeId)
      : focusedRun?.symbol
      ? inferMarketFromSymbol(focusedRun.symbol)
      : "all";
 const marketMeta = MARKET_METAS[marketId] ?? MARKET_METAS.all;
 const primaryCandidate = candidates?.[0] ?? null;

 const handleOpenDraftModal = (candidateId: string) => {
 setConfirmedStrategyId(null);
 generateDraft.mutate(
      { candidateId },
      {
 onSuccess: (res) => {
 setDraft(res);
 if (!res.dsl_valid) {
 notify("策略规则存在校验警告", "请查看弹窗中的校验提示并调整", "amber");
          }
        },
 onError: (e) =>
 notify("生成策略规则失败", e instanceof Error ? e.message : "请检查模型配置", "bear"),
      }
    );
  };

 const displayPrompt =
    (typeof focusedRun?.runtime_config?.user_prompt === "string" && focusedRun.runtime_config.user_prompt) ||
 activePrompt ||
    "";
 const displayModel =
    (typeof focusedRun?.runtime_config?.llm_provider === "string" && focusedRun.runtime_config.llm_provider) ||
 activeModel ||
    "deepseek";
 const displayTimeframe =
    (typeof focusedRun?.runtime_config?.timeframe === "string" && focusedRun.runtime_config.timeframe) ||
 report?.timeframe ||
    "1d";

 const opinions = useMemo(() => Object.entries(report?.agent_opinions ?? {}), [report]);
 const bullEntry = opinions.find(
    ([role, op]) => role.toLowerCase().includes("bull") || String(op.stance).toLowerCase().includes("bull")
  );
 const bearEntry = opinions.find(
    ([role, op]) => role.toLowerCase().includes("bear") || String(op.stance).toLowerCase().includes("bear")
  );
 const analystCards: Array<{ key: string; title: string; op?: AgentOpinion }> = [
    { key: "market", title: "行情与技术结构", op: report?.agent_opinions?.market },
    { key: "news", title: "新闻与事件催化", op: report?.agent_opinions?.news },
    { key: "social", title: "社媒与资金情绪", op: report?.agent_opinions?.social },
    { key: "fundamentals", title: "基本面与风控审计", op: report?.agent_opinions?.fundamentals },
 ];

 const ratingKey = (report?.rating || focusedRun?.rating || "hold").toLowerCase();
 const ratingMeta = RATING_LABEL[ratingKey] ?? { zh: report?.rating || "中性观望", tone: "warn" as const };
 const confPct = Math.round(((report?.confidence ?? focusedRun?.confidence) ?? 0) * 100);
 const uncertPct = Math.round((report?.uncertainty ?? 0.5) * 100);

  const bullScore = bullEntry ? Math.round((bullEntry[1].confidence ?? 0.5) * 100) : 50;

  const orchTrace = useMemo(() => {
    const raw = focusedRun?.runtime_config?.orchestration_trace;
    if (!raw || typeof raw !== "object") return null;
    return raw as {
      engine?: string;
      skills_applied?: string[];
      tool_calls?: Array<{
        evidence_id: string;
        tool: string;
        agent: string;
        summary: string;
        latency_ms: number;
      }>;
      debate_transcript?: Array<{
        round: number;
        speaker: string;
        label: string;
        stance: string;
        content: string;
      }>;
      total_tokens?: number;
      total_latency_ms?: number;
    };
  }, [focusedRun]);
 const bearScore = bearEntry ? Math.round((bearEntry[1].confidence ?? 0.5) * 100) : 50;
 const scoreSum = Math.max(1, bullScore + bearScore);
 const bullSharePct = Math.round((bullScore / scoreSum) * 100);

 const sectorAnchors = useMemo(() => {
 const live = (focusedRun?.runtime_config as Record<string, unknown> | undefined)?.live_stage as
      | Record<string, unknown>
      | undefined;
 const snap = live?.market_snapshot as Record<string, unknown> | undefined;
 const raw = snap?.anchors;
 return Array.isArray(raw)
      ? (raw as Array<{ symbol: string; label?: string; last_close: number; change_pct: number; rsi14?: number }>)
      : [];
  }, [focusedRun]);

  // Empty initial state before any run exists
 if (!focusedRun && !busy) {
 return (
      <div className="flex min-h-[540px] flex-col items-center justify-center rounded-2xl border border-border bg-card p-10 text-center">
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-accent/35 bg-accent-soft text-accent-text">
          <Sparkles className="size-6" />
        </div>
        <h3 className="font-display text-[20px] font-bold text-text">
          输入全市场主题、行业赛道或个股/币种，开启多 Agent 深度研判
        </h3>
        <p className="mt-2 max-w-[56ch] text-[13.5px] leading-relaxed text-text-2">
          支持行业板块成分横截面对比、A股/港股/美股/加密货币聚合分析，协调 4 席分析师与多空辩论，直接输出可带入策略工坊的方向与风控参数。
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          <VoltButton size="sm" onClick={() => onTriggerRun("SECTOR:a_nev_battery", "评估沪深A股新能源与锂电行业当前趋势结构、资金强弱与轮动风险")}>
            试跑：A股新能源行业轮动
          </VoltButton>
          <VoltButton size="sm" variant="secondary" onClick={() => onTriggerRun("SECTOR:us_ai_semi", "分析美股 AI算力与半导体板块整体景气度、龙头分化与多空策略机会")}>
            试跑：美股 AI 半导体赛道
          </VoltButton>
        </div>
      </div>
    );
  }

 return (
    <div className="space-y-4">
      {/* Unified Stage Header: Target + Prompt Headline + View Switcher */}
      <div className="rounded-2xl border border-border bg-card p-5 shadow-card">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <span className="rounded-md border border-accent/35 bg-accent-soft px-2 py-0.5 font-semibold text-accent-text">
                {focusedRun ? `#${focusedRun.id}` : "NEW"} · {isMacroRun ? "MACRO · 全球宏观主题" : resolvedSymbol}
              </span>
              <span className="rounded-md border border-border bg-surface px-2 py-0.5 text-text-2">
                {isMacroRun ? "跨市场聚合 · 宏观与行业轮动" : `${marketMeta.label} · ${marketMeta.settlement}`}
              </span>
              <span className="rounded-md border border-border bg-surface px-2 py-0.5 text-text-3">
                {displayModel} · {displayTimeframe} · 对抗{debateRounds}轮 · 风控{riskRounds}轮
              </span>
            </div>
            <h2 className="font-display text-[19px] font-bold leading-snug text-text">
              {displayPrompt || `${resolvedSymbol} 多智能体投研结构与风险裁决`}
            </h2>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {displayPrompt && !isRunWorking && (
              <button
 type="button"
 onClick={() => onRefillPrompt(displayPrompt)}
 className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 font-mono text-[11px] text-text-2 transition hover:border-accent/45 hover:text-accent-text"
              >
                <RotateCcw className="size-3.5" /> 追问 / 重跑
              </button>
            )}

            {/* Clean View Switcher: Brief Showcase vs Live DAG Graph */}
            <div className="inline-flex rounded-[8px] border border-border bg-surface p-0.5 font-mono text-[11px]">
              <button
 type="button"
 onClick={() => setViewMode("brief")}
 className={cn(
                  "rounded-[6px] px-3 py-1 transition",
 viewMode === "brief"
                    ? "volt-nav-active bg-nav-sel font-semibold text-on-nav-sel"
                    : "text-text-2 hover:text-text"
                )}
              >
                投研简报
              </button>
              <button
 type="button"
 onClick={() => setViewMode("dag")}
 className={cn(
                  "inline-flex items-center gap-1 rounded-[6px] px-3 py-1 transition",
 viewMode === "dag"
                    ? "volt-nav-active bg-nav-sel font-semibold text-on-nav-sel"
                    : "text-text-2 hover:text-text"
                )}
              >
                <Network className="size-3" /> 推演图谱
              </button>
            </div>
          </div>
        </div>

        {/* 7-Seat Multi-Agent Quorum Matrix Bar */}
        <div className="mt-3.5 grid grid-cols-2 gap-1.5 border-t border-border pt-3 sm:grid-cols-4 xl:grid-cols-7">
          {[
            { id: "market", name: "行情结构", op: report?.agent_opinions?.market },
            { id: "news", name: "宏观催化", op: report?.agent_opinions?.news },
            { id: "social", name: "社媒情绪", op: report?.agent_opinions?.social },
            { id: "fundamentals", name: "基本面", op: report?.agent_opinions?.fundamentals },
            { id: "bull", name: "多头席位", op: bullEntry?.[1] },
            { id: "bear", name: "空头反证", op: bearEntry?.[1] },
            {
 id: "judge",
 name: "风控仲裁",
 op: report
                ? {
 stance: ratingKey,
 confidence: report.confidence ?? 0.5,
 reasoning: report.trading_implication || "",
 key_factors: [],
                  }
                : undefined,
            },
 ].map((seat) => {
 const metaSt = seat.op ? getStanceMeta(seat.op.stance) : null;
 const seatPct = seat.op ? Math.round((seat.op.confidence ?? 0.5) * 100) : 0;
 return (
              <div
 key={seat.id}
 className="flex flex-col justify-between gap-1 rounded-lg border border-border bg-surface/85 px-2.5 py-1.5 font-mono text-[11px]"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate font-semibold text-text-2">{seat.name}</span>
                  <span
 className={cn(
                      "rounded px-1 py-0.5 text-[11px] font-bold",
 metaSt ? metaSt.cls : "bg-surface-2 text-text-3"
                    )}
                  >
                    {metaSt ? metaSt.label : isRunWorking ? "推演中" : "待命"}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="h-1 flex-1 overflow-hidden rounded-full bg-surface-2">
                    <div
 className="h-full rounded-full bg-accent transition-all duration-300"
 style={{ width: `${seat.op ? Math.max(12, seatPct) : 8}%` }}
                    />
                  </div>
                  <span className="tnum text-[11px] text-text-3">{seat.op ? `${seatPct}%` : "--"}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Main Content Area: Either Editorial Brief Showcase OR Switchable DAG Graph */}
      <AnimatePresence mode="wait">
        {viewMode === "dag" ? (
          <motion.div
 key="dag-view"
 initial={{ opacity: 0, y: 6 }}
 animate={{ opacity: 1, y: 0 }}
 exit={{ opacity: 0, y: -4 }}
 transition={{ duration: 0.2 }}
          >
            <AIReasoningTheater
 runs={runs}
 activeRunId={focusedRun?.id ?? null}
 busy={busy}
 effort={effort}
 debateRounds={debateRounds}
 riskRounds={riskRounds}
 analysts={analysts}
 activePrompt={displayPrompt}
 activeModel={displayModel}
 embedded
 onRefillPrompt={onRefillPrompt}
 onTriggerRun={onTriggerRun}
 onExpandRun={() => setViewMode("brief")}
            />
          </motion.div>
        ) : (
          <motion.div
 key="brief-view"
 initial={{ opacity: 0, y: 6 }}
 animate={{ opacity: 1, y: 0 }}
 exit={{ opacity: 0, y: -4 }}
 transition={{ duration: 0.2 }}
 className="space-y-4"
          >
            {isRunWorking ? (
              <LiveReasoningPipeline
 run={focusedRun}
 symbol={resolvedSymbol}
 marketMeta={marketMeta}
 modelName={displayModel}
 timeframe={displayTimeframe}
 debateRounds={debateRounds}
 riskRounds={riskRounds}
 analysts={analysts}
 promptText={displayPrompt}
              />
            ) : reportLoading ? (
              <div className="flex justify-center rounded-2xl border border-border bg-card py-14 shadow-card">
                <div className="flex items-center gap-2 rounded-full border border-border bg-surface px-4 py-2 text-[12px] text-text-2">
                  <span className="size-2 animate-pulse rounded-full bg-accent" />
                  <span>加载研报详情…</span>
                </div>
              </div>
            ) : !report ? (
              <div className="rounded-2xl border border-border bg-card p-6 text-[13px] text-text-2 shadow-card">
                {focusedRun?.error_message || focusedRun?.final_decision || "该研究暂无结构化 v2 研报内容，点击上方「追问 / 重跑」可重新生成。"}
              </div>
            ) : (
              <>
                {/* 1. Executive Verdict Hero */}
                <section
 className={cn(
                    "grid grid-cols-1 gap-5 rounded-2xl border p-6 xl:grid-cols-[minmax(0,1.55fr)_330px]",
 isDark
                      ? ratingMeta.tone === "bull"
                        ? "border-bull/30 bg-card"
                        : ratingMeta.tone === "bear"
                        ? "border-bear/30 bg-card"
                        : "border-accent/30 bg-card"
                      : ratingMeta.tone === "bull"
                      ? "border-bull/25 bg-card shadow-card"
                      : ratingMeta.tone === "bear"
                      ? "border-bear/25 bg-card shadow-card"
                      : "border-accent/25 bg-card shadow-card"
                  )}
                >
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center gap-3">
                      <span
 className={cn(
                          "inline-flex items-center gap-2 rounded-xl border px-3.5 py-1.5 font-display text-[17px] font-bold tracking-tight",
 ratingMeta.tone === "bull"
                            ? "border-bull/45 bg-bull/12 text-bull"
                            : ratingMeta.tone === "bear"
                            ? "border-bear/45 bg-bear/12 text-bear"
                            : "border-accent/45 bg-accent-soft text-accent-text"
                        )}
                      >
                        <Scale className="size-4" />
                        {ratingMeta.zh}
                        {report.rating ? ` · ${report.rating}` : ""}
                      </span>
                      {(report.direction || report.risk_level) && (
                        <span className="rounded-lg border border-border bg-surface px-2.5 py-1 font-mono text-[11px] uppercase text-text-2">
                          {[
                            report.direction ? `方向：${report.direction}` : null,
                            report.risk_level ? `风险：${report.risk_level}` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      )}
                    </div>

                    {(() => {
 const rawSummary = report.summary || "";
 const isDegraded =
 focusedRun?.status === "degraded" ||
                        /degraded report|llm call failed|api key/i.test(rawSummary);
 if (isDegraded) {
 return (
                          <div className="space-y-3 rounded-xl border border-warn/35 bg-warn/10 p-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 font-display text-[14.5px] font-bold text-text">
                                <ShieldAlert className="size-4 text-warn" />
                                模型深度推演待联机 · 已保留本地量化结构快照
                              </span>
                              <Link
 to="/settings?tab=connections"
 className="inline-flex items-center gap-1 rounded-md border border-accent/40 bg-card px-2.5 py-1 font-mono text-[11px] font-semibold text-accent-text hover:bg-accent-soft"
                              >
                                配置大模型密钥 <ArrowRight className="size-3" />
                              </Link>
                            </div>
                            <p className="max-w-[68ch] text-[13px] leading-relaxed text-text-2">
                              当前环境未配置可用的上游 LLM 推理密钥（或网络无法访问模型网关），系统已自动降级为保守中立裁决并锁定行情/行业基础锚点；配置模型后点击上方「追问 / 重跑」即可生成完整多空交叉辩论报告。
                            </p>
                          </div>
                        );
                      }
 return (
                        <p className="max-w-[70ch] text-[15px] leading-[1.75] text-text">
                          {rawSummary}
                        </p>
                      );
                    })()}

                    {report.trading_implication && (
                      <div className="flex items-start gap-2.5 rounded-xl border border-border bg-surface/85 px-4 py-3 text-[13px] leading-relaxed text-text-2">
                        <ArrowUpRight className="mt-0.5 size-4 shrink-0 text-accent-text" />
                        <div>
                          <span className="font-semibold text-text">策略与操作含义：</span>
                          {report.trading_implication}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Right Confidence Telemetry + Immediate Actions */}
                  <div className="flex flex-col justify-between gap-4 rounded-xl border border-border bg-card/90 p-4">
                    <div className="space-y-3.5">
                      <div>
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-text-2">研究置信度</span>
                          <span className="tnum font-mono text-[15px] font-bold text-bull">
                            {confPct}%
                          </span>
                        </div>
                        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-2">
                          <div
 className="h-full rounded-full bg-bull transition-all duration-500"
 style={{ width: `${Math.max(4, confPct)}%` }}
                          />
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-text-2">认知不确定性</span>
                          <span className="tnum font-mono text-[15px] font-bold text-accent-text">
                            {uncertPct}%
                          </span>
                        </div>
                        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-2">
                          <div
 className="h-full rounded-full bg-accent transition-all duration-500"
 style={{ width: `${Math.max(4, uncertPct)}%` }}
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-between border-t border-border pt-2.5 text-xs">
                        <span className="text-text-2">参与视角 / 事实锚点</span>
                        <span className="tnum font-mono text-text">
                          {opinions.length} 席观点 · {report.facts?.length ?? 0} 条事实
                        </span>
                      </div>
                    </div>

                    <div className="space-y-2 pt-1">
                      <VoltButton
 size="sm"
 variant="primary"
 disabled={generateDraft.isPending}
 onClick={() => {
 if (primaryCandidate) {
 handleOpenDraftModal(primaryCandidate.id);
                          } else {
 navigate(`/factory?keyword=${encodeURIComponent(isMacroRun ? "SPY" : report.symbol)}`);
                          }
                        }}
 className="w-full justify-center"
                      >
                        <Code2 className="size-3.5" />
                        {generateDraft.isPending ? "正在转换策略规则…" : "一键生成策略并去回测"}
                      </VoltButton>
                      <VoltButton
 size="sm"
 variant="ghost"
 disabled={publishSignal.isPending}
 onClick={() =>
 publishSignal.mutate(report.run_id, {
 onSuccess: () =>
 notify(
                                "已发布为跟踪信号",
                                `研究 #${report.run_id} (${report.symbol}) 已推送至信号中心`,
                                "bull"
                              ),
 onError: (e) =>
 notify("发布失败", e instanceof Error ? e.message : "请确认研究已完成", "bear"),
                          })
                        }
 className="w-full justify-center"
                      >
                        <Radio className="size-3.5" /> 发布为跟踪信号
                      </VoltButton>
                    </div>
                  </div>
                </section>

                {/* 1b. Cross-Sectional Sector / Macro Leaders Anchors (Perplexity Finance style) */}
                {sectorAnchors.length > 0 && (
                  <section className="rounded-2xl border border-border bg-card p-4">
                    <div className="mb-2.5 flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.08em] text-text-2">
                      <span>跨市场 / 行业成分标的横截面对照 ({sectorAnchors.length})</span>
                      <span className="text-accent-text">实时公开行情聚合基准</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                      {sectorAnchors.map((a) => {
 const bull = a.change_pct >= 0;
 return (
                          <div key={a.symbol} className="rounded-xl border border-border bg-surface px-3 py-2 font-mono text-[11px]">
                            <div className="flex items-center justify-between gap-1.5 font-bold text-text">
                              <span className="inline-flex min-w-0 items-center gap-1.5">
                                <SymbolIcon symbol={a.symbol} size={16} />
                                <span className="truncate">{a.symbol}</span>
                              </span>
                              <span className={cn("shrink-0", bull ? "text-bull" : "text-bear")}>
                                {bull ? "+" : ""}
                                {a.change_pct.toFixed(2)}%
                              </span>
                            </div>
                            <div className="mt-1 flex items-center justify-between text-[11px] text-text-3">
                              <span>收 {a.last_close.toFixed(2)}</span>
                              {a.rsi14 != null && <span>RSI {a.rsi14.toFixed(0)}</span>}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* 1c. TradingAgents v3 MCP Tool Evidence Ledger & Mounted Skills */}
                {orchTrace && ((orchTrace.tool_calls?.length ?? 0) > 0 || (orchTrace.skills_applied?.length ?? 0) > 0) && (
                  <section className="rounded-2xl border border-accent/25 bg-card p-4 shadow-card space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/80 pb-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-accent-text">
                          <Sparkles className="size-3.5" />
                          TradingAgents v3 · MCP 工具取证账本 ({orchTrace.tool_calls?.length ?? 0} 项证据)
                        </span>
                        {(orchTrace.skills_applied ?? []).map((sk) => (
                          <span
                            key={sk}
                            className="rounded-full border border-accent/30 bg-accent-soft px-2 py-0.5 font-mono text-[10px] font-medium text-accent-text"
                          >
                            skill:{sk}
                          </span>
                        ))}
                      </div>
                      {orchTrace.total_latency_ms != null && (
                        <span className="tnum font-mono text-[11px] text-text-3">
                          {(orchTrace.total_latency_ms / 1000).toFixed(1)}s
                          {orchTrace.total_tokens ? ` · ${orchTrace.total_tokens.toLocaleString()} tok` : ""}
                        </span>
                      )}
                    </div>

                    {(orchTrace.tool_calls?.length ?? 0) > 0 && (
                      <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                        {orchTrace.tool_calls!.map((tc) => (
                          <div
                            key={`${tc.evidence_id}-${tc.tool}`}
                            className="rounded-xl border border-border/80 bg-surface/65 px-3 py-2 text-[11.5px]"
                          >
                            <div className="flex items-center justify-between gap-2 font-mono text-[10.5px]">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="rounded bg-accent-soft px-1.5 py-0.5 font-bold text-accent-text">
                                  {tc.evidence_id}
                                </span>
                                <span className="truncate font-semibold text-text">{tc.tool}</span>
                                <span className="text-text-3">@{tc.agent}</span>
                              </div>
                              <span className="tnum shrink-0 text-text-3">{tc.latency_ms}ms</span>
                            </div>
                            <p className="mt-1 line-clamp-2 leading-relaxed text-text-2">{tc.summary}</p>
                          </div>
                        ))}
                      </div>
                    )}

                    {(orchTrace.debate_transcript?.length ?? 0) > 0 && (
                      <div className="space-y-2 border-t border-border/80 pt-3">
                        <div className="font-mono text-[11px] font-semibold text-text-2">
                          多空对抗原始交锋实录（{orchTrace.debate_transcript!.length} 轮发言）
                        </div>
                        <div className="space-y-2">
                          {orchTrace.debate_transcript!.map((turn, idx) => {
                            const isBullTurn = turn.speaker === "bull";
                            return (
                              <div
                                key={`${turn.round}-${turn.speaker}-${idx}`}
                                className={cn(
                                  "rounded-xl border px-3.5 py-2.5 text-[12.5px] leading-relaxed",
                                  isBullTurn
                                    ? "border-bull/25 bg-bull/[0.04]"
                                    : "border-bear/25 bg-bear/[0.04]"
                                )}
                              >
                                <div className="mb-1 flex items-center justify-between font-mono text-[11px]">
                                  <span className={cn("font-semibold", isBullTurn ? "text-bull" : "text-bear")}>
                                    第 {turn.round} 轮 · {turn.label}
                                  </span>
                                  <span className="text-text-3">
                                    {isBullTurn ? "顺势立论" : "反方质证 & 事前验尸"}
                                  </span>
                                </div>
                                <p className="whitespace-pre-line text-text">{turn.content}</p>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </section>
                )}

                {/* 2. Bull vs Bear Duel Arena */}
                {(bullEntry || bearEntry) && (
                  <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-card">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
                      <h3 className="font-display text-[15px] font-bold text-text">
                        多空对抗核心交锋
                      </h3>
                      <div className="flex items-center gap-3 font-mono text-[11px]">
                        <span className="text-bull">多头信念 {bullScore}%</span>
                        <div className="flex h-2 w-36 overflow-hidden rounded-full bg-surface-2">
                          <div
 className="h-full bg-bull transition-all duration-500"
 style={{ width: `${bullSharePct}%` }}
                          />
                          <div
 className="h-full bg-bear transition-all duration-500"
 style={{ width: `${100 - bullSharePct}%` }}
                          />
                        </div>
                        <span className="text-bear">空头反证 {bearScore}%</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 divide-y divide-border md:grid-cols-2 md:divide-x md:divide-y-0">
                      {/* Bull Column */}
                      <div className="space-y-3 bg-bull/[0.04] p-5">
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-1.5 font-display text-[14px] font-bold text-bull">
                            <TrendingUp className="size-4" /> Bull 多头研究员
                          </span>
                          <span className="tnum font-mono text-[11px] font-semibold text-bull">
                            信念 {bullScore}%
                          </span>
                        </div>
                        <p className="text-[13.5px] leading-relaxed text-text">
                          {bullEntry?.[1]?.reasoning || "未提供明确多头顺势依据"}
                        </p>
                        {(bullEntry?.[1]?.key_factors ?? []).length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {bullEntry![1].key_factors.map((kf, i) => (
                              <span
 key={i}
 className="rounded-md border border-bull/25 bg-bull/10 px-2 py-0.5 font-mono text-[11px] text-bull"
                              >
                                {kf}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Bear Column */}
                      <div className="space-y-3 bg-bear/[0.04] p-5">
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-1.5 font-display text-[14px] font-bold text-bear">
                            <TrendingDown className="size-4" /> Bear 空头风控官
                          </span>
                          <span className="tnum font-mono text-[11px] font-semibold text-bear">
                            反证 {bearScore}%
                          </span>
                        </div>
                        <p className="text-[13.5px] leading-relaxed text-text">
                          {bearEntry?.[1]?.reasoning || "未提供额外空头反证"}
                        </p>
                        {(bearEntry?.[1]?.key_factors ?? []).length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {bearEntry![1].key_factors.map((kf, i) => (
                              <span
 key={i}
 className="rounded-md border border-bear/25 bg-bear/10 px-2 py-0.5 font-mono text-[11px] text-bear"
                              >
                                {kf}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </section>
                )}

                {/* 3. Reasoning Process & Telemetry Replay Timeline */}
                <ReasoningReplayTimeline
 run={focusedRun}
 report={report}
 bullScore={bullScore}
 bearScore={bearScore}
                />

                {/* 4. 4-Seat Specialist Analyst Matrix (Unified Hairline Grid) */}
                {analystCards.some((a) => a.op) && (
                  <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-card">
                    <div className="flex items-center justify-between border-b border-border px-5 py-3">
                      <h3 className="font-display text-[15px] font-bold text-text">
                        四维专职分析师证据面板
                      </h3>
                      <span className="font-mono text-[11px] text-text-2">
                        技术 · 催化 · 情绪 · 基本面并行取证
                      </span>
                    </div>
                    <div className="grid grid-cols-1 divide-y divide-border md:grid-cols-2 md:divide-x">
                      {analystCards.map((item) => {
 const op = item.op;
 const st = getStanceMeta(op?.stance ?? "neutral");
 return (
                          <div key={item.key} className="space-y-2.5 p-4.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="flex items-center gap-1.5 font-semibold text-[13.5px] text-text">
                                {item.key === "market" && <Activity className="size-3.5 text-info" />}
                                {item.key === "news" && <Newspaper className="size-3.5 text-violet" />}
                                {item.key === "social" && <Sparkles className="size-3.5 text-bear" />}
                                {item.key === "fundamentals" && <ShieldAlert className="size-3.5 text-accent-text" />}
                                {op?.role || item.title}
                              </span>
                              <div className="flex items-center gap-2 font-mono text-[11px]">
                                <span className={cn("rounded border px-1.5 py-0.5", st.cls)}>
                                  {st.label}
                                </span>
                                <span className="tnum text-text-2">
                                  {op ? `${Math.round((op.confidence ?? 0) * 100)}%` : "—"}
                                </span>
                              </div>
                            </div>
                            <p className="text-[13px] leading-relaxed text-text-2">
                              {op?.reasoning || "本次快照未包含该维度独立证据，已自动降低权重。"}
                            </p>
                            {(op?.key_factors ?? []).length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {op!.key_factors.map((kf, i) => (
                                  <span
 key={i}
 className="rounded border border-border bg-surface px-2 py-0.5 font-mono text-[11px] text-text-2"
                                  >
                                    {kf}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* 4. 4-Layer Evidence Isolation Ledger */}
                <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-card">
                  <div className="flex items-center justify-between border-b border-border px-5 py-3">
                    <h3 className="font-display text-[15px] font-bold text-text">
                      四层证据隔离核查台
                    </h3>
                    <span className="font-mono text-[11px] text-text-2">
                      隔离「客观行情数据」与「主观模型判断」
                    </span>
                  </div>
                  <div className="grid grid-cols-1 divide-y divide-border md:grid-cols-2 md:divide-x">
                    <div className="space-y-2 p-5">
                      <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold text-bull">
                        <CheckCircle2 className="size-3.5" /> 客观事实基线 (FACTS)
                      </div>
                      <ul className="space-y-1.5 text-[13px] leading-relaxed text-text-2">
                        {(report.facts ?? []).length === 0 ? (
                          <li className="text-text-3">暂无结构化事实条目</li>
                        ) : (
 report.facts.map((f, i) => <li key={i}>• {f}</li>)
                        )}
                      </ul>
                    </div>

                    <div className="space-y-2 p-5">
                      <div className="font-mono text-[11px] font-semibold text-accent-text">
                        模型逻辑解读
                      </div>
                      <p className="text-[13px] leading-relaxed text-text-2">
                        {report.model_interpretation || "—"}
                      </p>
                    </div>

                    <div className="space-y-2 p-5">
                      <div className="font-mono text-[11px] font-semibold text-info">
                        策略与仓位影响
                      </div>
                      <p className="text-[13px] leading-relaxed text-text-2">
                        {report.strategy_impact || report.trading_implication || "—"}
                      </p>
                    </div>

                    <div className="space-y-2 p-5">
                      <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold text-bear">
                        <ShieldAlert className="size-3.5" /> 风险警示与失效边界 ({report.risk_level})
                      </div>
                      <p className="text-[13px] leading-relaxed text-text-2">
                        {report.risk_warning || "严格执行 L4 硬止损与仓位上限控制。"}
                      </p>
                    </div>
                  </div>
                </section>

                {/* 5. Signal Candidates -> Strategy DSL Modal */}
                {(candidates ?? []).length > 0 && (
                  <section className="rounded-2xl border border-accent/25 bg-accent-soft/35 p-5 shadow-card">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="font-display text-[15px] font-bold text-text">
                        可转化策略信号候选 ({candidates!.length})
                      </h3>
                      <span className="font-mono text-[11px] text-text-2">
                        需人工滑动确认写入策略工坊，禁止直连实盘
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      {candidates!.map((c) => (
                        <div
 key={c.id}
 className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-card p-4 shadow-card"
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between">
                              <span className="inline-flex items-center gap-2 font-display text-[14px] font-bold text-text">
                                <SymbolIcon symbol={c.symbol} size={20} />
                                <span>{c.symbol} · {c.direction.toUpperCase()}</span>
                              </span>
                              <span className="tnum font-mono text-[11px] text-accent-text">
                                置信 {Math.round(c.confidence * 100)}% · {c.time_horizon}
                              </span>
                            </div>
                            <p className="text-[12.5px] leading-relaxed text-text-2">
                              {c.reasoning || c.entry_logic}
                            </p>
                          </div>
                          <div className="flex justify-end border-t border-border pt-2.5">
                            <VoltButton
 size="sm"
 disabled={generateDraft.isPending}
 onClick={() => handleOpenDraftModal(c.id)}
                            >
                              <Sparkles className="size-3.5" />
                              {generateDraft.isPending ? "正在转换规则…" : "生成此策略规则"}
                            </VoltButton>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Strategy Rules Modal (Rule DSL v2.5) */}
      {draft && (
        <ObsidianModal
 open
 onClose={() => {
 setDraft(null);
 setConfirmedStrategyId(null);
          }}
 tone={draft.dsl_valid ? "bull" : "danger"}
 maxWidth="max-w-[680px]"
 eyebrow="AI 策略生成 · 规则校验 (Rule DSL v2.5)"
 title={draft.name}
 subtitle={draft.description || "人工确认后写入「策略工坊」（草稿态），可立即进入逻辑树编辑或历史回测。"}
 footer={
            <div className="flex w-full flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs">
                <span className={cn("size-2 rounded-full", draft.dsl_valid ? "bg-bull" : "bg-bear")} />
                <span className={draft.dsl_valid ? "font-medium text-bull" : "font-medium text-bear"}>
                  {draft.dsl_valid ? "策略规则校验通过" : `校验发现 ${draft.dsl_errors.length} 项错误`}
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <VoltButton
 variant="secondary"
 onClick={() => {
 setDraft(null);
 setConfirmedStrategyId(null);
 setShowDraftJson(false);
                  }}
                >
                  关闭
                </VoltButton>
                {confirmedStrategyId !== null ? (
                  <VoltButton
 variant="primary"
 onClick={() => {
 const targetId = confirmedStrategyId;
 setDraft(null);
 setConfirmedStrategyId(null);
 setShowDraftJson(false);
 navigate(`/factory?strategyId=${targetId}`);
                    }}
                  >
                    立即前往策略工坊回测 →
                  </VoltButton>
                ) : (
                  <VoltButton
 variant="primary"
 disabled={!draft.dsl_valid || confirmDraft.isPending}
 onClick={async () => {
 try {
 const confirmed = await confirmDraft.mutateAsync(draft.id);
 setConfirmedStrategyId(confirmed.strategy_id);
 notify("已写入策略工坊", `${draft.name}（可立即前往编辑与回测）`, "bull");
                      } catch (e) {
 notify("写入失败", e instanceof Error ? e.message : "请重试", "bear");
                      }
                    }}
                  >
                    {confirmDraft.isPending ? "写入中…" : "确认写入策略工坊"}
                  </VoltButton>
                )}
              </div>
            </div>
          }
        >
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-border bg-surface p-3.5 font-mono text-xs sm:grid-cols-3">
              <div>
                <div className="text-[11px] text-text-3">策略标识</div>
                <div className="mt-0.5 truncate font-semibold text-text">{draft.name}</div>
              </div>
              <div>
                <div className="text-[11px] text-text-3">周期 / 方向</div>
                <div className="mt-0.5 font-semibold text-text">
                  {String((draft.rule_dsl as Record<string, unknown>)?.timeframe ?? "1d")} ·{" "}
                  {String((draft.rule_dsl as Record<string, unknown>)?.direction ?? "long")}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-text-3">校验状态</div>
                <div className={cn("mt-0.5 font-semibold", draft.dsl_valid ? "text-bull" : "text-bear")}>
                  {draft.dsl_valid ? "VALID" : `${draft.dsl_errors.length} ERRORS`}
                </div>
              </div>
            </div>

            <button
 type="button"
 onClick={() => setShowDraftJson((v) => !v)}
 className="inline-flex items-center gap-1 font-mono text-[11px] text-text-3 hover:text-text"
            >
              {showDraftJson ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
              {showDraftJson ? "收起原始 Rule DSL (JSON)" : "查看完整 Rule DSL (JSON)"}
            </button>

            {showDraftJson && (
              <pre className="max-h-[300px] overflow-auto rounded-xl border border-border bg-surface p-4 font-mono text-[11.5px] leading-relaxed text-text">
                {JSON.stringify(draft.rule_dsl, null, 2)}
              </pre>
            )}

            {draft.dsl_errors.length > 0 && (
              <div className="rounded-xl border border-bear/25 bg-bear-soft p-3 font-mono text-[11px] text-bear">
                {draft.dsl_errors.map((err, i) => (
                  <div key={i}>• {typeof err === "string" ? err : JSON.stringify(err)}</div>
                ))}
              </div>
            )}
          </div>
        </ObsidianModal>
      )}
    </div>
  );
}
