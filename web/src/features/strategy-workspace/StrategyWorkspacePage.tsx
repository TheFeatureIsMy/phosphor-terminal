import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  Cpu,
  History,
  Layers,
  LayoutGrid,
  List,
  Plus,
  Rocket,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import { EmptyState } from "@/components/shell/EmptyState";
import { ObsidianModal } from "@/components/shell/ObsidianModal";
import { Skeleton } from "@/components/shell/Skeleton";
import { VoltButton } from "@/components/shell/VoltButton";
import RubberSegment from "@/components/RubberSegment";
import SpecularButton from "@/components/SpecularButton";
import { ApiError } from "@/lib/api";
import { useArchiveStrategy, useCreateVersion, useDeleteStrategy, useStrategyGroups, useStrategyWorkspace } from "@/lib/hooks";
import { getSectorMeta, useMarketScope } from "@/lib/market";
import { useThesisStore } from "@/lib/thesisStore";
import { useToast } from "@/lib/toast";
import { useZenMode } from "@/lib/zen";
import { cn } from "@/lib/utils";
import { statusTone } from "@/lib/statusTone";

import { CanvasEditor } from "@/canvas/CanvasEditor";
import { AIStrategyBuilderModal } from "./AIStrategyBuilderModal";
import {
  StrategyCardGrid,
  type StrategyCardBrief,
  type StrategyViewMode,
  type WorkspaceTab,
} from "./StrategyCardGrid";
import { StrategyGroupPanel } from "./StrategyGroupPanel";
import { StrategyStudioView } from "./StrategyStudioView";
import { ReadinessDrawer } from "./ReadinessDrawer";

interface StrategyBrief {
  id: string;
  name: string;
  strategy_type: string;
  status: string;
}

type StarterTemplateId = "rsi" | "smc_radar" | "hotspot_x" | "qmom_csi300" | "pool_rebound_ref" | "regime_router_3leg";

