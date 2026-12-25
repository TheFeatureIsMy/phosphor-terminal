import { Link } from "react-router-dom";
import { Bot, Brain, Flame, Menu, Radio, RefreshCw, Settings2 } from "lucide-react";
import { SpringPillTabs } from "@/components/clarity/MotionPrimitives";
import { VoltButton } from "@/components/shell/VoltButton";
import { MARKET_LIST, useMarketScope } from "@/lib/market";
import { cn } from "@/lib/utils";

export type ResearchTabId = "signals" | "ai" | "agents" | "sentiment";

export interface ResearchTopBarProps {
  activeTab: ResearchTabId;
  onChangeTab: (next: ResearchTabId) => void;
  totalPositions: number;
  openPositions: number;
  refreshingPaper: boolean;
  onRefreshPaper: () => void;
  activeLlmLabel?: string | null;
  mlTrained?: boolean;
  mlSampleCount?: number;
  mlMinSamples?: number;
}

export function ResearchTopBar({
  activeTab,
  onChangeTab,
  totalPositions,
  openPositions,
  refreshingPaper,
  onRefreshPaper,
  activeLlmLabel,
  mlTrained,
  mlSampleCount = 0,
  mlMinSamples = 20,
}: ResearchTopBarProps) {
  const { market, setMarket } = useMarketScope();

  return (
    <header className="quant-topbar sticky top-0 z-30 flex h-[52px] shrink-0 items-center justify-between gap-3 px-4 lg:grid lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] lg:px-6">
      {/* Left: Mobile Nav + Title + Market Scope */}
      <div className="flex min-w-0 items-center gap-2.5 justify-self-start">
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent("alphaloop:open-mobile-nav"))}
          aria-label="打开导航菜单"
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-text-2 hover:bg-surface hover:text-text lg:hidden"
        >
          <Menu className="size-4" />
        </button>

        <h1 className="shrink-0 whitespace-nowrap font-display text-[15.5px] font-extrabold tracking-tight text-text">
          投研与战绩
        </h1>

        <span className="hidden h-4 w-px shrink-0 bg-border xl:block" aria-hidden="true" />

        <select
          value={market}
          onChange={(e) => setMarket(e.target.value as typeof market)}
          aria-label="切换投研市场范围"
          className="h-8 rounded-[8px] border border-border bg-card px-2.5 font-mono text-[11.5px] font-semibold text-text focus:border-accent xl:hidden"
        >
          {MARKET_LIST.map((m) => (
            <option key={m.id} value={m.id}>
              {m.shortLabel}
            </option>
          ))}
        </select>

        <div
          className="hidden shrink-0 items-center gap-0.5 rounded-[8px] border border-border bg-card p-0.5 xl:inline-flex"
          role="group"
          aria-label="切换投研市场范围"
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

      {/* Center: Mathematically Pinned 4-Tab Pill Navigation (Zero Horizontal Shift Across Tabs) */}
      <div className="flex min-w-0 items-center overflow-x-auto justify-self-center">
        <SpringPillTabs
          size="sm"
          value={activeTab}
          onChange={(id) => onChangeTab(id as ResearchTabId)}
          items={[
            {
              id: "signals",
              label: "信号与战绩",
              badge: totalPositions > 0 ? totalPositions : undefined,
              icon: Radio,
            },
            { id: "ai", label: "AI 投研辩论", icon: Brain },
            { id: "agents", label: "定时猎手", icon: Bot },
            { id: "sentiment", label: "情绪与模型", icon: Flame },
          ]}
        />
      </div>

      {/* Right: Contextual Status / Action */}
      <div className="hidden shrink-0 items-center justify-end gap-2 justify-self-end sm:flex">
        {activeTab === "signals" && (
          <>
            <span className="hidden items-center gap-1.5 rounded-[8px] border border-border bg-card px-2.5 py-1 font-mono text-[11px] text-text-2 2xl:inline-flex">
              <span className={cn("size-1.5 rounded-full", openPositions > 0 ? "bg-bull shadow-[0_0_8px_var(--bull)]" : "bg-text-3")} />
              在跑模拟 {openPositions} 笔
            </span>
            <VoltButton
              size="sm"
              variant="secondary"
              loading={refreshingPaper}
              onClick={onRefreshPaper}
            >
              <RefreshCw className="size-3.5" />
              <span>{refreshingPaper ? "刷新中…" : "盯盘刷新"}</span>
            </VoltButton>
          </>
        )}

        {(activeTab === "ai" || activeTab === "agents") && (
          <Link
            to="/settings?tab=connections&group=model"
            className={cn(
              "inline-flex items-center gap-1.5 rounded-[8px] border px-3 py-1 font-mono text-[11px] transition",
              activeLlmLabel
                ? "border-border bg-card text-text-2 hover:border-accent/55 hover:text-text"
                : "border-warn/45 bg-warn/10 text-warn hover:border-warn"
            )}
          >
            <span className={cn("size-1.5 rounded-full", activeLlmLabel ? "bg-bull" : "bg-warn")} />
            <span>{activeLlmLabel ? `${activeLlmLabel} 已联机` : "配置大模型密钥"}</span>
            <Settings2 className="size-3 text-text-3" />
          </Link>
        )}

        {activeTab === "sentiment" && (
          <span className="inline-flex items-center gap-1.5 rounded-[8px] border border-border bg-card px-3 py-1 font-mono text-[11px] text-text-2">
            <span className={cn("size-1.5 rounded-full", mlTrained ? "bg-bull" : "bg-accent")} />
            <span>
              {mlTrained ? "ML 模型在线" : `样本 ${mlSampleCount}/${mlMinSamples}`}
            </span>
          </span>
        )}
      </div>
    </header>
  );
}
