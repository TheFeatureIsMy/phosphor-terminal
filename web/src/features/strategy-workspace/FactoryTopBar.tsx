import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Archive,
  ArrowRight,
  Check,
  ChevronDown,
  Clock,
  Copy,
  Cpu,
  FlaskConical,
  History,
  Layers,
  LayoutGrid,
  LayoutTemplate,
  Menu,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
} from "lucide-react";
import { useQueries } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { MARKET_LIST, useMarketScope } from "@/lib/market";
import { statusTone } from "@/lib/statusTone";
import type { StrategyGroup } from "@/lib/types";
import { cn } from "@/lib/utils";
import { SpringPillTabs } from "@/components/clarity/MotionPrimitives";
import type { StrategyCardBrief } from "./StrategyCardGrid";
import { useStrategyPrefs } from "./useStrategyPrefs";

export type FactoryPane = "catalog" | "strategy" | "groups" | "blueprints" | "runs" | "evolve";

interface WorkspaceMini {
  versions?: Array<{ version_no?: number }>;
  recent_backtests?: Array<{ total_return?: number | null }>;
}

/**
 * 两层联动顶栏（零双侧栏 + 支撑 100+ 策略）：
 * 左侧面包屑：「全部策略 (N)」总表入口 / 「当前策略名 ▾」（星标置顶 + 最近打开 + ⌘J 模糊搜索）
 * 中部：当前策略「研究与验证 | 16 节点画布」+ 跨策略工具入口
 * 右侧：准入状态 + AI 共创 + 新建策略
 */
