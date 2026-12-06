import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Brain, Search, Settings2, SlidersHorizontal, Sparkles } from "lucide-react";
import AnimatedList from "@/components/AnimatedList";
import PromptBar from "@/components/PromptBar";
import RubberSegment from "@/components/RubberSegment";
import SpringCheck from "@/components/SpringCheck";
import WakeSlider from "@/components/WakeSlider";
import WarmTooltip from "@/components/WarmTooltip";
import { FadeIn } from "@/components/effects/FadeIn";
import { PageHeader } from "@/components/shell/PageHeader";
import {
  useAdminProviders,
  useAIResearchRuns,
  useCreateResearchRunV2,
  useExecuteResearchRunV2,
} from "@/lib/hooks";
import { useMarketScope } from "@/lib/market";
import { resolvePromptTarget } from "@/lib/symbolResolver";
import { useToast } from "@/lib/toast";
import { useZenMode } from "@/lib/zen";
import { useTheme } from "@/theme/ThemeProvider";
import { cn } from "@/lib/utils";
import { useEmbeddedWorkbench } from "@/components/shell/WorkbenchSection";
import { FactorLabPanel, RagWorkspacePanel } from "./FactorRagSubViews";
import { ResearchReportShowcase } from "./ResearchReportShowcase";

const ANALYST_OPTIONS = [
  { key: "market", label: "技术结构 (Market)" },
  { key: "social", label: "社交情绪 (Social)" },
  { key: "news", label: "宏观新闻 (News)" },
  { key: "fundamentals", label: "基本面 (Fundamentals)" },
];

const EFFORT_LEVEL_CONFIG: Record<string, { riskRounds: number; badge: string; detail: string }> = {
  极速: { riskRounds: 1, badge: "FAST · 风控 1 轮", detail: "低延迟快速直觉判断 + 1 轮基础风控校验，适合高频点检。" },
  均衡: { riskRounds: 1, badge: "BALANCED · 风控 1 轮", detail: "标准双核思维推演 + 1 轮事实验证与风控口径校准。" },
  深度推演: { riskRounds: 2, badge: "DEEP · 风控 2 轮", detail: "拉深跨维证据核验与反证强度 + 2 轮风控压力复核。" },
  极致多轮: { riskRounds: 3, badge: "MAX · 风控 3 轮", detail: "全维极限深度思考 + 3 轮风险仲裁与极端黑天鹅压力校验。" },
};

function ratingBadgeStyle(rating: string | null): { text: string; cls: string } {
  const k = (rating ?? "").toLowerCase();
  if (k === "buy" || k === "overweight") {
    return { text: k === "buy" ? "买入" : "增持", cls: "border-bull/35 bg-bull-soft text-bull" };
  }
  if (k === "sell" || k === "underweight") {
    return { text: k === "sell" ? "卖出" : "减持", cls: "border-bear/35 bg-bear-soft text-bear" };
  }
  return { text: rating ? "观望" : "待裁决", cls: "border-accent/30 bg-accent-soft text-accent-text" };
}

