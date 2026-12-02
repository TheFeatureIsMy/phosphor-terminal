import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { cn } from "@/lib/utils";

export interface TabDef<T extends string = string> {
  id: T;
  label: string;
  badge?: string | number;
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
}: {
  tabs: readonly TabDef<T>[];
  active: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 border-b border-border bg-bg/60 px-6 py-2.5">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => onChange(t.id)}
          className={cn(
            "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12.5px] font-medium transition-colors",
            active === t.id
              ? "bg-accent-soft text-accent-text shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--accent)_35%,transparent)]"
              : "text-text-2 hover:bg-surface-hover hover:text-text",
          )}
        >
          <span>{t.label}</span>
          {t.badge != null && (
            <span className="rounded bg-surface px-1.5 py-0.5 font-mono text-[10px] text-text-3">
              {t.badge}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}
