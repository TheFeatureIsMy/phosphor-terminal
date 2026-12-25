import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Ban,
  Cpu,
  FileClock,
  Menu,
  MoreHorizontal,
  Plus,
  Radar as RadarIcon,
  Radio,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { SpringPillTabs } from "@/components/clarity/MotionPrimitives";
import { VoltButton } from "@/components/shell/VoltButton";
import { MARKET_LIST, useMarketScope } from "@/lib/market";
import { cn } from "@/lib/utils";

export type RadarViewMode = "live" | "cases";

export interface RadarTopBarProps {
  viewMode: RadarViewMode;
  onChangeViewMode: (mode: RadarViewMode) => void;
  liveAnomalyCount: number;
  casesCount: number;
  wsLive: boolean;
  isFetchingSnapshot: boolean;
  lastUpdatedAt: number;
  sweeping: boolean;
  training: boolean;
  sampleCount: number;
  minSamples: number;
  blacklistCount: number;
  onRunSweep: () => void;
  onOpenCreate: (defaultMode?: "realtime" | "historical") => void;
  onOpenWatchlist: () => void;
  onTrainModel: () => void;
  onExportBlacklist: () => void;
}

export function RadarTopBar({
  viewMode,
  onChangeViewMode,
  liveAnomalyCount,
  casesCount,
  wsLive,
  isFetchingSnapshot,
  lastUpdatedAt,
  sweeping,
  training,
  sampleCount,
  minSamples,
  blacklistCount,
  onRunSweep,
  onOpenCreate,
  onOpenWatchlist,
  onTrainModel,
  onExportBlacklist,
}: RadarTopBarProps) {
  const { market, setMarket } = useMarketScope();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  const syncTimeLabel =
    lastUpdatedAt > 0
      ? new Date(lastUpdatedAt).toLocaleTimeString([], { hour12: false })
      : "巡检中";

  return (
    <header className="quant-topbar sticky top-0 z-30 flex h-[52px] shrink-0 items-center justify-between gap-3 px-4 lg:grid lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] lg:px-6">
      {/* Left: Mobile drawer + Title + Market Scope */}
      <div className="flex min-w-0 items-center gap-2.5 justify-self-start">
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent("alphaloop:open-mobile-nav"))}
          aria-label="打开导航菜单"
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-text-2 hover:bg-surface hover:text-text lg:hidden"
        >
          <Menu className="size-4" />
        </button>

        <h1
          aria-label="全景反操纵雷达控制室"
          className="shrink-0 whitespace-nowrap font-display text-[15.5px] font-extrabold tracking-tight text-text"
        >
          全景雷达
        </h1>

        <span className="hidden h-4 w-px shrink-0 bg-border xl:block" aria-hidden="true" />

        {/* Compact Market Selector (<1280px so tablet/laptop never loses market switch) */}
        <select
          value={market}
          onChange={(e) => setMarket(e.target.value as typeof market)}
          aria-label="切换雷达监测市场"
          className="h-8 rounded-[8px] border border-border bg-card px-2.5 font-mono text-[11.5px] font-semibold text-text focus:border-accent xl:hidden"
        >
          {MARKET_LIST.map((m) => (
            <option key={m.id} value={m.id}>
              {m.shortLabel}
            </option>
          ))}
        </select>

        {/* Desktop Market Scope Switcher */}
        <div
          className="hidden shrink-0 items-center gap-0.5 rounded-[8px] border border-border bg-card p-0.5 xl:inline-flex"
          role="group"
          aria-label="切换雷达监测市场"
        >
          {MARKET_LIST.map((m) => {
            const active = market === m.id;
            return (
              <button
                key={m.id}
                type="button"
                aria-pressed={active}
                onClick={() => setMarket(m.id)}
                title={m.description}
                className={cn(
                  "whitespace-nowrap rounded-[6px] px-2 py-1 font-display text-[11.5px] transition-colors",
                  active
                    ? "volt-nav-active bg-nav-sel font-bold text-on-nav-sel"
                    : "font-semibold text-text-2 hover:bg-surface hover:text-text"
                )}
              >
                {m.shortLabel}
              </button>
            );
          })}
        </div>
      </div>

      {/* Center: Mathematically Pinned Mode Switcher */}
      <div className="flex min-w-0 items-center overflow-x-auto justify-self-center">
        <SpringPillTabs
          size="sm"
          value={viewMode}
          onChange={(id) => onChangeViewMode(id as RadarViewMode)}
          items={[
            {
              id: "live",
              label: "实时监控",
              icon: Radio,
              badge: liveAnomalyCount > 0 ? liveAnomalyCount : undefined,
            },
            {
              id: "cases",
              label: "历史操纵案例",
              icon: FileClock,
              badge: casesCount > 0 ? casesCount : undefined,
            },
          ]}
        />
      </div>

      {/* Right: Contextual Primary CTA + Overflow Tools */}
      <div ref={menuRef} className="relative flex shrink-0 items-center justify-end gap-2 justify-self-end">
        <span
          className="hidden items-center gap-1.5 rounded-[8px] border border-border bg-card px-2.5 py-1 font-mono text-[11px] text-text-2 2xl:inline-flex"
          title={wsLive ? "WebSocket 实时异动推送在线" : "高频快照轮询在线"}
        >
          <span
            className={cn(
              wsLive
                ? "volt-led-bull"
                : isFetchingSnapshot
                ? "volt-led"
                : "volt-led"
            )}
          />
          <span>{wsLive ? "实时推送" : `快照 ${syncTimeLabel}`}</span>
        </span>

        {viewMode === "live" ? (
          <>
            <VoltButton
              size="sm"
              variant="secondary"
              icon={<Plus />}
              onClick={() => onOpenCreate("realtime")}
              className="hidden sm:inline-flex"
            >
              标的体检
            </VoltButton>
            <VoltButton
              size="sm"
              variant="primary"
              loading={sweeping}
              onClick={onRunSweep}
            >
              <RadarIcon className="size-3.5" />
              <span>{sweeping ? "扫盘中…" : "全市场扫盘"}</span>
            </VoltButton>
          </>
        ) : (
          <VoltButton
            size="sm"
            variant="primary"
            icon={<FileClock className="size-3.5" />}
            onClick={() => onOpenCreate("historical")}
          >
            回溯历史建案
          </VoltButton>
        )}

        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          aria-label="更多雷达工具"
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          className={cn(
            "inline-flex size-8 items-center justify-center rounded-[8px] border border-border bg-card text-text-2 transition hover:border-border-hover hover:text-text",
            menuOpen && "border-accent bg-accent-soft text-accent-text"
          )}
        >
          <MoreHorizontal className="size-4" />
        </button>

        {menuOpen && (
          <div
            role="menu"
            className="absolute right-0 top-10 z-40 w-64 space-y-1.5 rounded-2xl border border-border bg-card p-2.5 shadow-elevated"
          >
            <div className="flex items-center justify-between px-2 py-1 text-[11px] text-text-2">
              <span>异动推送通道</span>
              <span className={wsLive ? "font-semibold text-bull" : "text-text-3"}>
                {wsLive ? "实时推送在线" : "高频轮询同步"}
              </span>
            </div>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                onOpenCreate(viewMode === "cases" ? "historical" : "realtime");
              }}
              className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-[12px] text-text-2 transition hover:bg-surface hover:text-text"
            >
              <span className="flex items-center gap-2">
                <Plus className="size-3.5 text-accent-text" />
                {viewMode === "cases" ? "历史 K 线回溯建案" : "指定标的实时体检"}
              </span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                onOpenWatchlist();
              }}
              className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-[12px] text-text-2 transition hover:bg-surface hover:text-text"
            >
              <span className="flex items-center gap-2">
                <SlidersHorizontal className="size-3.5 text-accent-text" /> 后台 5 层关注池
              </span>
              <ArrowRight className="size-3 text-text-3" />
            </button>

            <button
              type="button"
              role="menuitem"
              disabled={training}
              onClick={() => {
                setMenuOpen(false);
                onTrainModel();
              }}
              className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-[12px] text-text-2 transition hover:bg-surface hover:text-text disabled:opacity-50"
            >
              <span className="flex items-center gap-2">
                <Cpu className="size-3.5 text-accent-text" /> 训练案例识别模型
              </span>
              <span className="tnum font-mono text-[11px] text-text-3">
                {sampleCount}/{minSamples}
              </span>
            </button>

            {blacklistCount > 0 && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onExportBlacklist();
                }}
                className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-[12px] text-warn transition hover:bg-surface"
              >
                <span className="flex items-center gap-2">
                  <Ban className="size-3.5" /> 导出高危黑名单 ({blacklistCount})
                </span>
              </button>
            )}

            <div className="my-1 border-t border-border/70" />

            <Link
              to="/research?tab=signals"
              role="menuitem"
              onClick={() => setMenuOpen(false)}
              className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-[12px] font-medium text-accent-text transition hover:bg-surface"
            >
              <span className="flex items-center gap-2">
                <Sparkles className="size-3.5" /> 前往信号战绩榜
              </span>
              <ArrowRight className="size-3.5" />
            </Link>
          </div>
        )}
      </div>
    </header>
  );
}
