import { useEffect, useId, useState, type ComponentType, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { motion } from "motion/react";
import { useZenMode } from "@/lib/zen";
import { cn } from "@/lib/utils";

export interface TabDef<T extends string = string> {
  id: T;
  label: string;
  badge?: string | number;
  icon?: ComponentType<{ className?: string }>;
}

export function useUrlTab<T extends string>(defaultTab: T, validTabs: readonly T[]): [T, (next: T) => void] {
  const [params, setParams] = useSearchParams();
  const raw = params.get("tab") as T | null;
  const initial = raw && validTabs.includes(raw) ? raw : defaultTab;
  const [tab, setTab] = useState<T>(initial);

  useEffect(() => {
    const q = params.get("tab") as T | null;
    if (q && validTabs.includes(q) && q !== tab) {
      setTab(q);
    }
  }, [params, tab, validTabs]);

  const updateTab = (next: T) => {
    setTab(next);
    const nextParams = new URLSearchParams(params);
    nextParams.set("tab", next);
    setParams(nextParams, { replace: true });
  };

  return [tab, updateTab];
}

/**
 * 全站统一 52px 顶栏工作区切换条（与 FactoryTopBar 视觉完全拉齐，零双侧栏）：
 * 左侧工作台标识 + 中间 spring layoutId 胶囊 Tab + 右侧实时快捷动作槽位。
 */
export function WorkbenchTabBar<T extends string>({
  tabs,
  active,
  onChange,
  title,
  trailing,
}: {
  tabs: readonly TabDef<T>[];
  active: T;
  onChange: (id: T) => void;
  eyebrow?: string;
  title?: string;
  trailing?: ReactNode;
}) {
  const pillId = useId();
  const { zenMode } = useZenMode();
  return (
    <div
      className={cn(
        "sticky top-0 z-20 flex min-h-[52px] shrink-0 flex-wrap items-center justify-between gap-2.5 border-b border-border bg-card px-5",
        zenMode ? "py-1.5" : "py-2",
      )}
    >
      <div className="flex flex-wrap items-center gap-2.5">
        {!zenMode && title && (
          <div className="mr-1 flex items-center border-r border-border pr-3">
            <span className="font-display text-[14.5px] font-bold tracking-tight text-text">{title}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1 rounded-[8px] border border-border bg-surface p-0.5">
          {tabs.map((t) => {
            const isActive = active === t.id;
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onChange(t.id)}
                className={cn(
                  "relative flex items-center gap-1.5 rounded-[6px] px-3 py-1 text-[12.5px] transition-colors",
                  isActive ? "font-display font-bold text-on-nav-sel" : "font-semibold text-text-2 hover:bg-card hover:text-text",
                )}
              >
                {isActive && (
                  <motion.span
                    layoutId={`workbench-pill-${pillId}`}
                    transition={{ type: "spring", stiffness: 500, damping: 36 }}
                    className="absolute inset-0 rounded-[6px] bg-nav-sel shadow-card"
                  />
                )}
                {Icon && (
                  <Icon
                    className={cn(
                      "relative z-10 size-3.5 shrink-0",
                      isActive ? "text-on-nav-sel" : "text-text-3",
                    )}
                  />
                )}
                <span className="relative z-10 whitespace-nowrap">
                  {t.label}
                </span>
                {t.badge != null && (
                  <span
                    className={cn(
                      "tnum relative z-10 rounded-[5px] px-1.5 py-0.5 font-mono text-[11px] font-bold",
                      isActive ? "bg-black/15 text-on-nav-sel" : "bg-card text-text-3",
                    )}
                  >
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {trailing && <div className="flex flex-wrap items-center gap-2">{trailing}</div>}
    </div>
  );
}
