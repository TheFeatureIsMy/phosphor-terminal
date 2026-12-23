import { useEffect, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { backtestRequestBody } from "@/lib/backtest-request";
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Cpu,
  GitBranch,
  History,
  LayoutGrid,
  List,
  PlayCircle,
  Plus,
  Rocket,
  Search,
  Shield,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle,
} from "lucide-react";
import { EmptyState } from "@/components/shell/EmptyState";
import { ObsidianModal } from "@/components/shell/ObsidianModal";
import { Skeleton } from "@/components/shell/Skeleton";
import { VoltButton } from "@/components/shell/VoltButton";
import { VoltCard } from "@/components/shell/VoltCard";
import RubberSegment from "@/components/RubberSegment";
import SpecularButton from "@/components/SpecularButton";
import { ApiError } from "@/lib/api";
import { useArchiveStrategy, useCreateVersion, useDeleteStrategy, useStrategyWorkspace, useValidateDSL } from "@/lib/hooks";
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
import { VersionTimeline, type VersionItem } from "./VersionTimeline";
import { PublishFlow } from "./PublishFlow";
import { StrategyGroupPanel } from "./StrategyGroupPanel";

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

const TABS: { id: TabId; label: string; icon: typeof Cpu }[] = [
  { id: "canvas", label: "画布", icon: Cpu },
  { id: "validation", label: "校验", icon: ShieldCheck },
  { id: "backtest", label: "回测", icon: History },
  { id: "dryrun", label: "Dry-run", icon: PlayCircle },
  { id: "versions", label: "版本", icon: GitBranch },
  { id: "publish", label: "发布", icon: Rocket },
];