export default function AIResearchRoomPage() {
  const { notify } = useToast();
  const { zenMode } = useZenMode();
  const { isDark } = useTheme();
  const embedded = useEmbeddedWorkbench();
  const { market, meta, sectors } = useMarketScope();
  const [searchParams] = useSearchParams();
  const urlSymbol = searchParams.get("symbol");
  const { data: runs } = useAIResearchRuns();
  const { data: providers } = useAdminProviders();
  const createV2 = useCreateResearchRunV2();
  const execV2 = useExecuteResearchRunV2();

  const [workspaceTab, setWorkspaceTab] = useState<"debate" | "factors" | "rag">("debate");
  const [selectedRunId, setSelectedRunId] = useState<number | null>(null);
  const [externalDraft, setExternalDraft] = useState<{ text: string; seq: number } | null>(null);
  const [railFilter, setRailFilter] = useState("");
  const [paramsOpen, setParamsOpen] = useState(false);

  const [activeSubmission, setActiveSubmission] = useState<{
    prompt: string;
    symbol: string;
    model: string;
    runId?: number;
  } | null>(null);

  const [timeframe, setTimeframe] = useState("1d");
  const [debateRounds, setDebateRounds] = useState(2);
  const [thinkingEffort, setThinkingEffort] = useState("均衡");
  const [analysts, setAnalysts] = useState<string[]>(["market", "social", "news", "fundamentals"]);
  const riskRounds = EFFORT_LEVEL_CONFIG[thinkingEffort]?.riskRounds ?? 1;

  useEffect(() => {
    setSelectedRunId(null);
  }, [market]);

  const llmProviders = useMemo(
    () => (providers ?? []).filter((p) => String(p.category) === "llm"),
    [providers]
  );

  const activeLlmProvider = useMemo(
    () => llmProviders.find((p) => p.enabled !== false && String(p.status) === "active") ?? llmProviders[0],
    [llmProviders]
  );

  const promptModels = useMemo(() => {
    if (llmProviders.length === 0) {
      return [{ key: "openai", name: "7-Agent Debate (默认)", tag: "v2.5" }];
    }
    return llmProviders.map((p) => ({
      key: String(p.provider_name ?? p.name ?? p.id),
      name: String(p.provider_name ?? p.name ?? p.id),
      tag: p.enabled !== false ? "ACTIVE" : "OFF",
    }));
  }, [llmProviders]);

  const busy = createV2.isPending || execV2.isPending;

  const handlePromptSend = (text: string, detail?: { attachments: string[]; model?: { key: string } }) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    if (trimmed.startsWith("/factor")) {
      setWorkspaceTab("factors");
      return;
    }
    if (trimmed.startsWith("/rag")) {
      setWorkspaceTab("rag");
      return;
    }

    const attachedSym = detail?.attachments?.find(
      (a) =>
        a.startsWith("SECTOR:") ||
        a.includes("/") ||
        a.includes(".") ||
        /^[A-Z]{2,6}$/.test(a) ||
        /^[\u4e00-\u9fa5]{2,10}$/.test(a)
    );
    const resolved = attachedSym
      ? resolvePromptTarget(
          attachedSym.startsWith("SECTOR:") ? attachedSym : `@${attachedSym}`,
          meta.defaultSymbol,
          market
        )
      : resolvePromptTarget(trimmed, meta.defaultSymbol, market);
    const requestSymbol = resolved.matchedExplicit ? resolved.symbol : "AUTO";
    const resolvedMarket =
      market === "all"
        ? resolved.matchedExplicit
          ? resolved.market
          : "all"
        : resolved.matchedExplicit && resolved.market !== market
        ? resolved.market
        : market;

    const chosenModel = detail?.model?.key ?? promptModels[0]?.key ?? "openai";
    const today = new Date().toISOString().slice(0, 10);
    if (!activeLlmProvider) {
      notify(
        "未配置外部 LLM 模型密钥",
        "已保留当前板块与安全篮子上下文，可在「连接与设置 > LLM」添加密钥后实时推演，当前可先浏览已有历史研报并一键进入 Step 4。",
        "amber"
      );
      return;
    }
    setActiveSubmission({
      prompt: trimmed,
      symbol: resolved.matchedExplicit ? resolved.symbol : resolved.market === "macro" ? "MACRO · 全球宏观" : "识别标的中…",
      model: chosenModel,
    });

    createV2.mutate(
      {
        symbol: requestSymbol,
        market: resolvedMarket,
        timeframe,
        analysis_date: today,
        selected_analysts: analysts,
        llm_provider: chosenModel,
        max_debate_rounds: debateRounds,
        max_risk_rounds: riskRounds,
        user_prompt: trimmed,
      },
      {
        onSuccess: (run) => {
          setSelectedRunId(run.id);
          setActiveSubmission({
            prompt: trimmed,
            symbol: run.symbol,
            model: chosenModel,
            runId: run.id,
          });
          notify("开始推演", `#${run.id} · ${run.symbol}（${chosenModel}）已建档执行`, "amber");
          execV2.mutate(run.id, {
            onSuccess: () => notify("研报已就绪", `#${run.id} ${run.symbol} 结论与多空交锋已更新至主舞台`, "bull"),
            onError: (e) => notify("研究执行受阻", e instanceof Error ? e.message : "请检查模型配置", "bear"),
          });
        },
        onError: (e) => notify("创建研究失败", e instanceof Error ? e.message : "请求失败", "bear"),
      }
    );
  };

  const orderedRuns = useMemo(() => {
    const list = [...(runs ?? [])].sort((a, b) => b.id - a.id);
    if (!railFilter.trim()) return list;
    const q = railFilter.trim().toLowerCase();
    return list.filter((r) => {
      const prompt = String(r.runtime_config?.user_prompt ?? "").toLowerCase();
      return (
        r.symbol.toLowerCase().includes(q) ||
        prompt.includes(q) ||
        String(r.final_decision ?? "").toLowerCase().includes(q)
      );
    });
  }, [runs, railFilter]);

  const focusedRun = useMemo(() => {
    const all = runs ?? [];
    if (selectedRunId != null) {
      const match = all.find((r) => r.id === selectedRunId);
      if (match) return match;
    }
    return [...all].sort((a, b) => b.id - a.id)[0] ?? null;
  }, [runs, selectedRunId]);

  const activePromptDisplay =
    activeSubmission?.prompt ||
    (typeof focusedRun?.runtime_config?.user_prompt === "string" ? focusedRun.runtime_config.user_prompt : "");
  const activeModelDisplay =
    activeSubmission?.model ||
    (typeof focusedRun?.runtime_config?.llm_provider === "string"
      ? focusedRun.runtime_config.llm_provider
      : promptModels[0]?.key);

  const quickExamples = [
    {
      label: sectors[0] ? `${sectors[0].shortName} · 板块全景研判` : "美股 AI 半导体 · 行业评估",
      text: sectors[0]
        ? `SECTOR:${sectors[0].id} 评估${meta.label}「${sectors[0].name}」行业当前景气度、成分股强弱分化与轮动策略机会`
        : "评估美股 AI算力与半导体板块整体景气度、龙头分化与多空策略机会",
    },
    { label: "沪深 A 股新能源 · 板块轮动", text: "评估沪深A股新能源与锂电行业当前趋势结构、资金强弱与轮动风险" },
    { label: "Crypto 公链赛道 · 多标的对比", text: "对比分析加密货币 Layer1 公链核心赛道强弱势格局与主力资金动向" },
    { label: "全市场宏观 · 流动性周期", text: "当前美联储利率路径与跨市场风险偏好怎么看" },
  ];

  const headerControls = (
    <div className="flex flex-wrap items-center gap-2.5">
      <Link
        to="/settings?tab=connections"
        className={cn(
          "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[11px] transition",
          activeLlmProvider
            ? "border-border bg-surface text-text-2 hover:border-accent/45 hover:text-text"
            : "border-warn/40 bg-warn/10 text-warn hover:border-warn"
        )}
      >
        <span
          className={cn(
            "h-1.5 w-1.5 rounded-full",
            activeLlmProvider ? "bg-bull" : "bg-warn"
          )}
        />
        <span>
          {activeLlmProvider
            ? `${String(activeLlmProvider.provider_name ?? "LLM")} 已联机`
            : "模型密钥待配置"}
        </span>
        <Settings2 className="size-3 text-text-3" />
      </Link>

      {urlSymbol && (
        <button
          type="button"
          onClick={() =>
            handlePromptSend(
              urlSymbol.startsWith("SECTOR:")
                ? `${urlSymbol} 对该行业成分龙头、资金轮动与板块整体机会开展多 Agent 联合研判`
                : `@${urlSymbol} 综合市场结构与风险评估`
            )
          }
          className="rounded-lg border border-bull/40 bg-bull-soft px-2.5 py-1 font-mono text-[11px] font-semibold text-bull hover:bg-bull/20"
        >
          立即研究 {urlSymbol.startsWith("SECTOR:") ? "当前行业" : urlSymbol}
        </button>
      )}

      <RubberSegment
        items={[
          { value: "debate", label: "多 Agent 辩论" },
          { value: "factors", label: "因子实验室" },
          { value: "rag", label: "RAG 知识库" },
        ]}
        value={workspaceTab}
        onChange={(v) => setWorkspaceTab(v as "debate" | "factors" | "rag")}
        size="sm"
        trackColor={isDark ? "#121620" : "#f0f2f5"}
        thumbColor={isDark ? "#e5a93c" : "#c26d0b"}
        textColor={isDark ? "#949ba6" : "#475569"}
        activeTextColor={isDark ? "#08090c" : "#ffffff"}
      />
    </div>
  );

  return (
    <div className={cn("w-full px-5 xl:px-7 2xl:px-8", embedded ? "space-y-3 py-2.5" : "space-y-4 py-3.5")}>
      {embedded ? (
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border pb-2.5">
          <div className="flex items-center gap-2 font-mono text-[11px] text-text-3">
            <Brain className="size-3.5 text-accent-text" />
            <span className="font-semibold text-text">多智体投研推演台</span>
            <span className="hidden sm:inline">支持宏观主题、@SECTOR 板块篮子与单标的交叉辩论</span>
          </div>
          {headerControls}
        </div>
      ) : (
        <FadeIn index={0}>
          <PageHeader
            eyebrow="MULTI-AGENT RESEARCH STUDIO"
            title="多 Agent 投研决策工作台"
            subtitle="支持全市场宏观、行业板块篮子（@SECTOR）与个股/币种多智能体交叉研判。"
            trailing={headerControls}
          />
        </FadeIn>
      )}

      {workspaceTab === "debate" && (
        <>
          {/* Compact Natural Command Bar */}
          <FadeIn index={1} className="relative z-30">
            <div className="space-y-2.5 rounded-2xl border border-border bg-card p-4 shadow-card">
              <PromptBar
                width="full"
                placement="bottom"
                minRows={2}
                maxRows={6}
                externalDraft={externalDraft}
                background={isDark ? "#141824" : "#f8fafc"}
                color={isDark ? "#eef0f3" : "#0f172a"}
                menuBackground={isDark ? "#181d29" : "#ffffff"}
                sparkColor="#e5a93c"
                placeholder={`输入研究行业、全市场宏观或具体标的，如：「分析美股AI半导体板块轮动」「评估A股新能源行业」「@BTC/USDT 突破结构」（支持 @ 选行业/标的）`}
                sources={[
                  ...sectors.slice(0, 6).map((sec) => ({
                    key: `SECTOR:${sec.id}`,
                    name: `板块 · ${sec.name}`,
                    description: `${sec.description} (${sec.tickers.slice(0, 3).join(", ")})`,
                  })),
                  ...meta.watchSymbols.map((sym) => ({
                    key: sym,
                    name: sym,
                    description: `${meta.shortLabel} 核心龙头 · 结构与风险上下文`,
                  })),
                  ...(market === "all"
                    ? [
                        { key: "300750.SZ", name: "300750.SZ", description: "宁德时代 · 沪深A股新能源龙头" },
                        { key: "AAPL", name: "AAPL", description: "苹果 · 美股科技龙头" },
                        { key: "TSLA", name: "TSLA", description: "特斯拉 · 美股电动与AI" },
                      ].filter((extra) => !meta.watchSymbols.includes(extra.key))
                    : []),
                ]}
                commands={[
                  { key: "sector", name: sectors[0] ? `/debate SECTOR:${sectors[0].id}` : "/debate 行业轮动", description: "对当前行业板块发起多标的对比研究" },
                  { key: "debate", name: `/debate ${meta.defaultSymbol}`, description: `对 ${meta.defaultSymbol} 发起多 Agent 结构化研究` },
                  { key: "factor", name: "/factor", description: "切换到量化因子实验室" },
                  { key: "rag", name: "/rag", description: "切换到 RAG 研报知识库" },
                ]}
                models={promptModels}
                efforts={["极速", "均衡", "深度推演", "极致多轮"]}
                defaultEffort="均衡"
                effortDescriptions={EFFORT_LEVEL_CONFIG}
                onEffortChange={setThinkingEffort}
                busy={busy}
                onStop={() =>
                  notify("模型推演中", "正在等待大模型返回完整结构化结论，右侧主舞台将在就绪后自动呈现。", "amber")
                }
                onSend={handlePromptSend}
              />

              {/* Single Clean Row: Quick Example Chips + Collapsible Config Pill (hidden in Focus Mode) */}
              {!zenMode && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 pr-1 font-mono text-[10.5px] text-text-2">
                      <Sparkles className="size-3 text-accent-text" /> 示例：
                    </span>
                    {quickExamples.map((sc) => (
                      <button
                        key={sc.label}
                        type="button"
                        onClick={() => setExternalDraft({ text: sc.text, seq: Date.now() })}
                        className="rounded-lg border border-border bg-surface px-2.5 py-1 text-[11px] text-text-2 transition hover:border-accent/45 hover:text-accent-text"
                      >
                        {sc.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => setParamsOpen((v) => !v)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[11px] transition",
                      paramsOpen
                        ? "border-accent/45 bg-accent-soft text-accent-text"
                        : "border-border bg-surface text-text-2 hover:text-text"
                    )}
                  >
                    <SlidersHorizontal className="size-3" />
                    <span>
                      参数：{timeframe} · 对抗{debateRounds}轮 · {analysts.length}席
                    </span>
                  </button>
                </div>
              )}

              {/* Collapsible Advanced Parameters Drawer */}
              <AnimatePresence initial={false}>
                {paramsOpen && !zenMode && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.18 }}
                    className="overflow-hidden"
                  >
                    <div className="mt-1 grid grid-cols-1 gap-3 rounded-xl border border-border bg-surface px-4 py-3 lg:grid-cols-12 lg:items-center">
                      <div className="flex flex-wrap items-center gap-2.5 lg:col-span-4">
                        <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-text-2">K线周期</span>
                        <RubberSegment
                          items={["15m", "1h", "4h", "1d"]}
                          value={timeframe}
                          onChange={setTimeframe}
                          size="sm"
                          trackColor={isDark ? "#141821" : "#e2e8f0"}
                          thumbColor="#e5a93c"
                          textColor={isDark ? "#949ba6" : "#475569"}
                          activeTextColor="#08090c"
                        />
                      </div>
                      <div className="flex items-center gap-3 lg:col-span-4">
                        <WarmTooltip content="控制 Bull/Bear 交叉对抗轮次（1~5轮），与思考深度独立">
                          <span className="shrink-0 cursor-help font-mono text-[10px] uppercase tracking-[0.08em] text-text-2">
                            多空对抗 <strong className="text-accent-text">{debateRounds}轮</strong>
                            <span className="ml-1 text-text-3">· 风控{riskRounds}轮</span>
                          </span>
                        </WarmTooltip>
                        <div className="flex-1">
                          <WakeSlider
                            value={debateRounds}
                            min={1}
                            max={5}
                            step={1}
                            bars={24}
                            height={30}
                            restHeight={8}
                            fillColor="#e5a93c"
                            trackColor={isDark ? "#1a1f2b" : "#cbd5e1"}
                            crestColor="#f5c96e"
                            ariaLabel="多空对抗辩论轮次"
                            onChange={setDebateRounds}
                          />
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 lg:col-span-4 lg:justify-end">
                        {ANALYST_OPTIONS.map((opt) => {
                          const checked = analysts.includes(opt.key);
                          return (
                            <SpringCheck
                              key={opt.key}
                              label={opt.label.split(" ")[0]}
                              checked={checked}
                              onChange={(next) =>
                                setAnalysts((prev) =>
                                  next ? [...new Set([...prev, opt.key])] : prev.filter((x) => x !== opt.key)
                                )
                              }
                              color={isDark ? "#cbd5e1" : "#334155"}
                              fillColor="#e5a93c"
                              checkColor="#08090c"
                              strike="none"
                              fontSize={11}
                            />
                          );
                        })}
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </FadeIn>

          {/* 2-Column Research Desk (Left Rail automatically hidden in Focus Mode for full-width reading/graphing) */}
          <FadeIn index={2}>
            <div className={cn(
              "grid grid-cols-1 items-start gap-4",
              !zenMode && "lg:grid-cols-[288px_minmax(0,1fr)] 2xl:grid-cols-[316px_minmax(0,1fr)]"
            )}>
              {/* Left Sticky Research Session Rail */}
              {!zenMode && (
                <aside className="rounded-2xl border border-border bg-card p-3.5 shadow-card lg:sticky lg:top-4">
                <div className="flex items-center justify-between px-1 pb-2.5">
                  <span className="flex items-center gap-1.5 font-display text-[13.5px] font-bold text-text">
                    <Brain className="size-3.5 text-accent-text" /> 投研档案
                  </span>
                  <span className="tnum font-mono text-[10.5px] text-text-2">
                    {orderedRuns.length} 条记录
                  </span>
                </div>

                <div className="relative mb-2.5">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-text-3" />
                  <input
                    type="text"
                    value={railFilter}
                    onChange={(e) => setRailFilter(e.target.value)}
                    placeholder="过滤标的或问题…"
                    className="w-full rounded-lg border border-border bg-surface py-1.5 pr-2.5 pl-8 text-[12px] text-text placeholder:text-text-3 focus:border-accent/55 focus:outline-none"
                  />
                </div>

                {orderedRuns.length === 0 ? (
                  <div className="rounded-xl border border-border bg-surface px-3 py-6 text-center text-xs text-text-2">
                    暂无匹配的投研记录
                  </div>
                ) : (
                  <AnimatedList
                    items={orderedRuns.map((r) => ({
                      id: r.id,
                      title: r.symbol,
                      description:
                        (typeof r.runtime_config?.user_prompt === "string" && r.runtime_config.user_prompt) ||
                        r.final_decision ||
                        `${r.symbol} 多智能体研判`,
                      meta: `#${r.id}`,
                    }))}
                    initialSelectedIndex={Math.max(
                      0,
                      orderedRuns.findIndex((r) => r.id === focusedRun?.id)
                    )}
                    onItemSelect={(_, idx) => {
                      const picked = orderedRuns[idx];
                      if (picked) setSelectedRunId(picked.id);
                    }}
                    renderItem={(_, idx, _isSel) => {
                      const r = orderedRuns[idx];
                      if (!r) return null;
                      const active = focusedRun?.id === r.id;
                      const badge = ratingBadgeStyle(r.rating);
                      const question =
                        (typeof r.runtime_config?.user_prompt === "string" && r.runtime_config.user_prompt) ||
                        r.final_decision ||
                        `${r.symbol} 多智能体研判`;
                      const isWorking = r.status === "running" || r.status === "pending";
                      return (
                        <div
                          className={cn(
                            "w-full rounded-xl border p-3 text-left transition",
                            active
                              ? "border-accent/55 bg-accent-soft/50 shadow-card"
                              : "border-border bg-surface/80 hover:border-border-hover hover:bg-surface-hover"
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate font-display text-[13.5px] font-bold text-text">
                              {r.symbol}
                            </span>
                            {isWorking ? (
                              <span className="shrink-0 rounded border border-accent/35 bg-accent-soft px-1.5 py-0.5 font-mono text-[10px] text-accent-text">
                                推演中
                              </span>
                            ) : (
                              <span className={cn("shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px]", badge.cls)}>
                                {badge.text}
                              </span>
                            )}
                          </div>
                          <p className="mt-1.5 line-clamp-2 text-[11.5px] leading-snug text-text-2">
                            {question}
                          </p>
                          <div className="mt-2 flex items-center justify-between font-mono text-[10px] text-text-3">
                            <span>#{r.id}</span>
                            <span>
                              {r.confidence != null ? `置信 ${Math.round(r.confidence * 100)}%` : r.status}
                            </span>
                          </div>
                        </div>
                      );
                    }}
                    frame={false}
                    theme={isDark ? "dark" : "light"}
                    accentColor={isDark ? "#e5a93c" : "#c26d0b"}
                    animation="slide"
                    stagger={0.045}
                    gap={6}
                    maxHeight={600}
                    showGradients
                  />
                )}
              </aside>
              )}

              {/* Right Focused Research Showcase Stage */}
              <main className="min-w-0">
                <ResearchReportShowcase
                  runs={runs ?? []}
                  focusedRun={focusedRun}
                  busy={busy}
                  effort={thinkingEffort}
                  debateRounds={debateRounds}
                  riskRounds={riskRounds}
                  analysts={analysts}
                  activePrompt={activePromptDisplay}
                  activeModel={activeModelDisplay ?? "deepseek"}
                  onRefillPrompt={(promptText) => setExternalDraft({ text: promptText, seq: Date.now() })}
                  onTriggerRun={(sym, promptText) => handlePromptSend(promptText || `@${sym}`)}
                />
              </main>
            </div>
          </FadeIn>
        </>
      )}

      {workspaceTab === "factors" && (
        <FadeIn index={1}>
          <FactorLabPanel />
        </FadeIn>
      )}

      {workspaceTab === "rag" && (
        <FadeIn index={1}>
          <RagWorkspacePanel />
        </FadeIn>
      )}
    </div>
  );
}
