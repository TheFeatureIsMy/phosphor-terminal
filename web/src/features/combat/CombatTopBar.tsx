import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ChevronDown,
  Layers,
  Menu,
  Play,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { VoltButton } from "@/components/shell/VoltButton";
import { MARKET_LIST, useMarketScope } from "@/lib/market";
import type { ScannerProfileItem } from "@/lib/types";
import { cn } from "@/lib/utils";

const PRESET_CN: Record<string, string> = {
  volume_surge: "资金放量",
  rs_leaders: "强者恒强",
  funding_squeeze: "空头挤压",
  oversold_reversal: "超跌反弹",
  composite: "综合机会",
};

const MARKET_CN: Record<string, string> = {
  all: "全市场",
  crypto: "加密",
  a_share: "A股",
  hk_stock: "港股",
  us_stock: "美股",
};

function formatRelativeRun(iso?: string | null): string {
  if (!iso) return "等待首轮执行";
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "刚刚";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return `${diffSec} 秒前`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} 分钟前`;
  return `${Math.floor(diffMin / 60)} 小时前`;
}

export interface CombatTopBarProps {
  screenerCount: number;
  activeSourceMode: string;
  demoMode: boolean;
  onToggleDemoMode: () => void;
  wsConnected: boolean;
  lastUpdatedAt: number;
  cleanBasketCount: number;
  excludedCount: number;
  onSendToRadar: () => void;
  onLaunchUniverseBacktest: () => void;
  profiles: ScannerProfileItem[];
  onBootstrap247: () => void;
  bootstrapping: boolean;
  onDeleteProfile: (profileId: string, name: string) => void;
  deletingProfile: boolean;
  onRefreshPaper: () => void;
  refreshingPaper: boolean;
}

export function CombatTopBar({
  screenerCount,
  activeSourceMode,
  demoMode,
  onToggleDemoMode,
  wsConnected,
  lastUpdatedAt,
  cleanBasketCount,
  excludedCount,
  onSendToRadar,
  onLaunchUniverseBacktest,
  profiles,
  onBootstrap247,
  bootstrapping,
  onDeleteProfile,
  deletingProfile,
  onRefreshPaper,
  refreshingPaper,
}: CombatTopBarProps) {
  const { market, setMarket } = useMarketScope();
  const [patrolMenuOpen, setPatrolMenuOpen] = useState(false);
  const [feedMenuOpen, setFeedMenuOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const feedRef = useRef<HTMLDivElement>(null);

  const isDemo = activeSourceMode === "offline_benchmark" || demoMode;
  const isLive = activeSourceMode === "live_exchange";
  const enabledProfiles = profiles.filter((p) => p.enabled);
  const patrolActive = enabledProfiles.length > 0;

  useEffect(() => {
    if (!patrolMenuOpen && !feedMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (popoverRef.current && !popoverRef.current.contains(target)) {
        setPatrolMenuOpen(false);
      }
      if (feedRef.current && !feedRef.current.contains(target)) {
        setFeedMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPatrolMenuOpen(false);
        setFeedMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [patrolMenuOpen, feedMenuOpen]);

  return (
    <header className="quant-topbar sticky top-0 z-30 flex h-[52px] shrink-0 items-center justify-between gap-2 px-3 sm:gap-4 sm:px-5 lg:px-6">
      {/* Left: Single Unified Navigation Row — Mobile Drawer Trigger + Title + Borderless Market Tabs + Quiet Live Pulse */}
      <div className="flex min-w-0 items-center gap-2 font-sans sm:gap-3 lg:gap-4">
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent("alphaloop:open-mobile-nav"))}
          aria-label="打开导航菜单"
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-text-2 hover:bg-surface hover:text-text lg:hidden"
        >
          <Menu className="size-4" />
        </button>

        <h1 className="hidden shrink-0 font-display text-[15.5px] font-extrabold tracking-tight text-text lg:block">
          作战终端
        </h1>

        <span className="hidden h-4 w-px bg-border lg:block" aria-hidden="true" />

        {/* Compact Mobile Market Selector (<768px) */}
        <select
          value={market}
          onChange={(e) => setMarket(e.target.value as typeof market)}
          aria-label="切换市场"
          className="h-8 rounded-[8px] border border-border bg-card px-2.5 font-mono text-[11.5px] font-semibold text-text focus:border-accent md:hidden"
        >
          {MARKET_LIST.map((m) => (
            <option key={m.id} value={m.id}>
              {m.shortLabel}
            </option>
          ))}
        </select>

        {/* VOLT Sharp Market Scope Switcher */}
        <div
          className="hidden items-center gap-0.5 rounded-[8px] border border-border bg-card p-0.5 md:inline-flex"
          role="group"
          aria-label="全球市场域切换"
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
                  "rounded-[6px] px-2.5 py-1 font-display text-[11.5px] transition-colors",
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

        {/* Minimal Live Feed Indicator with Safe Popover Confirmation (hidden on narrow mobile to prevent header collision) */}
        <div ref={feedRef} className="relative hidden sm:block">
          <button
            type="button"
            aria-expanded={feedMenuOpen}
            onClick={() => setFeedMenuOpen((v) => !v)}
            title="行情连接状态（点击查看或切换演练数据）"
            className="inline-flex items-center gap-2 rounded-[8px] border border-border bg-card px-2.5 py-1 text-[11.5px] text-text-2 transition hover:border-border-hover hover:text-text"
          >
            <span className="relative flex size-2">
              {isLive && wsConnected && (
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-bull opacity-60" />
              )}
              <span
                className={cn(
                  "relative inline-flex size-2 rounded-full",
                  isDemo ? "bg-warn" : isLive ? "bg-bull" : "bg-text-3"
                )}
              />
            </span>
            <span className={cn("font-medium", isDemo ? "text-warn" : isLive ? "text-text-2" : "text-text-3")}>
              {isDemo
                ? "演练数据"
                : isLive
                ? wsConnected
                  ? "实时 · 2.5s"
                  : "快照 · 15s"
                : "等待行情"}
            </span>
            {lastUpdatedAt > 0 && (
              <span className="tnum hidden font-mono text-[11px] text-text-3 xl:inline">
                {new Date(lastUpdatedAt).toLocaleTimeString([], { hour12: false })}
              </span>
            )}
            <span className="tnum hidden font-mono text-[11px] text-text-3 2xl:inline">
              · {screenerCount} 标的
            </span>
            <ChevronDown className={cn("size-3 text-text-3 transition-transform", feedMenuOpen && "rotate-180")} />
          </button>

          {feedMenuOpen && (
            <div className="absolute left-0 top-full z-50 mt-2 w-64 rounded-2xl border border-border bg-card p-3 shadow-elevated">
              <div className="text-[12px] font-semibold text-text">
                {isDemo ? "当前处于离线演练模式" : "当前处于实时行情模式"}
              </div>
              <p className="mt-1 text-[11.5px] leading-relaxed text-text-3">
                {isDemo
                  ? "使用本地基准行情数据演练策略，不依赖交易所外网。"
                  : "默认直连实时流（WS 2.5s / 快照 15s）。网络受限时可手动切换离线演练。"}
              </p>
              <div className="mt-2.5 flex items-center justify-end gap-1.5">
                <VoltButton size="sm" variant="ghost" onClick={() => setFeedMenuOpen(false)}>
                  关闭
                </VoltButton>
                <VoltButton
                  size="sm"
                  variant={isDemo ? "primary" : "secondary"}
                  onClick={() => {
                    onToggleDemoMode();
                    setFeedMenuOpen(false);
                  }}
                >
                  {isDemo ? "恢复实时行情" : "切换演练数据"}
                </VoltButton>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right: Serene Controls (Max 2 visible elements — Status + 1 Primary CTA) */}
      <div className="flex shrink-0 items-center gap-1.5 font-sans sm:gap-2.5">
        {cleanBasketCount > 0 && (
          <button
            type="button"
            onClick={onSendToRadar}
            className="hidden h-8 items-center gap-1.5 rounded-[8px] border border-accent/40 bg-accent-soft px-3 font-display text-[12px] font-bold text-accent-text transition hover:bg-accent hover:text-on-accent md:inline-flex"
          >
            <ShieldAlert className="size-3.5" />
            <span>
              篮子 <span className="tnum font-mono">{cleanBasketCount}</span>
              {excludedCount > 0 ? ` · 排雷 ${excludedCount}` : ""} →
            </span>
          </button>
        )}

        <div ref={popoverRef} className="relative">
          {patrolActive ? (
            <button
              type="button"
              aria-expanded={patrolMenuOpen}
              onClick={() => setPatrolMenuOpen((v) => !v)}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-[8px] border px-3 text-[12px] font-semibold transition",
                patrolMenuOpen
                  ? "border-bull/45 bg-bull-soft text-bull"
                  : "border-border bg-card text-text-2 hover:border-border-hover hover:text-text"
              )}
            >
              <span className="volt-led-bull" />
              <span>自动巡检中</span>
              <span className="tnum hidden font-mono text-[11px] text-text-3 sm:inline">
                {enabledProfiles.length} · 60s
              </span>
              <ChevronDown
                className={cn("size-3.5 text-text-3 transition-transform", patrolMenuOpen && "rotate-180")}
              />
            </button>
          ) : (
            <VoltButton
              size="sm"
              variant="secondary"
              loading={bootstrapping}
              icon={<Play className="size-3.5 text-accent-text" />}
              onClick={onBootstrap247}
            >
              <span>{bootstrapping ? "启动中…" : "激活 24/7 自动巡检"}</span>
            </VoltButton>
          )}

          <AnimatePresence>
            {patrolMenuOpen && patrolActive && (
              <motion.div
                initial={{ opacity: 0, y: 6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 4, scale: 0.98 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                className="quant-card absolute right-0 top-[calc(100%+8px)] z-40 w-[min(356px,calc(100vw-2rem))] rounded-2xl p-4 shadow-elevated"
              >
                <div className="flex items-center justify-between pb-3">
                  <div>
                    <div className="font-display text-[13.5px] font-bold text-text">后台自动运行引擎</div>
                    <div className="mt-0.5 text-[11.5px] text-text-3">
                      行情 <span className="font-mono">2.5s</span> · 模拟盯市 <span className="font-mono">15s</span> · 巡检{" "}
                      <span className="font-mono">60s</span>
                    </div>
                  </div>
                  <span className="rounded-full bg-bull-soft px-2.5 py-0.5 text-[11px] font-semibold text-bull">
                    运行中
                  </span>
                </div>

                <div className="space-y-2">
                  {enabledProfiles.map((p) => (
                    <div
                      key={p.id}
                      className="quant-well flex items-start justify-between gap-2 rounded-xl px-3 py-2.5"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="truncate text-[12.5px] font-semibold text-text">{p.name}</div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-text-3">
                          <span className="font-medium text-text-2">
                            {MARKET_CN[p.market_id] ?? p.market_id}
                          </span>
                          <span>· {PRESET_CN[p.preset_id] ?? p.preset_id}</span>
                          <span>· 冷却 {p.cooldown_minutes}m</span>
                          {p.auto_paper && <span className="font-medium text-bull">· 自动模拟</span>}
                        </div>
                        <div className="text-[11px] text-text-3">
                          上次巡检：{formatRelativeRun(p.last_run_at)} · 命中{" "}
                          <strong className="tnum font-mono text-text-2">{p.last_hit_count}</strong> 只
                        </div>
                      </div>
                      {confirmDeleteId === p.id ? (
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-full px-2 py-1 text-[11px] font-medium text-text-3 hover:text-text"
                          >
                            取消
                          </button>
                          <button
                            type="button"
                            disabled={deletingProfile}
                            onClick={() => {
                              onDeleteProfile(p.id, p.name);
                              setConfirmDeleteId(null);
                            }}
                            className="rounded-full bg-bear px-2.5 py-1 text-[11px] font-semibold text-on-bear disabled:opacity-40"
                          >
                            确认停用
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={deletingProfile}
                          onClick={() => setConfirmDeleteId(p.id)}
                          title="停用并移除这条巡检规则"
                          aria-label={`停用巡检规则 ${p.name}`}
                          className="rounded-full p-1.5 text-text-3 transition hover:bg-bear-soft hover:text-bear disabled:opacity-40"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/60 pt-3">
                  <VoltButton
                    size="sm"
                    variant="ghost"
                    disabled={refreshingPaper}
                    onClick={onRefreshPaper}
                  >
                    <RefreshCw className={cn("size-3.5", refreshingPaper && "animate-spin")} />
                    <span>同步模拟盈亏</span>
                  </VoltButton>
                  <VoltButton
                    size="sm"
                    variant="secondary"
                    disabled={bootstrapping}
                    onClick={() => {
                      onBootstrap247();
                      setPatrolMenuOpen(false);
                    }}
                  >
                    <Play className="size-3.5 text-accent-text" />
                    <span>{bootstrapping ? "巡检中…" : "立即巡检一轮"}</span>
                  </VoltButton>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <VoltButton size="sm" variant="primary" onClick={onLaunchUniverseBacktest}>
          <Layers className="size-3.5" />
          <span className="hidden sm:inline">组合回测机会池</span>
          <span className="sm:hidden">回测</span>
        </VoltButton>
      </div>
    </header>
  );
}
