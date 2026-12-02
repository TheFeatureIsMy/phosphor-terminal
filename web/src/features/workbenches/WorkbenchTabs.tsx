import { useEffect, useId, useState, type ComponentType } from "react";
import { useSearchParams } from "react-router-dom";
import { motion } from "motion/react";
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

export function WorkbenchTabBar<T extends string>({
  tabs,
  active,
  onChange,
  eyebrow,
}: {
  tabs: readonly TabDef<T>[];
  active: T;
  onChange: (id: T) => void;
  eyebrow?: string;
}) {
  const pillId = useId();
  return (
    <div className="border-b border-white/[0.06] bg-[#0a0d13]/80 px-6 py-2.5 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1480px] flex-wrap items-center gap-1.5">
        {eyebrow && (
          <span className="mr-2 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6b7280]">
            {eyebrow}
          </span>
        )}
        {tabs.map((t) => {
          const isActive = active === t.id;
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => onChange(t.id)}
              className={cn(
                "relative flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12.5px] font-medium transition-colors",
                isActive ? "text-[#08090c]" : "text-[#949ba6] hover:bg-white/[0.05] hover:text-[#eef0f3]",
              )}
            >
              {isActive && (
                <motion.span
                  layoutId={`workbench-pill-${pillId}`}
                  transition={{ type: "spring", stiffness: 460, damping: 36 }}
                  className="absolute inset-0 rounded-lg bg-[#e5a93c] shadow-[0_2px_12px_rgba(229,169,60,0.3)]"
                />
              )}
              {Icon && <Icon className="relative z-10 size-3.5 shrink-0" />}
              <span className="relative z-10 whitespace-nowrap font-semibold">{t.label}</span>
              {t.badge != null && (
                <span
                  className={cn(
                    "relative z-10 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold",
                    isActive ? "bg-black/20 text-[#08090c]" : "bg-[#141821] text-[#e5a93c]",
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
  );
}
