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
 * 旗舰级单行 Horizon Workbench Bar：
 * 左侧工作台标识 + 中间 spring layoutId 胶囊 Tab + 右侧实时快捷动作槽位。
 */
export function WorkbenchTabBar<T extends string>({
  tabs,
  active,
  onChange,
  eyebrow,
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
    <div className={cn(
      "sticky top-0 z-20 border-b border-border bg-card/90 px-5 backdrop-blur-xl xl:px-7 2xl:px-8",
      zenMode ? "py-1.5" : "py-2"
    )}>
      <div className="flex w-full flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {!zenMode && (eyebrow || title) && (
            <div className="mr-1 flex items-center gap-2 border-r border-border pr-3">
              <span className="h-3.5 w-[2px] rounded-full bg-accent" />
              {title ? (
                <span className="font-display text-[13px] font-bold tracking-tight text-text">
                  {title}
                </span>
              ) : null}
              {eyebrow && (
                <span className="hidden font-mono text-[9.5px] font-semibold uppercase tracking-[0.14em] text-text-3 sm:inline">
                  {eyebrow}
                </span>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1">
            {tabs.map((t) => {
              const isActive = active === t.id;
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onChange(t.id)}
                  className={cn(
                    "relative flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-medium transition-colors",
                    isActive ? "text-[#08090c]" : "text-text-2 hover:bg-surface-hover hover:text-text"
                  )}
                >
                  {isActive && (
                    <motion.span
                      layoutId={`workbench-pill-${pillId}`}
                      transition={{ type: "spring", stiffness: 460, damping: 36 }}
                      className="absolute inset-0 rounded-lg bg-[#e5a93c] shadow-[0_2px_12px_rgba(229,169,60,0.28)]"
                    />
                  )}
                  {Icon && <Icon className="relative z-10 size-3.5 shrink-0" />}
                  <span className="relative z-10 whitespace-nowrap font-semibold">{t.label}</span>
                  {t.badge != null && (
                    <span
                      className={cn(
                        "relative z-10 rounded px-1.5 py-0.2 font-mono text-[10px] font-semibold",
                        isActive ? "bg-black/20 text-[#08090c]" : "bg-surface text-accent-text"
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
    </div>
  );
}
