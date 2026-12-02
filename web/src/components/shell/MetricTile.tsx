import { cn } from "@/lib/utils";

/** 统一指标块(对应 Swift MetricTileGrid):label + 大号 tabular 数字 + icon */
export function MetricTile({
  label,
  value,
  color,
  icon,
}: {
  label: string;
  value: React.ReactNode;
  color?: string;
  icon?: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "obsidian-hairline rounded-xl border border-white/[0.08] bg-[#0f1218] p-4 transition-colors",
        "hover:border-white/[0.16] hover:bg-[#131822]"
      )}
    >
      <div className="flex items-center gap-2">
        {icon && (
          <span
            className="flex size-[22px] items-center justify-center rounded-lg [&>svg]:size-3"
            style={{
              color: color ?? "var(--accent-text)",
              background: "color-mix(in srgb, currentColor 12%, transparent)",
            }}
          >
            {icon}
          </span>
        )}
        <span className="truncate font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-3">
          {label}
        </span>
      </div>
      <div
        className="tnum mt-2 truncate font-display text-[22px] font-bold"
        style={{ color: color ?? "var(--text)" }}
      >
        {value}
      </div>
    </div>
  );
}

export function MetricTileGrid({
  tiles,
  columns = 4,
}: {
  tiles: { label: string; value: React.ReactNode; color?: string; icon?: React.ReactNode }[];
  columns?: number;
}) {
  return (
    <div
      className="grid gap-3"
      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
    >
      {tiles.map((t) => (
        <MetricTile key={t.label} {...t} />
      ))}
    </div>
  );
}