export function FactoryTopBar({
  activePane,
  strategyMode,
  activeStrategy,
  activeVersionNo,
  strategies,
  strategyGroups,
  readinessPassed: _readinessPassed,
  readinessTotal: _readinessTotal,
  onSelectStrategy,
  onSelectPane,
  onChangeStrategyMode,
  onNewStrategy,
  onOpenAI,
  onOpenReadinessDrawer: _onOpenReadinessDrawer,
  onDuplicateStrategy,
  onRenameStrategy,
  onArchiveStrategy,
  onDeleteStrategy,
}: {
  activePane: FactoryPane;
  strategyMode: "studio" | "canvas";
  activeStrategy: StrategyCardBrief | undefined;
  activeVersionNo?: number | string;
  strategies: StrategyCardBrief[];
  strategyGroups: StrategyGroup[];
  readinessPassed: number;
  readinessTotal: number;
  onSelectStrategy: (id: string) => void;
  onSelectPane: (pane: FactoryPane) => void;
  onChangeStrategyMode: (mode: "studio" | "canvas") => void;
  onNewStrategy: () => void;
  onOpenAI: () => void;
  onOpenReadinessDrawer: () => void;
  onDuplicateStrategy: (s: StrategyCardBrief) => void;
  onRenameStrategy: (s: StrategyCardBrief) => void;
  onArchiveStrategy: (s: StrategyCardBrief) => void;
  onDeleteStrategy: (s: StrategyCardBrief) => void;
}) {
  const { isStarred, toggleStar, recentIds } = useStrategyPrefs();
  const { market, setMarket } = useMarketScope();
  const [menuOpen, setMenuOpen] = useState(false);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [quickFilter, setQuickFilter] = useState<"all" | "starred" | "backtested">("all");
  const menuRef = useRef<HTMLDivElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);

  // Global ⌘J / Ctrl+J quick strategy switcher shortcut
  useEffect(() => {
    const onShortcut = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        setMenuOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onShortcut);
    return () => window.removeEventListener("keydown", onShortcut);
  }, []);

  useEffect(() => {
    if (!menuOpen && !actionsOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
      if (actionsRef.current && !actionsRef.current.contains(e.target as Node)) {
        setActionsOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        setActionsOpen(false);
      }
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpen, actionsOpen]);

  const previews = useQueries({
    queries: strategies.slice(0, 40).map((s) => ({
      queryKey: ["strategies", s.id, "workspace"],
      queryFn: () => api.get<WorkspaceMini>(`/api/v2/strategies/${s.id}/workspace`),
      staleTime: 60_000,
      enabled: menuOpen || s.id === activeStrategy?.id,
    })),
  });

  const retById = useMemo(() => {
    const map = new Map<string, number | null>();
    strategies.slice(0, 40).forEach((s, i) => {
      const ws = previews[i]?.data;
      const ret = ws?.recent_backtests?.[0]?.total_return;
      map.set(s.id, ret != null ? Number(ret) : null);
    });
    return map;
  }, [strategies, previews]);

  const filteredStrategies = useMemo(() => {
    const q = search.trim().toLowerCase();
    return strategies.filter((s) => {
      if (s.status === "archived") return false;
      if (quickFilter === "starred" && !isStarred(s.id)) return false;
      if (quickFilter === "backtested" && retById.get(s.id) == null) return false;
      if (!q) return true;
      return s.name.toLowerCase().includes(q);
    });
  }, [strategies, search, quickFilter, isStarred, retById]);

  const grouped = useMemo(() => {
    const isSearching = Boolean(search.trim()) || quickFilter !== "all";
    if (isSearching) {
      return { starred: [] as StrategyCardBrief[], recent: [] as StrategyCardBrief[], rest: filteredStrategies };
    }
    const starred = filteredStrategies.filter((s) => isStarred(s.id));
    const starredSet = new Set(starred.map((s) => s.id));
    const recent = recentIds
      .map((id) => filteredStrategies.find((s) => s.id === id))
      .filter((s): s is StrategyCardBrief => Boolean(s) && !starredSet.has(s!.id))
      .slice(0, 4);
    const seen = new Set([...starredSet, ...recent.map((s) => s.id)]);
    const rest = filteredStrategies.filter((s) => !seen.has(s.id));
    return { starred, recent, rest };
  }, [filteredStrategies, search, quickFilter, isStarred, recentIds]);

  const navTools: Array<{ id: FactoryPane; label: string; icon: typeof Layers; badge?: number }> = [
    { id: "groups", label: "多策略组合", icon: Layers, badge: strategyGroups.length || undefined },
    { id: "blueprints", label: "蓝图库", icon: LayoutTemplate },
    { id: "runs", label: "运行账本", icon: History },
    { id: "evolve", label: "归因进化", icon: FlaskConical },
  ];

  const activeRet = activeStrategy ? retById.get(activeStrategy.id) : null;

  const renderStrategyRow = (s: StrategyCardBrief) => {
    const isSel = activePane === "strategy" && activeStrategy?.id === s.id;
    const ret = retById.get(s.id);
    const starred = isStarred(s.id);
    return (
      <div
        key={s.id}
        className={cn(
          "group flex items-center gap-1.5 rounded-xl px-2 py-1.5 transition-colors",
          isSel ? "bg-accent-soft" : "hover:bg-surface",
        )}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            toggleStar(s.id);
          }}
          title={starred ? "取消星标置顶" : "星标置顶"}
          aria-label={starred ? `取消星标 ${s.name}` : `星标置顶 ${s.name}`}
          className={cn(
            "grid size-7 shrink-0 place-items-center rounded-md transition-colors",
            starred ? "text-warn" : "text-text-3 opacity-35 hover:opacity-100 group-hover:opacity-80",
          )}
        >
          <Star className={cn("size-3.5", starred && "fill-current")} />
        </button>
        <button
          type="button"
          onClick={() => {
            onSelectStrategy(s.id);
            setMenuOpen(false);
            setSearch("");
          }}
          className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left"
        >
          <div className="flex min-w-0 items-center gap-2">
            <span className="size-1.5 shrink-0 rounded-full" style={{ background: statusTone(s.status) }} />
            <span className={cn("truncate text-[13px]", isSel ? "font-semibold text-accent-text" : "font-medium text-text")}>
              {s.name}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {ret != null ? (
              <span className={cn("tnum font-mono text-[11.5px] font-bold", ret >= 0 ? "text-bull" : "text-bear")}>
                {ret >= 0 ? "+" : ""}
                {ret.toFixed(1)}%
              </span>
            ) : (
              <span className="text-[11px] text-text-3">未测</span>
            )}
            {isSel && <Check className="size-3.5 text-accent-text" />}
          </div>
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setMenuOpen(false);
            onDeleteStrategy(s);
          }}
          title="删除策略"
          aria-label={`删除策略 ${s.name}`}
          className="hidden size-7 shrink-0 place-items-center rounded-md text-text-3 hover:bg-bear-soft hover:text-bear group-hover:grid group-focus-within:grid"
        >
          <Trash2 className="size-3.5" />
        </button>
      </div>
    );
  };

  return (
    <header className="quant-topbar relative z-30 flex h-[52px] shrink-0 items-center justify-between gap-2 px-3 lg:px-5">
      {/* LEFT: Mobile Nav Trigger + Architectural Breadcrumb — 「全部策略 (N)」 / 「当前策略名 ▾」 */}
      <div className="flex min-w-0 items-center gap-1.5 font-sans">
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent("alphaloop:open-mobile-nav"))}
          aria-label="打开导航菜单"
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-text-2 hover:bg-surface hover:text-text lg:hidden"
        >
          <Menu className="size-4" />
        </button>

        <button
          type="button"
          onClick={() => onSelectPane("catalog")}
          className={cn(
            "inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[8px] px-2.5 font-display text-[12px] transition-colors",
            activePane === "catalog"
              ? "volt-nav-active bg-nav-sel font-bold text-on-nav-sel"
              : "font-semibold text-text-2 hover:bg-card hover:text-text",
          )}
        >
          <LayoutGrid className="size-3.5" />
          <span className="hidden sm:inline">全部策略</span>
          <span
            className={cn(
              "tnum rounded-[5px] px-1.5 py-0.5 font-mono text-[11px] font-bold leading-none",
              activePane === "catalog" ? "bg-accent-soft text-accent-text" : "bg-surface text-text-3",
            )}
          >
            {strategies.length}
          </span>
        </button>

        <span className="select-none text-border-hover">/</span>

        <div ref={menuRef} className="relative min-w-0">
          <button
            type="button"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
            title="快速切换策略 (⌘J)"
            className={cn(
              "flex h-8 max-w-[180px] items-center gap-1.5 rounded-[8px] border px-2 text-left transition-colors xl:max-w-[220px] 2xl:max-w-[280px]",
              activePane === "strategy"
                ? "border-border bg-surface/75 hover:border-border-hover hover:bg-surface"
                : "border-transparent bg-transparent hover:border-border hover:bg-surface/60",
            )}
          >
            {activeStrategy ? (
              <>
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{ background: statusTone(activeStrategy.status) }}
                />
                {/* Exact text match preserved for E2E strict locator `getByText("E2E Strategy", { exact: true })` */}
                <span className="truncate font-display text-[13.5px] font-bold text-text">
                  {activeStrategy.name}
                </span>
                {activeVersionNo != null && (
                  <span className="shrink-0 rounded-md bg-card px-1.5 py-0.5 font-mono text-[11px] font-semibold text-text-3 shadow-card">
                    v{String(activeVersionNo)}
                  </span>
                )}
                {activeRet != null && (
                  <span
                    className={cn(
                      "tnum hidden shrink-0 font-mono text-[11.5px] font-bold sm:inline",
                      activeRet >= 0 ? "text-bull" : "text-bear",
                    )}
                  >
                    {activeRet >= 0 ? "+" : ""}
                    {activeRet.toFixed(1)}%
                  </span>
                )}
              </>
            ) : (
              <span className="font-display text-[13.5px] font-semibold text-text-2">切换策略</span>
            )}
            <ChevronDown className={cn("size-3.5 shrink-0 text-text-3 transition-transform", menuOpen && "rotate-180")} />
          </button>

          {/* Enhanced Command-Style Quick Switcher (Starred + Recent + Filter + Full Catalog Jump) */}
          <AnimatePresence>
            {menuOpen && (
              <motion.div
                initial={{ opacity: 0, y: 6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 4, scale: 0.98 }}
                transition={{ duration: 0.14 }}
                className="absolute left-0 top-full z-50 mt-2 w-[420px] max-w-[92vw] overflow-hidden rounded-2xl border border-border bg-card shadow-elevated"
              >
                <div className="space-y-2 border-b border-border p-2.5">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-text-3" />
                    <input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder={`搜索 ${strategies.length} 个策略… (⌘J)`}
                      autoFocus
                      className="h-8.5 w-full rounded-xl border border-border bg-surface pl-8 pr-3 text-[12.5px] text-text placeholder:text-text-3 focus:border-accent focus:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                    />
                  </div>
                  <div className="flex items-center gap-1 text-[11.5px]">
                    {(
                      [
                        { id: "all", label: "全部" },
                        { id: "starred", label: "★ 星标置顶" },
                        { id: "backtested", label: "已回测" },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setQuickFilter(f.id)}
                        className={cn(
                          "rounded-full px-2.5 py-0.5 font-medium transition-colors",
                          quickFilter === f.id
                            ? "bg-accent-soft font-semibold text-accent-text"
                            : "text-text-3 hover:bg-surface hover:text-text",
                        )}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="max-h-[360px] overflow-y-auto p-1.5">
                  {filteredStrategies.length === 0 ? (
                    <div className="px-3 py-6 text-center text-[12px] text-text-3">没有匹配的策略</div>
                  ) : (
                    <div className="space-y-2">
                      {grouped.starred.length > 0 && (
                        <div>
                          <div className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-warn">
                            <Star className="size-3 fill-current" />
                            星标主力 ({grouped.starred.length})
                          </div>
                          {grouped.starred.map(renderStrategyRow)}
                        </div>
                      )}
                      {grouped.recent.length > 0 && (
                        <div>
                          <div className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-text-3">
                            <Clock className="size-3" />
                            最近打开
                          </div>
                          {grouped.recent.map(renderStrategyRow)}
                        </div>
                      )}
                      {grouped.rest.length > 0 && (
                        <div>
                          <div className="px-2.5 py-1 text-[11px] font-semibold text-text-3">
                            {grouped.starred.length > 0 || grouped.recent.length > 0 ? "其他策略" : "匹配结果"} ({grouped.rest.length})
                          </div>
                          {grouped.rest.slice(0, 12).map(renderStrategyRow)}
                          {grouped.rest.length > 12 && (
                            <button
                              type="button"
                              onClick={() => {
                                setMenuOpen(false);
                                onSelectPane("catalog");
                              }}
                              className="mt-1 w-full rounded-xl py-1.5 text-center text-[12px] font-semibold text-accent-text hover:bg-accent-soft"
                            >
                              还有 {grouped.rest.length - 12} 个策略，在全部策略库中查看 →
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-border bg-surface/55 px-3 py-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onSelectPane("catalog");
                    }}
                    className="inline-flex items-center gap-1 text-[12px] font-semibold text-accent-text hover:underline"
                  >
                    打开全部策略库（筛选/排序）
                    <ArrowRight className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onNewStrategy();
                    }}
                    className="inline-flex items-center gap-1 rounded-full bg-ink-cta px-3 py-1 text-[11.5px] font-semibold text-on-ink-cta hover:bg-ink-cta-hover"
                  >
                    <Plus className="size-3" />
                    新建
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Strategy Mode Pill Toggle (ONLY when viewing a strategy) */}
        {activePane === "strategy" && activeStrategy && (
          <SpringPillTabs
            size="sm"
            items={[
              { id: "studio", label: "研究与验证" },
              {
                id: "canvas",
                label: (
                  <span className="inline-flex items-center gap-1">
                    <Cpu className="size-3.5" />
                    16 节点画布
                  </span>
                ),
              },
            ]}
            value={strategyMode}
            onChange={onChangeStrategyMode}
          />
        )}
      </div>

      {/* CENTER: Single-Row Compact Horizontal Workspace Utility Links (Never Wraps to 2 Rows) */}
      <nav aria-label="策略工坊视图" className="hidden min-w-0 items-center gap-0.5 overflow-x-auto lg:flex">
        {navTools.map((tool) => {
          const Icon = tool.icon;
          const active = activePane === tool.id;
          const shortLabel =
            tool.id === "groups"
              ? "组合"
              : tool.id === "blueprints"
              ? "蓝图"
              : tool.id === "runs"
              ? "账本"
              : tool.id === "evolve"
              ? "进化"
              : tool.label;
          return (
            <button
              key={tool.id}
              type="button"
              onClick={() => onSelectPane(tool.id)}
              title={tool.label}
              className={cn(
                "inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[8px] px-2 font-display text-[12px] transition-colors 2xl:px-2.5",
                active
                  ? "volt-nav-active bg-nav-sel font-bold text-on-nav-sel shadow-card"
                  : "font-semibold text-text-2 hover:bg-card hover:text-text",
              )}
            >
              <Icon className="size-3.5 shrink-0" />
              <span className="hidden 2xl:inline">{tool.label}</span>
              <span className="2xl:hidden">{shortLabel}</span>
              {tool.badge != null && (
                <span
                  className={cn(
                    "tnum rounded-[5px] px-1.5 py-0.5 font-mono text-[11px] font-bold leading-none",
                    active ? "bg-accent-soft text-accent-text" : "bg-surface text-text-3",
                  )}
                >
                  {tool.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* RIGHT: Compact Market Scope Selector + Strategy More Menu + AI Studio + Primary New Strategy CTA */}
      <div className="flex shrink-0 items-center gap-1.5 font-sans">
        <select
          value={market}
          onChange={(e) => setMarket(e.target.value as typeof market)}
          aria-label="切换策略工坊市场域"
          title="切换当前市场域（全市场 / A股 / 美股 / 港股 / 加密）"
          className="h-8 cursor-pointer rounded-[8px] border border-border bg-card px-2.5 font-mono text-[11.5px] font-semibold text-text transition-colors hover:border-border-hover focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
        >
          {MARKET_LIST.map((m) => (
            <option key={m.id} value={m.id}>
              {m.shortLabel}
            </option>
          ))}
        </select>

        {activePane === "strategy" && activeStrategy && (
          <div ref={actionsRef} className="relative">
            <button
              type="button"
              aria-expanded={actionsOpen}
              aria-label="当前策略更多操作"
              title="重命名 / 克隆 / 归档 / 删除"
              onClick={() => setActionsOpen((v) => !v)}
              className="grid size-8 place-items-center rounded-[8px] border border-border bg-card text-text-2 transition-colors hover:border-border-hover hover:bg-surface hover:text-text"
            >
              <MoreHorizontal className="size-4" />
            </button>
            <AnimatePresence>
              {actionsOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 4, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.98 }}
                  transition={{ duration: 0.12 }}
                  className="absolute right-0 top-full z-50 mt-1.5 w-44 overflow-hidden rounded-xl border border-border bg-card p-1 shadow-elevated"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActionsOpen(false);
                      onRenameStrategy(activeStrategy);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12.5px] font-medium text-text hover:bg-surface"
                  >
                    <Pencil className="size-3.5 text-text-3" />
                    重命名策略
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActionsOpen(false);
                      onDuplicateStrategy(activeStrategy);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12.5px] font-medium text-text hover:bg-surface"
                  >
                    <Copy className="size-3.5 text-text-3" />
                    克隆策略副本
                  </button>
                  {activeStrategy.status !== "archived" && (
                    <button
                      type="button"
                      onClick={() => {
                        setActionsOpen(false);
                        onArchiveStrategy(activeStrategy);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12.5px] font-medium text-text hover:bg-surface"
                    >
                      <Archive className="size-3.5 text-text-3" />
                      归档策略
                    </button>
                  )}
                  <div className="my-1 h-px bg-border" />
                  <button
                    type="button"
                    onClick={() => {
                      setActionsOpen(false);
                      onDeleteStrategy(activeStrategy);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12.5px] font-medium text-bear hover:bg-bear-soft"
                  >
                    <Trash2 className="size-3.5" />
                    删除策略
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
        <button
          type="button"
          onClick={onOpenAI}
          className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-border bg-card px-3 font-display text-[12px] font-bold text-text transition-colors hover:border-accent/55 hover:bg-accent-soft hover:text-accent-text"
        >
          <Sparkles className="size-3.5 text-accent-text" />
          <span className="hidden sm:inline">AI 共创</span>
        </button>
        <button
          type="button"
          onClick={onNewStrategy}
          className="quant-btn-primary inline-flex h-8 items-center gap-1.5 rounded-[8px] px-3.5 text-[12px] font-bold"
        >
          <Plus className="size-3.5" />
          新建策略
        </button>
      </div>
    </header>
  );
}
