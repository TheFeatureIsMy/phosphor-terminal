import { useMemo } from "react";
import { History } from "lucide-react";
import { EmptyState } from "@/components/shell/EmptyState";
import type { EquityPt } from "./studioMetrics";

export function StudioMonthlyHeatmap({ curve }: { curve: EquityPt[] }) {
  const monthly = useMemo(() => {
    const byMonth = new Map<string, { start: number; end: number }>();
    let prevEnd: number | null = null;
    for (const p of curve) {
      const ym = p.date.slice(0, 7);
      if (!byMonth.has(ym)) byMonth.set(ym, { start: prevEnd ?? p.value, end: p.value });
      byMonth.get(ym)!.end = p.value;
      prevEnd = p.value;
    }
    return [...byMonth.entries()].map(([ym, { start, end }]) => ({
      ym,
      ret: start > 0 ? ((end - start) / start) * 100 : 0,
    }));
  }, [curve]);

  if (monthly.length === 0) {
    return (
      <EmptyState
        compact
        icon={<History />}
        title="暂无月度热力数据"
        description="完成一次覆盖多月区间的回测后，将自动生成月度收益矩阵。"
      />
    );
  }

  const years = [...new Set(monthly.map((m) => m.ym.slice(0, 4)))];
  const months = ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"];
  const map = new Map(monthly.map((m) => [m.ym, m.ret]));

  const cellBg = (ret: number | undefined) => {
    if (ret == null || Math.abs(ret) < 1e-6) return "var(--surface)";
    if (ret > 5) return "color-mix(in srgb, var(--bull) 28%, var(--card))";
    if (ret > 0) return "color-mix(in srgb, var(--bull) 14%, var(--card))";
    if (ret < -5) return "color-mix(in srgb, var(--bear) 28%, var(--card))";
    return "color-mix(in srgb, var(--bear) 14%, var(--card))";
  };

  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="mb-3 flex items-center justify-between text-[12px]">
        <span className="font-semibold text-text">月度收益热力矩阵（%）</span>
        <span className="text-[11px] text-text-3">悬停单元格查看精确月度涨跌</span>
      </div>
      <div className="overflow-x-auto">
        <div className="min-w-[540px]">
          <div className="mb-2.5 grid grid-cols-[44px_repeat(12,minmax(0,1fr))] gap-1 text-center font-mono text-[11px] text-text-3">
            <div />
            {months.map((m) => (
              <div key={m}>{Number(m)}月</div>
            ))}
          </div>
          <div className="space-y-1.5">
            {years.map((yr) => (
              <div key={yr} className="grid grid-cols-[44px_repeat(12,minmax(0,1fr))] items-center gap-1">
                <div className="font-mono text-[11.5px] font-semibold text-text-2">{yr}</div>
                {months.map((m) => {
                  const r = map.get(`${yr}-${m}`);
                  const rounded = r != null ? (Object.is(Math.round(r), -0) ? 0 : Math.round(r)) : null;
                  return (
                    <div
                      key={m}
                      title={r != null ? `${yr}-${m}: ${r >= 0 ? "+" : ""}${r.toFixed(2)}%` : `${yr}-${m}`}
                      className="tnum flex h-8 items-center justify-center rounded-md font-mono text-[11px] font-semibold"
                      style={{
                        background: cellBg(r),
                        color:
                          r == null
                            ? "var(--text-3)"
                            : r > 0
                            ? "var(--bull)"
                            : r < 0
                            ? "var(--bear)"
                            : "var(--text)",
                      }}
                    >
                      {rounded != null ? `${rounded > 0 ? "+" : ""}${rounded}%` : "—"}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
