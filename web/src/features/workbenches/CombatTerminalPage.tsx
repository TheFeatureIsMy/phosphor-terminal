import { lazy, Suspense, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  CheckCircle2,
  Flame,
  Play,
  Radar,
  ShieldAlert,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { api } from "@/lib/api";
import { DeskChart, type DeskCandle, type DeskMarker, type DeskPriceLine } from "@/components/desk/DeskChart";
import { PageHeader } from "@/components/shell/PageHeader";
import { VoltButton } from "@/components/shell/VoltButton";
import { VoltCard } from "@/components/shell/VoltCard";
import {
  useClosePaperSignal,
  useHotspotsFeed,
  useLiveReadiness,
  useManipulationCases,
  useManipulationScores,
  useMarketStructure,
  useObservePaper,
  useOrdersPositions,
  usePaperSignalPositions,
  useScanManipulation,
  useSignals,
  useSignalTransition,
} from "@/lib/hooks";
import { cn } from "@/lib/utils";
import { WorkbenchTabBar, useUrlTab } from "./WorkbenchTabs";

const ManipulationRadarPage = lazy(() =>
  import("@/features/manipulation").then((m) => ({ default: m.ManipulationRadarPage })),
);
const MarketStructurePage = lazy(() =>
  import("@/features/structure").then((m) => ({ default: m.MarketStructurePage })),
);
const StructureMatrixPage = lazy(() =>
  import("@/features/structure").then((m) => ({ default: m.StructureMatrixPage })),
);

const TABS = ["combat", "radar", "structure"] as const;
const WATCH_SYMBOLS = ["BTC/USDT", "ETH/USDT", "SOL/USDT", "PEPE/USDT", "DOGE/USDT"];

const STAGE_STYLE: Record<string, { label: string; color: string; position: DeskMarker["position"]; shape: DeskMarker["shape"] }> = {
  accumulate: { label: "吸筹", color: "#38bdf8", position: "belowBar", shape: "circle" },
  markup: { label: "拉盘", color: "#3df584", position: "belowBar", shape: "arrowUp" },
  distribute: { label: "派发", color: "#fbbf24", position: "aboveBar", shape: "circle" },
  markdown: { label: "出货", color: "#ff4d6d", position: "aboveBar", shape: "arrowDown" },
  suspected: { label: "疑似", color: "#a78bfa", position: "aboveBar", shape: "square" },
};

function normalizeScore(v: number): number {
  return Math.min(Math.max(v > 1 ? v : v * 100, 0), 100);
}

export default function CombatTerminalPage() {
  const navigate = useNavigate();
  const [tab, setTab] = useUrlTab("combat", TABS);
  const [leftFeed, setLeftFeed] = useState<"radar" | "hotspots">("radar");
  const [symbol, setSymbol] = useState("BTC/USDT");
  const [timeframe, setTimeframe] = useState("15m");
  const [showStructure, setShowStructure] = useState(true);
  const [showManipMarkers, setShowManipMarkers] = useState(true);
  const [guideDismissed, setGuideDismissed] = useState(false);
  const [actionMsg, setActionMsg] = useState("");

  const readiness = useLiveReadiness();
  const { data: scores } = useManipulationScores();
  const { data: manipCases } = useManipulationCases(false);
  const { data: hotspots } = useHotspotsFeed(undefined, undefined);
  const { data: structure } = useMarketStructure(symbol, timeframe);
  const { data: signals } = useSignals();
  const { data: paperResp } = usePaperSignalPositions("open", false);
  const { data: book } = useOrdersPositions();

  const scanMut = useScanManipulation();
  const observeMut = useObservePaper();
  const transitionMut = useSignalTransition();
  const closePaperMut = useClosePaperSignal();

  const candlesQ = useQuery({
    queryKey: ["combat", "candles", symbol, timeframe],
    queryFn: () =>
      api.get<{ candles: DeskCandle[] }>(
        `/api/v2/trace/candles?symbol=${encodeURIComponent(symbol)}&timeframe=${encodeURIComponent(timeframe)}`,
      ),
    refetchInterval: 30_000,
  });

  const candles = candlesQ.data?.candles ?? [];

  const priceLines = useMemo<DeskPriceLine[]>(() => {
    const out: DeskPriceLine[] = [];
    if (showStructure) {
      for (const z of (structure?.zones ?? []).filter((z) => z.status === "active").slice(0, 5)) {
        const color = z.direction === "bullish" ? "#3df584" : "#ff4d6d";
        out.push({ price: z.price_top, title: `${z.zone_type} H`, color });
        out.push({ price: z.price_bottom, title: `${z.zone_type} L`, color });
      }
    }
    for (const p of (paperResp?.positions ?? []).filter((x) => x.symbol === symbol)) {
      out.push({ price: p.entry_price, title: `Paper ${p.side.toUpperCase()}`, color: "#38bdf8" });
      if (p.stop_loss) out.push({ price: p.stop_loss, title: "Paper SL", color: "#ff4d6d" });
    }
    return out;
  }, [showStructure, structure, paperResp, symbol]);

  const markers = useMemo<DeskMarker[]>(() => {
    if (!showManipMarkers || candles.length === 0 || !manipCases?.length) return [];
    const minT = candles[0].time;
    const maxT = candles[candles.length - 1].time;
    const snapTime = (tsSec: number) => {
      let best = candles[0].time;
      let diff = Math.abs(best - tsSec);
      for (const b of candles) {
        const d = Math.abs(b.time - tsSec);
        if (d < diff) {
          diff = d;
          best = b.time;
        }
      }
      return best;
    };
    const out: DeskMarker[] = [];
    for (const c of manipCases.filter((item) => item.symbol === symbol).slice(0, 8)) {
      const tsSec = Math.floor(Date.parse(c.updated_at || c.created_at) / 1000);
      if (!Number.isFinite(tsSec) || tsSec < minT - 86400 || tsSec > maxT + 86400) continue;
      const st = STAGE_STYLE[c.lifecycle_stage.toLowerCase()] ?? STAGE_STYLE.suspected;
      out.push({ time: snapTime(tsSec), position: st.position, color: st.color, shape: st.shape, text: `${c.manipulation_type}·${st.label}` });
    }
    return out;
  }, [showManipMarkers, candles, manipCases, symbol]);

  const actionableSignals = useMemo(
    () => (signals ?? []).filter((s) => s.status === "pending" || s.status === "active").slice(0, 8),
    [signals],
  );
  const openPapers = paperResp?.positions ?? [];
  const blocking = (readiness.data?.checks ?? []).filter((c) => c.status === "failed" || c.status === "warning");
  const isReady = readiness.data?.state === "READY";

  const handleQuickPaper = async (sigId: string, status: string) => {
    setActionMsg("");
    try {
      if (status === "pending") {
        await transitionMut.mutateAsync({ id: sigId, target_status: "active", reason: "combat_terminal_confirm" });
      }
      await observeMut.mutateAsync(sigId);
      setActionMsg("已开启 Paper 模拟仓位，实时跟踪止损与盈亏");
    } catch (e) {
      setActionMsg(e instanceof Error ? e.message : "开启模拟观察失败");
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <WorkbenchTabBar
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "combat", label: "单屏联动作战台", badge: actionableSignals.length },
          { id: "radar", label: "操纵雷达全屏工作台", badge: manipCases?.length ?? 0 },
          { id: "structure", label: "SMC 结构 & 多周期矩阵" },
        ]}
      />

      {tab === "radar" && (
        <Suspense fallback={<div className="p-8 font-mono text-[12px] text-text-3">LOADING…</div>}>
          <ManipulationRadarPage />
        </Suspense>
      )}

      {tab === "structure" && (
        <Suspense fallback={<div className="p-8 font-mono text-[12px] text-text-3">LOADING…</div>}>
          <MarketStructurePage />
          <StructureMatrixPage />
        </Suspense>
      )}

      {tab === "combat" && (
        <div className="mx-auto flex w-full max-w-[1480px] flex-col gap-4 px-6 py-5">
          <PageHeader
            eyebrow="COMBAT TERMINAL · 0 跳转全链路盯盘"
            title="作战终端"
            subtitle="左边看庄家异动与突发热点/X → 中间一图叠加结构与阶段 → 右侧直接 Paper 模拟跟单或转量化工厂"
            trailing={
              <div className="flex items-center gap-2">
                <VoltButton
                  size="sm"
                  variant="secondary"
                  onClick={() => scanMut.mutate({ symbol, timeframe: "1h" })}
                  disabled={scanMut.isPending}
                >
                  <Radar className="size-3.5" />
                  {scanMut.isPending ? "扫描中…" : `立即 5 层扫描 ${symbol}`}
                </VoltButton>
                <VoltButton size="sm" onClick={() => navigate("/factory")}>
                  去量化工厂搭策略
                  <ArrowRight className="size-3.5" />
                </VoltButton>
              </div>
            }
          />

          {/* 首次 / 未上线状态引导横幅 */}
          {!guideDismissed && !isReady && (
            <VoltCard className="flex flex-wrap items-center justify-between gap-3 border-accent/30 bg-accent-soft/20 px-4 py-3">
              <div className="flex flex-wrap items-center gap-3 text-[12px]">
                <Sparkles className="size-4 text-accent-text" />
                <span className="font-semibold text-text">量化起步导航</span>
                <span className="text-text-2">
                  当前有 {blocking.length} 项准入待完成：
                </span>
                <div className="flex flex-wrap gap-1.5 font-mono text-[11px]">
                  <Link to="/settings?tab=connections" className="rounded bg-surface px-2 py-0.5 text-accent-text hover:underline">
                    1.配连接/X/交易所
                  </Link>
                  <span className="text-text-3">→</span>
                  <Link to="/factory?tab=compose" className="rounded bg-surface px-2 py-0.5 text-accent-text hover:underline">
                    2.画布自由搭策略
                  </Link>
                  <span className="text-text-3">→</span>
                  <Link to="/factory?tab=backtest" className="rounded bg-surface px-2 py-0.5 text-accent-text hover:underline">
                    3.回测与 72h 模拟
                  </Link>
                  <span className="text-text-3">→</span>
                  <Link to="/factory?tab=readiness" className="rounded bg-surface px-2 py-0.5 text-accent-text hover:underline">
                    4.实盘准入
                  </Link>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGuideDismissed(true)}
                className="font-mono text-[11px] text-text-3 hover:text-text"
              >
                收起
              </button>
            </VoltCard>
          )}

          {actionMsg && (
            <div className="flex items-center gap-2 rounded-lg border border-accent/30 bg-accent-soft px-3.5 py-2 font-mono text-[11.5px] text-accent-text">
              <CheckCircle2 className="size-3.5" />
              <span>{actionMsg}</span>
            </div>
          )}

          {/* 三栏主战工作区 */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[290px_minmax(0,1fr)_320px]">
            {/* 左栏：币种切换 + 庄家异动 / 突发热点&X 双列表 */}
            <VoltCard className="flex flex-col overflow-hidden">
              <div className="border-b border-border p-3">
                <div className="mb-2 flex flex-wrap gap-1">
                  {WATCH_SYMBOLS.map((sym) => (
                    <button
                      key={sym}
                      type="button"
                      onClick={() => setSymbol(sym)}
                      className={cn(
                        "rounded px-2 py-1 font-mono text-[11px] transition-colors",
                        symbol === sym ? "bg-accent-soft text-accent-text font-semibold" : "bg-surface text-text-3 hover:text-text",
                      )}
                    >
                      {sym.replace("/USDT", "")}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-1 rounded-lg bg-surface p-1">
                  <button
                    type="button"
                    onClick={() => setLeftFeed("radar")}
                    className={cn(
                      "flex items-center justify-center gap-1 rounded-md py-1.5 text-[11.5px] font-medium",
                      leftFeed === "radar" ? "bg-bg text-text shadow-sm" : "text-text-3 hover:text-text",
                    )}
                  >
                    <ShieldAlert className="size-3" />
                    庄家异动
                  </button>
                  <button
                    type="button"
                    onClick={() => setLeftFeed("hotspots")}
                    className={cn(
                      "flex items-center justify-center gap-1 rounded-md py-1.5 text-[11.5px] font-medium",
                      leftFeed === "hotspots" ? "bg-bg text-accent-text shadow-sm" : "text-text-3 hover:text-text",
                    )}
                  >
                    <Flame className="size-3" />
                    突发热点 & X
                  </button>
                </div>
              </div>

              <div className="max-h-[540px] divide-y divide-border/50 overflow-y-auto">
                {leftFeed === "radar" ? (
                  (scores ?? []).length === 0 ? (
                    <div className="p-4 text-[12px] text-text-3">暂无扫描得分，点右上角扫描 {symbol} 立即探测 5 层指标。</div>
                  ) : (
                    scores!.slice(0, 10).map((s) => {
                      const val = normalizeScore(s.manipulation_score);
                      return (
                        <button
                          key={s.symbol}
                          type="button"
                          onClick={() => setSymbol(s.symbol)}
                          className={cn(
                            "flex w-full items-center justify-between px-3.5 py-2.5 text-left transition-colors hover:bg-surface-hover",
                            symbol === s.symbol && "bg-accent-soft/20",
                          )}
                        >
                          <div>
                            <div className="font-mono text-[12.5px] font-semibold text-text">{s.symbol}</div>
                            <div className="font-mono text-[10px] text-text-3">
                              {s.risk_level} · {s.timeframe}
                            </div>
                          </div>
                          <span
                            className="font-mono text-[13px] font-bold"
                            style={{ color: val >= 60 ? "var(--bear)" : val >= 35 ? "var(--warn)" : "var(--bull)" }}
                          >
                            {val.toFixed(0)}
                          </span>
                        </button>
                      );
                    })
                  )
                ) : (hotspots?.items ?? []).length === 0 ? (
                  <div className="p-4 text-[12px] text-text-3">暂无突发热点或 X 推送。请在连接中心配置 CryptoPanic / X。</div>
                ) : (
                  hotspots!.items.slice(0, 12).map((h) => {
                    const firstTicker = h.tickers?.[0];
                    return (
                      <div key={h.id} className="space-y-1.5 px-3.5 py-2.5 hover:bg-surface-hover/50">
                        <div className="flex items-center justify-between font-mono text-[10px]">
                          <span className="rounded bg-surface px-1.5 py-0.5 text-accent-text">{h.source}</span>
                          <span className={h.sentiment_score >= 0.15 ? "text-bull" : h.sentiment_score <= -0.15 ? "text-bear" : "text-text-3"}>
                            热度 {h.heat_score.toFixed(0)} · {h.sentiment_label}
                          </span>
                        </div>
                        <p className="line-clamp-2 text-[12px] leading-snug text-text">{h.title}</p>
                        <div className="flex items-center justify-between pt-0.5 font-mono text-[10px]">
                          <div className="flex gap-1">
                            {(h.tickers ?? []).slice(0, 3).map((tk) => (
                              <button
                                key={tk}
                                type="button"
                                onClick={() => setSymbol(`${tk}/USDT`)}
                                className="rounded bg-accent-soft px-1.5 py-0.5 text-accent-text hover:underline"
                              >
                                ${tk}
                              </button>
                            ))}
                          </div>
                          {firstTicker && (
                            <button
                              type="button"
                              onClick={() => navigate(`/factory?tab=compose&keyword=${encodeURIComponent(firstTicker)}`)}
                              className="text-text-3 hover:text-accent-text"
                            >
                              用此搭策略 →
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </VoltCard>

            {/* 中区：一图统合 K线 + 结构 + 庄家阶段 + 模拟持仓线 */}
            <VoltCard className="flex flex-col overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <span className="font-mono text-[14px] font-bold text-text">{symbol}</span>
                  {(["5m", "15m", "1h", "4h"] as const).map((tf) => (
                    <button
                      key={tf}
                      type="button"
                      onClick={() => setTimeframe(tf)}
                      className={cn(
                        "rounded px-2 py-0.5 font-mono text-[11px]",
                        timeframe === tf ? "bg-accent-soft text-accent-text" : "text-text-3 hover:text-text",
                      )}
                    >
                      {tf}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2 font-mono text-[11px]">
                  <button
                    type="button"
                    onClick={() => setShowStructure((v) => !v)}
                    className={cn(
                      "rounded border px-2 py-1",
                      showStructure ? "border-bull/50 bg-bull/10 text-bull" : "border-border text-text-3",
                    )}
                  >
                    FVG/OB 结构线
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowManipMarkers((v) => !v)}
                    className={cn(
                      "rounded border px-2 py-1",
                      showManipMarkers ? "border-accent/50 bg-accent-soft text-accent-text" : "border-border text-text-3",
                    )}
                  >
                    庄家阶段标注 ({markers.length})
                  </button>
                </div>
              </div>
              <div className="h-[400px] p-2">
                {candles.length > 0 ? (
                  <DeskChart candles={candles} priceLines={priceLines} markers={markers} volume />
                ) : (
                  <div className="flex h-full items-center justify-center font-mono text-[12px] text-text-3">
                    等待 {symbol} 行情 K 线…
                  </div>
                )}
              </div>
              <div className="grid grid-cols-3 divide-x divide-border border-t border-border bg-bg/40 px-4 py-2.5 font-mono text-[11px]">
                <div>
                  <span className="text-text-3">结构状态: </span>
                  <span className="text-text">{structure?.market_regime ?? "识别中"} · {(structure?.zones ?? []).filter((z) => z.status === "active").length} 活跃区</span>
                </div>
                <div className="pl-3">
                  <span className="text-text-3">活跃实盘持仓: </span>
                  <span className="text-text">{book?.positions.length ?? 0} 笔</span>
                </div>
                <div className="pl-3">
                  <span className="text-text-3">进行中 Paper: </span>
                  <span className="text-accent-text">{openPapers.length} 笔</span>
                </div>
              </div>
            </VoltCard>

            {/* 右栏：常驻信号与 Paper 行动轨 */}
            <VoltCard className="flex flex-col overflow-hidden">
              <div className="flex items-center justify-between border-b border-border px-4 py-3">
                <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-text-2">
                  <TrendingUp className="size-3.5 text-accent-text" />
                  信号与模拟行动轨
                </div>
                <Link to="/research?tab=signals" className="font-mono text-[10.5px] text-accent-text hover:underline">
                  战绩榜 →
                </Link>
              </div>

              <div className="max-h-[540px] space-y-2.5 overflow-y-auto p-3">
                {openPapers.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-accent-text">
                      运行中 Paper 模拟跟踪 ({openPapers.length})
                    </div>
                    {openPapers.map((p) => (
                      <div key={p.id} className="rounded-lg border border-accent/30 bg-accent-soft/15 p-2.5 font-mono text-[11px]">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-text">{p.symbol} · {p.side.toUpperCase()}</span>
                          <span className={p.pnl_pct >= 0 ? "text-bull" : "text-bear"}>
                            {p.pnl_pct >= 0 ? "+" : ""}{p.pnl_pct.toFixed(2)}%
                          </span>
                        </div>
                        <div className="mt-1 text-[10px] text-text-3">
                          入场 {p.entry_price} · SL {p.stop_loss ?? "—"} · TP {p.take_profit ?? "—"}
                        </div>
                        <div className="mt-2 flex justify-end">
                          <VoltButton
                            size="sm"
                            variant="secondary"
                            disabled={closePaperMut.isPending}
                            onClick={() => closePaperMut.mutate({ signalId: p.signal_id })}
                          >
                            按市价平仓结算
                          </VoltButton>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="font-mono text-[10px] uppercase tracking-wider text-text-3">
                  待决策信号队列 ({actionableSignals.length})
                </div>
                {actionableSignals.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border p-4 text-[12px] text-text-3">
                    暂无待决策信号。切换到「操纵雷达全屏工作台」或 AI 投研即可一键推送信号到这里。
                  </div>
                ) : (
                  actionableSignals.map((sig) => (
                    <div key={sig.id} className="space-y-2 rounded-lg border border-border bg-bg/50 p-3">
                      <div className="flex items-center justify-between font-mono text-[11px]">
                        <span className="font-semibold text-text">{sig.symbol} · {sig.direction.toUpperCase()}</span>
                        <span className="rounded bg-surface px-1.5 py-0.5 text-[10px] text-accent-text">
                          {sig.source_type}
                        </span>
                      </div>
                      <div className="font-mono text-[10px] text-text-3">
                        置信度 {(Number(sig.confidence ?? 0) * 100).toFixed(0)}% · 风险 {sig.risk_level} · {sig.status}
                      </div>
                      <div className="flex gap-1.5">
                        <VoltButton
                          size="sm"
                          disabled={observeMut.isPending || transitionMut.isPending}
                          onClick={() => handleQuickPaper(sig.id, sig.status)}
                        >
                          <Play className="size-3" />
                          Paper 跟踪 1 笔
                        </VoltButton>
                        <VoltButton
                          size="sm"
                          variant="ghost"
                          onClick={() => navigate("/factory?tab=compose")}
                        >
                          建策略
                        </VoltButton>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </VoltCard>
          </div>
        </div>
      )}
    </div>
  );
}
