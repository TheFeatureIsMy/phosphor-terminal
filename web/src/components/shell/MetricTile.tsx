import { cn } from "@/lib/utils";

const COL_CLASSES: Record<number, string> = {
  2: "grid-cols-1 sm:grid-cols-2",
  3: "grid-cols-1 sm:grid-cols-3",
  4: "grid-cols-2 lg:grid-cols-4",
  5: "grid-cols-2 md:grid-cols-3 lg:grid-cols-5",
  6: "grid-cols-2 md:grid-cols-3 xl:grid-cols-6",
};

/** 统一指标块: label + 大号 tabular 数字 + icon + 可选 delta 与迷你趋势线 */
export function MetricTile({
  label,
  value,
  color,
  icon,
  delta,
  deltaTone,
  hint,
}: {
  label: string;
  value: React.ReactNode;
  color?: string;
  icon?: React.ReactNode;
  delta?: string;
  deltaTone?: "bull" | "bear" | "warn";
  hint?: string;
}) {
  const dColor =
    deltaTone === "bull"
      ? "text-bull bg-bull-soft"
      : deltaTone === "bear"
      ? "text-bear bg-bear-soft"
      : "text-accent-text bg-accent-soft";

  return (
    <div
      className={cn(
        "obsidian-hairline group rounded-xl border border-border bg-card p-3.5 shadow-card transition-all duration-200",
        "hover:-translate-y-0.5 hover:border-border-hover hover:bg-surface-hover"
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          {icon && (
            <span
              className="flex size-[22px] shrink-0 items-center justify-center rounded-lg [&>svg]:size-3"
              style={{
                color: color ?? "var(--accent-text)",
                background: "color-mix(in srgb, currentColor 12%, transparent)",
              }}
            >
              {icon}
            </span>
          )}
          <span className="truncate font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] text-text-3">
            {label}
          </span>
        </div>
        {delta && (
          <span className={cn("shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold", dColor)}>
            {delta}
          </span>
        )}
      </div>
      <div
        className="tnum mt-2 truncate font-display text-[21px] font-bold leading-none"
        style={{ color: color ?? "var(--text)" }}
      >
        {value}
      </div>
      {hint && <div className="mt-1.5 truncate font-mono text-[10.5px] text-text-3">{hint}</div>}
    </div>
  );
}

export function MetricTileGrid({
  tiles,
  columns = 4,
  className,
}: {
  tiles: {
    label: string;
    value: React.ReactNode;
    color?: string;
    icon?: React.ReactNode;
    delta?: string;
    deltaTone?: "bull" | "bear" | "warn";
    hint?: string;
  }[];
  columns?: number;
  className?: string;
}) {
  const cls = COL_CLASSES[columns] ?? "grid-cols-2 lg:grid-cols-4";
  return (
    <div className={cn("grid gap-3", cls, className)}>
      {tiles.map((t) => (
        <MetricTile key={t.label} {...t} />
      ))}
    </div>
  );
}
