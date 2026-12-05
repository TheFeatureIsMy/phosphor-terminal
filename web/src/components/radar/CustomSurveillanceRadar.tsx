import { Suspense, lazy } from "react";
import { useTheme } from "@/theme/ThemeProvider";
import { cn } from "@/lib/utils";

const WebGLRadar = lazy(() => import("@/components/Radar"));

export interface RadarAxisPoint {
  code: string;
  label: string;
  score: number;
  layer: string;
}

export interface RadarMarketBlip {
  symbol: string;
  score: number;
  direction?: string;
  tag?: string;
}

const DEFAULT_AXES: RadarAxisPoint[] = [
  { code: "M1", layer: "L1", label: "猎杀止损", score: 18 },
  { code: "M2", layer: "L1", label: "拉砸洗盘", score: 22 },
  { code: "M3", layer: "L2", label: "流动陷阱", score: 16 },
  { code: "M4", layer: "L3", label: "持仓集中", score: 20 },
  { code: "M5", layer: "L4", label: "费率挤压", score: 15 },
  { code: "M6", layer: "L5", label: "量价异动", score: 24 },
];

/**
 * 全天候全景动态扫描雷达：
 * - 底层由 WebGL sweeping beam + 极坐标刻度网构成，空态亦持续扫描；
 * - 既可投影单标的 6 维威胁多边形，也可直接把全市场扫出的异动标的打点 (Blip) 到雷达盘面上点击锁定。
 */
