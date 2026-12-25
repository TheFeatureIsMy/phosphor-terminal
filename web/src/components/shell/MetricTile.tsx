import { motion, useReducedMotion } from "motion/react";
import { useTheme } from "@/theme/ThemeProvider";
import { cn } from "@/lib/utils";
import { CyberDepthCard } from "./CyberDepthCard";

const COL_CLASSES: Record<number, string> = {
  2: "grid-cols-1 sm:grid-cols-2",
  3: "grid-cols-1 sm:grid-cols-3",
  4: "grid-cols-2 lg:grid-cols-4",
  5: "grid-cols-2 md:grid-cols-3 lg:grid-cols-5",
  6: "grid-cols-2 md:grid-cols-3 xl:grid-cols-6",
};

/**
 * Dual-Theme Metric KPI Tile:
 * - VOLT: Sharp matte card + Archivo 800 figure + high-contrast delta chip.
 * - Cyber Terminal Glass: DepthCard (3D tilt <= 3.2deg + 360px emerald cursor spotlight + top 1px emerald sheen),
 *   Instrument Sans KPI figure, `// ` terminal-label eyebrow, sharp 2px badges, staggered blur-in reveal.
 */
export function MetricTile({
  label,
  value,
  color,
  icon,
  delta,
  deltaTone,
  hint,
  index = 0,
}: {
  label: string;
  value: React.ReactNode;
  color?: string;
  icon?: React.ReactNode;
  delta?: string;
  deltaTone?: "bull" | "bear" | "warn";
  hint?: string;
  index?: number;
}) {
  const { isCyber } = useTheme();
  const reduce = useReducedMotion();

  const dColor = isCyber
    ? deltaTone === "bull"
      ? "border border-bull/25 bg-bull-soft text-bull font-semibold"
      : deltaTone === "bear"
      ? "border border-bear/25 bg-bear-soft text-bear font-semibold"
      : "border border-accent/25 bg-accent-soft text-accent-text font-semibold"
    : deltaTone === "bull"
    ? "border border-bull/30 bg-bull-soft text-bull font-semibold"
    : deltaTone === "bear"
    ? "border border-bear/30 bg-bear-soft text-bear font-semibold"
    : "border border-accent/30 bg-accent-soft text-accent-text font-semibold";

  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          {icon && (
            <span
              className={cn(
                "flex size-[22px] shrink-0 items-center justify-center border border-border [&>svg]:size-3",
                isCyber ? "rounded-[2px]" : "rounded-[6px]"
              )}
              style={{
                color: color ?? "var(--accent-text)",
                background: "color-mix(in srgb, currentColor 12%, transparent)",
              }}
            >
              {icon}
            </span>
          )}
          <span className={cn("truncate", isCyber ? "volt-eyebrow" : "font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-text-3")}>
            {label}
          </span>
        </div>
        {delta && (
          <span
            className={cn(
              "tnum shrink-0 px-2 py-0.5 font-mono text-[11px] leading-tight",
              isCyber ? "rounded-[2px]" : "rounded-[6px]",
              dColor
            )}
          >
            {delta}
          </span>
        )}
      </div>
      <div
        className={cn(
          "tnum mt-2.5 truncate font-display leading-none tracking-[-0.025em]",
          isCyber ? "text-[26px] font-bold" : "text-[25px] font-extrabold"
        )}
        style={{ color: color ?? "var(--text)" }}
      >
        {value}
      </div>
      {hint && <div className="mt-2 truncate font-mono text-[11px] text-text-2">{hint}</div>}
    </>
  );

  if (isCyber) {
    return (
      <motion.div
        initial={reduce ? false : { opacity: 0, y: 8, filter: "blur(4px)" }}
        animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
        transition={{
          duration: 0.28,
          delay: Math.min(index * 0.035, 0.22),
          ease: [0.25, 0.46, 0.45, 0.94],
        }}
      >
        <CyberDepthCard tilt maxRotation={3.2} sheen className="quant-card group rounded-[8px] p-4">
          {body}
        </CyberDepthCard>
      </motion.div>
    );
  }

  return (
    <div className="quant-card group rounded-[14px] p-4 hover:border-border-hover">
      {body}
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
    <div className={cn("grid gap-3.5", cls, className)}>
      {tiles.map((t, idx) => (
        <MetricTile key={t.label} index={idx} {...t} />
      ))}
    </div>
  );
}
