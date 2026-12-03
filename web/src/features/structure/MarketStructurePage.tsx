import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Waves, Layers } from "lucide-react";
import CometDial from "@/components/CometDial";
import RubberSegment from "@/components/RubberSegment";
import { DeskChart, type DeskCandle, type DeskMarker, type DeskPriceLine } from "@/components/desk/DeskChart";
import { PageHeader } from "@/components/shell/PageHeader";
import { EmptyState } from "@/components/shell/EmptyState";
import { VoltCard } from "@/components/shell/VoltCard";
import { MetricTileGrid } from "@/components/shell/MetricTile";
import { FadeIn } from "@/components/effects/FadeIn";
import { api } from "@/lib/api";
import { useManipulationCases, useMarketStructure } from "@/lib/hooks";
import { useMarketScope } from "@/lib/market";
import { cn } from "@/lib/utils";

const TIMEFRAMES = ["5m", "15m", "1h", "4h"];

const REGIME_LABELS: Record<string, string> = {
  trending: "趋势",
  ranging: "震荡",
  unknown: "识别中",
};
function regimeLabel(r?: string) {
  return REGIME_LABELS[(r ?? "").toLowerCase()] ?? "识别中";
}
function pdLabel(p?: string) {
  const k = (p ?? "").toLowerCase();
  if (k === "premium") return "溢价区";
  if (k === "discount") return "折价区";
  return "均衡区";
}

function zoneTone(direction: string, status: string): string {
  if (status !== "active") return "var(--text-3)";
  return direction === "bullish" ? "var(--bull)" : "var(--bear)";
}

const STAGE_MARKERS: Record<string, { label: string; color: string; position: DeskMarker["position"]; shape: DeskMarker["shape"] }> = {
  accumulate: { label: "吸筹", color: "#38bdf8", position: "belowBar", shape: "circle" },
  accumulating: { label: "吸筹", color: "#38bdf8", position: "belowBar", shape: "circle" },
  markup: { label: "拉盘", color: "#14c878", position: "belowBar", shape: "arrowUp" },
  distribute: { label: "派发", color: "#e5a93c", position: "aboveBar", shape: "circle" },
  markdown: { label: "出货", color: "#ef455a", position: "aboveBar", shape: "arrowDown" },
  collapse: { label: "砸盘", color: "#ef455a", position: "aboveBar", shape: "arrowDown" },
  suspected: { label: "疑似", color: "#a78bfa", position: "aboveBar", shape: "square" },
};

