import { useEffect, useState } from "react";
import { Table2 } from "lucide-react";
import RubberSegment from "@/components/RubberSegment";
import WarmTooltip from "@/components/WarmTooltip";
import { PageHeader } from "@/components/shell/PageHeader";
import { EmptyState } from "@/components/shell/EmptyState";
import { VoltCard } from "@/components/shell/VoltCard";
import { FadeIn } from "@/components/effects/FadeIn";
import { useShadowWindows, useStructureMatrix } from "@/lib/hooks";
import { useMarketScope } from "@/lib/market";
import type { MatrixCell } from "@/lib/types";
import { cn } from "@/lib/utils";

function cellTone(status: string): { bg: string; text: string } {
  const k = status.toLowerCase();
  if (k === "active") return { bg: "bg-bull/12", text: "text-bull" };
  if (k === "warning") return { bg: "bg-warn/12", text: "text-warn" };
  if (k === "violated") return { bg: "bg-bear/12", text: "text-bear" };
  return { bg: "bg-surface", text: "text-text-3" };
}

function Cell({ cell }: { cell?: MatrixCell }) {
  if (!cell) {
    return <td className="border-l border-border/40 px-3 py-2.5 text-center font-mono text-[11px] text-text-3">—</td>;
  }
  const tone = cellTone(cell.status);
  return (
    <td className="border-l border-border/40 px-3 py-2.5 text-center">
      <WarmTooltip content={`状态: ${cell.status} · 强度 ${(cell.current_strength * 100).toFixed(0)}%${cell.temporary_violation ? " (临时突破)" : ""}`}>
        <span className={cn("inline-block rounded-md px-2 py-1 font-mono text-[11px] font-semibold", tone.bg, tone.text)}>
          {(cell.current_strength * 100).toFixed(0)}%
        </span>
      </WarmTooltip>
      {cell.temporary_violation && <span className="ml-1 text-bear">⚠</span>}
    </td>
  );
}

export default function StructureMatrixPage() {
  const { market, meta } = useMarketScope();
  const symbols = meta.watchSymbols;
  const [symbol, setSymbol] = useState(meta.defaultSymbol);
  const { data } = useStructureMatrix(symbol);
  const { data: shadowWindows } = useShadowWindows(symbol);

  useEffect(() => {
    setSymbol(meta.defaultSymbol);
  }, [market, meta.defaultSymbol]);
  const rows = data?.rows ?? [];
  const zoneTypes = [...new Set(rows.flatMap((r) => Object.keys(r.cells)))];

  return (
    <div className="mx-auto w-full max-w-[1520px] space-y-3.5 px-5 py-3.5">
      <FadeIn index={0}>
        <PageHeader
          eyebrow="STRUCTURE MATRIX · 阴影观察窗"
          title="结构矩阵"
          subtitle={`${data?.symbol ?? symbol} · 多周期结构强度矩阵 · 基准 ${data?.base_timeframe ?? "5m"}`}
          trailing={
            <RubberSegment
              items={symbols}
              value={symbol}
              onChange={setSymbol}
              size="sm"
              trackColor="#121620"
              thumbColor="#e5a93c"
              textColor="#949ba6"
              activeTextColor="#08090c"
            />
          }
        />
      </FadeIn>

      <FadeIn index={1}>
        <VoltCard spotlight className="overflow-x-auto">
          {rows.length === 0 ? (
            <EmptyState compact icon={<Table2 />} title="暂无矩阵数据" description="多周期结构强度识别后,矩阵会显示在这里。" />
          ) : (
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b border-border text-left font-mono text-[10px] uppercase tracking-[0.08em] text-text-3">
                  <th className="px-5 py-3 font-medium">周期</th>
                  {zoneTypes.map((z) => (
                    <th key={z} className="border-l border-border/40 px-3 py-3 text-center font-medium">
                      {z}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.timeframe} className="border-b border-border/50 transition-colors last:border-0 hover:bg-surface-hover">
                    <td className="px-5 py-2.5 font-mono font-semibold text-text">{row.timeframe}</td>
                    {zoneTypes.map((z) => (
                      <Cell key={z} cell={row.cells[z]} />
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </VoltCard>
      </FadeIn>

      {/* 12-Bar 阴影观察窗 */}
      <FadeIn index={2}>
        <VoltCard className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
              12-Bar 跨周期阴影观察窗 ({(shadowWindows ?? []).length})
            </span>
            <span className="font-mono text-[11px] text-text-3">HTF Structure Confirmation</span>
          </div>
          {(shadowWindows ?? []).length === 0 ? (
            <div className="text-xs text-text-3">当前标的暂无活跃跨周期阴影观察窗。</div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {shadowWindows!.map((w, idx) => {
                const elapsed = Number(w.bars_elapsed ?? 0);
                const req = Number(w.bars_required ?? 12);
                return (
                  <div key={idx} className="rounded-xl border border-white/[0.08] bg-[#121620] p-3">
                    <div className="mb-2 flex items-center justify-between font-mono text-xs">
                      <span className="font-bold text-white">{String(w.timeframe ?? "4H")} · {String(w.state ?? w.status ?? "WATCH")}</span>
                      <span className="text-[#e5a93c]">{elapsed} / {req} Bars</span>
                    </div>
                    <div className="grid grid-cols-12 gap-1">
                      {Array.from({ length: 12 }).map((_, i) => (
                        <div key={i} className={cn("h-2 rounded-sm", i < elapsed ? "bg-[#14c878]" : "bg-[#1d222e]")} />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </VoltCard>
      </FadeIn>

      {/* 图例 */}
      <FadeIn index={3}>
        <div className="flex items-center gap-5 font-mono text-[11px] text-text-3">
          <span className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-bull/40" /> active</span>
          <span className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-warn/40" /> warning</span>
          <span className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-bear/40" /> violated</span>
          <span className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-surface" /> inactive</span>
        </div>
      </FadeIn>
    </div>
  );
}
