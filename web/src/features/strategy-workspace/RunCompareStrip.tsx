import { useMemo } from "react";
import { ArrowRightLeft, GitCompareArrows } from "lucide-react";
import { cn } from "@/lib/utils";
import { computeDslDiffs } from "./InteractiveLogicTree";

function DeltaChip({
  label,
  delta,
  suffix = "",
  higherIsBetter = true,
}: {
  label: string;
  delta: number | null;
  suffix?: string;
  higherIsBetter?: boolean;
}) {
  if (delta == null || !Number.isFinite(delta)) return null;
  const favorable = higherIsBetter ? delta >= 0 : delta <= 0;
  const neutral = Math.abs(delta) < 0.005;
  return (
    <div className="flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1 text-[11.5px]">
      <span className="text-text-3">{label}</span>
      <span
        className={cn(
          "tnum font-mono font-bold",
          neutral ? "text-text-2" : favorable ? "text-bull" : "text-bear",
        )}
      >
        {delta > 0 ? "+" : ""}
        {delta.toFixed(2)}
        {suffix}
      </span>
    </div>
  );
}

/**
 * 并排 A/B 回测对比条 + 最新两版本 DSL 参数 Diff。
 * 与主图上的虚线叠加曲线联动：切换对比基线记录时，主图与差值指标同步刷新。
 */
export function RunCompareStrip({
  backtests,
  selectedRunId,
  compareRunId,
  onSelectCompareRun,
  versions,
}: {
  backtests: Record<string, unknown>[];
  selectedRunId: number | null;
  compareRunId: number | null;
  onSelectCompareRun: (id: number | null) => void;
  versions: Record<string, unknown>[];
}) {
  const candidates = useMemo(
    () => backtests.filter((b) => Number(b.id) !== selectedRunId),
    [backtests, selectedRunId],
  );
  const currentRun = backtests.find((b) => Number(b.id) === selectedRunId);
  const baseRun = backtests.find((b) => Number(b.id) === compareRunId);

  const versionDiffs = useMemo(() => {
    if (versions.length < 2) return [];
    const sorted = [...versions].sort((a, b) => Number(b.version_no ?? 0) - Number(a.version_no ?? 0));
    const latestDsl = sorted[0]?.rule_dsl as Record<string, unknown> | undefined;
    const prevDsl = sorted[1]?.rule_dsl as Record<string, unknown> | undefined;
    return computeDslDiffs(prevDsl, latestDsl);
  }, [versions]);

  const sortedVersions = useMemo(
    () => [...versions].sort((a, b) => Number(b.version_no ?? 0) - Number(a.version_no ?? 0)),
    [versions],
  );

  if (candidates.length === 0 && versionDiffs.length === 0) return null;

  const numOrNull = (v: unknown) => (v != null && Number.isFinite(Number(v)) ? Number(v) : null);
  const retDelta =
    numOrNull(currentRun?.total_return) != null && numOrNull(baseRun?.total_return) != null
      ? Number(currentRun!.total_return) - Number(baseRun!.total_return)
      : null;
  const sharpeDelta =
    numOrNull(currentRun?.sharpe_ratio) != null && numOrNull(baseRun?.sharpe_ratio) != null
      ? Number(currentRun!.sharpe_ratio) - Number(baseRun!.sharpe_ratio)
      : null;
  const mddDelta =
    numOrNull(currentRun?.max_drawdown) != null && numOrNull(baseRun?.max_drawdown) != null
      ? Math.abs(Number(currentRun!.max_drawdown)) - Math.abs(Number(baseRun!.max_drawdown))
      : null;

  return (
    <div className="mt-3.5 space-y-2 rounded-xl border border-border bg-surface/50 px-4 py-3">
      {candidates.length > 0 && selectedRunId != null && (
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 text-[12px]">
            <ArrowRightLeft className="size-3.5 text-accent-text" />
            <span className="font-semibold text-text">A/B 收益对比</span>
            <span className="rounded bg-card px-1.5 py-0.5 font-mono text-[11px] font-bold text-text shadow-card">
              当前 #{selectedRunId}
            </span>
            <span className="text-text-3">vs</span>
            <select
              aria-label="选择对比基准回测"
              value={compareRunId ?? ""}
              onChange={(e) => onSelectCompareRun(e.target.value ? Number(e.target.value) : null)}
              className="cursor-pointer rounded-lg border border-border bg-card px-2 py-0.5 font-mono text-[11.5px] font-semibold text-accent-text focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              {candidates.map((c) => {
                const r = c.total_return != null ? `${Number(c.total_return) >= 0 ? "+" : ""}${Number(c.total_return).toFixed(1)}%` : "—";
                return (
                  <option key={String(c.id)} value={String(c.id)}>
                    基线 #{String(c.id)} ({r})
                  </option>
                );
              })}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <DeltaChip label="收益 Δ" delta={retDelta} suffix="%" higherIsBetter />
            <DeltaChip label="夏普 Δ" delta={sharpeDelta} higherIsBetter />
            <DeltaChip label="回撤 Δ" delta={mddDelta} suffix="%" higherIsBetter={false} />
          </div>
        </div>
      )}

      {versionDiffs.length > 0 && sortedVersions.length >= 2 && (
        <div
          className={cn(
            "flex flex-wrap items-center gap-1.5 text-[11.5px]",
            candidates.length > 0 && "border-t border-border/70 pt-2",
          )}
        >
          <span className="inline-flex items-center gap-1 font-semibold text-text-2">
            <GitCompareArrows className="size-3.5 text-accent-text" />
            v{String(sortedVersions[0].version_no)} 较 v{String(sortedVersions[1].version_no)} 改动：
          </span>
          {versionDiffs.slice(0, 5).map((d) => (
            <span key={d.key} className="tnum rounded-full bg-card px-2 py-0.5 font-mono text-[11px] text-text shadow-card">
              {d.label} <span className="text-text-3">{d.before}</span> →{" "}
              <span className="font-semibold text-accent-text">{d.after}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