/** 可直接在画布编辑的 Composable DSL v2.5 初始骨架 */
const STARTER_TEMPLATES: { id: StarterTemplateId; name: string; desc: string; dsl: Record<string, unknown> }[] = [
  {
    id: "rsi",
    name: "RSI 超卖反转",
    desc: "RSI < 30 抄底 · > 70 止盈（默认经典）",
    dsl: {
      schema_version: "2.5",
      timeframe: "1h",
      symbols: ["BTC/USDT"],
      entry: {
        logic: "AND",
        rules: [{ type: "indicator_threshold", indicator: "rsi", params: { period: 14 }, operator: "<", value: 30 }],
      },
      exit: {
        logic: "OR",
        rules: [{ type: "indicator_threshold", indicator: "rsi", params: { period: 14 }, operator: ">", value: 70 }],
      },
      filters: [],
      position_sizing: { type: "fixed_pct", position_pct: 0.02 },
      risk: { stoploss: -0.05, max_open_trades: 3 },
      metadata: { name: "RSI 超卖反弹模板", description: "RSI < 30 超卖买入,RSI > 70 超买卖出" },
    },
  },
  {
    id: "smc_radar",
    name: "操纵雷达护盾 + EMA",
    desc: "结合反庄分过滤(<0.5)防被砸盘收割",
    dsl: {
      schema_version: "2.5",
      timeframe: "1h",
      symbols: ["BTC/USDT", "SOL/USDT"],
      entry: {
        logic: "AND",
        rules: [{ type: "indicator_threshold", indicator: "rsi", params: { period: 14 }, operator: "<", value: 42 }],
      },
      exit: {
        logic: "OR",
        rules: [{ type: "indicator_threshold", indicator: "rsi", params: { period: 14 }, operator: ">", value: 68 }],
      },
      filters: [{ type: "manipulation_score_filter", max_score: 0.5, missing_data_policy: "degrade_to_paper_only" }],
      position_sizing: { type: "fixed_pct", position_pct: 0.03 },
      risk: { stoploss: -0.04, max_open_trades: 2 },
      metadata: { name: "操纵雷达防割趋势", description: "叠加 5 层操纵雷达风险门槛" },
    },
  },
  {
    id: "hotspot_x",
    name: "突发热点 & X 共振",
    desc: "热点热度 ≥ 55 + 情绪正偏驱动介入",
    dsl: {
      schema_version: "2.5",
      timeframe: "15m",
      symbols: ["SOL/USDT"],
      entry: {
        logic: "AND",
        rules: [{ type: "news_heat_filter", indicator: "news_heat", params: { keywords: ["ETF", "SOL"] }, operator: ">=", value: 55, missing_data_policy: "degrade_to_paper_only" }],
      },
      exit: {
        logic: "OR",
        rules: [{ type: "indicator_threshold", indicator: "rsi", params: { period: 14 }, operator: ">", value: 75 }],
      },
      filters: [{ type: "sentiment_filter", indicator: "sentiment_score", params: { source: "combined", requirePositive: false }, operator: ">=", value: 0.1, missing_data_policy: "degrade_to_paper_only" }],
      position_sizing: { type: "fixed_pct", position_pct: 0.02 },
      risk: { stoploss: -0.04, max_open_trades: 2 },
      metadata: { name: "突发热点 & X 催化策略", description: "热点热度 + X 舆情过滤入场" },
    },
  },
  {
    id: "qmom_csi300",
    name: "Q-Mom 低波质量动量",
    desc: "沪深300验证主力 · 40%动量+35%低波+25%低MAX20 · 缓冲带",
    dsl: {
      schema_version: "2.5",
      timeframe: "1d",
      symbols: ["600036.SH", "601169.SH", "600018.SH", "600900.SH", "600674.SH", "600019.SH", "300498.SZ", "601318.SH", "000538.SZ", "600519.SH"],
      universe: {
        mode: "dynamic_screener",
        market_id: "a_share",
        exchange: "sse",
        rank_by: "low_vol_quality_momentum",
        rank_direction: "desc",
        top_k: 10,
        hold_rank_buffer: 25,
        max_per_sector: 2,
        rebalance_interval: "1M",
        max_open_trades: 10,
      },
      entry: { logic: "AND", rules: [{ type: "indicator_cross", indicator: "close", params: {}, cross_indicator: "sma", cross_params: { period: 20 }, direction: "crosses_above" }] },
      exit: { logic: "OR", rules: [{ type: "indicator_cross", indicator: "close", params: {}, cross_indicator: "sma", cross_params: { period: 120 }, direction: "crosses_below" }] },
      filters: [],
      position_sizing: { type: "fixed_pct", position_pct: 0.1 },
      risk: { stoploss: -0.15, trailing_stop: false, max_open_trades: 10 },
      metadata: { name: "Q-Mom 低波质量动量 (沪深300核心)", description: "40% 6月动量 + 35% 60日低波 + 25% 低MAX20；月度调仓，缓冲25，同行业≤2" },
    },
  },
  {
    id: "pool_rebound_ref",
    name: "同事参考 · 池化超跌反弹",
    desc: "保留原始思路对照 · 周线<MA30急跌 · 已注RS前视审计警示",
    dsl: {
      schema_version: "2.5",
      timeframe: "1w",
      symbols: ["300750.SZ", "600298.SH", "600026.SH", "000100.SZ", "510300.SH"],
      entry: {
        logic: "AND",
        rules: [
          { type: "indicator_cross", indicator: "close", params: {}, cross_indicator: "sma", cross_params: { period: 30 }, direction: "crosses_below" },
          { type: "indicator_threshold", indicator: "rsi", params: { period: 6 }, operator: "<", value: 35 },
        ],
      },
      exit: {
        logic: "OR",
        rules: [
          { type: "indicator_cross", indicator: "close", params: {}, cross_indicator: "sma", cross_params: { period: 30 }, direction: "crosses_above" },
          { type: "indicator_threshold", indicator: "rsi", params: { period: 6 }, operator: ">", value: 65 },
        ],
      },
      filters: [],
      position_sizing: { type: "fixed_pct", position_pct: 0.2 },
      risk: { stoploss: -0.05, trailing_stop: false, max_open_trades: 5, cooldown: 2 },
      metadata: { name: "同事参考 · 池化超跌反弹 (Pool Rebound Ref)", description: "同事原始思路参考对照（修复无前视+T+1后全300股 +1.8%/y @ 0.15%）" },
    },
  },
  {
    id: "regime_router_3leg",
    name: "三态组合路由 · 牛震熊",
    desc: "Bull/Range/Bear 三腿 + Meta-Router/等权/共享槽位契约",
    dsl: {
      schema_version: "2.5",
      timeframe: "1w",
      symbols: ["600026.SH", "000100.SZ", "300750.SZ", "600298.SH"],
      entry: {
        logic: "OR",
        rules: [
          { type: "indicator_cross", indicator: "close", params: {}, cross_indicator: "sma", cross_params: { period: 30 }, direction: "crosses_above" },
          { type: "indicator_threshold", indicator: "rsi", params: { period: 6 }, operator: "<", value: 32 },
        ],
      },
      exit: {
        logic: "OR",
        rules: [
          { type: "indicator_cross", indicator: "close", params: {}, cross_indicator: "sma", cross_params: { period: 30 }, direction: "crosses_below" },
          { type: "indicator_threshold", indicator: "rsi", params: { period: 6 }, operator: ">", value: 72 },
        ],
      },
      filters: [],
      position_sizing: { type: "fixed_pct", position_pct: 0.25 },
      risk: { stoploss: -0.08, trailing_stop: false, max_open_trades: 4 },
      metadata: { name: "三态组合路由 · 牛震熊 (Meta-Router Ref)", description: "配套 app.services.portfolio_router_service 的三子策略+软权重/共享槽位参考模板", architecture: "meta_router_3leg" },
    },
  },
];

