export interface RadarAxisPoint {
  code: string;
  label: string;
  score: number;
  layer: string;
}

export function CustomSurveillanceRadar({
  axes,
  overallScore,
  selectedCode,
  onSelectAxis,
}: {
  axes: RadarAxisPoint[];
  overallScore: number;
  selectedCode: string;
  onSelectAxis: (code: string) => void;
}) {
  const cx = 140;
  const cy = 140;
  const maxR = 92;
  const isDanger = overallScore >= 70;
  const strokeCol = isDanger ? "#f59e0b" : "#14c878";
  const fillCol = isDanger ? "rgba(245,158,11,0.18)" : "rgba(20,200,120,0.16)";

  const pts = axes.map((a, idx) => {
    const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / axes.length;
    const r = (Math.min(100, Math.max(8, a.score)) / 100) * maxR;
    return {
      ...a,
      angle,
      x: cx + Math.cos(angle) * r,
      y: cy + Math.sin(angle) * r,
      lx: cx + Math.cos(angle) * (maxR + 22),
      ly: cy + Math.sin(angle) * (maxR + 18),
      ox: cx + Math.cos(angle) * maxR,
      oy: cy + Math.sin(angle) * maxR,
    };
  });

  const polyPoints = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");

  return (
    <div className="relative flex items-center justify-center">
      <svg viewBox="0 0 280 280" className="h-[268px] w-[268px] select-none">
        <defs>
          <radialGradient id="radarSweepGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={strokeCol} stopOpacity="0.12" />
            <stop offset="100%" stopColor={strokeCol} stopOpacity="0.0" />
          </radialGradient>
        </defs>

        <circle cx={cx} cy={cy} r={maxR} fill="url(#radarSweepGlow)" />
        <g
          className="origin-center animate-[spin_7s_linear_infinite] motion-reduce:animate-none"
          style={{ transformOrigin: `${cx}px ${cy}px` }}
        >
          <path
            d={`M${cx},${cy} L${cx},${cy - maxR} A${maxR},${maxR} 0 0,1 ${cx + maxR * 0.72},${cy - maxR * 0.69} Z`}
            fill={strokeCol}
            opacity="0.12"
          />
          <line x1={cx} y1={cy} x2={cx} y2={cy - maxR} stroke={strokeCol} strokeWidth="1.2" opacity="0.65" />
        </g>

        {[0.25, 0.5, 0.75, 1].map((ratio, idx) => (
          <circle
            key={idx}
            cx={cx}
            cy={cy}
            r={maxR * ratio}
            fill="none"
            stroke={ratio === 0.75 ? "rgba(245,158,11,0.32)" : "rgba(255,255,255,0.09)"}
            strokeDasharray={ratio === 0.75 ? "3 3" : undefined}
          />
        ))}

        {pts.map((p) => (
          <line key={p.code} x1={cx} y1={cy} x2={p.ox} y2={p.oy} stroke="rgba(255,255,255,0.08)" />
        ))}

        <polygon points={polyPoints} fill={fillCol} stroke={strokeCol} strokeWidth="1.8" />

        {pts.map((p) => {
          const active = p.code === selectedCode;
          const high = p.score >= 65;
          return (
            <g key={p.code} className="cursor-pointer" onClick={() => onSelectAxis(p.code)}>
              <circle
                cx={p.x}
                cy={p.y}
                r={active ? 5.5 : 3.8}
                fill={high ? "#ef455a" : strokeCol}
                stroke="#08090c"
                strokeWidth="1.5"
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

        <circle cx={cx} cy={cy} r="22" fill="#0d1016" stroke="rgba(255,255,255,0.14)" />
        <text x={cx} y={cy - 2} textAnchor="middle" fill={strokeCol} fontSize="14" fontWeight="700" className="font-mono">
          {overallScore}
        </text>
        <text x={cx} y={cy + 10} textAnchor="middle" fill="#6b7280" fontSize="8" className="font-mono">
          INDEX
        </text>
      </svg>
    </div>
  );
}