export function CustomSurveillanceRadar({
  axes,
  overallScore,
  selectedCode,
  onSelectAxis,
  marketBlips = [],
  activeSymbol,
  onSelectBlip,
  scanning = false,
}: {
  axes: RadarAxisPoint[];
  overallScore: number;
  selectedCode: string;
  onSelectAxis: (code: string) => void;
  marketBlips?: RadarMarketBlip[];
  activeSymbol?: string;
  onSelectBlip?: (symbol: string) => void;
  scanning?: boolean;
}) {
  const { isDark } = useTheme();
  const effectiveAxes = axes.length >= 3 ? axes : DEFAULT_AXES;
  const standby = axes.length === 0;
  const cx = 160;
  const cy = 160;
  const maxR = 110;
  const isDanger = overallScore >= 70;
  const strokeCol = standby ? (isDark ? "#e5a93c" : "#c26d0b") : isDanger ? (isDark ? "#ef455a" : "#d92d20") : (isDark ? "#14c878" : "#059669");
  const fillCol = standby
    ? "rgba(229,169,60,0.08)"
    : isDanger
      ? "rgba(239,69,90,0.16)"
      : "rgba(20,200,120,0.15)";

  const pts = effectiveAxes.map((a, idx) => {
    const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / effectiveAxes.length;
    const r = (Math.min(100, Math.max(10, a.score)) / 100) * maxR;
    return {
      ...a,
      angle,
      x: cx + Math.cos(angle) * r,
      y: cy + Math.sin(angle) * r,
      lx: cx + Math.cos(angle) * (maxR + 24),
      ly: cy + Math.sin(angle) * (maxR + 20),
      ox: cx + Math.cos(angle) * maxR,
      oy: cy + Math.sin(angle) * maxR,
    };
  });

  const polyPoints = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");

  // Place up to 8 whole-market discovered blips across well-spaced angular slots so labels never collide
  const visibleBlips = marketBlips.slice(0, 8);
  const blips = visibleBlips.map((b, idx) => {
    const slotAngle = visibleBlips.length > 0 ? (idx * (360 / visibleBlips.length) + 22) : idx * 45;
    const angle = slotAngle * (Math.PI / 180) - Math.PI / 2;
    const band = idx % 2 === 0 ? 0.54 : 0.78;
    const r = maxR * band;
    return {
      ...b,
      x: cx + Math.cos(angle) * r,
      y: cy + Math.sin(angle) * r,
      isActive: activeSymbol === b.symbol,
    };
  });

  return (
    <div className="relative flex w-full items-center justify-center overflow-hidden rounded-2xl border border-border bg-surface py-3">
      {/* Ambient WebGL sweeping scope backdrop */}
      <div className="pointer-events-none absolute inset-0 opacity-40">
        <Suspense fallback={null}>
          <WebGLRadar
            color={strokeCol}
            backgroundColor={isDark ? "#080b10" : "#f0f2f5"}
            mode="sweep"
            speed={scanning ? 1.8 : 0.75}
            trail={0.65}
            ringCount={4}
            spokeCount={8}
            targets={Math.max(4, marketBlips.length)}
            clutter={0.25}
            glow={0.9}
            opacity={0.75}
            mouseInteraction={false}
            intro={false}
          />
        </Suspense>
      </div>

      <svg viewBox="0 0 320 320" className="relative z-10 h-[288px] w-[288px] select-none sm:h-[304px] sm:w-[304px]">
        <defs>
          <radialGradient id="radarSweepGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={strokeCol} stopOpacity="0.16" />
            <stop offset="100%" stopColor={strokeCol} stopOpacity="0.0" />
          </radialGradient>
        </defs>

        <circle cx={cx} cy={cy} r={maxR} fill="url(#radarSweepGlow)" />

        {/* Always-alive rotating sweep beam (CSS + motion fallback safe) */}
        <g
          className={cn(
            "origin-center motion-reduce:animate-none",
            scanning ? "animate-[spin_2.4s_linear_infinite]" : "animate-[spin_6.5s_linear_infinite]"
          )}
          style={{ transformOrigin: `${cx}px ${cy}px` }}
        >
          <path
            d={`M${cx},${cy} L${cx},${cy - maxR} A${maxR},${maxR} 0 0,1 ${cx + maxR * 0.75},${cy - maxR * 0.66} Z`}
            fill={strokeCol}
            opacity="0.14"
          />
          <line x1={cx} y1={cy} x2={cx} y2={cy - maxR} stroke={strokeCol} strokeWidth="1.5" opacity="0.78" />
        </g>

        {[0.25, 0.5, 0.75, 1].map((ratio, idx) => (
          <circle
            key={idx}
            cx={cx}
            cy={cy}
            r={maxR * ratio}
            fill="none"
            stroke={ratio === 0.75 ? "rgba(229,169,60,0.34)" : "rgba(255,255,255,0.1)"}
            strokeDasharray={ratio === 0.75 ? "3 3" : undefined}
          />
        ))}

        {pts.map((p) => (
          <line key={p.code} x1={cx} y1={cy} x2={p.ox} y2={p.oy} stroke="rgba(255,255,255,0.08)" />
        ))}

        <polygon
          points={polyPoints}
          fill={fillCol}
          stroke={strokeCol}
          strokeWidth={standby ? "1.1" : "1.8"}
          strokeDasharray={standby ? "4 3" : undefined}
        />

        {pts.map((p) => {
          const active = p.code === selectedCode;
          const high = !standby && p.score >= 65;
          return (
            <g key={p.code} className="cursor-pointer" onClick={() => onSelectAxis(p.code)}>
              <circle
                cx={p.x}
                cy={p.y}
                r={active ? 5.2 : 3.4}
                fill={high ? "#ef455a" : strokeCol}
                stroke="#08090c"
                strokeWidth="1.4"
                opacity={standby ? 0.5 : 1}
              />
              <text
                x={p.lx}
                y={p.ly}
                textAnchor="middle"
                dominantBaseline="middle"
                fill={active ? "#e5a93c" : high ? "#fda4af" : "#949ba6"}
                fontSize="9.5"
                fontWeight={active || high ? "700" : "500"}
                className="font-mono"
              >
                {p.code} {p.label}
              </text>
            </g>
          );
        })}

        {/* Discovered Whole-Market Blip Contacts */}
        {blips.map((b) => {
          const bCol = b.direction === "short" ? "#ef455a" : "#14c878";
          return (
            <g
              key={b.symbol}
              className="cursor-pointer"
              onClick={() => onSelectBlip?.(b.symbol)}
            >
              {b.isActive && (
                <circle
                  cx={b.x}
                  cy={b.y}
                  r={11}
                  fill="none"
                  stroke="#e5a93c"
                  strokeWidth="1.2"
                  opacity="0.8"
                />
              )}
              <circle
                cx={b.x}
                cy={b.y}
                r={b.isActive ? 5 : 3.8}
                fill={b.isActive ? "#e5a93c" : bCol}
                stroke="#080b10"
                strokeWidth="1.2"
              />
              <text
                x={b.x}
                y={b.y - 8}
                textAnchor="middle"
                fill={b.isActive ? "#e5a93c" : "#eef0f3"}
                fontSize="8.5"
                fontWeight="700"
                className="font-mono"
              >
                {b.symbol.replace("/USDT", "")}
              </text>
            </g>
          );
        })}

        <circle cx={cx} cy={cy} r="25" fill="#0b0e14" stroke="rgba(255,255,255,0.16)" />
        <text x={cx} y={cy - 2} textAnchor="middle" fill={strokeCol} fontSize="13.5" fontWeight="700" className="font-mono">
          {standby ? (blips.length > 0 ? `${blips.length}标` : "SWEEP") : overallScore}
        </text>
        <text x={cx} y={cy + 10} textAnchor="middle" fill="#6b7280" fontSize="7.5" className="font-mono">
          {standby ? (blips.length > 0 ? "DISCOVERED" : "STANDBY") : "RISK INDEX"}
        </text>
      </svg>
    </div>
  );
}
