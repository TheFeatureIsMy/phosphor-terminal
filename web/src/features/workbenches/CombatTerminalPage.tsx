import { lazy, Suspense, useEffect, useMemo, useState, type CSSProperties } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import {
  Activity,
  ArrowRight,
  Brain,
  Flame,
  Layers,
  Play,
  Radar,
  Search,
  ShieldAlert,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import AnimatedList from "@/components/AnimatedList";
import BorderGlow from "@/components/BorderGlow";
import CountUp from "@/components/CountUp";
import FuseButton from "@/components/FuseButton";
import GlareHover from "@/components/GlareHover";
import LatticeLoader from "@/components/LatticeLoader";
import RubberSegment from "@/components/RubberSegment";
import SpecularButton from "@/components/SpecularButton";
import SplitFlapText from "@/components/SplitFlapText";
import SpotlightCard from "@/components/SpotlightCard";
import StatusMark from "@/components/StatusMark";
import Topography from "@/components/Topography";
import WarmTooltip from "@/components/WarmTooltip";
import { DeskChart, type DeskCandle, type DeskMarker, type DeskPriceLine } from "@/components/desk/DeskChart";
import { VoltButton } from "@/components/shell/VoltButton";
import { VoltCard } from "@/components/shell/VoltCard";
import { WorkbenchEmbedProvider } from "@/components/shell/WorkbenchSection";
import { api } from "@/lib/api";
import {
  useClosePaperSignal,
  useDashboard,
  useDashboardKPIs,
  useHotspotsFeed,
  useLiveReadiness,
  useManipulationCases,
  useManipulationScores,
  useMarketStructure,
  useObservePaper,
  useOrdersPositions,
  usePaperSignalPositions,
  usePromoteScannerHit,
  useRunMarketScan,
  useScannerHits,
  useScannerPresets,
  useSignals,
  useSignalSourceStats,
  useSignalTransition,
} from "@/lib/hooks";
import type { MarketScanResponse } from "@/lib/types";
import { useToast } from "@/lib/toast";
import { currencyPrefixForSymbol, symbolMatchesMarket, useMarketScope } from "@/lib/market";
import { cn } from "@/lib/utils";
import { useZenMode } from "@/lib/zen";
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
  const { zenMode } = useZenMode();
  const { market, meta } = useMarketScope();
  const [tab, setTab] = useUrlTab("combat", TABS);
  const [leftFeed, setLeftFeed] = useState<"market" | "radar" | "hotspots">("market");
  const [scanPreset, setScanPreset] = useState<string>("volume_surge");
  const [lastScan, setLastScan] = useState<MarketScanResponse | null>(null);
  const [hotspotSource, setHotspotSource] = useState<"all" | "x_" | "news">("all");
  const [rightTab, setRightTab] = useState<"signals" | "book">("signals");
  const [symbol, setSymbol] = useState(meta.defaultSymbol);
  const [customPair, setCustomPair] = useState("");

  useEffect(() => {
    setSymbol(meta.defaultSymbol);
    setLastScan(null);
  }, [market, meta.defaultSymbol]);
  const [timeframe, setTimeframe] = useState("15m");
  const [showStructure, setShowStructure] = useState(true);
  const [showManipMarkers, setShowManipMarkers] = useState(true);
  const [guideDismissed, setGuideDismissed] = useState(
    () => window.localStorage.getItem("alphaloop_guide_dismissed") === "1"
  );

  const readiness = useLiveReadiness();
  const { data: dash } = useDashboard();
  const { data: kpis } = useDashboardKPIs();
  const { data: sourceStats } = useSignalSourceStats();
  const { data: scores } = useManipulationScores();
  const { data: manipCases } = useManipulationCases(false);
  const { data: hotspots } = useHotspotsFeed(
    undefined,
    hotspotSource === "all" ? undefined : hotspotSource
  );
  const { data: structure } = useMarketStructure(symbol, timeframe);
  const { data: signals } = useSignals();
  const { data: paperResp } = usePaperSignalPositions("open", false);
  const { data: book } = useOrdersPositions();

  const marketScanMut = useRunMarketScan();
  const promoteHitMut = usePromoteScannerHit();
  const { data: scannerPresetsResp } = useScannerPresets();
  const { data: scannerHitsResp } = useScannerHits(scanPreset, 20, market);
  const observeMut = useObservePaper();
  const transitionMut = useSignalTransition();
  const closePaperMut = useClosePaperSignal();

  const activeMarketHits = useMemo(() => {
    const raw =
      lastScan && lastScan.preset_id === scanPreset && lastScan.market_id === market
        ? lastScan.hits.length > 0
          ? lastScan.hits
          : lastScan.candidates
        : scannerHitsResp?.items ?? [];
    if (market === "all") return raw;
    return raw.filter((h) => h.market_id === market || symbolMatchesMarket(h.symbol, market));
  }, [lastScan, scanPreset, scannerHitsResp, market]);

  const scopedScores = useMemo(
    () => (scores ?? []).filter((s) => market === "all" || symbolMatchesMarket(s.symbol, market)),
    [scores, market]
  );

  const scopedManipCases = useMemo(
    () => (manipCases ?? []).filter((c) => market === "all" || symbolMatchesMarket(c.symbol, market)),
    [manipCases, market]
  );

  const triggerFullMarketScan = (allowOffline = false) => {
    marketScanMut.mutate(
      {
        preset_id: scanPreset,
        market_id: market,
        quote_asset: meta.quoteAsset === "*" ? undefined : meta.quoteAsset,
        top_k: 12,
        cooldown_minutes: 0,
        force_refresh: !allowOffline,
        allow_offline_benchmark: allowOffline,
      },
      {
        onSuccess: (res) => {
          setLastScan(res);
          const cnt = res.hits.length || res.candidates.length;
          if (res.source_mode === "unavailable") {
            notify("未连接到交易所实时源", "可点击「离线基准试算」体验全市场扫描流程，或前往设置配数据源", "amber");
          } else {
            notify(
              "全市场扫描完成",
              `扫描 ${res.funnel.total_scanned} 标的 → 入围 ${res.funnel.l0_passed} → 命中 ${cnt} 机会`,
              "bull",
            );
          }
        },
        onError: (e) => notify("全市场扫描失败", e instanceof Error ? e.message : "请检查网络或后端状态", "bear"),
      },
    );
  };

  const candlesQ = useQuery({
    queryKey: ["combat", "candles", symbol, timeframe],
    queryFn: () =>
      api.get<{ candles: DeskCandle[] }>(
        `/api/v2/trace/candles?symbol=${encodeURIComponent(symbol)}&timeframe=${encodeURIComponent(timeframe)}`
      ),
    retry: false,
    refetchInterval: 30_000,
  });

  const candles = candlesQ.data?.candles ?? [];
  const lastBar = candles.length > 0 ? candles[candles.length - 1] : null;
  const firstBar = candles.length > 0 ? candles[0] : null;
  const rangePct =
    lastBar && firstBar && firstBar.open > 0
      ? ((lastBar.close - firstBar.open) / firstBar.open) * 100
      : null;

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
    () =>
      (signals ?? [])
        .filter((s) => (s.status === "pending" || s.status === "active") && (market === "all" || symbolMatchesMarket(s.symbol, market)))
        .slice(0, 10),
    [signals, market]
  );
  const openPapers = useMemo(
    () => (paperResp?.positions ?? []).filter((p) => market === "all" || symbolMatchesMarket(p.symbol, market)),
    [paperResp, market]
  );
  const blocking = (readiness.data?.checks ?? []).filter((c) => c.status === "failed" || c.status === "warning");
  const isReady = readiness.data?.state === "READY";

  const equity = dash?.account?.equity ?? 0;
  const totalPnl = kpis?.total_pnl ?? 0;
  const sharpe = kpis?.sharpe_ratio ?? 0;
  const maxDd = kpis?.max_drawdown ?? 0;
  const activeSymbolScore = scopedScores.find((s) => s.symbol === symbol);
  const manipValue = activeSymbolScore ? normalizeScore(activeSymbolScore.manipulation_score) : 0;
  const manipLabel = activeSymbolScore ? activeSymbolScore.risk_level.toUpperCase() : "STANDBY";
  const activeZonesCount = (structure?.zones ?? []).filter((z) => z.status === "active").length;

  const avgPaperWin = useMemo(() => {
    const list = sourceStats?.sources ?? [];
    if (list.length === 0) return 0;
    const totalClosed = list.reduce((acc, s) => acc + s.closed, 0);
    if (totalClosed === 0) return 0;
    const totalWins = list.reduce((acc, s) => acc + s.wins, 0);
    return (totalWins / totalClosed) * 100;
  }, [sourceStats]);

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

  const applyCustomPair = () => {
    const clean = customPair.trim().toUpperCase();
    if (!clean) return;
    if (clean.includes("/") || clean.includes(".") || (market !== "crypto" && market !== "all")) {
      setSymbol(clean);
    } else {
      setSymbol(`${clean}/USDT`);
    }
    setCustomPair("");
  };

  const filteredHotspots = useMemo(() => {
    const list = hotspots?.items ?? [];
    if (hotspotSource === "all") return list;
    if (hotspotSource === "x_") return list.filter((h) => h.source.toLowerCase().startsWith("x"));
    return list.filter((h) => !h.source.toLowerCase().startsWith("x"));
  }, [hotspots, hotspotSource]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <WorkbenchTabBar
        eyebrow="COMBAT"
        title="作战终端"
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "combat", label: "单屏联动作战台", badge: actionableSignals.length, icon: Layers },
          { id: "radar", label: "操纵雷达全屏工作台", badge: manipCases?.length ?? 0, icon: Radar },
          { id: "structure", label: "SMC 结构 & 多周期矩阵", icon: TrendingUp },
        ]}
        trailing={
          <div className="flex flex-wrap items-center gap-2">
            <SpecularButton
              size="sm"
              tint="#e5a93c"
              tintOpacity={0.28}
              disabled={marketScanMut.isPending}
              onClick={() => triggerFullMarketScan(true)}
            >
              <Radar className="size-3.5" />
              {marketScanMut.isPending ? "扫描中…" : `扫全市场找机会 (${meta.shortLabel})`}
            </SpecularButton>
            <VoltButton size="sm" onClick={() => navigate("/factory")}>
              进入策略工坊 <ArrowRight className="size-3.5" />
            </VoltButton>
          </div>
        }
      />

      {tab === "radar" && (
        <WorkbenchEmbedProvider>
          <Suspense fallback={<EmbeddedLoader />}>
            <ManipulationRadarPage />
          </Suspense>
        </WorkbenchEmbedProvider>
      )}

      {tab === "structure" && (
        <WorkbenchEmbedProvider>
          <Suspense fallback={<EmbeddedLoader />}>
            <div className="space-y-2 pb-6">
              <MarketStructurePage />
              <StructureMatrixPage />
            </div>
          </Suspense>
        </WorkbenchEmbedProvider>
      )}

      {tab === "combat" && (
        <div className="flex min-h-0 w-full flex-1 flex-col gap-2.5 px-4 py-2.5 lg:px-6 xl:px-7 2xl:px-8">
          {/* 顶部紧凑 4 维遥测带（Zen 专注模式流畅收起） */}
          <AnimatePresence initial={false}>
            {!zenMode && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.22 }}
                className="shrink-0 overflow-hidden"
              >
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  {/* KPI 1: Equity & Sparkline */}
                  <BorderGlow glowColor="40 76 57" backgroundColor="#0f1218" borderRadius={12}>
                    <div className="flex items-center justify-between gap-2 p-3 2xl:p-3.5">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.08em] text-[#949ba6]">
                          <span className="truncate">账户净值 &amp; 收益率</span>
                          <span className={cn("font-semibold", totalPnl >= 0 ? "text-[#14c878]" : "text-[#ef455a]")}>
                            {totalPnl >= 0 ? "+" : ""}
                            {totalPnl.toFixed(2)}
                          </span>
                        </div>
                        <div className="tnum mt-0.5 font-display text-xl font-bold text-white 2xl:mt-1 2xl:text-2xl">
                          <CountUp to={equity} from={0} prefix="$" decimals={2} />
                        </div>
                        <div className="mt-0.5 font-mono text-[10.5px] text-[#949ba6] 2xl:mt-1">
                          Sharpe {sharpe.toFixed(2)} · MaxDD {maxDd.toFixed(1)}%
                        </div>
                      </div>
                      <svg viewBox="0 0 88 34" className="hidden h-8 w-20 shrink-0 overflow-visible sm:block 2xl:h-9 2xl:w-22">
                        <defs>
                          <linearGradient id="combatEqGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop
                              offset="0%"
                              stopColor={totalPnl < 0 ? "#ef455a" : equity === 0 && totalPnl === 0 ? "#6b7280" : "#14c878"}
                              stopOpacity={equity === 0 && totalPnl === 0 ? "0.14" : "0.32"}
                            />
                            <stop
                              offset="100%"
                              stopColor={totalPnl < 0 ? "#ef455a" : equity === 0 && totalPnl === 0 ? "#6b7280" : "#14c878"}
                              stopOpacity="0"
                            />
                          </linearGradient>
                        </defs>
                        {equity === 0 && totalPnl === 0 ? (
                          <>
                            <path d="M2,20 L86,20 L86,34 L2,34 Z" fill="url(#combatEqGrad)" />
                            <path d="M2,20 L86,20" fill="none" stroke="#6b7280" strokeDasharray="3 3" strokeWidth="1.4" />
                            <circle cx="86" cy="20" r="2.5" fill="#949ba6" />
                          </>
                        ) : totalPnl >= 0 ? (
                          <>
                            <path d="M2,28 L18,24 L34,18 L52,20 L68,10 L86,4 L86,34 L2,34 Z" fill="url(#combatEqGrad)" />
                            <path d="M2,28 L18,24 L34,18 L52,20 L68,10 L86,4" fill="none" stroke="#14c878" strokeWidth="1.8" />
                            <circle cx="86" cy="4" r="2.8" fill="#14c878" />
                          </>
                        ) : (
                          <>
                            <path d="M2,8 L18,12 L34,16 L52,14 L68,24 L86,28 L86,34 L2,34 Z" fill="url(#combatEqGrad)" />
                            <path d="M2,8 L18,12 L34,16 L52,14 L68,24 L86,28" fill="none" stroke="#ef455a" strokeWidth="1.8" />
                            <circle cx="86" cy="28" r="2.8" fill="#ef455a" />
                          </>
                        )}
                      </svg>
                    </div>
                  </BorderGlow>

                  {/* KPI 2: Paper Signal Attribution */}
                  <SpotlightCard
                    className="obsidian-hairline rounded-xl border border-white/[0.08] bg-[#0f1218] p-3 2xl:p-3.5"
                    spotlightColor="rgba(229, 169, 60, 0.14)"
                  >
                    <div className="flex items-center justify-between font-mono text-[10.5px] uppercase tracking-[0.08em] text-[#949ba6]">
                      <span>Paper 信号实战追踪</span>
                      <Link to="/research?tab=signals" className="text-[#e5a93c] hover:underline">
                        战绩榜 →
                      </Link>
                    </div>
                    <div className="tnum mt-0.5 flex items-baseline gap-2.5 font-display text-xl font-bold text-[#e5a93c] 2xl:mt-1 2xl:text-2xl">
                      <span>
                        <CountUp to={openPapers.length} from={0} /> 笔在跑
                      </span>
                      <span className="font-mono text-xs font-semibold text-[#14c878]">
                        胜率 {avgPaperWin.toFixed(1)}%
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#181d28]">
                      <div
                        className="h-full rounded-full bg-[#e5a93c] transition-[width] duration-500"
                        style={{ width: `${Math.min(100, Math.max(8, avgPaperWin))}%` }}
                      />
                    </div>
                  </SpotlightCard>

                  {/* KPI 3: Manipulation Temperature + SplitFlapText */}
                  <GlareHover
                    width="100%"
                    height="auto"
                    borderRadius="12px"
                    background="#0f1218"
                    borderColor="rgba(255,255,255,0.08)"
                    glareColor={manipValue >= 60 ? "#ef455a" : "#e5a93c"}
                    glareOpacity={0.14}
                  >
                    <div className="obsidian-hairline flex w-full items-center justify-between gap-2 p-3 2xl:p-3.5">
                      <div className="min-w-0">
                        <div className="truncate font-mono text-[10.5px] uppercase tracking-[0.08em] text-[#949ba6]">
                          操纵威胁 · {symbol}
                        </div>
                        <div className="tnum mt-0.5 flex items-center gap-2 font-display text-xl font-bold text-white 2xl:mt-1 2xl:text-2xl">
                          <CountUp to={manipValue} from={0} suffix="/100" />
                          <span
                            className="inline-flex rounded border border-white/10 bg-[#141821] px-1.5 py-0.5 font-mono text-[10px] xl:hidden"
                            style={{ color: manipValue >= 60 ? "#ef455a" : manipValue >= 35 ? "#f59e0b" : "#14c878" }}
                          >
                            {manipLabel}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate font-mono text-[10.5px] text-[#949ba6] 2xl:mt-1">
                          {scopedManipCases.length} 持久化案例 · 5 维识庄
                        </div>
                      </div>
                      <div className="hidden shrink-0 xl:block">
                        <SplitFlapText
                          words={[manipLabel.slice(0, 7)]}
                          fontSize={13}
                          tileColor="#141821"
                          textColor={manipValue >= 60 ? "#ef455a" : manipValue >= 35 ? "#f59e0b" : "#14c878"}
                          gap={2.5}
                          padTo={7}
                          loop={false}
                        />
                      </div>
                    </div>
                  </GlareHover>

                  {/* KPI 4: Structure & Active Book */}
                  <SpotlightCard
                    className="obsidian-hairline rounded-xl border border-white/[0.08] bg-[#0f1218] p-3 2xl:p-3.5"
                    spotlightColor="rgba(20, 200, 120, 0.14)"
                  >
                    <div className="flex items-center justify-between font-mono text-[10.5px] uppercase tracking-[0.08em] text-[#949ba6]">
                      <span>结构域 &amp; 实盘持仓</span>
                      <StatusMark status={activeZonesCount > 0 ? "running" : "done"} size={12} color="#14c878" />
                    </div>
                    <div className="tnum mt-0.5 flex flex-wrap items-baseline gap-2 font-display text-xl font-bold text-[#14c878] 2xl:mt-1 2xl:text-2xl">
                      <span>
                        <CountUp to={activeZonesCount} from={0} /> OB/FVG
                      </span>
                      <span className="font-mono text-xs text-white">
                        {book?.positions.length ?? 0} 实盘 / {book?.orders.length ?? 0} 挂单
                      </span>
                    </div>
                    <div className="mt-0.5 truncate font-mono text-[10.5px] text-[#949ba6] 2xl:mt-1">
                      市场体制: {structure?.market_regime ?? "识别中"} · {timeframe} 周期
                    </div>
                  </SpotlightCard>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* 首次 / 未上线状态引导横幅（非 Zen 下可永久折叠） */}
          {!zenMode && !guideDismissed && !isReady && (
            <BorderGlow
              borderRadius={12}
              glowColor="40 85 58"
              colors={["#e5a93c", "#f5c96e", "#14c878"]}
              glowIntensity={0.38}
              edgeSensitivity={28}
              backgroundColor="#0f1218"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
                <div className="flex flex-wrap items-center gap-2.5 text-[11.5px]">
                  <Sparkles className="size-3.5 text-[#e5a93c]" />
                  <span className="font-semibold text-white">量化起步导航</span>
                  <span className="font-mono text-[#949ba6]">{blocking.length} 项准入待完成：</span>
                  <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10.5px]">
                    <Link to="/settings?tab=connections" className="rounded border border-white/[0.08] bg-[#141821] px-2 py-0.5 text-[#e5a93c] hover:border-[#e5a93c]/40">
                      1.配连接/X/交易所
                    </Link>
                    <span className="text-[#6b7280]">→</span>
                    <Link to="/factory?tab=compose" className="rounded border border-white/[0.08] bg-[#141821] px-2 py-0.5 text-[#e5a93c] hover:border-[#e5a93c]/40">
                      2.画布搭策略
                    </Link>
                    <span className="text-[#6b7280]">→</span>
                    <Link to="/factory?tab=backtest" className="rounded border border-white/[0.08] bg-[#141821] px-2 py-0.5 text-[#e5a93c] hover:border-[#e5a93c]/40">
                      3.回测与模拟
                    </Link>
                    <span className="text-[#6b7280]">→</span>
                    <Link to="/factory?tab=readiness" className="rounded border border-white/[0.08] bg-[#141821] px-2 py-0.5 text-[#e5a93c] hover:border-[#e5a93c]/40">
                      4.实盘准入
                    </Link>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    window.localStorage.setItem("alphaloop_guide_dismissed", "1");
                    setGuideDismissed(true);
                  }}
                  className="font-mono text-[10.5px] text-[#949ba6] hover:text-white"
                >
                  不再提示
                </button>
              </div>
            </BorderGlow>
          )}

          {/* 三栏主战工作区 */}
          <div className="grid min-h-0 flex-1 grid-cols-1 items-stretch gap-3 lg:grid-cols-[264px_minmax(0,1fr)_284px] xl:grid-cols-[308px_minmax(0,1fr)_344px] 2xl:grid-cols-[360px_minmax(0,1fr)_400px]">
            {/* 左栏：自由选标 + 全市场扫描 / 庄家异动 / 热点&X */}
            <VoltCard spotlight className="flex min-h-[380px] flex-col overflow-hidden lg:min-h-0">
              <div className="space-y-2 border-b border-white/[0.06] p-3">
                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3 -translate-y-1/2 text-[#6b7280]" />
                    <input
                      value={customPair}
                      onChange={(e) => setCustomPair(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && applyCustomPair()}
                      placeholder={`输入 ${meta.shortLabel} 标的 (如 ${meta.watchSymbols[0]})`}
                      className="w-full rounded-lg border border-white/[0.08] bg-[#141821] py-1 pl-7 pr-2 font-mono text-[11px] text-[#eef0f3] outline-none focus:border-[#e5a93c]/60"
                    />
                  </div>
                  {customPair.trim() && (
                    <VoltButton size="sm" variant="secondary" onClick={applyCustomPair}>
                      切换
                    </VoltButton>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {meta.watchSymbols.map((sym) => {
                    const activeSym = symbol === sym;
                    const shortSym = sym.replace("/USDT", "").replace(/\.(SH|SZ|HK)$/, "");
                    return (
                      <button
                        key={sym}
                        type="button"
                        title={sym}
                        onClick={() => setSymbol(sym)}
                        className={cn(
                          "rounded-md border px-2 py-1 font-mono text-[11px] font-semibold transition",
                          activeSym
                            ? "border-[#e5a93c]/60 bg-[#e5a93c] text-[#08090c] shadow-[0_0_12px_rgba(229,169,60,0.3)]"
                            : "border-white/[0.08] bg-[#141821] text-[#949ba6] hover:border-white/[0.18] hover:text-white"
                        )}
                      >
                        {shortSym}
                      </button>
                    );
                  })}
                </div>

                <RubberSegment
                  items={[
                    { value: "market", label: "全市场雷达" },
                    { value: "radar", label: "庄家异动" },
                    { value: "hotspots", label: "热点 & X" },
                  ]}
                  value={leftFeed}
                  onChange={(v) => setLeftFeed(v as "market" | "radar" | "hotspots")}
                  size="sm"
                  trackColor="#141821"
                  thumbColor="#e5a93c"
                  textColor="#949ba6"
                  activeTextColor="#08090c"
                />

                {leftFeed === "market" && (
                  <div className="space-y-1.5 pt-0.5">
                    <div className="flex flex-wrap gap-1 font-mono text-[10px]">
                      {(scannerPresetsResp?.presets ?? [
                        { id: "volume_surge", name: "放量突破" },
                        { id: "funding_squeeze", name: "费率挤压" },
                        { id: "rs_leaders", name: "相对强弱" },
                        { id: "oversold_reversal", name: "超卖反抽" },
                        { id: "composite", name: "综合榜" },
                      ]).map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setScanPreset(p.id)}
                          className={cn(
                            "rounded px-1.5 py-0.5 transition",
                            scanPreset === p.id
                              ? "bg-[#e5a93c]/20 font-semibold text-[#e5a93c]"
                              : "bg-[#141821] text-[#949ba6] hover:text-white"
                          )}
                        >
                          {p.name.replace("雷达", "")}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="truncate font-mono text-[9.5px] text-[#949ba6]">
                        {lastScan
                          ? `扫 ${lastScan.funnel.total_scanned} → 池 ${lastScan.funnel.l0_passed} · ${lastScan.source_mode === "offline_benchmark" ? "基准模拟" : lastScan.source_mode === "live_exchange" ? "LIVE" : "CACHE"}`
                          : "L0 流动性滤网 + L1 截面打分"}
                      </span>
                      <button
                        type="button"
                        disabled={marketScanMut.isPending}
                        onClick={() => triggerFullMarketScan(true)}
                        className="shrink-0 rounded-md border border-[#e5a93c]/45 bg-[#e5a93c]/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#e5a93c] transition hover:bg-[#e5a93c]/25 disabled:opacity-50"
                      >
                        {marketScanMut.isPending ? "扫描中…" : "扫描全市场"}
                      </button>
                    </div>
                  </div>
                )}

                {leftFeed === "hotspots" && (
                  <div className="flex gap-1 pt-0.5 font-mono text-[10px]">
                    {(
                      [
                        { id: "all", label: "全部来源" },
                        { id: "x_", label: "X / 推特" },
                        { id: "news", label: "快讯新闻" },
                      ] as const
                    ).map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setHotspotSource(s.id)}
                        className={cn(
                          "rounded px-2 py-0.5 transition",
                          hotspotSource === s.id
                            ? "bg-[#e5a93c]/20 font-semibold text-[#e5a93c]"
                            : "bg-[#141821] text-[#949ba6] hover:text-white"
                        )}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="max-h-[420px] min-h-0 flex-1 overflow-y-auto p-2 lg:max-h-none">
                {leftFeed === "market" ? (
                  activeMarketHits.length === 0 ? (
                    <div className="flex flex-col items-center gap-2 p-3.5 text-center text-[12px] text-text-3 xl:p-5">
                      <Radar className="size-6 text-[#e5a93c]" />
                      <div className="font-medium text-text">全市场机会扫描就绪</div>
                      <span className="text-[11px] leading-relaxed text-[#949ba6]">
                        一键扫描全市场交易对（L0 过滤量价/点差 → L1 截面打分排序），自动捕捉放量突破与费率挤压机会。
                      </span>
                      <div className="flex flex-wrap justify-center gap-1.5 pt-1">
                        <SpecularButton
                          size="sm"
                          tint="#e5a93c"
                          tintOpacity={0.28}
                          disabled={marketScanMut.isPending}
                          onClick={() => triggerFullMarketScan(false)}
                        >
                          实盘全市场扫描
                        </SpecularButton>
                        <VoltButton
                          size="sm"
                          variant="secondary"
                          disabled={marketScanMut.isPending}
                          onClick={() => triggerFullMarketScan(true)}
                        >
                          离线基准试算
                        </VoltButton>
                      </div>
                    </div>
                  ) : (
                    <AnimatedList
                      frame={false}
                      showGradients={false}
                      width="100%"
                      maxHeight={480}
                      animation="slide"
                      gap={6}
                      items={activeMarketHits.slice(0, 15).map((h, i) => ({ id: h.id || `${h.symbol}-${i}`, title: h.symbol }))}
                      style={{
                        "--al-frame": "transparent",
                        "--al-tile": "var(--card)",
                        "--al-tile-edge": "var(--border)",
                        "--al-tile-highlight": "transparent",
                        "--al-tile-shadow": "none",
                      } as CSSProperties}
                      renderItem={(_, idx) => {
                        const h = activeMarketHits[idx];
                        const active = symbol === h.symbol;
                        const bull = h.change_24h_pct >= 0;
                        return (
                          <div
                            onClick={() => setSymbol(h.symbol)}
                            className={cn(
                              "cursor-pointer space-y-1.5 rounded-lg border px-3 py-2 transition-colors",
                              active
                                ? "border-[#e5a93c]/55 bg-[#e5a93c]/10"
                                : "border-white/[0.06] bg-[#121620] hover:border-white/[0.16]"
                            )}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono text-[12.5px] font-bold text-text">{h.symbol}</span>
                                <span
                                  className={cn(
                                    "rounded px-1 py-0.5 font-mono text-[9.5px] font-semibold uppercase",
                                    h.direction === "short" ? "bg-bear/15 text-bear" : "bg-bull/15 text-bull"
                                  )}
                                >
                                  {h.direction}
                                </span>
                              </div>
                              <span className="tnum font-mono text-[12.5px] font-bold text-[#e5a93c]">
                                {h.score.toFixed(0)}分
                              </span>
                            </div>
                            <div className="flex items-center justify-between font-mono text-[10.5px]">
                              <span className="text-[#eef0f3]">
                                {currencyPrefixForSymbol(h.symbol)}
                                {h.price < 1 ? h.price.toFixed(5) : h.price.toLocaleString("en-US", { maximumFractionDigits: 2 })}
                              </span>
                              <span className={bull ? "text-bull" : "text-bear"}>
                                {bull ? "+" : ""}
                                {h.change_24h_pct.toFixed(2)}%
                              </span>
                              <span className="text-text-3">
                                {currencyPrefixForSymbol(h.symbol)}
                                {(h.quote_volume_24h / 1e6).toFixed(0)}M
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-1 pt-0.5 font-mono text-[9.5px]">
                              <div className="flex flex-wrap gap-1">
                                {(h.tags ?? []).slice(0, 2).map((tg) => (
                                  <span key={tg} className="rounded bg-[#0a0c11] px-1.5 py-0.5 text-[#949ba6]">
                                    {tg}
                                  </span>
                                ))}
                              </div>
                              <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                                {h.id && (
                                  <button
                                    type="button"
                                    disabled={promoteHitMut.isPending}
                                    onClick={() =>
                                      promoteHitMut.mutate(
                                        { hitId: h.id!, openPaper: true },
                                        {
                                          onSuccess: (r) =>
                                            notify("已转入信号并开启 Paper", `${r.symbol} 模拟跟踪已激活`, "bull"),
                                          onError: (e) =>
                                            notify("操作失败", e instanceof Error ? e.message : "请重试", "bear"),
                                        },
                                      )
                                    }
                                    className="text-[#14c878] hover:underline"
                                  >
                                    +Paper
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    navigate(`/research?tab=ai&symbol=${encodeURIComponent(h.symbol)}`)
                                  }
                                  className="text-[#949ba6] hover:text-white"
                                >
                                  AI评估
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      }}
                    />
                  )
                ) : leftFeed === "radar" ? (
                  scopedScores.length === 0 ? (
                    <div className="flex flex-col items-center gap-2.5 p-6 text-center text-[12px] text-text-3">
                      <ShieldAlert className="size-6 text-[#e5a93c]" />
                      <span>{meta.shortLabel} 暂无实时操纵评分</span>
                      <SpecularButton
                        size="sm"
                        tint="#e5a93c"
                        tintOpacity={0.25}
                        onClick={() => navigate(`/radar?create=1&symbol=${encodeURIComponent(symbol)}`)}
                      >
                        打开全景雷达建案
                      </SpecularButton>
                    </div>
                  ) : (
                    <AnimatedList
                      frame={false}
                      showGradients={false}
                      width="100%"
                      maxHeight={490}
                      animation="slide"
                      gap={6}
                      items={scopedScores.slice(0, 12).map((s) => ({ id: s.id || s.symbol, title: s.symbol }))}
                      style={{
                        "--al-frame": "transparent",
                        "--al-tile": "var(--card)",
                        "--al-tile-edge": "var(--border)",
                        "--al-tile-highlight": "transparent",
                        "--al-tile-shadow": "none",
                      } as CSSProperties}
                      renderItem={(_, idx) => {
                        const s = scopedScores[idx];
                        const val = normalizeScore(s.manipulation_score);
                        const active = symbol === s.symbol;
                        return (
                          <button
                            type="button"
                            onClick={() => setSymbol(s.symbol)}
                            className={cn(
                              "flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left transition-colors",
                              active
                                ? "border-[#e5a93c]/50 bg-[#e5a93c]/10"
                                : "border-white/[0.06] bg-[#121620] hover:border-white/[0.14]"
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
                      }}
                    />
                  )
                ) : filteredHotspots.length === 0 ? (
                  <div className="flex flex-col items-center gap-2.5 p-6 text-center text-[12px] text-text-3">
                    <Flame className="size-6 text-[#e5a93c]" />
                    <span>暂无突发热点或 X 推送</span>
                    <Link to="/settings?tab=connections" className="font-mono text-[11px] text-[#e5a93c] hover:underline">
                      去配 CryptoPanic / X / RSSHub →
                    </Link>
                  </div>
                ) : (
                  <AnimatedList
                    frame={false}
                    showGradients={false}
                    width="100%"
                    maxHeight={490}
                    animation="slide"
                    gap={8}
                    items={filteredHotspots.slice(0, 14).map((h) => ({ id: h.id, title: h.title }))}
                    style={{
                      "--al-frame": "transparent",
                      "--al-tile": "var(--card)",
                      "--al-tile-edge": "var(--border)",
                      "--al-tile-highlight": "transparent",
                      "--al-tile-shadow": "none",
                    } as CSSProperties}
                    renderItem={(_, idx) => {
                      const h = filteredHotspots[idx];
                      const firstTicker = h.tickers?.[0];
                      return (
                        <div className="space-y-1.5 rounded-lg border border-white/[0.07] bg-[#121620] p-2.5 hover:border-white/[0.16]">
                          <div className="flex items-center justify-between font-mono text-[10px]">
                            <span className="rounded bg-[#0a0c11] px-1.5 py-0.5 text-[#e5a93c]">{h.source}</span>
                            <span
                              className={
                                h.sentiment_score >= 0.15
                                  ? "text-bull"
                                  : h.sentiment_score <= -0.15
                                  ? "text-bear"
                                  : "text-text-3"
                              }
                            >
                              热度 {h.heat_score.toFixed(0)} · {h.sentiment_label}
                            </span>
                          </div>
                          <p className="line-clamp-2 text-[12px] leading-snug text-text">{h.title}</p>
                          <div className="flex flex-wrap items-center justify-between gap-1 pt-0.5 font-mono text-[10px]">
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
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    navigate(`/research?tab=ai&symbol=${encodeURIComponent(`${firstTicker}/USDT`)}`)
                                  }
                                  className="inline-flex items-center gap-0.5 text-[#949ba6] hover:text-[#14c878]"
                                >
                                  <Brain className="size-2.5" /> AI评估
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    navigate(`/factory?tab=compose&keyword=${encodeURIComponent(firstTicker)}`)
                                  }
                                  className="text-[#e5a93c] hover:underline"
                                >
                                  搭策略→
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    }}
                  />
                )}
              </div>
            </VoltCard>

            {/* 中区：一图统合 K线 + OHLC HUD + Topography 断连引导 */}
            <VoltCard voltBorder className="flex min-h-[380px] flex-col overflow-hidden lg:min-h-0">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-2.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-mono text-[14px] font-bold text-text">{symbol}</span>
                  {lastBar && (
                    <span className="tnum font-mono text-[12px] text-[#eef0f3]">
                      {currencyPrefixForSymbol(symbol)}
                      {lastBar.close.toLocaleString("en-US", { maximumFractionDigits: 4 })}
                      {rangePct != null && (
                        <span className={cn("ml-1.5 text-[11px]", rangePct >= 0 ? "text-bull" : "text-bear")}>
                          {rangePct >= 0 ? "+" : ""}
                          {rangePct.toFixed(2)}%
                        </span>
                      )}
                    </span>
                  )}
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
                      庄家标注 ({markers.length})
                    </button>
                  </WarmTooltip>
                </div>
              </div>

              <div className={cn("relative min-h-[260px] flex-1 transition-[height] duration-300 lg:min-h-[220px] xl:min-h-[300px]", zenMode && "lg:min-h-[400px]")}>
                {candles.length > 0 ? (
                  <>
                    <DeskChart candles={candles} priceLines={priceLines} markers={markers} volume />
                    {lastBar && (
                      <div className="pointer-events-none absolute left-3 top-2.5 z-10 flex flex-wrap items-center gap-2.5 rounded-lg border border-white/[0.08] bg-[#0b0d10]/80 px-2.5 py-1 font-mono text-[10.5px] text-[#949ba6] backdrop-blur-md">
                        <span>O <strong className="text-white">{lastBar.open}</strong></span>
                        <span>H <strong className="text-[#14c878]">{lastBar.high}</strong></span>
                        <span>L <strong className="text-[#ef455a]">{lastBar.low}</strong></span>
                        <span>C <strong className="text-[#e5a93c]">{lastBar.close}</strong></span>
                        <span>· {structure?.market_regime ?? "SMC"} · {priceLines.length} 标尺线</span>
                      </div>
                    )}
                  </>
                ) : candlesQ.isLoading ? (
                  <div className="relative flex h-full flex-col items-center justify-center gap-2 overflow-hidden bg-[#0a0c11] font-mono text-[12px] text-text-3">
                    <div className="pointer-events-none absolute inset-0">
                      <Topography
                        color="#e5a93c"
                        lineCount={12}
                        lineWidth={1}
                        opacity={0.14}
                        speed={0.28}
                        elevation={1}
                        mouseInteraction={false}
                      />
                    </div>
                    <div className="relative z-10">
                      <LatticeLoader pattern="dots" color="#e5a93c" label={`SYNCING ${symbol}`} />
                    </div>
                  </div>
                ) : (
                  <div className="relative flex h-full flex-col items-center justify-center overflow-hidden bg-[#0a0c11] px-6 text-center">
                    <div className="pointer-events-none absolute inset-0">
                      <Topography
                        color="#e5a93c"
                        lineCount={14}
                        lineWidth={1}
                        opacity={0.22}
                        speed={0.35}
                        elevation={1.1}
                        mouseInteraction={false}
                      />
                    </div>
                    <div className="relative z-10 max-w-md space-y-3 rounded-2xl border border-white/[0.1] bg-[#0f1218]/90 p-5 backdrop-blur-md">
                      <div className="mx-auto flex size-10 items-center justify-center rounded-xl bg-[#e5a93c]/15 text-[#e5a93c]">
                        <Radar className="size-5" />
                      </div>
                      <div className="font-display text-[15px] font-bold text-white">
                        {symbol} · 等待接入实时行情 K 线
                      </div>
                      <p className="text-xs leading-relaxed text-[#949ba6]">
                        当前工作站尚未联通 {symbol} 公开或交易所行情流；配置数据源后将自动叠加 FVG/OB 结构线与庄家吸筹/拉盘标注。
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                        <Link to="/settings?tab=connections">
                          <SpecularButton size="sm" tint="#e5a93c" tintOpacity={0.28}>
                            去配置行情 / 交易所
                          </SpecularButton>
                        </Link>
                        <VoltButton
                          size="sm"
                          variant="secondary"
                          onClick={() => navigate(`/?tab=radar&create=1&symbol=${encodeURIComponent(symbol)}`)}
                        >
                          历史 K 线 5 层建案
                        </VoltButton>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="grid shrink-0 grid-cols-1 divide-y divide-white/[0.06] border-t border-white/[0.06] bg-[#0a0c11]/75 px-3.5 py-2 font-mono text-[11px] sm:grid-cols-3 sm:divide-x sm:divide-y-0 xl:px-4">
                <div className="flex min-w-0 items-center gap-1.5 py-0.5 sm:py-0 sm:pr-2">
                  <StatusMark status={activeZonesCount > 0 ? "running" : "done"} size={11} color="#14c878" />
                  <span className="shrink-0 whitespace-nowrap text-text-3">结构状态:</span>
                  <span className="truncate text-text">
                    {structure?.market_regime ?? "识别中"} · {activeZonesCount} 活跃区
                  </span>
                </div>
                <div className="flex items-center gap-1.5 whitespace-nowrap py-0.5 sm:py-0 sm:pl-3">
                  <span className="text-text-3">活跃实盘持仓:</span>
                  <span className="text-text"><CountUp to={book?.positions.length ?? 0} from={0} /> 笔</span>
                </div>
                <div className="flex items-center gap-1.5 whitespace-nowrap py-0.5 sm:py-0 sm:pl-3">
                  <span className="text-text-3">进行中 Paper:</span>
                  <span className="text-[#e5a93c]"><CountUp to={openPapers.length} from={0} /> 笔</span>
                </div>
              </div>
            </VoltCard>

            {/* 右栏：常驻信号 / Paper 与实盘持仓双态行动轨 */}
            <VoltCard spotlight className="flex min-h-[380px] flex-col overflow-hidden lg:min-h-0">
              <div className="space-y-2 border-b border-white/[0.06] p-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-text-2">
                    <Activity className="size-3.5 text-[#e5a93c]" />
                    决策与执行行动轨
                  </div>
                  <Link to="/research?tab=signals" className="font-mono text-[10.5px] text-[#e5a93c] hover:underline">
                    信号榜 →
                  </Link>
                </div>
                <RubberSegment
                  items={[
                    { value: "signals", label: `信号/Paper (${openPapers.length + actionableSignals.length})` },
                    { value: "book", label: `实盘/挂单 (${(book?.positions.length ?? 0) + (book?.orders.length ?? 0)})` },
                  ]}
                  value={rightTab}
                  onChange={(v) => setRightTab(v as "signals" | "book")}
                  size="sm"
                  trackColor="#141821"
                  thumbColor="#e5a93c"
                  textColor="#949ba6"
                  activeTextColor="#08090c"
                />
              </div>

              <div className="max-h-[420px] min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3 lg:max-h-none">
                {rightTab === "book" ? (
                  <>
                    {(book?.positions ?? []).length === 0 && (book?.orders ?? []).length === 0 ? (
                      <div className="rounded-lg border border-dashed border-white/[0.1] p-5 text-center text-[12px] text-text-3">
                        当前无活跃实盘持仓或委托挂单。可在左上方打开「实盘准入抽屉」或前往「实盘与风控」管理执行。
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {(book?.positions ?? []).map((pos) => (
                          <div key={pos.id} className="rounded-lg border border-white/[0.08] bg-[#121620] p-2.5 font-mono text-[11px]">
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-white">{pos.symbol} · {pos.side.toUpperCase()}</span>
                              <span className={pos.unrealized_pnl >= 0 ? "text-bull" : "text-bear"}>
                                {pos.unrealized_pnl >= 0 ? "+" : ""}${pos.unrealized_pnl.toFixed(2)}
                              </span>
                            </div>
                            <div className="mt-1 text-[10px] text-[#949ba6]">
                              数量 {pos.quantity} · 开仓 {pos.avg_entry_price} · 现价 {pos.current_price}
                            </div>
                          </div>
                        ))}
                        {(book?.orders ?? []).map((ord) => (
                          <div key={ord.id} className="rounded-lg border border-white/[0.06] bg-[#0a0c11] p-2.5 font-mono text-[11px]">
                            <div className="flex items-center justify-between">
                              <span className="text-white">{ord.symbol} · {ord.side}</span>
                              <span className="text-[#e5a93c]">{ord.status}</span>
                            </div>
                            <div className="mt-1 text-[10px] text-[#6b7280]">
                              {ord.type} · 价 {ord.price ?? "Market"} · 量 {ord.quantity}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="pt-1 text-right">
                      <Link to="/trade?tab=execution" className="font-mono text-[11px] text-[#e5a93c] hover:underline">
                        打开完整交易管理台 →
                      </Link>
                    </div>
                  </>
                ) : (
                  <>
                    {openPapers.length > 0 && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[#e5a93c]">
                          <span>运行中 Paper 模拟跟踪 ({openPapers.length})</span>
                          <StatusMark status="running" size={11} color="#e5a93c" />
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
                                        onSuccess: () =>
                                          notify("Paper 仓位已平仓结算", `${p.symbol} 结果已计入信号源胜率榜`, "bull"),
                                        onError: (e) =>
                                          notify("平仓失败", e instanceof Error ? e.message : "请重试", "bear"),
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
                      <div className="space-y-2.5 rounded-lg border border-dashed border-white/[0.1] p-4 text-[12px] text-text-3">
                        <p>暂无待决策信号。可在操纵雷达或 AI 投研辩论后一键推送信号到此行动轨。</p>
                        <div className="flex flex-wrap gap-2">
                          <VoltButton size="sm" variant="secondary" onClick={() => setTab("radar")}>
                            去操纵雷达
                          </VoltButton>
                          <VoltButton size="sm" variant="ghost" onClick={() => navigate("/research?tab=ai")}>
                            去 AI 投研
                          </VoltButton>
                        </div>
                      </div>
                    ) : (
                      actionableSignals.map((sig) => (
                        <div key={sig.id} className="space-y-2 rounded-lg border border-white/[0.08] bg-[#0a0c11]/85 p-3">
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
                  </>
                )}
              </div>
            </VoltCard>
          </div>
        </div>
      )}
    </div>
  );
}
