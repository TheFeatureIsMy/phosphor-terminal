import { lazy, Suspense, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  Flame,
  Layers,
  Play,
  Plus,
  Radar,
  ShieldAlert,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import BorderGlow from "@/components/BorderGlow";
import CountUp from "@/components/CountUp";
import FuseButton from "@/components/FuseButton";
import GlareHover from "@/components/GlareHover";
import LatticeLoader from "@/components/LatticeLoader";
import RubberSegment from "@/components/RubberSegment";
import SpecularButton from "@/components/SpecularButton";
import StatusMark from "@/components/StatusMark";
import WarmTooltip from "@/components/WarmTooltip";
import { DeskChart, type DeskCandle, type DeskMarker, type DeskPriceLine } from "@/components/desk/DeskChart";
import { PageHeader } from "@/components/shell/PageHeader";
import { VoltButton } from "@/components/shell/VoltButton";
import { VoltCard } from "@/components/shell/VoltCard";
import { api } from "@/lib/api";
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
import { useToast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { useUrlTab, WorkbenchTabBar } from "./WorkbenchTabs";

const ManipulationRadarPage = lazy(() =>
  import("@/features/manipulation").then((m) => ({ default: m.ManipulationRadarPage }))
);
const MarketStructurePage = lazy(() =>
  import("@/features/structure").then((m) => ({ default: m.MarketStructurePage }))
);
const StructureMatrixPage = lazy(() =>
  import("@/features/structure").then((m) => ({ default: m.StructureMatrixPage }))
);

const TABS = ["combat", "radar", "structure"] as const;
const WATCH_SYMBOLS = ["BTC/USDT", "ETH/USDT", "SOL/USDT", "PEPE/USDT", "DOGE/USDT"];
const TIMEFRAMES = ["5m", "15m", "1h", "4h"];

const STAGE_STYLE: Record<
  string,
  { label: string; color: string; position: DeskMarker["position"]; shape: DeskMarker["shape"] }
> = {
  accumulate: { label: "吸筹", color: "#38bdf8", position: "belowBar", shape: "circle" },
  accumulating: { label: "吸筹", color: "#38bdf8", position: "belowBar", shape: "circle" },
  markup: { label: "拉盘", color: "#14c878", position: "belowBar", shape: "arrowUp" },
  distribute: { label: "派发", color: "#e5a93c", position: "aboveBar", shape: "circle" },
  markdown: { label: "出货", color: "#ef455a", position: "aboveBar", shape: "arrowDown" },
  collapse: { label: "砸盘", color: "#ef455a", position: "aboveBar", shape: "arrowDown" },
  suspected: { label: "疑似", color: "#a78bfa", position: "aboveBar", shape: "square" },
};

function normalizeScore(v: number): number {
  const num = Number.isFinite(v) ? v : 0;
  return Math.min(Math.max(num > 1 ? num : num * 100, 0), 100);
}

function EmbeddedLoader() {
  return (
    <div className="flex justify-center py-20">
      <LatticeLoader pattern="orbit" color="#e5a93c" label="LOADING WORKSPACE" />
    </div>
  );
}

export default function CombatTerminalPage() {
  const navigate = useNavigate();
  const { notify } = useToast();
  const [tab, setTab] = useUrlTab("combat", TABS);
  const [leftFeed, setLeftFeed] = useState<"radar" | "hotspots">("radar");
  const [symbol, setSymbol] = useState("BTC/USDT");
  const [timeframe, setTimeframe] = useState("15m");
  const [showStructure, setShowStructure] = useState(true);
  const [showManipMarkers, setShowManipMarkers] = useState(true);
  const [guideDismissed, setGuideDismissed] = useState(false);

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
        `/api/v2/trace/candles?symbol=${encodeURIComponent(symbol)}&timeframe=${encodeURIComponent(timeframe)}`
      ),
    refetchInterval: 30_000,
  });

  const candles = candlesQ.data?.candles ?? [];

  const priceLines = useMemo<DeskPriceLine[]>(() => {
    const out: DeskPriceLine[] = [];
    if (showStructure) {
      for (const z of (structure?.zones ?? []).filter((z) => z.status === "active").slice(0, 5)) {
        const color = z.direction === "bullish" ? "#14c878" : "#ef455a";
        out.push({ price: z.price_top, title: `${z.zone_type} H`, color });
        out.push({ price: z.price_bottom, title: `${z.zone_type} L`, color });
      }
    }
    for (const p of (paperResp?.positions ?? []).filter((x) => x.symbol === symbol)) {
      out.push({ price: p.entry_price, title: `Paper ${p.side.toUpperCase()}`, color: "#e5a93c", dashed: false });
      if (p.stop_loss) out.push({ price: p.stop_loss, title: "Paper SL", color: "#ef455a" });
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
      out.push({
        time: snapTime(tsSec),
        position: st.position,
        color: st.color,
        shape: st.shape,
        text: `${c.manipulation_type}·${st.label}`,
      });
    }
    return out;
  }, [showManipMarkers, candles, manipCases, symbol]);

  const actionableSignals = useMemo(
    () => (signals ?? []).filter((s) => s.status === "pending" || s.status === "active").slice(0, 8),
    [signals]
  );
  const openPapers = paperResp?.positions ?? [];
  const blocking = (readiness.data?.checks ?? []).filter((c) => c.status === "failed" || c.status === "warning");
  const isReady = readiness.data?.state === "READY";

  const handleQuickPaper = async (sigId: string, status: string) => {
    try {
      if (status === "pending") {
        await transitionMut.mutateAsync({ id: sigId, target_status: "active", reason: "combat_terminal_confirm" });
      }
      await observeMut.mutateAsync(sigId);
      notify("已开启 Paper 模拟仓位", "实时跟踪入场价、建议止损与未实现盈亏", "bull");
    } catch (e) {
      notify("开启模拟观察失败", e instanceof Error ? e.message : "请重试", "bear");
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <WorkbenchTabBar
        eyebrow="COMBAT"
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "combat", label: "单屏联动作战台", badge: actionableSignals.length, icon: Layers },
          { id: "radar", label: "操纵雷达全屏工作台", badge: manipCases?.length ?? 0, icon: Radar },
          { id: "structure", label: "SMC 结构 & 多周期矩阵", icon: TrendingUp },
        ]}
      />

      {tab === "radar" && (
        <Suspense fallback={<EmbeddedLoader />}>
          <ManipulationRadarPage />
        </Suspense>
      )}

      {tab === "structure" && (
        <Suspense fallback={<EmbeddedLoader />}>
          <div className="space-y-2 pb-6">
            <MarketStructurePage />
            <StructureMatrixPage />
          </div>
        </Suspense>
      )}

      {tab === "combat" && (
        <div className="mx-auto flex w-full max-w-[1480px] flex-col gap-4 px-6 py-5">
          <PageHeader
            eyebrow="COMBAT TERMINAL · 0 跳转全链路盯盘"
            title="作战终端"
            subtitle="左看庄家异动与突发热点/X → 中图叠加 SMC 结构与阶段标注 → 右轨一键 Paper 模拟跟单或转量化工厂"
            trailing={
              <div className="flex flex-wrap items-center gap-2">
                <SpecularButton
                  size="sm"
                  tint="#e5a93c"
                  tintOpacity={0.28}
                  disabled={scanMut.isPending}
                  onClick={() =>
                    scanMut.mutate(
                      { symbol, timeframe: "1h" },
                      {
                        onSuccess: (res) =>
                          notify("5 层扫描完成", `${res.symbol} 综合风险 ${normalizeScore(res.manipulation_score).toFixed(0)}`, "bull"),
                        onError: (e) => notify("扫描失败", e instanceof Error ? e.message : "数据源不可用", "bear"),
                      }
                    )
                  }
                >
                  <Radar className="size-3.5" />
                  {scanMut.isPending ? "扫描中…" : `立即 5 层扫描 ${symbol}`}
                </SpecularButton>
                <VoltButton size="sm" variant="secondary" onClick={() => setTab("radar")}>
                  <Plus className="size-3.5" /> 雷达建案
                </VoltButton>
                <VoltButton size="sm" onClick={() => navigate("/factory")}>
                  去量化工厂 <ArrowRight className="size-3.5" />
                </VoltButton>
              </div>
            }
          />

          {/* 首次 / 未上线状态引导横幅 */}
          {!guideDismissed && !isReady && (
            <BorderGlow
              borderRadius={14}
              glowColor="40 85 58"
              colors={["#e5a93c", "#f5c96e", "#14c878"]}
              glowIntensity={0.45}
              edgeSensitivity={28}
              backgroundColor="#0f1218"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="flex flex-wrap items-center gap-3 text-[12px]">
                  <Sparkles className="size-4 text-[#e5a93c]" />
                  <span className="font-semibold text-white">量化起步导航</span>
                  <span className="font-mono text-[#949ba6]">
                    当前有 <CountUp to={blocking.length} from={0} /> 项准入待完成：
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                    <Link to="/settings?tab=connections" className="rounded-md border border-white/[0.08] bg-[#141821] px-2.5 py-0.5 text-[#e5a93c] hover:border-[#e5a93c]/40">
                      1.配连接/X/交易所
                    </Link>
                    <span className="text-[#6b7280]">→</span>
                    <Link to="/factory?tab=compose" className="rounded-md border border-white/[0.08] bg-[#141821] px-2.5 py-0.5 text-[#e5a93c] hover:border-[#e5a93c]/40">
                      2.画布自由搭策略
                    </Link>
                    <span className="text-[#6b7280]">→</span>
                    <Link to="/factory?tab=backtest" className="rounded-md border border-white/[0.08] bg-[#141821] px-2.5 py-0.5 text-[#e5a93c] hover:border-[#e5a93c]/40">
                      3.回测与 72h 模拟
                    </Link>
                    <span className="text-[#6b7280]">→</span>
                    <Link to="/factory?tab=readiness" className="rounded-md border border-white/[0.08] bg-[#141821] px-2.5 py-0.5 text-[#e5a93c] hover:border-[#e5a93c]/40">
                      4.实盘准入
                    </Link>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setGuideDismissed(true)}
                  className="font-mono text-[11px] text-[#949ba6] hover:text-white"
                >
                  收起
                </button>
              </div>
            </BorderGlow>
          )}

          {/* 三栏主战工作区 */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[296px_minmax(0,1fr)_328px]">
            {/* 左栏：币种切换 + 庄家异动 / 突发热点&X 双列表 */}
            <VoltCard spotlight className="flex flex-col overflow-hidden">
              <div className="space-y-2.5 border-b border-white/[0.06] p-3">
                <RubberSegment
                  items={WATCH_SYMBOLS.map((sym) => ({ value: sym, label: sym.replace("/USDT", "") }))}
                  value={symbol}
                  onChange={setSymbol}
                  size="sm"
                  trackColor="#141821"
                  thumbColor="#e5a93c"
                  textColor="#949ba6"
                  activeTextColor="#08090c"
                />
                <RubberSegment
                  items={[
                    { value: "radar", label: "庄家异动" },
                    { value: "hotspots", label: "突发热点 & X" },
                  ]}
                  value={leftFeed}
                  onChange={(v) => setLeftFeed(v as "radar" | "hotspots")}
                  size="sm"
                  trackColor="#141821"
                  thumbColor="#e5a93c"
                  textColor="#949ba6"
                  activeTextColor="#08090c"
                />
              </div>

              <div className="max-h-[540px] divide-y divide-white/[0.05] overflow-y-auto">
                {leftFeed === "radar" ? (
                  (scores ?? []).length === 0 ? (
                    <div className="flex flex-col items-center gap-2 p-6 text-center text-[12px] text-text-3">
                      <ShieldAlert className="size-6 text-[#e5a93c]" />
                      <span>暂无扫描得分，点击顶部「立即 5 层扫描 {symbol}」探测 5 层指标。</span>
                    </div>
                  ) : (
                    scores!.slice(0, 10).map((s) => {
                      const val = normalizeScore(s.manipulation_score);
                      const active = symbol === s.symbol;
                      return (
                        <button
                          key={s.symbol}
                          type="button"
                          onClick={() => setSymbol(s.symbol)}
                          className={cn(
                            "flex w-full items-center justify-between px-3.5 py-2.5 text-left transition-colors hover:bg-white/[0.03]",
                            active && "bg-[#e5a93c]/10"
                          )}
                        >
                          <div>
                            <div className="font-mono text-[12.5px] font-semibold text-text">{s.symbol}</div>
                            <div className="font-mono text-[10px] text-text-3">
                              {s.risk_level} · {s.timeframe}
                            </div>
                          </div>
                          <span
                            className="tnum font-mono text-[13px] font-bold"
                            style={{ color: val >= 60 ? "var(--bear)" : val >= 35 ? "var(--warn)" : "var(--bull)" }}
                          >
                            {val.toFixed(0)}
                          </span>
                        </button>
                      );
                    })
                  )
                ) : (hotspots?.items ?? []).length === 0 ? (
                  <div className="flex flex-col items-center gap-2 p-6 text-center text-[12px] text-text-3">
                    <Flame className="size-6 text-[#e5a93c]" />
                    <span>暂无突发热点或 X 推送。请在连接设置配置 CryptoPanic / X / RSSHub。</span>
                    <Link to="/settings?tab=connections" className="font-mono text-[11px] text-[#e5a93c] hover:underline">
                      去配置热点源 →
                    </Link>
                  </div>
                ) : (
                  hotspots!.items.slice(0, 12).map((h) => {
                    const firstTicker = h.tickers?.[0];
                    return (
                      <div key={h.id} className="space-y-1.5 px-3.5 py-2.5 hover:bg-white/[0.025]">
                        <div className="flex items-center justify-between font-mono text-[10px]">
                          <span className="rounded bg-[#141821] px-1.5 py-0.5 text-[#e5a93c]">{h.source}</span>
                          <span className={h.sentiment_score >= 0.15 ? "text-bull" : h.sentiment_score <= -0.15 ? "text-bear" : "text-text-3"}>
                            热度 {h.heat_score.toFixed(0)} · {h.sentiment_label}
                          </span>
                        </div>
                        <p className="line-clamp-2 text-[12px] leading-snug text-text">{h.title}</p>
                        <div className="flex items-center justify-between pt-0.5 font-mono text-[10px]">
                          <div className="flex flex-wrap gap-1">
                            {(h.tickers ?? []).slice(0, 3).map((tk) => (
                              <button
                                key={tk}
                                type="button"
                                onClick={() => setSymbol(`${tk}/USDT`)}
                                className="rounded bg-[#e5a93c]/12 px-1.5 py-0.5 text-[#e5a93c] hover:bg-[#e5a93c]/25"
                              >
                                ${tk}
                              </button>
                            ))}
                          </div>
                          {firstTicker && (
                            <button
                              type="button"
                              onClick={() => navigate(`/factory?tab=compose&keyword=${encodeURIComponent(firstTicker)}`)}
                              className="text-[#949ba6] hover:text-[#e5a93c]"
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
            <VoltCard voltBorder className="flex flex-col overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-mono text-[14px] font-bold text-text">{symbol}</span>
                  <RubberSegment
                    items={TIMEFRAMES}
                    value={timeframe}
                    onChange={setTimeframe}
                    size="sm"
                    trackColor="#141821"
                    thumbColor="#e5a93c"
                    textColor="#949ba6"
                    activeTextColor="#08090c"
                  />
                </div>
                <div className="flex items-center gap-2 font-mono text-[11px]">
                  <WarmTooltip content="在 K 线叠加激活的 FVG / Order Block 区间价格线">
                    <button
                      type="button"
                      onClick={() => setShowStructure((v) => !v)}
                      className={cn(
                        "rounded-md border px-2.5 py-1 transition",
                        showStructure ? "border-[#14c878]/50 bg-[#14c878]/10 text-[#14c878]" : "border-white/[0.08] text-text-3"
                      )}
                    >
                      FVG/OB 结构线
                    </button>
                  </WarmTooltip>
                  <WarmTooltip content="标注历史与实时识别的庄家生命周期阶段">
                    <button
                      type="button"
                      onClick={() => setShowManipMarkers((v) => !v)}
                      className={cn(
                        "rounded-md border px-2.5 py-1 transition",
                        showManipMarkers ? "border-[#e5a93c]/50 bg-[#e5a93c]/12 text-[#e5a93c]" : "border-white/[0.08] text-text-3"
                      )}
                    >
                      庄家阶段标注 ({markers.length})
                    </button>
                  </WarmTooltip>
                </div>
              </div>
              <div className="h-[410px] p-2">
                {candles.length > 0 ? (
                  <DeskChart candles={candles} priceLines={priceLines} markers={markers} volume />
                ) : candlesQ.isLoading ? (
                  <div className="flex h-full flex-col items-center justify-center gap-2 font-mono text-[12px] text-text-3">
                    <LatticeLoader pattern="dots" color="#e5a93c" label={`SYNCING ${symbol}`} />
                  </div>
                ) : (
                  <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center font-mono text-[12px] text-text-3">
                    <Radar className="size-6 text-[#e5a93c]/75" />
                    <span className="text-text-2">暂无 {symbol} 实时 K 线数据</span>
                    <span className="text-[11px]">可在「连接设置」配置公开行情/交易所源，或点击右上「立即 5 层扫描」触发快照。</span>
                  </div>
                )}
              </div>
              <div className="grid grid-cols-1 divide-y divide-white/[0.06] border-t border-white/[0.06] bg-[#0a0c11]/70 px-4 py-2.5 font-mono text-[11px] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                <div className="flex items-center gap-2 py-1 sm:py-0">
                  <StatusMark status={(structure?.zones ?? []).length > 0 ? "running" : "done"} size={12} color="#14c878" />
                  <span className="text-text-3">结构状态:</span>
                  <span className="text-text">
                    {structure?.market_regime ?? "识别中"} · {(structure?.zones ?? []).filter((z) => z.status === "active").length} 活跃区
                  </span>
                </div>
                <div className="flex items-center gap-2 py-1 sm:py-0 sm:pl-3">
                  <span className="text-text-3">活跃实盘持仓:</span>
                  <span className="text-text"><CountUp to={book?.positions.length ?? 0} from={0} /> 笔</span>
                </div>
                <div className="flex items-center gap-2 py-1 sm:py-0 sm:pl-3">
                  <span className="text-text-3">进行中 Paper:</span>
                  <span className="text-[#e5a93c]"><CountUp to={openPapers.length} from={0} /> 笔</span>
                </div>
              </div>
            </VoltCard>

            {/* 右栏：常驻信号与 Paper 行动轨 */}
            <VoltCard spotlight className="flex flex-col overflow-hidden">
              <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
                <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-text-2">
                  <TrendingUp className="size-3.5 text-[#e5a93c]" />
                  信号与模拟行动轨
                </div>
                <Link to="/research?tab=signals" className="font-mono text-[10.5px] text-[#e5a93c] hover:underline">
                  战绩榜 →
                </Link>
              </div>

              <div className="max-h-[540px] space-y-2.5 overflow-y-auto p-3">
                {openPapers.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[#e5a93c]">
                      <span>运行中 Paper 模拟跟踪 ({openPapers.length})</span>
                      <StatusMark status="running" size={12} color="#e5a93c" />
                    </div>
                    {openPapers.map((p) => (
                      <GlareHover
                        key={p.id}
                        width="100%"
                        height="auto"
                        borderRadius="10px"
                        background="rgba(229,169,60,0.06)"
                        borderColor="rgba(229,169,60,0.28)"
                        glareColor="#e5a93c"
                        glareOpacity={0.14}
                      >
                        <div className="w-full p-2.5 font-mono text-[11px]">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-text">
                              {p.symbol} · {p.side.toUpperCase()}
                            </span>
                            <span className={p.pnl_pct >= 0 ? "text-bull" : "text-bear"}>
                              {p.pnl_pct >= 0 ? "+" : ""}
                              {p.pnl_pct.toFixed(2)}%
                            </span>
                          </div>
                          <div className="mt-1 text-[10px] text-text-3">
                            入场 {p.entry_price} · SL {p.stop_loss ?? "—"} · TP {p.take_profit ?? "—"}
                          </div>
                          <div className="mt-2 flex justify-end">
                            <FuseButton
                              size="sm"
                              label="按市价平仓结算"
                              undoLabel="撤回"
                              doneLabel="已结算"
                              color="#e5a93c"
                              fuseColor="#e5a93c"
                              undoWindow={1800}
                              commitOn="fuseEnd"
                              disabled={closePaperMut.isPending}
                              onCommit={() =>
                                closePaperMut.mutate(
                                  { signalId: p.signal_id },
                                  {
                                    onSuccess: () => notify("Paper 仓位已平仓结算", `${p.symbol} 结果已计入信号源胜率榜`, "bull"),
                                    onError: (e) => notify("平仓失败", e instanceof Error ? e.message : "请重试", "bear"),
                                  }
                                )
                              }
                            />
                          </div>
                        </div>
                      </GlareHover>
                    ))}
                  </div>
                )}

                <div className="font-mono text-[10px] uppercase tracking-wider text-text-3">
                  待决策信号队列 ({actionableSignals.length})
                </div>
                {actionableSignals.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-white/[0.1] p-4 text-[12px] text-text-3">
                    暂无待决策信号。切换到「操纵雷达全屏工作台」或 AI 投研室即可一键推送信号到这里。
                  </div>
                ) : (
                  actionableSignals.map((sig) => (
                    <div key={sig.id} className="space-y-2 rounded-lg border border-white/[0.08] bg-[#0a0c11]/80 p-3">
                      <div className="flex items-center justify-between font-mono text-[11px]">
                        <span className="font-semibold text-text">
                          {sig.symbol} · {sig.direction.toUpperCase()}
                        </span>
                        <span className="rounded bg-[#141821] px-1.5 py-0.5 text-[10px] text-[#e5a93c]">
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
                        <VoltButton size="sm" variant="ghost" onClick={() => navigate("/factory?tab=compose")}>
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