type TabId = WorkspaceTab;

const TABS: { id: "studio" | "canvas" | "backtest" | "publish"; label: string; icon: typeof Cpu }[] = [
  { id: "studio", label: "研究台", icon: Sparkles },
  { id: "canvas", label: "画布", icon: Cpu },
  { id: "backtest", label: "回测", icon: History },
  { id: "publish", label: "发布", icon: Rocket },
];

export default function StrategyWorkspacePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const keywordHint = searchParams.get("keyword");
  const symbolsParam = searchParams.get("symbols");
  const sectorParam = searchParams.get("sector");
  const marketParam = searchParams.get("market");
  const excludeSymbolsParam = searchParams.get("exclude_symbols");
  const strategyIdHint = searchParams.get("strategyId");
  const openTabHint = searchParams.get("openTab") as TabId | null;
  const { market, meta } = useMarketScope();
  const { excludedSymbols: storedExclusions, cleanBasket: storedCleanBasket } = useThesisStore();
  const { notify } = useToast();
  const { zenMode } = useZenMode();
  const { data: strategiesRaw } = useQuery({
    queryKey: ["strategies", "list"],
    queryFn: () => api.get<StrategyBrief[]>("/api/v2/strategies"),
  });
  const { data: strategyGroups = [] } = useStrategyGroups();
  const strategies = Array.isArray(strategiesRaw) ? strategiesRaw : [];
  const [selectedId, setSelectedId] = useState<string | null>(strategyIdHint);
  const [tab, setTab] = useState<TabId>(openTabHint ?? "studio");
  const [view, setView] = useState<"grid" | "detail">(strategyIdHint ? "detail" : "grid");
  const [listMode, setListMode] = useState<"all" | "strategies" | "groups">("all");
  const [viewMode, setViewMode] = useState<StrategyViewMode>("table");
  const [searchQuery, setSearchQuery] = useState("");
  const [poolMode, setPoolMode] = useState<"universe" | "basket">("universe");
  const [showReadinessDrawer, setShowReadinessDrawer] = useState(false);

  useEffect(() => {
    if (strategyIdHint) {
      setSelectedId(strategyIdHint);
      setTab(openTabHint ?? "backtest");
      setView("detail");
    }
  }, [strategyIdHint, openTabHint]);

  useEffect(() => {
    if (symbolsParam || excludeSymbolsParam) {
      setShowNew(true);
    }
  }, [symbolsParam, excludeSymbolsParam]);

  // grid 视图不预选策略;进入详情才确定 activeId
  const activeId = view === "detail" ? (selectedId ?? strategies[0]?.id ?? null) : null;

  const { data: workspace, isLoading } = useStrategyWorkspace(activeId);
  const createVersion = useCreateVersion(activeId);
  const deleteStrategy = useDeleteStrategy();
  const archiveStrategy = useArchiveStrategy();
  const [saveMsg, setSaveMsg] = useState("");
  const [showAIBuilder, setShowAIBuilder] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<StrategyCardBrief | null>(null);
  const [deleteConflict, setDeleteConflict] = useState<{ message: string; hint?: string } | null>(null);

  const qc = useQueryClient();
  const [showNew, setShowNew] = useState(false);
  const [newName, setNewName] = useState("");
  const [templateId, setTemplateId] = useState<StarterTemplateId>(
    keywordHint ? "hotspot_x" : "rsi"
  );
  const createStrategy = useMutation({
    mutationFn: async (name: string) => {
      const tpl = STARTER_TEMPLATES.find((t) => t.id === templateId) ?? STARTER_TEMPLATES[0];
      const dsl = structuredClone(tpl.dsl) as Record<string, unknown>;
      const resolvedMarket = marketParam || market;
      const resolvedSector = sectorParam || "all";
      const secMeta = getSectorMeta(resolvedSector);
      const parsedParamSymbols = symbolsParam
        ? symbolsParam.split(",").map((s) => s.trim()).filter(Boolean)
        : [];
      const paramExclusions = excludeSymbolsParam
        ? excludeSymbolsParam.split(",").map((s) => s.trim()).filter(Boolean)
        : [];
      const excludedList = Array.from(new Set([...paramExclusions, ...storedExclusions]));
      const basketPool =
        parsedParamSymbols.length > 0
          ? parsedParamSymbols
          : keywordHint
          ? [
              keywordHint.includes("/") || keywordHint.includes(".") || /^[A-Z]{2,6}$/.test(keywordHint.trim())
                ? keywordHint.trim()
                : `${keywordHint.trim()}/USDT`,
            ]
          : storedCleanBasket.length > 0
          ? storedCleanBasket.slice(0, 6)
          : (secMeta?.tickers ?? meta.watchSymbols).slice(0, 5);
      const cleanPool = basketPool.filter((s) => !excludedList.includes(s));
      dsl.symbols = cleanPool.length > 0 ? cleanPool : basketPool;
      if (poolMode === "universe" && !tpl.dsl.universe) {
        dsl.universe = {
          mode: "dynamic_screener",
          market_id: secMeta?.marketId ?? resolvedMarket,
          sector_id: resolvedSector || "all",
          rank_by: templateId === "hotspot_x" ? "rs_leaders" : templateId === "qmom_csi300" ? "low_vol_quality_momentum" : "volume_surge",
          top_k: Math.max(5, dsl.symbols ? (dsl.symbols as string[]).length : 6),
          rebalance_interval: templateId === "qmom_csi300" ? "1M" : "4h",
          max_open_trades: templateId === "qmom_csi300" ? 10 : 4,
          exclude_symbols: excludedList,
        };
      }
      if (excludedList.length > 0) {
        const existingFilters = Array.isArray(dsl.filters) ? [...dsl.filters] : [];
        if (!existingFilters.some((f) => (f as { type?: string }).type === "manipulation_score_filter")) {
          existingFilters.push({
            type: "manipulation_score_filter",
            max_score: 0.45,
            missing_data_policy: "degrade_to_paper_only",
          });
        }
        dsl.filters = existingFilters;
      }
      const created = await api.post<{ id: string; name?: string }>("/api/v2/strategies", { name, strategy_type: "rule_dsl", source_type: "manual" });
      await api.post(`/api/v2/strategies/${created.id}/versions`, { rule_dsl: dsl, created_by: "web" });
      return { ...created, name };
    },
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: ["strategies"] });
      setShowNew(false);
      setNewName("");
      const id = created?.id;
      if (id) {
        setSelectedId(id);
        setView("detail");
        setTab("studio");
      }
    },
  });

  const active = strategies?.find((s) => s.id === activeId);
  const ws = workspace as Record<string, unknown> | undefined;
  const versions = (ws?.versions ?? []) as Record<string, unknown>[];
  const latest = versions[0];
  const latestVersionId = String(ws?.latest_version_id ?? latest?.id ?? "");

  const recentBacktests = (ws?.recent_backtests ?? []) as Record<string, unknown>[];
  const recentDryruns = (ws?.recent_dryruns ?? []) as Record<string, unknown>[];
  const readiness = ws?.readiness as Record<string, unknown> | undefined;
  const readinessPassed = Number(readiness?.passed_count ?? 0);
  const readinessTotal = Number(readiness?.total ?? 11);

  const openStrategy = (id: string, targetTab: TabId) => {
    setSelectedId(id);
    setTab(targetTab);
    setView("detail");
  };

  const normalizedSegmentTab: "studio" | "canvas" | "backtest" | "publish" =
    tab === "canvas" ? "canvas" : tab === "backtest" ? "backtest" : tab === "publish" || tab === "dryrun" ? "publish" : "studio";

  const filteredStrategies = strategies.filter((s) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return s.name.toLowerCase().includes(q) || s.strategy_type.toLowerCase().includes(q) || s.status.toLowerCase().includes(q);
  });

  return (
    <div className="flex h-full flex-col">
      {view === "grid" ? (
        /* 策略与组合广场（统一视图） */
        <div className="min-h-0 w-full flex-1 overflow-y-auto px-5 py-5 xl:px-7 2xl:px-8">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
            <div className="flex min-w-0 flex-wrap items-center gap-3">
              <h1 className="font-display text-[20px] font-bold tracking-tight text-text">
                策略工坊
              </h1>
              <span className="tnum rounded-md bg-surface px-2 py-0.5 font-mono text-[11px] font-medium text-text-2">
                {strategies.length} 策略 · {strategyGroups.length} 组合
              </span>
              {listMode !== "groups" && strategies.length > 0 && (
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-text-3" />
                  <input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="搜索策略名称或类型…"
                    className="h-8 w-52 rounded-lg border border-border bg-surface pl-8 pr-3 text-[12.5px] text-text placeholder:text-text-3 outline-none transition-colors focus:border-accent"
                  />
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <RubberSegment
                items={[
                  { value: "all", label: "全部" },
                  { value: "strategies", label: "单策略" },
                  { value: "groups", label: "多策略组合" },
                ]}
                value={listMode}
                onChange={(v) => setListMode(v as "all" | "strategies" | "groups")}
                size="sm"
                trackColor="var(--surface)"
                thumbColor="var(--accent)"
                textColor="var(--text-2)"
                activeTextColor="var(--on-accent)"
              />
              {listMode !== "groups" && strategies.length > 0 && (
                <div className="inline-flex items-center rounded-lg border border-border bg-surface p-0.5">
                  <button
                    type="button"
                    aria-label="列表视图"
                    title="列表视图"
                    onClick={() => setViewMode("table")}
                    className={cn(
                      "rounded-md p-1.5 transition-colors",
                      viewMode === "table" ? "bg-card text-accent-text shadow-sm" : "text-text-3 hover:text-text"
                    )}
                  >
                    <List className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="卡片视图"
                    title="卡片视图"
                    onClick={() => setViewMode("cards")}
                    className={cn(
                      "rounded-md p-1.5 transition-colors",
                      viewMode === "cards" ? "bg-card text-accent-text shadow-sm" : "text-text-3 hover:text-text"
                    )}
                  >
                    <LayoutGrid className="size-3.5" />
                  </button>
                </div>
              )}
              <VoltButton size="sm" variant="secondary" icon={<Sparkles />} onClick={() => setShowAIBuilder(true)}>
                AI 生成
              </VoltButton>
              <VoltButton size="sm" variant="primary" icon={<Plus />} onClick={() => setShowNew(true)}>
                新建策略
              </VoltButton>
            </div>
          </div>

          {listMode === "groups" ? (
            <div className="mt-4">
              <StrategyGroupPanel strategies={strategies} />
            </div>
          ) : (
            <div className="mt-4 space-y-5">
              {/* 全部视图下，将多策略组合提升为一等公民快捷入口条 */}
              {listMode === "all" && strategyGroups.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-text">
                      <Layers className="size-3.5 text-accent-text" />
                      多策略组合 ({strategyGroups.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setListMode("groups")}
                      className="inline-flex items-center gap-1 text-[11.5px] font-medium text-accent-text hover:underline"
                    >
                      进入组合驾驶舱
                      <ArrowRight className="size-3" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                    {strategyGroups.map((g) => {
                      const enabledLegs = g.members.filter((m) => m.enabled).length;
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => setListMode("groups")}
                          className="group flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3.5 text-left transition-colors hover:border-accent/50 hover:bg-surface-hover/40"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-[13.5px] font-bold text-text group-hover:text-accent-text">
                              {g.name}
                            </div>
                            <div className="mt-1 flex items-center gap-2 font-mono text-[11px] text-text-3">
                              <span>{g.allocation_mode}</span>
                              <span>·</span>
                              <span>{enabledLegs}/{g.members.length} 腿启用</span>
                              {g.benchmark_symbol && (
                                <>
                                  <span>·</span>
                                  <span>{g.benchmark_symbol}</span>
                                </>
                              )}
                            </div>
                          </div>
                          <ArrowRight className="size-4 shrink-0 text-text-3 transition-transform group-hover:translate-x-0.5 group-hover:text-accent-text" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {strategies.length === 0 ? (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
                    <div>
                      <div className="font-display text-[16px] font-bold text-text">从零开始或加载一套研究蓝图</div>
                      <p className="mt-1 text-[13px] text-text-2">
                        用自然语言生成策略规则，或直接载入下方 DSL v2.5 模板进入研究台与历史回测。
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <VoltButton size="sm" variant="primary" icon={<Sparkles />} onClick={() => setShowAIBuilder(true)}>
                        AI 对话生成策略
                      </VoltButton>
                      <VoltButton size="sm" variant="secondary" icon={<Plus />} onClick={() => setShowNew(true)}>
                        新建空白策略
                      </VoltButton>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
                    {STARTER_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => {
                          setTemplateId(tpl.id);
                          setNewName(tpl.name);
                          setShowNew(true);
                        }}
                        className="group flex cursor-pointer flex-col justify-between gap-4 rounded-xl border border-border bg-card p-4 text-left transition-colors hover:border-accent/50 hover:bg-surface-hover/50"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[11px] font-semibold text-accent-text">
                              模板蓝图
                            </span>
                            <span className="font-mono text-[11px] text-text-3">DSL v2.5</span>
                          </div>
                          <div className="mt-2 font-display text-[15px] font-bold text-text group-hover:text-accent-text">
                            {tpl.name}
                          </div>
                          <div className="mt-1 text-[12.5px] leading-relaxed text-text-2">{tpl.desc}</div>
                        </div>
                        <div className="flex items-center justify-between border-t border-border/60 pt-2.5 text-[12px] font-medium text-accent-text">
                          <span>载入研究台</span>
                          <ArrowRight className="size-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              ) : filteredStrategies.length === 0 ? (
                <div className="py-16 text-center text-[13px] text-text-3">
                  未找到匹配「{searchQuery}」的策略
                </div>
              ) : (
                <StrategyCardGrid
                  strategies={filteredStrategies}
                  viewMode={viewMode}
                  onOpen={openStrategy}
                  onDelete={(s) => {
                    setDeleteConflict(null);
                    setDeleteTarget(s);
                  }}
                />
              )}
            </div>
          )}
        </div>
      ) : (
      <>
      {/* 单行一体化详情顶栏：面包屑 + 4 视图切换 + 体检抽屉 + 删除 */}
      <div className={cn(
        "flex flex-wrap items-center justify-between gap-3 border-b border-border bg-card/60 px-5 xl:px-7 2xl:px-8",
        zenMode ? "py-1.5" : "min-h-[52px] py-2"
      )}>
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setView("grid")}
            className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[12.5px] font-medium text-text-2 transition-colors hover:bg-surface-hover hover:text-text"
          >
            <ArrowLeft className="size-3.5" />
            策略库
          </button>
          {active && (
            <>
              <span className="text-text-3/60">/</span>
              <span className="truncate font-display text-[14.5px] font-bold text-text">{active.name}</span>
              <span className="shrink-0 rounded bg-accent-soft px-1.5 py-0.5 font-mono text-[11px] font-semibold text-accent-text">
                v{String(latest?.version_no ?? "—")}
              </span>
              {!zenMode && (
                <span
                  className="hidden shrink-0 items-center gap-1.5 rounded px-2 py-0.5 text-[11px] font-medium sm:inline-flex"
                  style={{
                    color: statusTone(active.status),
                    background: `color-mix(in srgb, ${statusTone(active.status)} 12%, transparent)`,
                  }}
                >
                  <span className="size-1.5 rounded-full" style={{ background: statusTone(active.status) }} />
                  {active.status}
                </span>
              )}
            </>
          )}
        </div>

        <RubberSegment
          items={TABS.map((t) => ({
            value: t.id,
            label: (
              <span className="inline-flex items-center gap-1.5">
                <t.icon className="size-3.5" />
                {t.label}
              </span>
            ),
          }))}
          value={normalizedSegmentTab}
          onChange={(v) => setTab(v as TabId)}
          size="sm"
          trackColor="var(--surface)"
          thumbColor="var(--accent)"
          textColor="var(--text-2)"
          activeTextColor="var(--on-accent)"
        />

        {!zenMode && active && (
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowReadinessDrawer(true)}
              className="tnum inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1 text-[11.5px] font-semibold text-text-2 transition-colors hover:border-accent/50 hover:text-text"
            >
              <ShieldCheck className="size-3.5 text-accent-text" />
              <span>体检与上线</span>
              <span className="font-mono text-accent-text">{readinessPassed}/{readinessTotal}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setDeleteConflict(null);
                setDeleteTarget(active);
              }}
              className="hidden items-center gap-1 rounded-md px-2 py-1 text-[12px] font-medium text-text-3 transition-colors hover:bg-bear/10 hover:text-bear md:inline-flex"
            >
              <Trash2 className="size-3.5" />
              删除
            </button>
          </div>
        )}
      </div>

      <div className="flex min-h-0 flex-1">
        {/* 内容区 */}
        <div className="min-w-0 flex-1 overflow-y-auto">
          {isLoading ? (
            <div className="space-y-3 p-6">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-20" style={{ opacity: 1 - i * 0.2 } as React.CSSProperties} />
              ))}
            </div>
          ) : !activeId ? (
            <EmptyState icon={<Cpu />} title="选择策略" description="返回策略列表选择一个策略查看工作区。" />
          ) : tab === "canvas" ? (
            /* 全屏 16 节点画布模式 */
            <div className="h-full">
              {saveMsg && (
                <div className="absolute left-1/2 top-16 z-20 -translate-x-1/2 rounded-lg bg-accent-soft px-3 py-1.5 text-[12px] font-medium text-accent-text shadow-modal">
                  {saveMsg}
                </div>
              )}
              <CanvasEditor
                initialDsl={(latest?.rule_dsl as Record<string, unknown>) ?? null}
                keywordHint={keywordHint}
                onSave={(dsl) => {
                  setSaveMsg("");
                  createVersion.mutate(
                    { rule_dsl: dsl, created_by: "web-canvas" },
                    {
                      onSuccess: () => setSaveMsg("已保存为新版本"),
                      onError: (e) => setSaveMsg(e instanceof Error ? e.message : "保存失败"),
                    }
                  );
                }}
              />
            </div>
          ) : (
            /* Coinbase x OKX 风格核心策略研究台 Studio */
            <StrategyStudioView
              strategyId={activeId}
              latest={latest}
              latestVersionId={latestVersionId}
              versions={versions}
              backtests={recentBacktests}
              dryruns={recentDryruns}
              readiness={readiness}
              initialTicketTab={tab === "publish" || tab === "dryrun" ? "deploy" : "tune"}
              initialIntelTab={
                tab === "backtest" ? "trades" : tab === "versions" ? "versions" : "pipeline"
              }
              onOpenCanvas={() => setTab("canvas")}
              onOpenReadinessDrawer={() => setShowReadinessDrawer(true)}
            />
          )}
        </div>
      </div>
      </>
      )}

      {/* 新建策略弹窗(grid / detail 共用) */}
      {showNew && (
        <ObsidianModal
          open
          onClose={() => setShowNew(false)}
          tone="amber"
          maxWidth="max-w-[480px]"
          eyebrow="STRATEGY WORKBENCH"
          title="新建策略"
          subtitle="挑选一套可自由修改的 Rule DSL v2.5 初始骨架："
          footer={
            <>
              <VoltButton variant="secondary" onClick={() => setShowNew(false)}>取消</VoltButton>
              <SpecularButton
                size="sm"
                tint="#e5a93c"
                tintOpacity={0.32}
                disabled={!newName.trim() || createStrategy.isPending}
                onClick={() => createStrategy.mutate(newName.trim())}
              >
                {createStrategy.isPending ? "创建中…" : "创建"}
              </SpecularButton>
            </>
          }
        >
          <div className="space-y-3">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="策略名称"
              autoFocus
              className="w-full rounded-lg border border-border bg-surface px-3 py-2.5 text-[13px] text-text outline-none focus:border-accent"
            />
            <div className="rounded-lg border border-border bg-surface p-2.5 text-xs">
              <div className="mb-1.5 font-mono text-[10.5px] uppercase tracking-[0.06em] text-text-2">
                交易选股池模式 ({sectorParam && sectorParam !== "all" ? getSectorMeta(sectorParam)?.name ?? meta.shortLabel : meta.shortLabel})
              </div>
              <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px]">
                <button
                  type="button"
                  onClick={() => setPoolMode("universe")}
                  className={cn(
                    "rounded-md border px-2.5 py-1.5 text-left transition",
                    poolMode === "universe"
                      ? "border-accent bg-accent-soft font-semibold text-accent-text"
                      : "border-border bg-card text-text-2 hover:text-text"
                  )}
                >
                  <div>全市场 / 行业动态池</div>
                  <div className="mt-0.5 text-[9.5px] opacity-80">自动轮动板块 Top-K 标的</div>
                </button>
                <button
                  type="button"
                  onClick={() => setPoolMode("basket")}
                  className={cn(
                    "rounded-md border px-2.5 py-1.5 text-left transition",
                    poolMode === "basket"
                      ? "border-accent bg-accent-soft font-semibold text-accent-text"
                      : "border-border bg-card text-text-2 hover:text-text"
                  )}
                >
                  <div>多标的精选组</div>
                  <div className="mt-0.5 text-[9.5px] opacity-80">固定追踪 {meta.watchSymbols.slice(0, 3).join(", ")} 等</div>
                </button>
              </div>
              {(symbolsParam || excludeSymbolsParam) && (
                <div className="mt-2 rounded bg-card px-2 py-1 font-mono text-[10px] text-accent-text">
                  {symbolsParam ? `已带入精选篮子：${symbolsParam}` : ""}
                  {excludeSymbolsParam ? ` · 自动隔离高危标的：${excludeSymbolsParam}` : ""}
                </div>
              )}
            </div>
            <div className="grid grid-cols-1 gap-2">
              {STARTER_TEMPLATES.map((tpl) => {
                const active = templateId === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setTemplateId(tpl.id)}
                    className={cn(
                      "rounded-lg border px-3 py-2 text-left transition",
                      active
                        ? "border-accent/60 bg-accent-soft"
                        : "border-border bg-surface hover:border-border-hover"
                    )}
                  >
                    <div className="text-xs font-semibold text-text">{tpl.name}</div>
                    <div className="mt-0.5 text-[11px] text-text-2">{tpl.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>
          {createStrategy.isError && (
            <div className="mt-2 rounded-lg bg-bear/10 px-3 py-2 text-[12px] text-bear">创建失败,请重试</div>
          )}
        </ObsidianModal>
      )}

      {/* AI 对话生成策略工作台 */}
      {showAIBuilder && (
        <AIStrategyBuilderModal
          open
          onClose={() => setShowAIBuilder(false)}
          onCreated={(newId) => {
            qc.invalidateQueries({ queryKey: ["strategies"] });
            setSelectedId(newId);
            setTab("studio");
            setView("detail");
          }}
        />
      )}

      {/* 删除 / 归档确认弹窗 */}
      {deleteTarget && (
        <ObsidianModal
          open
          onClose={() => {
            setDeleteTarget(null);
            setDeleteConflict(null);
          }}
          tone="danger"
          maxWidth="max-w-[460px]"
          eyebrow="STRATEGY STUDIO · LIFECYCLE"
          title={`删除策略「${deleteTarget.name}」`}
          subtitle="删除后将永久移除该策略草稿及其未绑定版本，不可撤销。"
          footer={
            <div className="flex w-full items-center justify-end gap-2">
              <VoltButton
                variant="secondary"
                onClick={() => {
                  setDeleteTarget(null);
                  setDeleteConflict(null);
                }}
              >
                取消
              </VoltButton>
              {deleteConflict ? (
                <VoltButton
                  variant="primary"
                  disabled={archiveStrategy.isPending}
                  onClick={async () => {
                    try {
                      await archiveStrategy.mutateAsync(deleteTarget.id);
                      notify("已归档策略", `${deleteTarget.name} 已设为 archived`, "amber");
                      setDeleteTarget(null);
                      setDeleteConflict(null);
                    } catch (err) {
                      notify("归档失败", err instanceof Error ? err.message : "操作失败", "bear");
                    }
                  }}
                >
                  <Archive className="size-3.5" />
                  {archiveStrategy.isPending ? "归档中…" : "改为归档 (Archived)"}
                </VoltButton>
              ) : (
                <VoltButton
                  variant="primary"
                  disabled={deleteStrategy.isPending}
                  onClick={async () => {
                    const target = deleteTarget;
                    try {
                      await deleteStrategy.mutateAsync(target.id);
                      if (selectedId === target.id) {
                        setSelectedId(null);
                        setView("grid");
                      }
                      if (strategyIdHint === target.id) {
                        const nextParams = new URLSearchParams(searchParams);
                        nextParams.delete("strategyId");
                        nextParams.delete("openTab");
                        setSearchParams(nextParams, { replace: true });
                      }
                      notify("策略已删除", target.name, "bull");
                      setDeleteTarget(null);
                    } catch (err) {
                      if (err instanceof ApiError && err.status === 409) {
                        try {
                          const parsed = JSON.parse(err.message);
                          const d = parsed?.detail ?? parsed;
                          setDeleteConflict({
                            message: d?.message || "该策略存在历史回测或资金关联记录，无法直接物理删除",
                            hint: d?.hint,
                          });
                          return;
                        } catch {
                          setDeleteConflict({
                            message: "该策略存在关联运行记录，建议改为归档以保留审计历史。",
                          });
                          return;
                        }
                      }
                      notify("删除失败", err instanceof Error ? err.message : "请重试", "bear");
                    }
                  }}
                >
                  <Trash2 className="size-3.5" />
                  {deleteStrategy.isPending ? "删除中…" : "确认删除"}
                </VoltButton>
              )}
            </div>
          }
        >
          {deleteConflict ? (
            <div className="space-y-2 rounded-xl border border-warn/35 bg-warn/10 p-3.5 text-[12.5px] leading-relaxed text-text">
              <div className="font-semibold text-accent-text">{deleteConflict.message}</div>
              {deleteConflict.hint && <div className="text-xs text-text-2">{deleteConflict.hint}</div>}
            </div>
          ) : (
            <div className="rounded-xl border border-border bg-surface p-3.5 text-[12.5px] leading-relaxed text-text-2">
              若该策略已关联历史回测或成长进化档案，系统会自动保护并发起归档提示，不会误删审计轨迹。
            </div>
          )}
        </ObsidianModal>
      )}

      {/* 上下文体检与实盘门禁抽屉 */}
      <ReadinessDrawer
        open={showReadinessDrawer}
        strategyId={activeId}
        strategyName={active?.name}
        onClose={() => setShowReadinessDrawer(false)}
      />
    </div>
  );
}