export default function MarketStructurePage() {
  const { market, meta } = useMarketScope();
  const symbols = meta.watchSymbols;
  const [symbol, setSymbol] = useState(meta.defaultSymbol);
  const [tf, setTf] = useState("5m");
  const { data } = useMarketStructure(symbol, tf);
  const { data: manipCases } = useManipulationCases(false);

  useEffect(() => {
    setSymbol(meta.defaultSymbol);
  }, [market, meta.defaultSymbol]);
  const score = Math.round(data?.structure_score ?? 0);

  const candlesQ = useQuery({
    queryKey: ["structure", "candles", symbol, tf],
    queryFn: () =>
      api.get<{ candles: DeskCandle[] }>(
        `/api/v2/trace/candles?symbol=${encodeURIComponent(symbol)}&timeframe=${encodeURIComponent(tf)}`
      ),
    refetchInterval: 30_000,
  });

  const priceLines = useMemo<DeskPriceLine[]>(() => {
    const out: DeskPriceLine[] = [];
    for (const z of (data?.zones ?? []).filter((z) => z.status === "active").slice(0, 6)) {
      const color = z.direction === "bullish" ? "#14c878" : "#ef455a";
      out.push({ price: z.price_top, title: `${z.zone_type} H`, color });
      out.push({ price: z.price_bottom, title: `${z.zone_type} L`, color });
    }
    for (const p of (data?.liquidity_pools ?? []).slice(0, 4)) {
      out.push({ price: p.price_level, title: `${p.side} Liq`, color: "#a78bfa" });
    }
    return out;
  }, [data]);

  const candles = candlesQ.data?.candles ?? [];

  const markers = useMemo<DeskMarker[]>(() => {
    if (candles.length === 0 || !manipCases?.length) return [];
    const minT = candles[0].time;
    const maxT = candles[candles.length - 1].time;
    const snapTime = (tsSec: number) => {
      let best = candles[0].time;
      let diff = Math.abs(best - tsSec);
      for (const bar of candles) {
        const d = Math.abs(bar.time - tsSec);
        if (d < diff) {
          diff = d;
          best = bar.time;
        }
      }
      return best;
    };
    const out: DeskMarker[] = [];
    for (const c of manipCases.filter((item) => item.symbol === symbol).slice(0, 8)) {
      const tsSec = Math.floor(Date.parse(c.updated_at || c.created_at) / 1000);
      if (!Number.isFinite(tsSec)) continue;
      if (tsSec < minT - 86400 || tsSec > maxT + 86400) continue;
      const style = STAGE_MARKERS[c.lifecycle_stage.toLowerCase()] ?? STAGE_MARKERS.suspected;
      out.push({
        time: snapTime(tsSec),
        position: style.position,
        color: style.color,
        shape: style.shape,
        text: `${c.manipulation_type}·${style.label}`,
      });
    }
    return out;
  }, [candles, manipCases, symbol]);

  return (
    <div className="mx-auto w-full max-w-[1520px] space-y-3.5 px-5 py-3.5">
      <FadeIn index={0}>
        <PageHeader
          eyebrow="MARKET STRUCTURE"
          title="市场结构"
          subtitle={`${data?.symbol ?? symbol} · ${regimeLabel(data?.market_regime)} · ${pdLabel(data?.premium_discount)}`}
          trailing={
            <div className="flex flex-wrap items-center gap-2.5">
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
              <RubberSegment
                items={TIMEFRAMES}
                value={tf}
                onChange={setTf}
                size="sm"
                trackColor="#121620"
                thumbColor="#e5a93c"
                textColor="#949ba6"
                activeTextColor="#08090c"
              />
            </div>
          }
        />
      </FadeIn>

      <FadeIn index={1}>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[220px_1fr]">
          <VoltCard voltBorder className="flex flex-col items-center justify-center p-4">
            <CometDial
              value={Math.min(100, Math.max(0, score))}
              min={0}
              max={100}
              unit="分"
              label="结构健康分"
              accent={score >= 60 ? "#14c878" : "#e5a93c"}
              ink="#eef0f3"
              size={122}
              disabled
            />
          </VoltCard>
          <MetricTileGrid
            columns={4}
            tiles={[
              { label: "结构评分", value: (data?.structure_score ?? 0).toFixed(1), color: "var(--accent-text)" },
              { label: "活跃区域", value: `${(data?.zones ?? []).filter((z) => z.status === "active").length}`, color: "var(--bull)" },
              { label: "流动性池", value: `${data?.liquidity_pools.length ?? 0}`, color: "var(--violet)" },
              { label: "结构事件", value: `${data?.events.length ?? 0}`, color: "var(--warn)" },
            ]}
          />
        </div>
      </FadeIn>

      <FadeIn index={1}>
        <VoltCard className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-border px-5 py-3 font-mono text-[11px] uppercase tracking-[0.08em] text-text-2">
            <span>结构标尺 K 线图 (FVG / OB / 流动性池 + 操纵阶段叠加)</span>
            <span className="text-text-3">
              {candles.length > 0
                ? `${candles.length} 根 K 线 · ${priceLines.length} 条结构线 · ${markers.length} 个操纵标注`
                : "等待行情"}
            </span>
          </div>
          <div className="h-[320px] w-full p-2">
            {candles.length > 0 ? (
              <DeskChart candles={candles} priceLines={priceLines} markers={markers} volume />
            ) : (
              <EmptyState compact icon={<Waves />} title="暂无 K 线行情" description="后端连接公开行情后会自动在此叠加显示结构支撑/压力与流动性池。" />
            )}
          </div>
        </VoltCard>
      </FadeIn>

      <div className="grid grid-cols-2 gap-3.5">
        {/* 结构区域 */}
        <FadeIn index={2}>
          <VoltCard spotlight className="overflow-hidden">
            <div className="border-b border-border px-5 py-3.5 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
              结构区域
            </div>
            {(data?.zones ?? []).length === 0 ? (
              <EmptyState compact icon={<Layers />} title="暂无区域数据" description="FVG / 订单块 / 流动性区域识别后会显示在这里。" />
            ) : (
              <div className="divide-y divide-border/50">
                {data!.zones.map((z) => (
                  <div key={z.zone_id} className="flex items-center gap-3 px-5 py-3">
                    <span
                      className="rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold"
                      style={{
                        color: zoneTone(z.direction, z.status),
                        background: `color-mix(in srgb, ${zoneTone(z.direction, z.status)} 12%, transparent)`,
                      }}
                    >
                      {z.zone_type}
                    </span>
                    <span className="tnum flex-1 font-mono text-[12px] text-text-2">
                      {z.price_bottom.toFixed(1)} — {z.price_top.toFixed(1)}
                    </span>
                    <span className="tnum font-mono text-[11px] text-text-3">
                      {(z.current_strength * 100).toFixed(0)}%
                    </span>
                    <span className={cn(
                      "rounded px-1.5 py-0.5 text-[10px] font-semibold",
                      z.status === "active" ? "bg-bull/12 text-bull" : "bg-surface text-text-3"
                    )}>
                      {z.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </VoltCard>
        </FadeIn>

        {/* 流动性池 */}
        <FadeIn index={3}>
          <VoltCard spotlight className="overflow-hidden">
            <div className="border-b border-border px-5 py-3.5 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
              流动性池
            </div>
            {(data?.liquidity_pools ?? []).length === 0 ? (
              <EmptyState compact icon={<Waves />} title="暂无流动性池" description="等高/等低/摆动点流动性识别后会显示在这里。" />
            ) : (
              <div className="divide-y divide-border/50">
                {data!.liquidity_pools.map((p) => (
                  <div key={p.pool_id} className="flex items-center gap-3 px-5 py-3">
                    <span className={cn(
                      "rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold",
                      p.side === "buy_side" ? "bg-bull/12 text-bull" : "bg-bear/12 text-bear"
                    )}>
                      {p.pool_type}
                    </span>
                    <span className="tnum flex-1 font-mono text-[12px] text-text-2">
                      {p.price_level.toFixed(1)}
                    </span>
                    <span className="font-mono text-[11px] text-text-3">触达 {p.touched_count}×</span>
                  </div>
                ))}
              </div>
            )}
          </VoltCard>
        </FadeIn>
      </div>

      {/* 结构事件流 */}
      <FadeIn index={4}>
        <VoltCard spotlight className="overflow-hidden">
          <div className="border-b border-border px-5 py-3.5 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
            结构事件
          </div>
          {(data?.events ?? []).length === 0 ? (
            <EmptyState compact icon={<Waves />} title="暂无结构事件" description="BOS / CHoCH / 扫流动性等结构事件会实时推送在这里。" />
          ) : (
            <div className="divide-y divide-border/50">
              {data!.events.map((e) => (
                <div key={e.event_id} className="flex items-center gap-3 px-5 py-2.5 font-mono text-[12px]">
                  <span className="rounded bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent-text">
                    {e.event_type}
                  </span>
                  <span className="text-text-2">{e.direction}</span>
                  <span className="tnum flex-1 text-text">{e.price.toFixed(1)}</span>
                  <span className="text-[11px] text-text-3">{e.timeframe}</span>
                </div>
              ))}
            </div>
          )}
        </VoltCard>
      </FadeIn>
    </div>
  );
}
