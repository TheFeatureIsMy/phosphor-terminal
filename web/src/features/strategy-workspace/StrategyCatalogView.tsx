import { useEffect, useMemo, useState } from "react";
import { useQueries } from "@tanstack/react-query";
import {
  Archive,
  ArrowDownUp,
  Copy,
  Cpu,
  LayoutGrid,
  List,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
} from "lucide-react";
import { api } from "@/lib/api";
import { formatStatusCn } from "@/lib/format";
import { countPassedReadinessChecks } from "@/lib/readinessStatus";
import { statusTone } from "@/lib/statusTone";
import type { ReadinessCheck } from "@/lib/types";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/shell/EmptyState";
import { VoltButton } from "@/components/shell/VoltButton";
import type { StrategyCardBrief } from "./StrategyCardGrid";
import { useStrategyPrefs } from "./useStrategyPrefs";

interface WorkspaceSummary {
  versions?: Array<{
    version_no?: number;
    created_at?: string;
    rule_dsl?: {
      timeframe?: string;
      symbols?: string[];
      universe?: { market_id?: string };
      metadata?: { description?: string; tags?: string[] };
    };
  }>;
  recent_backtests?: Array<{
    id?: number;
    total_return?: number | null;
    sharpe_ratio?: number | null;
    max_drawdown?: number | null;
    win_rate?: number | null;
    result?: { universe_mode?: unknown };
  }>;
  readiness?: {
    checks?: ReadinessCheck[];
    passed_count?: number;
    total?: number;
  };
}

type MarketFilter = "all" | "a_share" | "us_stock" | "hk_stock" | "crypto";
type StatusFilter = "all" | "starred" | "backtested" | "draft" | "archived";
type SortKey = "default" | "return" | "sharpe" | "drawdown" | "winrate" | "name";

const MARKET_LABEL: Record<MarketFilter, string> = {
  all: "全部市场",
  a_share: "A股",
  us_stock: "美股",
  hk_stock: "港股",
  crypto: "Crypto",
};

function inferMarket(ws?: WorkspaceSummary): Exclude<MarketFilter, "all"> {
  const dsl = ws?.versions?.[0]?.rule_dsl;
  const mkt = dsl?.universe?.market_id;
  if (mkt === "a_share" || mkt === "us_stock" || mkt === "hk_stock" || mkt === "crypto") return mkt;
  const firstSym = String(dsl?.symbols?.[0] ?? "").toUpperCase();
  if (firstSym.endsWith(".SH") || firstSym.endsWith(".SZ") || firstSym.endsWith(".BJ")) return "a_share";
  if (firstSym.endsWith(".HK")) return "hk_stock";
  if (firstSym.includes("/") || firstSym.endsWith("USDT")) return "crypto";
  if (/^[A-Z]{1,5}$/.test(firstSym)) return "us_stock";
  return "crypto";
}

function normalizeWinRate(raw: number | null | undefined, isUniverse: boolean): number | null {
  if (raw == null || !Number.isFinite(Number(raw))) return null;
  const n = Number(raw);
  return !isUniverse && n > 0 && n <= 1 ? n * 100 : n;
}

/**
 * 全铺满高密度策略总表（轻松支撑 50~200+ 策略的检索、星标置顶、多维筛选与指标横向排序对比）
 */
