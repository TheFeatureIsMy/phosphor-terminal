import { Activity, Menu, Plug, SlidersHorizontal } from "lucide-react";
import { SpringPillTabs } from "@/components/clarity/MotionPrimitives";
import { cn } from "@/lib/utils";

export type SettingsTabId = "connections" | "workstation" | "services";

export interface SettingsTopBarProps {
  activeTab: SettingsTabId;
  onChangeTab: (next: SettingsTabId) => void;
  configuredCount: number;
  totalSchemas: number;
  healthyServices: number;
  totalServices: number;
}

const NAV_ITEMS = [
  { id: "connections" as const, label: "数据源 / X / 交易所连接", icon: Plug },
  { id: "workstation" as const, label: "工作站偏好 & 告警规则", icon: SlidersHorizontal },
  { id: "services" as const, label: "服务健康状态", icon: Activity },
];

export function SettingsTopBar({
  activeTab,
  onChangeTab,
  configuredCount,
  totalSchemas,
  healthyServices,
  totalServices,
}: SettingsTopBarProps) {
  const allHealthy = totalServices > 0 && healthyServices === totalServices;

  return (
    <header className="quant-topbar sticky top-0 z-30 flex h-[52px] shrink-0 items-center justify-between gap-3 px-4 lg:grid lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] lg:px-6">
      {/* Left: Mobile Nav + Title */}
      <div className="flex min-w-0 items-center gap-3 justify-self-start">
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent("alphaloop:open-mobile-nav"))}
          aria-label="打开导航菜单"
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-text-2 hover:bg-surface hover:text-text lg:hidden"
        >
          <Menu className="size-4" />
        </button>

        <h1 className="shrink-0 font-display text-[15.5px] font-extrabold tracking-tight text-text">
          连接与设置
        </h1>
      </div>

      {/* Center: Mathematically Pinned SpringPillTabs Navigation matching all other workbenches */}
      <nav aria-label="设置分区" className="flex min-w-0 items-center overflow-x-auto justify-self-center">
        <SpringPillTabs
          size="sm"
          value={activeTab}
          onChange={(next) => onChangeTab(next as SettingsTabId)}
          items={NAV_ITEMS}
        />
      </nav>

      {/* Right: Infrastructure Telemetry Capsules */}
      <div className="hidden shrink-0 items-center justify-end gap-2 justify-self-end sm:flex">
        <span className="inline-flex items-center gap-1.5 rounded-[8px] border border-border bg-card px-2.5 py-1 font-mono text-[11px] text-text-2">
          <span className={cn("size-1.5 rounded-full", configuredCount > 0 ? "bg-bull shadow-[0_0_8px_var(--bull)]" : "bg-text-3")} />
          <span>
            已激活 <strong className="tnum text-text">{configuredCount}</strong>/{totalSchemas}
          </span>
        </span>

        {totalServices > 0 && (
          <span
            className={cn(
              "hidden items-center gap-1.5 rounded-[8px] border px-2.5 py-1 font-mono text-[11px] font-semibold xl:inline-flex",
              allHealthy
                ? "border-bull/35 bg-bull-soft text-bull"
                : "border-warn/40 bg-warn/12 text-warn"
            )}
          >
            <span className={cn("size-1.5 rounded-full", allHealthy ? "bg-bull" : "bg-warn")} />
            <span className="tnum">
              服务 {healthyServices}/{totalServices}
            </span>
          </span>
        )}
      </div>
    </header>
  );
}