export default function StrategyWorkspacePage() {
  const navigate = useNavigate();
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
  const strategies = Array.isArray(strategiesRaw) ? strategiesRaw : [];
  const [selectedId, setSelectedId] = useState<string | null>(strategyIdHint);
  const [tab, setTab] = useState<TabId>(openTabHint ?? "canvas");
  const [view, setView] = useState<"grid" | "detail">(strategyIdHint ? "detail" : "grid");
  const [listMode, setListMode] = useState<"strategies" | "groups">("strategies");
  const [viewMode, setViewMode] = useState<StrategyViewMode>("table");
  const [searchQuery, setSearchQuery] = useState("");
  const [poolMode, setPoolMode] = useState<"universe" | "basket">("universe");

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
  const validate = useValidateDSL();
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
        setTab("canvas");
      }
    },
  });

  const active = strategies?.find((s) => s.id === activeId);
  const ws = workspace as Record<string, unknown> | undefined;
  const versions = (ws?.versions ?? []) as Record<string, unknown>[];
  const latest = versions[0];
  const latestVersionId = String(ws?.latest_version_id ?? latest?.id ?? "");



  // Auto-validate once per version load (prevent infinite retry loop on error)
  const autoValidatedRef = useState<{ versionId: string }>({ versionId: "" })[0];
  useEffect(() => {
    if (autoValidatedRef.versionId !== latestVersionId) {
      autoValidatedRef.versionId = latestVersionId;
      validate.reset();
    }
    if (
      latest?.rule_dsl &&
      tab === "validation" &&
      latestVersionId &&
      autoValidatedRef.versionId === latestVersionId &&
      !validate.data &&
      !validate.isPending &&
      !validate.isError
    ) {
      validate.mutate(latest.rule_dsl as Record<string, unknown>);
    }
  }, [latestVersionId, latest, tab]);

  const recentBacktests = (ws?.recent_backtests ?? []) as Record<string, unknown>[];
  const recentDryruns = (ws?.recent_dryruns ?? []) as Record<string, unknown>[];
  const readiness = ws?.readiness as Record<string, unknown> | undefined;

  const openStrategy = (id: string, targetTab: TabId) => {
    setSelectedId(id);
    setTab(targetTab);
    setView("detail");
  };

  const filteredStrategies = strategies.filter((s) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return s.name.toLowerCase().includes(q) || s.strategy_type.toLowerCase().includes(q) || s.status.toLowerCase().includes(q);
  });

  return (
    <div className="flex h-full flex-col">
      {view === "grid" ? (
        /* 策略工坊主视图（高密度列表 + 组合视图） */
        <div className="min-h-0 w-full flex-1 overflow-y-auto px-5 py-5 xl:px-7 2xl:px-8">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
            <div className="flex min-w-0 flex-wrap items-center gap-3">
              <h1 className="font-display text-[20px] font-bold tracking-tight text-text">
                策略工坊
              </h1>
              <span className="tnum rounded-md bg-surface px-2 py-0.5 font-mono text-[11px] font-medium text-text-2">
                {strategies.length} 个策略
              </span>
              {listMode === "strategies" && strategies.length > 0 && (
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
                  { value: "strategies", label: "单策略库" },
                  { value: "groups", label: "多策略组合" },
                ]}
                value={listMode}
                onChange={(v) => setListMode(v as "strategies" | "groups")}
                size="sm"
                trackColor="var(--surface)"
                thumbColor="var(--accent)"
                textColor="var(--text-2)"
                activeTextColor="var(--on-accent)"
              />
              {listMode === "strategies" && strategies.length > 0 && (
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
          ) : strategies.length === 0 ? (
            <div className="mt-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
                <div>
                  <div className="font-display text-[16px] font-bold text-text">从零开始或加载一套研究蓝图</div>
                  <p className="mt-1 text-[13px] text-text-2">
                    用自然语言生成策略规则，或直接载入下方 DSL v2.5 模板进入可视化画布与历史回测。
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
                      <span>载入画布</span>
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
            <div className="mt-4">
              <StrategyCardGrid
                strategies={filteredStrategies}
                viewMode={viewMode}
                onOpen={openStrategy}
                onDelete={(s) => {
                  setDeleteConflict(null);
                  setDeleteTarget(s);
                }}
              />
            </div>
          )}
        </div>
      ) : (
      <>
      {/* 单行一体化详情顶栏：面包屑 + Tab 导航 + 操作 */}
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
          value={tab}
          onChange={(v) => setTab(v as TabId)}
          size="sm"
          trackColor="var(--surface)"
          thumbColor="var(--accent)"
          textColor="var(--text-2)"
          activeTextColor="var(--on-accent)"
        />

        {!zenMode && active && (
          <button
            type="button"
            onClick={() => {
              setDeleteConflict(null);
              setDeleteTarget(active);
            }}
            className="hidden shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[12px] font-medium text-text-3 transition-colors hover:bg-bear/10 hover:text-bear md:inline-flex"
          >
            <Trash2 className="size-3.5" />
            删除
          </button>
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
          ) : (
            <>
              {/* 画布 Tab：可编辑 + AI 生成 */}
              {tab === "canvas" && (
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
              )}

              {/* 校验 Tab */}
              {tab === "validation" && (
                <div className="space-y-4 p-6">
                  <ValidationPanel
                    validate={validate}
                    latest={latest}
                    latestVersionId={latestVersionId}
                  />
                </div>
              )}

              {/* 回测 Tab */}
              {tab === "backtest" && (
                <div className="space-y-4 p-6">
                  <BacktestPanel
                    strategyId={activeId}
                    backtests={recentBacktests}
                    latestVersionId={latestVersionId}
                    dsl={(latest?.rule_dsl as Record<string, unknown> | undefined) ?? null}
                  />
                </div>
              )}

              {/* Dry-run Tab */}
              {tab === "dryrun" && (
                <div className="space-y-4 p-6">
                  <DryrunPanel
                    dryruns={recentDryruns}
                    latestVersionId={latestVersionId}
                    readiness={readiness}
                  />
                </div>
              )}

              {/* 版本 Tab */}
              {tab === "versions" && (
                <div className="p-6">
                  <VoltCard className="p-[22px]">
                    <div className="mb-4 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
                      版本时间线 · {versions.length}
                    </div>
                    <VersionTimeline strategyId={activeId ?? ""} versions={versions as unknown as VersionItem[]} latestVersionId={latestVersionId} />
                  </VoltCard>
                </div>
              )}

              {/* 发布 Tab */}
              {tab === "publish" && (
                <div className="p-6">
                  <VoltCard className="p-[22px]">
                    <div className="mb-4 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
                      发布上线(目标 dry-run)
                    </div>
                    <PublishFlow
                      version={latest ? { id: latestVersionId, version_no: Number(latest.version_no ?? 0), status: String(latest.status ?? "draft") } : null}
                      dslSymbols={Array.isArray((latest?.rule_dsl as Record<string, unknown> | undefined)?.symbols)
                        ? ((latest?.rule_dsl as Record<string, unknown>).symbols as unknown[]).map(String)
                        : undefined}
                      onGoto={(t) => setTab(t)}
                    />
                  </VoltCard>
                </div>
              )}
            </>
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
            setTab("canvas");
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
    </div>
  );
}

/* ================= 校验面板 ================= */

function ValidationPanel({
  validate,
  latest,
  latestVersionId,
}: {
  validate: ReturnType<typeof useValidateDSL>;
  latest: Record<string, unknown> | undefined;
  latestVersionId: string;
}) {
  const result = validate.data;

  if (!latest) {
    return <EmptyState icon={<ShieldCheck />} title="无版本" description="该策略暂无版本可校验。" />;
  }

  return (
    <div className="space-y-4">
      {/* 校验操作 */}
      <VoltCard className="p-[22px]">
        <div className="flex items-center justify-between">
          <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
            DSL 校验
          </div>
          <VoltButton
            size="sm"
            onClick={() => validate.mutate(latest.rule_dsl as Record<string, unknown>)}
            disabled={validate.isPending}
          >
            {validate.isPending ? "校验中…" : "重新校验"}
          </VoltButton>
        </div>
        {result && (
          <div className="mt-4 space-y-3">
            {/* 总状态 */}
            <div className={cn(
              "flex items-center gap-2.5 rounded-lg px-3.5 py-2.5 text-[13px] font-semibold",
              result.valid ? "bg-bull/10 text-bull" : "bg-bear/10 text-bear"
            )}>
              {result.valid ? <CheckCircle2 className="size-4" /> : <XCircle className="size-4" />}
              {result.valid ? "校验通过" : `校验失败 (${result.error_count} 个错误)`}
              {result.warning_count > 0 && (
                <span className="ml-2 text-warn">
                  <AlertTriangle className="mr-1 inline size-3.5" />
                  {result.warning_count} 个警告
                </span>
              )}
            </div>

            {/* 错误列表 */}
            {result.errors.length > 0 && (
              <div className="space-y-1.5">
                <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-bear">错误</div>
                {result.errors.map((e, i) => (
                  <div key={i} className="rounded-lg border border-bear/20 bg-bear/5 px-3 py-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-bear/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-bear">{e.code}</span>
                      <span className="font-mono text-[11px] text-text-3">{e.path}</span>
                    </div>
                    <div className="mt-1 text-[12px] text-text">{e.message}</div>
                  </div>
                ))}
              </div>
            )}

            {/* 警告列表 */}
            {result.warnings.length > 0 && (
              <div className="space-y-1.5">
                <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-warn">警告</div>
                {result.warnings.map((w, i) => (
                  <div key={i} className="rounded-lg border border-warn/20 bg-warn/5 px-3 py-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-warn/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-warn">{w.code}</span>
                      <span className="font-mono text-[11px] text-text-3">{w.path}</span>
                    </div>
                    <div className="mt-1 text-[12px] text-text">{w.message}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        {!result && !validate.isPending && (
          <div className="mt-3 text-[12.5px] text-text-2">
            点击「重新校验」对当前版本 DSL 进行完整规则校验。
          </div>
        )}
      </VoltCard>

      {/* 版本信息 */}
      <VoltCard className="p-[22px]">
        <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
          版本信息
        </div>
        <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2">
          {[
            ["版本号", String(latest.version_no ?? "—")],
            ["状态", String(latest.status ?? "—")],
            ["DSL Hash", String(latest.dsl_hash ?? "—").slice(0, 16) + "…"],
            ["版本 ID", latestVersionId.slice(0, 8) + "…"],
          ].map(([k, v]) => (
            <div key={k}>
              <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-text-3">{k}</div>
              <div className="tnum mt-0.5 font-mono text-[13px] font-semibold text-text">{v}</div>
            </div>
          ))}
        </div>
      </VoltCard>
    </div>
  );
}

/* ================= 回测面板 ================= */

function BacktestPanel({
  strategyId,
  backtests,
  latestVersionId,
  dsl,
}: {
  strategyId: string;
  backtests: Record<string, unknown>[];
  latestVersionId: string;
  dsl: Record<string, unknown> | null;
}) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { notify } = useToast();
  const { market, meta } = useMarketScope();
  const [starting, setStarting] = useState(false);
  const [universeStarting, setUniverseStarting] = useState(false);
  const [message, setMessage] = useState("");
  const [activeJob, setActiveJob] = useState<{
    commandId: string;
    status: string;
    error?: string | null;
  } | null>(null);
  const univCfg = (dsl?.universe ?? {}) as Record<string, unknown>;
  const riskCfg = (dsl?.risk ?? {}) as Record<string, unknown>;
  const symbols = Array.isArray(dsl?.symbols) && dsl.symbols.length > 0
    ? (dsl.symbols as unknown[]).map(String)
    : meta.watchSymbols.slice(0, 5);
  const defaultCapital = 100000;
  const defaultSlots = Math.max(1, Number(univCfg.max_open_trades ?? riskCfg.max_open_trades ?? 5));
  const defaultStake = Math.round(((defaultCapital * 0.99) / defaultSlots) * 100) / 100;

  const refreshWorkspace = () => {
    void qc.invalidateQueries({ queryKey: ["strategies", strategyId, "workspace"] });
  };

  useEffect(() => {
    if (!activeJob) return;
    if (["succeeded", "completed", "failed", "cancelled", "timeout"].includes(activeJob.status)) {
      return;
    }
    let cancelled = false;
    const poll = async () => {
      try {
        const res = await api.get<{
          command_id: string;
          command_status: string;
          error_message?: string | null;
          backtest_run?: { id: number } | null;
        }>(`/api/v2/backtest/status/${activeJob.commandId}`);
        if (cancelled) return;
        const st = res.command_status || "unknown";
        const runId = res.backtest_run?.id ?? null;
        setActiveJob({
          commandId: res.command_id,
          status: st,
          error: res.error_message,
        });
        if (["succeeded", "completed"].includes(st)) {
          setMessage(`回测已完成${runId ? ` (#${runId})` : ""}，结果已刷新。`);
          notify("回测已完成", runId ? `记录 #${runId}` : "已更新下方记录列表", "bull");
          refreshWorkspace();
        } else if (["failed", "cancelled", "timeout"].includes(st)) {
          setMessage(`回测失败：${res.error_message || st}`);
          notify("回测失败", res.error_message || st, "bear");
          refreshWorkspace();
        }
      } catch {
        // Retry silently on transient poll failure
      }
    };
    const timer = window.setInterval(() => void poll(), 1500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [activeJob, strategyId]);

  const start = async () => {
    if (!latestVersionId || !dsl) return;
    setStarting(true);
    setMessage("");
    try {
      const res = await api.post<{ command_id: string; status: string }>("/api/v2/backtest", backtestRequestBody({
        dsl,
        strategyVersionId: latestVersionId,
        symbols: symbols.length > 0 ? symbols : [meta.defaultSymbol],
        initialCapital: defaultCapital,
        maxOpenTrades: defaultSlots,
        stakeAmount: defaultStake,
      }));
      setActiveJob({ commandId: res.command_id, status: res.status || "pending" });
      setMessage(`回测已提交 (${res.command_id.slice(0, 8)} · ${res.status || "pending"})，正在实时追踪进度…`);
      notify("回测已提交", `ID: ${res.command_id.slice(0, 8)}`, "amber");
      refreshWorkspace();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "提交失败";
      setMessage(msg);
      notify("回测提交失败", msg, "bear");
    } finally {
      setStarting(false);
    }
  };

  const startUniverseBacktest = async () => {
    if (!dsl) return;
    setUniverseStarting(true);
    setMessage("");
    try {
      const res = await api.post<{ backtest_run_id: number | null; universe_symbols: string[]; metrics: Record<string, unknown> }>(
        "/api/v2/scanner/universe-backtest",
        {
          strategy_version_id: latestVersionId || undefined,
          dsl,
          mode: String(univCfg.mode ?? "dynamic_screener") as "dynamic_screener" | "scanner_replay",
          market_id: String(univCfg.market_id ?? market),
          sector_id: String(univCfg.sector_id ?? "all"),
          rank_by: String(univCfg.rank_by ?? "volume_surge"),
          top_k: Number(univCfg.top_k ?? 6),
          rebalance_interval: String(univCfg.rebalance_interval ?? "4h"),
          max_open_trades: defaultSlots,
          initial_capital: defaultCapital,
          stake_amount: defaultStake,
          allow_offline_benchmark: true,
          persist: true,
        },
      );
      setMessage(
        `全市场组合回测已完成 (#${res.backtest_run_id ?? "—"} · ${res.universe_symbols.length} 标的 · 收益 ${Number(res.metrics?.total_return ?? 0).toFixed(2)}%)。`
      );
      notify("组合回测已完成", `#${res.backtest_run_id ?? "—"} · 收益 ${Number(res.metrics?.total_return ?? 0).toFixed(2)}%`, "bull");
      refreshWorkspace();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "组合回测提交失败";
      setMessage(msg);
      notify("组合回测失败", msg, "bear");
    } finally {
      setUniverseStarting(false);
    }
  };

  const latestBt = backtests[0];
  const latestRet = latestBt?.total_return != null ? Number(latestBt.total_return) : null;
  const latestSharpe = latestBt?.sharpe_ratio != null ? Number(latestBt.sharpe_ratio) : null;
  const latestMdd = latestBt?.max_drawdown != null ? Number(latestBt.max_drawdown) : null;
  const latestWr = latestBt?.win_rate != null ? Number(latestBt.win_rate) : null;

  return (
    <div className="space-y-4">
      {/* 紧凑单行发起栏 */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-5 py-3.5">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[12px] font-semibold text-text">回测资产池</span>
            {symbols.slice(0, 5).map((sym) => (
              <span
                key={sym}
                className="rounded bg-surface px-1.5 py-0.5 font-mono text-[11px] font-medium text-text-2"
              >
                {sym}
              </span>
            ))}
            {symbols.length > 5 && (
              <span className="rounded bg-surface px-1.5 py-0.5 font-mono text-[11px] text-text-3">
                +{symbols.length - 5}
              </span>
            )}
          </div>
          <div className="tnum text-[12px] text-text-3">
            共 {symbols.length} 只标的 · 默认本金 {defaultCapital.toLocaleString()} · {defaultSlots} 槽位 · 单笔 {defaultStake.toLocaleString()}（≈99% 满仓等权）
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <VoltButton
            size="sm"
            variant="secondary"
            disabled={universeStarting || !dsl}
            onClick={() => void startUniverseBacktest()}
          >
            {universeStarting ? "组合测算中…" : "全市场组合回测"}
          </VoltButton>
          <VoltButton
            size="sm"
            variant="primary"
            icon={<History />}
            disabled={starting || !latestVersionId || !dsl}
            onClick={() => void start()}
          >
            {starting ? "提交中…" : "启动回测"}
          </VoltButton>
        </div>
      </div>

      {/* 实时任务追踪条 */}
      {(activeJob || message) && (
        <div className="flex flex-wrap items-center gap-2.5 rounded-lg border border-border bg-surface/70 px-4 py-2.5 font-mono text-[12px]">
          {activeJob && (
            <span
              className="rounded px-1.5 py-0.5 text-[11px] font-bold uppercase"
              style={{
                color: statusTone(activeJob.status),
                background: `color-mix(in srgb, ${statusTone(activeJob.status)} 14%, transparent)`,
              }}
            >
              {activeJob.status}
            </span>
          )}
          {activeJob && <span className="text-text-3">任务 {activeJob.commandId.slice(0, 8)}</span>}
          {activeJob && ["pending", "running", "retry_waiting"].includes(activeJob.status) && (
            <span className="animate-pulse text-accent-text">实时追踪中…</span>
          )}
          {message && <span className="text-accent-text">{message}</span>}
        </div>
      )}

      {/* 最新回测 4-KPI 横条 */}
      {latestBt && (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-2.5">
            <div className="flex items-center gap-2 text-[12px]">
              <span className="font-semibold text-text">最新回测表现</span>
              <span className="font-mono text-[11.5px] text-text-3">#{String(latestBt.id)}</span>
            </div>
            <button
              type="button"
              onClick={() => navigate(`/factory?tab=backtest&run=${encodeURIComponent(String(latestBt.id))}`)}
              className="inline-flex items-center gap-1 text-[12px] font-medium text-accent-text transition-opacity hover:opacity-80"
            >
              查看完整 Tearsheet
              <ArrowRight className="size-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 divide-y divide-border sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="px-5 py-4">
              <div className="text-[11.5px] text-text-3">总收益</div>
              <div className={cn("tnum mt-1 font-display text-[22px] font-bold leading-none", latestRet != null ? (latestRet >= 0 ? "text-bull" : "text-bear") : "text-text-3")}>
                {latestRet != null ? `${latestRet >= 0 ? "+" : ""}${latestRet.toFixed(2)}%` : "—"}
              </div>
            </div>
            <div className="px-5 py-4">
              <div className="text-[11.5px] text-text-3">Sharpe</div>
              <div className="tnum mt-1 font-display text-[22px] font-bold leading-none text-text">
                {latestSharpe != null ? latestSharpe.toFixed(2) : "—"}
              </div>
            </div>
            <div className="px-5 py-4">
              <div className="text-[11.5px] text-text-3">最大回撤</div>
              <div className="tnum mt-1 font-display text-[22px] font-bold leading-none text-bear">
                {latestMdd != null ? `${latestMdd.toFixed(1)}%` : "—"}
              </div>
            </div>
            <div className="px-5 py-4">
              <div className="text-[11.5px] text-text-3">胜率</div>
              <div className="tnum mt-1 font-display text-[22px] font-bold leading-none text-text">
                {latestWr != null ? `${latestWr.toFixed(0)}%` : "—"}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 回测记录表格（点击直达 Tearsheet） */}
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex items-center justify-between border-b border-border px-5 py-3">
          <span className="text-[12px] font-semibold text-text">回测历史 · {backtests.length}</span>
          {backtests.length > 0 && (
            <span className="text-[11.5px] text-text-3">点击任意记录查看完整报告</span>
          )}
        </div>
        {backtests.length === 0 ? (
          <EmptyState compact icon={<History />} title="暂无回测记录" description="启动一次回测后,结果会显示在这里。" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-border/70 bg-surface/40 text-[11px] font-medium text-text-3">
                  <th className="py-2 pl-5 pr-3 font-medium">记录</th>
                  <th className="px-3 py-2 font-medium">状态</th>
                  <th className="px-3 py-2 text-right font-medium">总收益</th>
                  <th className="px-3 py-2 text-right font-medium">Sharpe</th>
                  <th className="px-3 py-2 text-right font-medium">最大回撤</th>
                  <th className="px-3 py-2 text-right font-medium">胜率</th>
                  <th className="px-3 py-2 text-right font-medium">时间</th>
                  <th className="pl-3 pr-5 py-2 text-right font-medium">报告</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {backtests.map((bt) => {
                  const ret = bt.total_return != null ? Number(bt.total_return) : null;
                  const tone = statusTone(String(bt.status ?? ""));
                  return (
                    <tr
                      key={String(bt.id)}
                      onClick={() => navigate(`/factory?tab=backtest&run=${encodeURIComponent(String(bt.id))}`)}
                      className="group cursor-pointer transition-colors hover:bg-surface-hover/65"
                    >
                      <td className="py-3 pl-5 pr-3 font-mono text-[12.5px] font-semibold text-text">
                        #{String(bt.id)}
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className="inline-flex items-center gap-1.5 text-[11.5px] font-medium"
                          style={{ color: tone }}
                        >
                          <span className="size-1.5 rounded-full" style={{ background: tone }} />
                          {String(bt.status ?? "—")}
                        </span>
                      </td>
                      <td className="tnum px-3 py-3 text-right font-mono text-[12.5px] font-semibold">
                        {ret != null ? (
                          <span className={ret >= 0 ? "text-bull" : "text-bear"}>
                            {ret >= 0 ? "+" : ""}{ret.toFixed(2)}%
                          </span>
                        ) : (
                          <span className="text-text-3">—</span>
                        )}
                      </td>
                      <td className="tnum px-3 py-3 text-right font-mono text-[12.5px] text-text-2">
                        {bt.sharpe_ratio != null ? Number(bt.sharpe_ratio).toFixed(2) : "—"}
                      </td>
                      <td className="tnum px-3 py-3 text-right font-mono text-[12.5px] text-bear">
                        {bt.max_drawdown != null ? `${Number(bt.max_drawdown).toFixed(1)}%` : "—"}
                      </td>
                      <td className="tnum px-3 py-3 text-right font-mono text-[12.5px] text-text-2">
                        {bt.win_rate != null ? `${Number(bt.win_rate).toFixed(0)}%` : "—"}
                      </td>
                      <td className="tnum px-3 py-3 text-right font-mono text-[11.5px] text-text-3">
                        {bt.completed_at
                          ? new Date(String(bt.completed_at)).toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
                          : bt.started_at
                            ? new Date(String(bt.started_at)).toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
                            : "—"}
                      </td>
                      <td className="pl-3 pr-5 py-3 text-right">
                        <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-accent-text opacity-80 transition-opacity group-hover:opacity-100">
                          详情
                          <ArrowRight className="size-3" />
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

/* ================= Dry-run 面板 ================= */

function DryrunPanel({
  dryruns,
  latestVersionId,
  readiness,
}: {
  dryruns: Record<string, unknown>[];
  latestVersionId: string;
  readiness: Record<string, unknown> | undefined;
}) {
  const readinessChecks = [
    ...((readiness?.strategy_gates ?? []) as Record<string, unknown>[]),
    ...((readiness?.system_gates ?? []) as Record<string, unknown>[]),
    ...((readiness?.checks ?? []) as Record<string, unknown>[]),
  ];

  const GATE_LABEL: Record<string, string> = {
    dsl_valid: "DSL 规则校验",
    backtest_passed: "历史回测门禁",
    paper_running: "模拟盘运行",
    paper_passed: "72h 观察期通过",
    risk_policy_bound: "风控策略绑定",
    capital_pool_bound: "资金池绑定",
    freqtrade_alive: "执行引擎在线",
    redis_connected: "Redis 状态总线",
    market_data_fresh: "行情数据新鲜度",
    emergency_stop_clear: "全局急停未触发",
    manual_block_clear: "风控开仓锁正常",
  };

  return (
    <div className="space-y-4">
      {/* 就绪状态 */}
      {readiness && (
        <VoltCard className="p-[22px]">
          <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
            <Shield className="size-4 text-accent-text" />
            策略就绪检查
          </div>
          <div className="mt-3 space-y-1.5">
            {readinessChecks.map((c) => {
              const ok = ["pass", "ok", "healthy"].includes(String(c.status ?? "").toLowerCase());
              return (
                <div key={String(c.key)} className="flex items-center gap-2.5 py-1">
                  <span className={cn("size-1.5 rounded-full", ok ? "bg-bull" : "bg-bear")} />
                  <span className="flex-1 text-[12.5px] text-text-2">
                    {GATE_LABEL[String(c.key ?? "")] ?? String(c.label ?? c.detail ?? c.key)}
                  </span>
                  <span className={cn("font-mono text-[11px] font-semibold", ok ? "text-bull" : "text-bear")}>
                    {String(c.value ?? c.status ?? "—")}
                  </span>
                </div>
              );
            })}
          </div>
        </VoltCard>
      )}

      {/* Dry-run 记录 */}
      <VoltCard className="overflow-hidden">
        <div className="border-b border-border px-5 py-3.5 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
          Dry-run 记录 · {dryruns.length}
        </div>
        {dryruns.length === 0 ? (
          <EmptyState compact icon={<PlayCircle />} title="暂无 Dry-run 记录" description="启动模拟运行后,状态会显示在这里。" />
        ) : (
          <div className="divide-y divide-border/50">
            {dryruns.map((dr) => (
              <div key={String(dr.id)} className="flex items-center gap-4 px-5 py-3">
                <span className="font-mono text-[12px] font-semibold text-text">#{String(dr.id).slice(0, 8)}</span>
                <span className="rounded-md bg-accent-soft px-2 py-0.5 font-mono text-[11px] font-semibold text-accent-text">
                  {String(dr.mode ?? "—")}
                </span>
                <span
                  className="rounded-md px-2 py-0.5 text-[11px] font-semibold"
                  style={{
                    color: statusTone(String(dr.status ?? "")),
                    background: `color-mix(in srgb, ${statusTone(String(dr.status ?? ""))} 12%, transparent)`,
                  }}
                >
                  {String(dr.status ?? "—")}
                </span>
                <span className="ml-auto font-mono text-[11px] text-text-3">
                  {dr.started_at ? new Date(String(dr.started_at)).toLocaleString("zh-CN", { hour12: false }) : "—"}
                </span>
              </div>
            ))}
          </div>
        )}
      </VoltCard>
    </div>
  );
}