export function StrategyCatalogView({
  strategies,
  activeStrategyId,
  onOpenStrategy,
  onOpenCanvas,
  onNewStrategy,
  onOpenAI,
  onDuplicateStrategy,
  onRenameStrategy,
  onArchiveStrategy,
  onDeleteStrategy,
}: {
  strategies: StrategyCardBrief[];
  activeStrategyId: string | null;
  onOpenStrategy: (id: string) => void;
  onOpenCanvas: (id: string) => void;
  onNewStrategy: () => void;
  onOpenAI: () => void;
  onDuplicateStrategy: (s: StrategyCardBrief) => void;
  onRenameStrategy: (s: StrategyCardBrief) => void;
  onArchiveStrategy: (s: StrategyCardBrief) => void;
  onDeleteStrategy: (s: StrategyCardBrief) => void;
}) {
  const { isStarred, toggleStar } = useStrategyPrefs();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [marketFilter, setMarketFilter] = useState<MarketFilter>("all");
  const [sortKey, setSortKey] = useState<SortKey>("default");
  const [sortDesc, setSortDesc] = useState(true);
  const [viewMode, setViewMode] = useState<"table" | "cards">("table");
  const [openRowMenuId, setOpenRowMenuId] = useState<string | null>(null);

  useEffect(() => {
    if (!openRowMenuId) return;
    const onDocDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest("[data-row-menu]")) setOpenRowMenuId(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenRowMenuId(null);
    };
    document.addEventListener("mousedown", onDocDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [openRowMenuId]);

  const wsQueries = useQueries({
    queries: strategies.map((s) => ({
      queryKey: ["strategies", s.id, "workspace"],
      queryFn: () => api.get<WorkspaceSummary>(`/api/v2/strategies/${s.id}/workspace`),
      staleTime: 60_000,
    })),
  });

  const rows = useMemo(() => {
    return strategies.map((s, idx) => {
      const qState = wsQueries[idx];
      const ws = qState?.data;
      const wsLoading = Boolean(qState?.isLoading);
      const wsError = Boolean(qState?.isError);
      const latestVer = ws?.versions?.[0];
      const latestBt = ws?.recent_backtests?.[0];
      const marketId = inferMarket(ws);
      const isUniverse = Boolean(latestBt?.result?.universe_mode);
      const readinessChecks = Array.isArray(ws?.readiness?.checks) ? ws?.readiness?.checks : undefined;
      const readiness = readinessChecks
        ? countPassedReadinessChecks(readinessChecks)
        : {
            passed: Number(ws?.readiness?.passed_count ?? 0),
            total: Number(ws?.readiness?.total ?? 11),
          };
      return {
        strategy: s,
        wsLoading,
        wsError,
        refetchWs: () => void qState?.refetch(),
        starred: isStarred(s.id),
        marketId,
        timeframe: latestVer?.rule_dsl?.timeframe ?? "1d",
        symbols: latestVer?.rule_dsl?.symbols ?? [],
        description: latestVer?.rule_dsl?.metadata?.description ?? "",
        versionNo: latestVer?.version_no ?? 1,
        backtestCount: ws?.recent_backtests?.length ?? 0,
        totalReturn: latestBt?.total_return != null ? Number(latestBt.total_return) : null,
        sharpe: latestBt?.sharpe_ratio != null ? Number(latestBt.sharpe_ratio) : null,
        maxDrawdown: latestBt?.max_drawdown != null ? Number(latestBt.max_drawdown) : null,
        winRate: normalizeWinRate(latestBt?.win_rate, isUniverse),
        readinessPassed: readiness.passed,
        readinessTotal: readiness.total,
      };
    });
  }, [strategies, wsQueries, isStarred]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = rows.filter((r) => {
      if (statusFilter === "starred" && !r.starred) return false;
      if (statusFilter === "backtested" && r.backtestCount === 0) return false;
      if (statusFilter === "draft" && r.strategy.status !== "draft") return false;
      if (statusFilter === "archived" && r.strategy.status !== "archived") return false;
      if (statusFilter !== "archived" && r.strategy.status === "archived") return false;
      if (marketFilter !== "all" && r.marketId !== marketFilter) return false;
      if (!q) return true;
      return (
        r.strategy.name.toLowerCase().includes(q) ||
        r.symbols.some((sym) => sym.toLowerCase().includes(q)) ||
        r.description.toLowerCase().includes(q)
      );
    });

    const numCmp = (a: number | null, b: number | null, desc: boolean) => {
      if (a == null && b == null) return 0;
      if (a == null) return 1;
      if (b == null) return -1;
      return desc ? b - a : a - b;
    };

    return [...list].sort((a, b) => {
      if (sortKey === "default") {
        if (a.starred !== b.starred) return a.starred ? -1 : 1;
        return numCmp(a.totalReturn, b.totalReturn, true);
      }
      if (sortKey === "return") return numCmp(a.totalReturn, b.totalReturn, sortDesc);
      if (sortKey === "sharpe") return numCmp(a.sharpe, b.sharpe, sortDesc);
      if (sortKey === "drawdown") {
        const da = a.maxDrawdown != null ? Math.abs(a.maxDrawdown) : null;
        const db = b.maxDrawdown != null ? Math.abs(b.maxDrawdown) : null;
        return numCmp(da, db, !sortDesc); // smaller drawdown first by default
      }
      if (sortKey === "winrate") return numCmp(a.winRate, b.winRate, sortDesc);
      return sortDesc
        ? b.strategy.name.localeCompare(a.strategy.name, "zh-CN")
        : a.strategy.name.localeCompare(b.strategy.name, "zh-CN");
    });
  }, [rows, search, statusFilter, marketFilter, sortKey, sortDesc]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDesc((v) => !v);
    else {
      setSortKey(key);
      setSortDesc(true);
    }
  };

  const starredCount = rows.filter((r) => r.starred && r.strategy.status !== "archived").length;
  const backtestedCount = rows.filter((r) => r.backtestCount > 0 && r.strategy.status !== "archived").length;
  const archivedCount = rows.filter((r) => r.strategy.status === "archived").length;

  return (
    <div className="quant-canvas flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Top Filter & Sort Control Bar */}
      <div className="quant-topbar shrink-0 space-y-3 px-6 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-[19px] font-bold tracking-tight text-text">
              全部策略库
              <span className="tnum ml-2 font-mono text-[13px] font-medium text-text-3">
                {filtered.length} / {strategies.length}
              </span>
            </h1>
            <p className="mt-0.5 text-[12.5px] text-text-3">
              按收益、夏普或最大回撤横向对比筛选；星标主力策略会同步置顶到顶部快捷切换器（快捷键 ⌘J）。
            </p>
          </div>
        </div>

        {/* Search + Status + Market + Sort + View Mode */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 font-sans">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-text-3" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="搜索策略名称、标的或标签…"
                className="h-8.5 w-full rounded-full border border-border bg-surface pl-8.5 pr-3 text-[12.5px] text-text placeholder:text-text-3 focus:border-accent focus:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
              />
            </div>

            {/* Status Filter Pills */}
            <div className="flex flex-wrap items-center gap-0.5 rounded-full border border-border bg-surface p-[3px] text-[12px]">
              {(
                [
                  { id: "all", label: "活跃全部" },
                  { id: "starred", label: `★ 星标 (${starredCount})` },
                  { id: "backtested", label: `已回测 (${backtestedCount})` },
                  { id: "draft", label: "草稿" },
                  ...(archivedCount > 0 ? [{ id: "archived" as const, label: `已归档 (${archivedCount})` }] : []),
                ] as Array<{ id: StatusFilter; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={cn(
                    "rounded-full px-2.5 py-1 font-medium transition-colors",
                    statusFilter === tab.id
                      ? "bg-card font-semibold text-text shadow-card"
                      : "text-text-2 hover:text-text",
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Market Filter */}
            <select
              aria-label="按市场筛选"
              value={marketFilter}
              onChange={(e) => setMarketFilter(e.target.value as MarketFilter)}
              className="h-8.5 cursor-pointer rounded-full border border-border bg-card px-3 text-[12px] font-medium text-text focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              {(Object.keys(MARKET_LABEL) as MarketFilter[]).map((k) => (
                <option key={k} value={k}>
                  {MARKET_LABEL[k]}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex h-8.5 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-[12px] focus-within:ring-2 focus-within:ring-accent">
              <ArrowDownUp className="size-3 text-text-3" />
              <select
                aria-label="策略排序方式"
                value={sortKey}
                onChange={(e) => {
                  setSortKey(e.target.value as SortKey);
                  setSortDesc(true);
                }}
                className="cursor-pointer bg-transparent font-medium text-text focus:outline-none"
              >
                <option value="default">星标 + 收益优先</option>
                <option value="return">累计收益</option>
                <option value="sharpe">夏普比率</option>
                <option value="drawdown">最大回撤最小</option>
                <option value="winrate">交易胜率</option>
                <option value="name">策略名称</option>
              </select>
            </div>

            <div className="flex rounded-full border border-border bg-surface p-[3px]" role="group" aria-label="策略列表视图切换">
              <button
                type="button"
                aria-pressed={viewMode === "table"}
                aria-label="高密度表格视图"
                onClick={() => setViewMode("table")}
                title="高密度表格视图"
                className={cn(
                  "grid size-7 place-items-center rounded-full transition-colors",
                  viewMode === "table" ? "bg-card text-text shadow-card" : "text-text-3 hover:text-text",
                )}
              >
                <List className="size-3.5" />
              </button>
              <button
                type="button"
                aria-pressed={viewMode === "cards"}
                aria-label="卡片对比视图"
                onClick={() => setViewMode("cards")}
                title="卡片对比视图"
                className={cn(
                  "grid size-7 place-items-center rounded-full transition-colors",
                  viewMode === "cards" ? "bg-card text-text shadow-card" : "text-text-3 hover:text-text",
                )}
              >
                <LayoutGrid className="size-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Scrollable Content: Full-Bleed Table OR Responsive Card Grid */}
      <div className="min-h-0 flex-1 overflow-auto [scroll-padding-top:44px]">
        {filtered.length === 0 ? (
          <div className="p-10">
            <EmptyState
              compact
              icon={<Search />}
              title="没有符合条件的策略"
              description="试试清空筛选条件，或直接新建 / 用 AI 共创一条新策略。"
              action={
                <VoltButton
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setSearch("");
                    setStatusFilter("all");
                    setMarketFilter("all");
                  }}
                >
                  重置筛选
                </VoltButton>
              }
            />
          </div>
        ) : viewMode === "table" ? (
          <table className="w-full border-collapse text-left">
            <thead className="sticky top-0 z-10 border-b border-border bg-surface/90 backdrop-blur">
              <tr className="text-[11.5px] font-semibold text-text-3">
                <th className="w-10 py-2.5 pl-6 pr-2" />
                <th className="py-2.5 pr-3">
                  <button type="button" onClick={() => toggleSort("name")} className="hover:text-text">
                    策略名称与标的
                  </button>
                </th>
                <th className="px-3 py-2.5">市场 / 周期</th>
                <th className="px-3 py-2.5">状态</th>
                <th className="px-3 py-2.5 text-right">
                  <button type="button" onClick={() => toggleSort("return")} className="hover:text-text">
                    累计收益
                  </button>
                </th>
                <th className="px-3 py-2.5 text-right">
                  <button type="button" onClick={() => toggleSort("sharpe")} className="hover:text-text">
                    夏普比率
                  </button>
                </th>
                <th className="px-3 py-2.5 text-right">
                  <button type="button" onClick={() => toggleSort("drawdown")} className="hover:text-text">
                    最大回撤
                  </button>
                </th>
                <th className="px-3 py-2.5 text-right">
                  <button type="button" onClick={() => toggleSort("winrate")} className="hover:text-text">
                    胜率
                  </button>
                </th>
                <th className="px-3 py-2.5 text-right">准入</th>
                <th className="py-2.5 pl-3 pr-6 text-right">快捷操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {filtered.map((r) => {
                const isActive = r.strategy.id === activeStrategyId;
                const tone = statusTone(r.strategy.status);
                return (
                  <tr
                    key={r.strategy.id}
                    tabIndex={0}
                    onClick={() => onOpenStrategy(r.strategy.id)}
                    onKeyDown={(e) => {
                      if (e.target !== e.currentTarget) return;
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onOpenStrategy(r.strategy.id);
                      }
                    }}
                    className={cn(
                      "group cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent",
                      isActive ? "bg-accent-soft/45" : "hover:bg-surface/65",
                    )}
                  >
                    <td className="py-3 pl-6 pr-2">
                      <button
                        type="button"
                        aria-label={r.starred ? "取消星标" : "星标置顶"}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleStar(r.strategy.id);
                        }}
                        className={cn(
                          "grid size-7 place-items-center rounded-lg transition-colors",
                          r.starred ? "text-warn" : "text-text-3 opacity-40 hover:opacity-100 group-hover:opacity-80",
                        )}
                      >
                        <Star className={cn("size-4", r.starred && "fill-current")} />
                      </button>
                    </td>
                    <td className="max-w-[340px] py-3 pr-3">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-display text-[13.5px] font-bold text-text group-hover:text-accent-text">
                          {r.strategy.name}
                        </span>
                        <span className="shrink-0 rounded bg-surface px-1.5 py-0.5 font-mono text-[11px] font-semibold text-text-3">
                          v{r.versionNo}
                        </span>
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[11px] text-text-3">
                        {r.symbols.length > 0
                          ? `${r.symbols.slice(0, 4).join(", ")}${r.symbols.length > 4 ? ` 等 ${r.symbols.length} 只` : ""}`
                          : "未配置标的"}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <span className="rounded-full border border-border bg-surface px-2 py-0.5 text-[11px] font-medium text-text-2">
                        {MARKET_LABEL[r.marketId]} · {r.timeframe}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                        style={{
                          color: tone,
                          background: `color-mix(in srgb, ${tone} 12%, transparent)`,
                        }}
                      >
                        <span className="size-1.5 rounded-full" style={{ background: tone }} />
                        {formatStatusCn(r.strategy.status)}
                      </span>
                    </td>
                    <td className="tnum px-3 py-3 text-right font-mono text-[13px] font-bold">
                      {r.wsLoading ? (
                        <span className="font-normal text-text-3">同步中…</span>
                      ) : r.wsError ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            r.refetchWs();
                          }}
                          className="font-normal text-bear underline decoration-dotted underline-offset-2 hover:opacity-80"
                        >
                          加载失败·重试
                        </button>
                      ) : r.totalReturn != null ? (
                        <span className={r.totalReturn >= 0 ? "text-bull" : "text-bear"}>
                          {r.totalReturn >= 0 ? "+" : ""}
                          {r.totalReturn.toFixed(2)}%
                        </span>
                      ) : (
                        <span className="font-normal text-text-3">未回测</span>
                      )}
                    </td>
                    <td className="tnum px-3 py-3 text-right font-mono text-[12.5px] font-semibold text-text">
                      {r.sharpe != null ? r.sharpe.toFixed(2) : "—"}
                    </td>
                    <td className="tnum px-3 py-3 text-right font-mono text-[12.5px] font-semibold text-bear">
                      {r.maxDrawdown != null ? `${r.maxDrawdown.toFixed(1)}%` : "—"}
                    </td>
                    <td className="tnum px-3 py-3 text-right font-mono text-[12.5px] text-text-2">
                      {r.winRate != null ? `${r.winRate.toFixed(1)}%` : "—"}
                    </td>
                    <td className="tnum px-3 py-3 text-right font-mono text-[12px] text-text-2">
                      {r.readinessPassed}/{r.readinessTotal}
                    </td>
                    <td className="py-3 pl-3 pr-6 text-right" onClick={(e) => e.stopPropagation()}>
                      <div data-row-menu className="relative inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenCanvas(r.strategy.id)}
                          title="打开 16 节点画布"
                          className="inline-flex h-8 items-center gap-1 rounded-full border border-border bg-card px-2.5 text-[11.5px] font-medium text-text-2 hover:border-border-hover hover:text-text"
                        >
                          <Cpu className="size-3" />
                          画布
                        </button>
                        <button
                          type="button"
                          aria-expanded={openRowMenuId === r.strategy.id}
                          aria-label={`更多操作 ${r.strategy.name}`}
                          onClick={() =>
                            setOpenRowMenuId((cur) => (cur === r.strategy.id ? null : r.strategy.id))
                          }
                          className="grid size-8 place-items-center rounded-full border border-border bg-card text-text-2 hover:border-border-hover hover:bg-surface hover:text-text"
                        >
                          <MoreHorizontal className="size-3.5" />
                        </button>
                        {openRowMenuId === r.strategy.id && (
                          <div
                            role="menu"
                            className="absolute right-0 top-full z-40 mt-1 w-36 overflow-hidden rounded-xl border border-border bg-card p-1 text-left shadow-elevated"
                          >
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenRowMenuId(null);
                                onDuplicateStrategy(r.strategy);
                              }}
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12px] font-medium text-text hover:bg-surface"
                            >
                              <Copy className="size-3.5 text-text-3" />
                              克隆副本
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenRowMenuId(null);
                                onRenameStrategy(r.strategy);
                              }}
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12px] font-medium text-text hover:bg-surface"
                            >
                              <Pencil className="size-3.5 text-text-3" />
                              重命名
                            </button>
                            {r.strategy.status !== "archived" && (
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setOpenRowMenuId(null);
                                  onArchiveStrategy(r.strategy);
                                }}
                                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12px] font-medium text-text hover:bg-surface"
                              >
                                <Archive className="size-3.5 text-text-3" />
                                归档
                              </button>
                            )}
                            <div className="my-1 h-px bg-border" />
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenRowMenuId(null);
                                onDeleteStrategy(r.strategy);
                              }}
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12px] font-medium text-bear hover:bg-bear-soft"
                            >
                              <Trash2 className="size-3.5" />
                              删除
                            </button>
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <div className="grid grid-cols-1 gap-4 p-6 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {filtered.map((r) => {
              const tone = statusTone(r.strategy.status);
              return (
                <div
                  key={r.strategy.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => onOpenStrategy(r.strategy.id)}
                  onKeyDown={(e) => {
                    if (e.target !== e.currentTarget) return;
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onOpenStrategy(r.strategy.id);
                    }
                  }}
                  className="group flex cursor-pointer flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-5 shadow-card transition-all hover:border-border-hover hover:shadow-elevated"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded bg-surface px-1.5 py-0.5 text-[11px] font-medium text-text-2">
                            {MARKET_LABEL[r.marketId]} · {r.timeframe}
                          </span>
                          <span
                            className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                            style={{ color: tone, background: `color-mix(in srgb, ${tone} 12%, transparent)` }}
                          >
                            {formatStatusCn(r.strategy.status)}
                          </span>
                        </div>
                        <div className="mt-2 truncate font-display text-[15px] font-bold text-text group-hover:text-accent-text">
                          {r.strategy.name}
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label={r.starred ? "取消星标" : "星标置顶"}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleStar(r.strategy.id);
                        }}
                        className={cn("grid size-7 shrink-0 place-items-center rounded-lg", r.starred ? "text-warn" : "text-text-3 hover:text-text")}
                      >
                        <Star className={cn("size-4", r.starred && "fill-current")} />
                      </button>
                    </div>

                    <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-surface/65 p-3">
                      <div>
                        <div className="text-[11px] text-text-3">收益</div>
                        <div className={cn("tnum font-mono text-[14px] font-bold", (r.totalReturn ?? 0) >= 0 ? "text-bull" : "text-bear")}>
                          {r.totalReturn != null ? `${r.totalReturn >= 0 ? "+" : ""}${r.totalReturn.toFixed(1)}%` : "—"}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-text-3">夏普</div>
                        <div className="tnum font-mono text-[14px] font-bold text-text">
                          {r.sharpe != null ? r.sharpe.toFixed(2) : "—"}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-text-3">回撤</div>
                        <div className="tnum font-mono text-[14px] font-bold text-bear">
                          {r.maxDrawdown != null ? `${r.maxDrawdown.toFixed(1)}%` : "—"}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-border pt-3 text-[11.5px] text-text-3">
                    <span className="tnum font-mono">v{r.versionNo} · 准入 {r.readinessPassed}/{r.readinessTotal}</span>
                    <span className="font-semibold text-accent-text">进入研究 →</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
