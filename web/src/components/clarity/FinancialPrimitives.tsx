import { useId, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * High-contrast dual-theme SVG Ring Gauge for financial scores, breadth %, confidence, and risk utilization.
 * Replaces legacy dark-only CometDial with crisp tabular legibility in both Clarity Daylight and Graphite Slate.
 */
export function RingGauge({
  value,
  max = 100,
  size = 56,
  strokeWidth = 5,
  tone = "accent",
  label,
  sublabel,
  className,
}: {
  value: number;
  max?: number;
  size?: number;
  strokeWidth?: number;
  tone?: "accent" | "bull" | "bear" | "warn" | "violet";
  label?: string;
  sublabel?: string;
  className?: string;
}) {
  const clamped = Math.max(0, Math.min(max, Number.isFinite(value) ? value : 0));
  const pct = max > 0 ? clamped / max : 0;
  const r = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * r;
  const dashOffset = circumference * (1 - pct);

  const colorVar =
    tone === "bull"
      ? "var(--bull)"
      : tone === "bear"
      ? "var(--bear)"
      : tone === "warn"
      ? "var(--warn)"
      : tone === "violet"
      ? "var(--violet)"
      : "var(--accent)";

  return (
    <div
      className={cn("relative inline-flex shrink-0 items-center justify-center", className)}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--surface-2)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={colorVar}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{ transition: "stroke-dashoffset 480ms cubic-bezier(0.22, 1, 0.36, 1)" }}
        />
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span className="tnum font-display text-[13.5px] font-extrabold tracking-tight text-text">
          {label ?? `${Math.round(clamped)}`}
        </span>
        {sublabel && (
          <span className="mt-0.5 text-[11px] font-medium text-text-3">
            {sublabel}
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * Smooth SVG Sparkline with soft gradient area wash and live glowing endpoint dot.
 */
export function InlineSparkline({
  values,
  width = 88,
  height = 28,
  tone,
  className,
}: {
  values: number[];
  width?: number;
  height?: number;
  tone?: "bull" | "bear" | "accent";
  className?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const pts = values.length >= 2 ? values : [0, 0];
  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const span = Math.max(1e-6, max - min);
  const padY = 4;
  const innerH = height - padY * 2;
  const innerW = width - 4;

  const coords = pts.map((v, i) => ({
    x: 2 + (i / Math.max(1, pts.length - 1)) * innerW,
    y: padY + innerH - ((v - min) / span) * innerH,
  }));

  const lineD = coords.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const areaD = `${lineD} L${coords[coords.length - 1].x.toFixed(1)},${height} L${coords[0].x.toFixed(1)},${height} Z`;

  const resolvedTone = tone ?? (pts[pts.length - 1] >= pts[0] ? "bull" : "bear");
  const stroke =
    resolvedTone === "bull" ? "var(--bull)" : resolvedTone === "bear" ? "var(--bear)" : "var(--accent)";
  const last = coords[coords.length - 1];

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={cn("shrink-0 overflow-visible", className)}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`spark-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.24" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0.0" />
        </linearGradient>
      </defs>
      <path d={areaD} fill={`url(#spark-${uid})`} />
      <path d={lineD} fill="none" stroke={stroke} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={last.x} cy={last.y} r="2.5" fill={stroke} />
      <circle cx={last.x} cy={last.y} r="5" fill={stroke} opacity="0.2" />
    </svg>
  );
}

/**
 * Institutional Advance / Decline tug-of-war ratio bar with center 50% equilibrium marker.
 */
export function BreadthTugBar({
  advRatioPct,
  height = 6,
  className,
}: {
  advRatioPct: number;
  height?: number;
  className?: string;
}) {
  const clamped = Math.min(96, Math.max(4, Number.isFinite(advRatioPct) ? advRatioPct : 50));
  return (
    <div
      className={cn("relative flex w-full overflow-hidden rounded-[4px] bg-surface-2", className)}
      style={{ height }}
    >
      <div
        className="h-full bg-bull transition-all duration-500 ease-out"
        style={{ width: `${clamped}%` }}
      />
      <div className="h-full flex-1 bg-bear/80 transition-all duration-500 ease-out" />
      <span
        className="pointer-events-none absolute inset-y-0 left-1/2 w-[1.5px] -translate-x-1/2 bg-card"
        title="50% 多空均衡线"
      />
    </div>
  );
}

/**
 * Precision segmented slot / progress meter (for concurrency slots, 12-bar shadow windows, funnel stages).
 */
export function SegmentedSlotMeter({
  filled,
  total,
  tone = "accent",
  className,
}: {
  filled: number;
  total: number;
  tone?: "accent" | "bull" | "warn" | "bear";
  className?: string;
}) {
  const count = Math.max(1, Math.min(24, total));
  const activeCount = Math.max(0, Math.min(count, Math.round(filled)));
  const fillCls =
    tone === "bull" ? "bg-bull" : tone === "warn" ? "bg-warn" : tone === "bear" ? "bg-bear" : "bg-accent";
  return (
    <div className={cn("flex items-center gap-1", className)}>
      {Array.from({ length: count }).map((_, i) => (
        <span
          key={i}
          className={cn(
            "h-2 flex-1 rounded-[2px] transition-all duration-300",
            i < activeCount ? fillCls : "bg-surface-2"
          )}
        />
      ))}
    </div>
  );
}

/**
 * Proportional inline horizontal meter for screener table momentum, volume ratio, or risk scores.
 */
export function InlineMeterBar({
  pct,
  tone = "accent",
  align = "left",
  width = 56,
}: {
  pct: number;
  tone?: "bull" | "bear" | "accent" | "warn";
  align?: "left" | "right";
  width?: number;
}) {
  const clamped = Math.min(100, Math.max(6, Number.isFinite(pct) ? pct : 0));
  const cls =
    tone === "bull" ? "bg-bull" : tone === "bear" ? "bg-bear" : tone === "warn" ? "bg-warn" : "bg-accent";
  return (
    <span
      className="block h-[4px] overflow-hidden rounded-[2px] bg-surface-2"
      style={{ width }}
    >
      <span
        className={cn("block h-full rounded-[2px] transition-all duration-300", cls, align === "right" && "ml-auto")}
        style={{ width: `${clamped}%` }}
      />
    </span>
  );
}

/**
 * Interactive dual-theme SVG Account Equity Curve with hover crosshair readout (date, equity, drawdown).
 * Renders an honest empty-state cue when fewer than 2 real equity points exist (never fabricates data).
 */
export function InteractiveEquityCurve({
  points,
  height = 54,
  currencyPrefix = "$",
  className,
}: {
  points: Array<{ date: string; value: number; drawdown?: number }>;
  height?: number;
  currencyPrefix?: string;
  className?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const validPoints = (points ?? []).filter(
    (p) => p && typeof p.value === "number" && Number.isFinite(p.value)
  );

  if (validPoints.length < 2) {
    return (
      <div
        className={cn(
          "flex items-center justify-between rounded-xl border border-dashed border-border bg-surface/50 px-3 py-2 font-mono text-[11px] text-text-3",
          className
        )}
        style={{ minHeight: height }}
      >
        <span>账户净值曲线</span>
        <span>完成首笔策略/模拟结算后自动绘制</span>
      </div>
    );
  }

  const width = 320;
  const padX = 4;
  const padY = 6;
  const values = validPoints.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(1e-6, max - min);
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const coords = validPoints.map((p, i) => ({
    x: padX + (i / (validPoints.length - 1)) * innerW,
    y: padY + innerH - ((p.value - min) / span) * innerH,
    point: p,
  }));

  const lineD = coords.map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  const areaD = `${lineD} L${coords[coords.length - 1].x.toFixed(1)},${height} L${coords[0].x.toFixed(1)},${height} Z`;

  const netPositive = validPoints[validPoints.length - 1].value >= validPoints[0].value;
  const stroke = netPositive ? "var(--bull)" : "var(--bear)";
  const safeHoverIdx = hoverIdx != null && hoverIdx < coords.length ? hoverIdx : null;
  const active = safeHoverIdx != null ? coords[safeHoverIdx] : coords[coords.length - 1];
  const baseVal = validPoints[0].value;
  const deltaPct = baseVal > 0 ? ((active.point.value - baseVal) / baseVal) * 100 : 0;

  return (
    <div className={cn("space-y-1", className)}>
      <div className="tnum flex items-center justify-between font-mono text-[11px] text-text-3">
        <span>
          {safeHoverIdx != null ? `净值 · ${active.point.date}` : `近 ${validPoints.length} 期账户净值曲线`}
        </span>
        <span className="flex items-center gap-2">
          <strong className="text-text">
            {currencyPrefix}{active.point.value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </strong>
          <span className={cn("font-semibold", deltaPct >= 0 ? "text-bull" : "text-bear")}>
            {deltaPct >= 0 ? "+" : ""}
            {deltaPct.toFixed(2)}%
          </span>
          {active.point.drawdown != null && active.point.drawdown < 0 && (
            <span className="text-bear">回撤 {active.point.drawdown.toFixed(1)}%</span>
          )}
        </span>
      </div>
      <div className="quant-well relative rounded-xl px-2 py-1.5">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="block w-full overflow-visible"
          style={{ height }}
          onMouseLeave={() => setHoverIdx(null)}
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            if (rect.width <= 0) return;
            const rel = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            setHoverIdx(Math.round(rel * (validPoints.length - 1)));
          }}
        >
          <defs>
            <linearGradient id={`eq-grad-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={stroke} stopOpacity="0.24" />
              <stop offset="100%" stopColor={stroke} stopOpacity="0.0" />
            </linearGradient>
          </defs>
          <path d={areaD} fill={`url(#eq-grad-${uid})`} />
          <path
            d={lineD}
            fill="none"
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {hoverIdx != null && (
            <line
              x1={active.x}
              y1={2}
              x2={active.x}
              y2={height - 2}
              stroke="var(--border-hover)"
              strokeDasharray="2 2"
              strokeWidth="1"
            />
          )}
          <circle cx={active.x} cy={active.y} r="3" fill={stroke} />
          <circle cx={active.x} cy={active.y} r="6" fill={stroke} opacity="0.2" />
        </svg>
      </div>
    </div>
  );
}
