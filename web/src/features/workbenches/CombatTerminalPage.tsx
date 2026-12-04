import { lazy, Suspense, useEffect, useMemo, useState, type CSSProperties } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import {
  Activity,
  ArrowRight,
  BarChart3,
  Brain,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Flame,
  Layers,
  Play,
  Radar,
  Search,
  ShieldAlert,
  Sparkles,
  Square,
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
import type { MarketBreadthSummary, MarketScanResponse, ScannerHitItem, SectorHeatmapEntry } from "@/lib/types";
import { useToast } from "@/lib/toast";
import { currencyPrefixForSymbol, symbolMatchesMarket, useMarketScope } from "@/lib/market";
import { cn } from "@/lib/utils";
import { useZenMode } from "@/lib/zen";
import { useTheme } from "@/theme/ThemeProvider";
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
  const { isDark } = useTheme();
  const { market, meta, sector, sectorMeta, setSector, activeBasket } = useMarketScope();
  const [tab, setTab] = useUrlTab("combat", TABS);
  const [leftFeed, setLeftFeed] = useState<"market" | "radar" | "hotspots">("market");
  const [scanPreset, setScanPreset] = useState<string>("volume_surge");
  const [lastScan, setLastScan] = useState<MarketScanResponse | null>(null);
  const [hotspotSource, setHotspotSource] = useState<"all" | "x_" | "news">("all");
  const [rightTab, setRightTab] = useState<"signals" | "book">("signals");
  const [symbol, setSymbol] = useState(meta.defaultSymbol);
  const [customPair, setCustomPair] = useState("");
  const [selectedBasket, setSelectedBasket] = useState<string[]>(() => activeBasket.slice(0, 5));
  const [showChartPanel, setShowChartPanel] = useState(true);
  const [expandAllSectors, setExpandAllSectors] = useState(false);

  useEffect(() => {
    const nextDefault = sectorMeta?.benchmarkSymbol || meta.defaultSymbol;
    setSymbol(nextDefault);
    setSelectedBasket(activeBasket.slice(0, 5));
    setLastScan(null);
  }, [market, sector, meta.defaultSymbol, sectorMeta, activeBasket]);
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
  const { data: scannerHitsResp } = useScannerHits(scanPreset, 20, market, sector);
  const snapshotQ = useQuery({
    queryKey: ["combat", "universe-snapshot", market, sector],
    queryFn: () => {
      const qs = new URLSearchParams({
        market_id: market,
        sector_id: sector,
        allow_offline_benchmark: "true",
        limit: "40",
      });
      if (meta.quoteAsset !== "*") qs.set("quote_asset", meta.quoteAsset);
      return api.get<{
        market_id: string;
        sector_id?: string;
        source_mode: string;
        total_pairs: number;
        l0_eligible_pairs: number;
        breadth?: MarketBreadthSummary;
        sector_heatmap?: SectorHeatmapEntry[];
        items: ScannerHitItem[];
      }>(`/api/v2/scanner/snapshot?${qs.toString()}`);
    },
    staleTime: 25_000,
    refetchInterval: 45_000,
  });
  const observeMut = useObservePaper();
  const transitionMut = useSignalTransition();
  const closePaperMut = useClosePaperSignal();

  const activeMarketHits = useMemo(() => {
    const raw =
      lastScan && lastScan.preset_id === scanPreset && lastScan.market_id === market
        ? lastScan.hits.length > 0
          ? lastScan.hits
          : lastScan.candidates
        : scannerHitsResp?.items && scannerHitsResp.items.length > 0
        ? scannerHitsResp.items
        : snapshotQ.data?.items ?? [];
    const seen = new Set<string>();
    const out = [];
    for (const h of raw) {
      const mktOk = market === "all" || h.market_id === market || symbolMatchesMarket(h.symbol, market);
      const secOk = sector === "all" || !h.sector_id || h.sector_id === sector;
      if (mktOk && secOk && !seen.has(h.symbol)) {
        seen.add(h.symbol);
        out.push(h);
      }
    }
    return out;
  }, [lastScan, scanPreset, scannerHitsResp, snapshotQ.data, market, sector]);

  const breadth: MarketBreadthSummary | undefined = lastScan?.breadth ?? snapshotQ.data?.breadth;
  const sectorHeatmap: SectorHeatmapEntry[] = useMemo(
    () => (lastScan?.sector_heatmap?.length ? lastScan.sector_heatmap : snapshotQ.data?.sector_heatmap ?? []),
    [lastScan, snapshotQ.data]
  );
  const snapshotItems: ScannerHitItem[] = useMemo(
    () => (lastScan?.candidates?.length ? lastScan.candidates : snapshotQ.data?.items ?? []),
    [lastScan, snapshotQ.data]
  );

  const toggleBasketSymbol = (sym: string) => {
    setSelectedBasket((prev) =>
      prev.includes(sym) ? prev.filter((x) => x !== sym) : [...prev, sym]
    );
  };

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
        sector_id: sector,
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
                  {/* KPI 1: Market / Sector Breadth & Top Sector */}
                  <BorderGlow
                    glowColor="40 76 57"
                    backgroundColor={isDark ? "#0f1218" : "#ffffff"}
                    borderRadius={12}
                  >
                    <div className="flex items-center justify-between gap-2 p-3 2xl:p-3.5">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.08em] text-text-2">
                          <span className="truncate">
                            市场宽度 · {sectorMeta ? sectorMeta.shortName : meta.shortLabel}
                          </span>
                          <span
                            className={cn(
                              "font-semibold",
                              (breadth?.avg_change_pct ?? 0) >= 0 ? "text-bull" : "text-bear"
                            )}
                          >
                            {(breadth?.avg_change_pct ?? 0) >= 0 ? "+" : ""}
                            {(breadth?.avg_change_pct ?? 0).toFixed(2)}%
                          </span>
                        </div>
                        <div className="tnum mt-0.5 flex items-baseline gap-2 font-display text-xl font-bold text-text 2xl:mt-1 2xl:text-2xl">
                          <span>
                            <CountUp to={breadth?.adv_ratio_pct ?? 0} from={0} suffix="%" decimals={1} />
                          </span>
                          <span className="font-mono text-[11px] font-semibold text-bull">
                            {breadth?.advancers ?? 0}↑ / {breadth?.decliners ?? 0}↓
                          </span>
                        </div>
                        <div className="mt-0.5 truncate font-mono text-[10.5px] text-text-2 2xl:mt-1">
                          领涨赛道: {breadth?.top_sector ?? "扫描加载中"} · {breadth?.total ?? 0} 标的
                        </div>
                      </div>
                      <div className="hidden h-9 w-16 shrink-0 flex-col justify-center gap-1 sm:flex">
                        <div className="flex h-2 w-full overflow-hidden rounded-full bg-surface">
                          <div
                            className="h-full bg-[#14c878]"
                            style={{ width: `${Math.max(8, breadth?.adv_ratio_pct ?? 50)}%` }}
                          />
                          <div className="h-full flex-1 bg-[#ef455a]/75" />
                        </div>
                        <span className="text-right font-mono text-[9.5px] text-text-3">
                          ${((breadth?.total_volume_24h ?? 0) / 1e9).toFixed(1)}B
                        </span>
                      </div>
                    </div>
                  </BorderGlow>

                  {/* KPI 2: Equity & Multi-Strategy Account P&L */}
                  <SpotlightCard
                    className="obsidian-hairline rounded-xl border border-border bg-card p-3 2xl:p-3.5"
                    spotlightColor="rgba(229, 169, 60, 0.14)"
                  >
                    <div className="flex items-center justify-between font-mono text-[10.5px] uppercase tracking-[0.08em] text-text-2">
                      <span>组合净值 &amp; Paper 追踪</span>
                      <Link to="/research?tab=signals" className="text-accent-text hover:underline">
                        战绩榜 →
                      </Link>
                    </div>
                    <div className="tnum mt-0.5 flex flex-wrap items-baseline gap-2 font-display text-xl font-bold text-text 2xl:mt-1 2xl:text-2xl">
                      <CountUp to={equity} from={0} prefix="$" decimals={2} />
                      <span className={cn("font-mono text-xs font-semibold", totalPnl >= 0 ? "text-bull" : "text-bear")}>
                        {totalPnl >= 0 ? "+" : ""}
                        {totalPnl.toFixed(2)}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate font-mono text-[10.5px] text-text-2 2xl:mt-1">
                      Sharpe {sharpe.toFixed(2)} · MaxDD {maxDd.toFixed(1)}% · Paper {openPapers.length} 笔 ({avgPaperWin.toFixed(0)}%)
                    </div>
                  </SpotlightCard>

                  {/* KPI 3: Sector / Market Risk Temperature + SplitFlapText */}
                  <GlareHover
                    width="100%"
                    height="auto"
                    borderRadius="12px"
                    background={isDark ? "#0f1218" : "#ffffff"}
                    borderColor="var(--border)"
                    glareColor={manipValue >= 60 ? "#ef455a" : "#e5a93c"}
                    glareOpacity={0.14}
                  >
                    <div className="obsidian-hairline flex w-full items-center justify-between gap-2 p-3 2xl:p-3.5">
                      <div className="min-w-0">
                        <div className="truncate font-mono text-[10.5px] uppercase tracking-[0.08em] text-text-2">
                          风险雷达温度 · {sectorMeta ? sectorMeta.shortName : meta.shortLabel}
                        </div>
                        <div className="tnum mt-0.5 flex items-center gap-2 font-display text-xl font-bold text-text 2xl:mt-1 2xl:text-2xl">
                          <CountUp to={manipValue} from={0} suffix="/100" />
                          <span
                            className="inline-flex rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] xl:hidden"
                            style={{ color: manipValue >= 60 ? "#ef455a" : manipValue >= 35 ? "#f59e0b" : "#14c878" }}
                          >
                            {manipLabel}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate font-mono text-[10.5px] text-text-2 2xl:mt-1">
                          {scopedScores.length} 监测标的 · {scopedManipCases.length} 预警案例
                        </div>
                      </div>
                      <div className="hidden shrink-0 xl:block">
                        <SplitFlapText
                          words={[manipLabel.slice(0, 7)]}
                          fontSize={13}
                          tileColor={isDark ? "#141821" : "#f1f5f9"}
                          textColor={manipValue >= 60 ? "#ef455a" : manipValue >= 35 ? "#b45309" : "#14c878"}
                          gap={2.5}
                          padTo={7}
                          loop={false}
                        />
                      </div>
                    </div>
                  </GlareHover>

                  {/* KPI 4: Active Portfolio Basket & Positions */}
                  <SpotlightCard
                    className="obsidian-hairline rounded-xl border border-border bg-card p-3 2xl:p-3.5"
                    spotlightColor="rgba(20, 200, 120, 0.14)"
                  >
                    <div className="flex items-center justify-between font-mono text-[10.5px] uppercase tracking-[0.08em] text-text-2">
                      <span>当前观察篮子 &amp; 持仓</span>
                      <StatusMark status={selectedBasket.length > 0 ? "running" : "done"} size={12} color="#14c878" />
                    </div>
                    <div className="tnum mt-0.5 flex flex-wrap items-baseline gap-2 font-display text-xl font-bold text-bull 2xl:mt-1 2xl:text-2xl">
                      <span>
                        <CountUp to={selectedBasket.length} from={0} /> 标的篮子
                      </span>
                      <span className="font-mono text-xs text-text">
                        {book?.positions.length ?? 0} 实盘 / {book?.orders.length ?? 0} 挂单
                      </span>
                    </div>
                    <div className="mt-0.5 truncate font-mono text-[10.5px] text-text-2 2xl:mt-1">
                      {sectorHeatmap.length} 个细分板块 · 精查: {symbol}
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
              glowIntensity={0.32}
              edgeSensitivity={28}
              backgroundColor={isDark ? "#0f1218" : "#ffffff"}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
                <div className="flex flex-wrap items-center gap-2.5 text-[11.5px]">
                  <Sparkles className="size-3.5 text-accent-text" />
                  <span className="font-semibold text-text">量化起步导航</span>
                  <span className="font-mono text-text-2">{blocking.length} 项准入待完成：</span>
                  <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10.5px]">
                    <Link to="/settings?tab=connections" className="rounded border border-border bg-surface px-2 py-0.5 text-accent-text hover:border-accent/45">
                      1.配连接/X/交易所
                    </Link>
                    <span className="text-text-3">→</span>
                    <Link to="/factory?tab=compose" className="rounded border border-border bg-surface px-2 py-0.5 text-accent-text hover:border-accent/45">
                      2.全市场选股池搭策略
                    </Link>
                    <span className="text-text-3">→</span>
                    <Link to="/factory?tab=backtest" className="rounded border border-border bg-surface px-2 py-0.5 text-accent-text hover:border-accent/45">
                      3.行业组合回测与 Paper
                    </Link>
                    <span className="text-text-3">→</span>
                    <Link to="/factory?tab=readiness" className="rounded border border-border bg-surface px-2 py-0.5 text-accent-text hover:border-accent/45">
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
                  className="font-mono text-[10.5px] text-text-2 hover:text-text"
                >
                  不再提示
                </button>
              </div>
            </BorderGlow>
          )}

          {/* 三栏主战工作区 */}
          <div className="grid min-h-0 flex-1 grid-cols-1 items-stretch gap-3 lg:grid-cols-[264px_minmax(0,1fr)_284px] xl:grid-cols-[308px_minmax(0,1fr)_344px] 2xl:grid-cols-[360px_minmax(0,1fr)_400px]">
            {/* 左栏：多标的篮子入口 + 全市场扫描 / 庄家异动 / 热点&X */}
            <VoltCard spotlight className="flex min-h-[380px] flex-col overflow-hidden lg:min-h-0">
              <div className="space-y-2 border-b border-border p-3">
                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3 -translate-y-1/2 text-text-3" />
                    <input
                      value={customPair}
                      onChange={(e) => setCustomPair(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && applyCustomPair()}
                      placeholder={`精查 ${sectorMeta?.shortName ?? meta.shortLabel} 标的 (如 ${activeBasket[0] ?? meta.watchSymbols[0]})`}
                      className="w-full rounded-lg border border-border bg-surface py-1 pl-7 pr-2 font-mono text-[11px] text-text outline-none focus:border-accent"
                    />
                  </div>
                  {customPair.trim() && (
                    <VoltButton size="sm" variant="secondary" onClick={applyCustomPair}>
                      切换
                    </VoltButton>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {activeBasket.slice(0, 6).map((sym) => {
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
                            : "border-border bg-surface text-text-2 hover:border-border-hover hover:text-text"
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
                  trackColor={isDark ? "#141821" : "#eef2f6"}
                  thumbColor="#e5a93c"
                  textColor={isDark ? "#949ba6" : "#475569"}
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
                                ? "border-accent/55 bg-accent-soft"
                                : "border-border bg-surface hover:border-border-hover"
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
                              <span className="tnum font-mono text-[12.5px] font-bold text-accent-text">
                                {Number(h.score ?? 50).toFixed(0)}分
                              </span>
                            </div>
                            <div className="flex items-center justify-between font-mono text-[10.5px]">
                              <span className="text-text">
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
                                {h.sector_name && (
                                  <span className="rounded bg-card px-1.5 py-0.5 text-accent-text">
                                    {h.sector_name}
                                  </span>
                                )}
                                {(h.tags ?? []).slice(0, 1).map((tg) => (
                                  <span key={tg} className="rounded bg-card px-1.5 py-0.5 text-text-2">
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
                        <div className="space-y-1.5 rounded-lg border border-border bg-surface p-2.5 hover:border-border-hover">
                          <div className="flex items-center justify-between font-mono text-[10px]">
                            <span className="rounded bg-card px-1.5 py-0.5 text-accent-text">{h.source}</span>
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

            {/* 中区：行业轮动热力矩阵 + 多标的策略篮子 + 可折叠单标K线精查 */}
            <VoltCard voltBorder className="flex min-h-[420px] flex-col overflow-hidden lg:min-h-0">
              {/* 顶部全市场/行业行动横栏 */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <BarChart3 className="size-4 text-accent-text" />
                  <span className="font-display text-[13.5px] font-bold text-text">
                    {sectorMeta ? `${meta.shortLabel} · ${sectorMeta.name}` : `${meta.label}全景扫描与行业轮动`}
                  </span>
                  <span className="rounded-md border border-border bg-surface px-2 py-0.5 font-mono text-[10px] font-semibold text-accent-text">
                    {snapshotQ.data?.source_mode === "live_exchange"
                      ? "LIVE 实盘快照"
                      : snapshotQ.data?.source_mode === "cached_snapshot"
                      ? "CACHE 缓存"
                      : "基准模拟宇宙"}
                  </span>
                  {sector !== "all" && (
                    <button
                      type="button"
                      onClick={() => setSector("all")}
                      className="rounded-md border border-accent/35 bg-accent-soft px-2 py-0.5 font-mono text-[10px] font-semibold text-accent-text hover:brightness-110"
                    >
                      查看全部行业 ×
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                  <VoltButton
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      const syms = selectedBasket.length >= 2 ? selectedBasket : activeBasket.slice(0, 5);
                      navigate(
                        `/factory?tab=backtest&universe=1&market=${encodeURIComponent(market)}&sector=${encodeURIComponent(sector)}&symbols=${encodeURIComponent(syms.join(","))}`
                      );
                    }}
                  >
                    行业组合回测 ({selectedBasket.length || activeBasket.length})
                  </VoltButton>
                  <VoltButton
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      const target = sector !== "all" ? `SECTOR:${sector}` : "MACRO";
                      navigate(`/research?tab=ai&symbol=${encodeURIComponent(target)}`);
                    }}
                  >
                    <Brain className="size-3.5" /> AI 板块研判
                  </VoltButton>
                  <button
                    type="button"
                    onClick={() => setShowChartPanel((v) => !v)}
                    className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2 py-1 text-[10.5px] text-text-2 transition hover:text-text"
                  >
                    {showChartPanel ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />}
                    {showChartPanel ? `收起K线 (${symbol})` : `K线精查 (${symbol})`}
                  </button>
                </div>
              </div>

              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
                {/* Block 1: 行业轮动热力矩阵 (点击即切行业) */}
                {sectorHeatmap.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between font-mono text-[10.5px] uppercase tracking-[0.06em] text-text-2">
                      <span>行业/赛道热力轮动矩阵 (点击卡片切换行业范围)</span>
                      <div className="flex items-center gap-2">
                        <span>共 {sectorHeatmap.length} 个活跃赛道</span>
                        {sectorHeatmap.length > 4 && (
                          <button
                            type="button"
                            onClick={() => setExpandAllSectors((v) => !v)}
                            className="rounded border border-border bg-surface px-1.5 py-0.5 text-[10px] text-accent-text hover:border-accent/45"
                          >
                            {expandAllSectors ? "收起" : `展开全部 (${sectorHeatmap.length})`}
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {(expandAllSectors ? sectorHeatmap : sectorHeatmap.slice(0, 4)).map((sec) => {
                        const activeSec = sector === sec.sector_id;
                        const bull = sec.avg_change_pct >= 0;
                        const mktBadge =
                          sec.market_id === "a_share"
                            ? "A股"
                            : sec.market_id === "us_stock"
                            ? "美股"
                            : sec.market_id === "hk_stock"
                            ? "港股"
                            : "币";
                        return (
                          <button
                            key={sec.sector_id}
                            type="button"
                            onClick={() => setSector(activeSec ? "all" : sec.sector_id)}
                            className={cn(
                              "flex flex-col justify-between rounded-xl border p-2 text-left transition",
                              activeSec
                                ? "border-accent bg-accent-soft/75 shadow-[0_0_16px_rgba(229,169,60,0.14)]"
                                : "border-border bg-surface/80 hover:border-border-hover hover:bg-surface"
                            )}
                          >
                            <div className="flex items-start justify-between gap-1">
                              <span className="line-clamp-1 font-display text-[11.5px] font-bold text-text">
                                {market === "all" && (
                                  <span className="mr-1 rounded bg-card px-1 py-0.5 font-mono text-[9px] text-text-3">
                                    {mktBadge}
                                  </span>
                                )}
                                {sec.sector_name}
                              </span>
                              <span className={cn("shrink-0 font-mono text-[11px] font-bold", bull ? "text-bull" : "text-bear")}>
                                {bull ? "+" : ""}
                                {sec.avg_change_pct.toFixed(2)}%
                              </span>
                            </div>
                            <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-text-3">
                              <span>
                                {sec.advancers}涨/{sec.decliners}跌
                              </span>
                              <span>量比 {sec.avg_volume_ratio.toFixed(1)}x</span>
                            </div>
                            <div className="mt-1 flex flex-wrap gap-1">
                              {(sec.leaders ?? []).slice(0, 2).map((ld) => (
                                <span
                                  key={ld.symbol}
                                  className="rounded border border-border/70 bg-card/80 px-1.5 py-0.5 font-mono text-[9.5px] text-text-2"
                                >
                                  {ld.symbol.replace("/USDT", "")}{" "}
                                  <span className={ld.change_24h_pct >= 0 ? "text-bull" : "text-bear"}>
                                    {ld.change_24h_pct >= 0 ? "+" : ""}
                                    {ld.change_24h_pct.toFixed(1)}%
                                  </span>
                                </span>
                              ))}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Block 2: 多标的精选机会篮子 (Portfolio Basket Builder) */}
                <div className="space-y-2 rounded-xl border border-border bg-surface/55 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-text">
                        当前池精选标的篮子 ({snapshotItems.length} 标的入围 · 已勾选 {selectedBasket.length} 只)
                      </div>
                      <div className="font-mono text-[10px] text-text-2">
                        勾选多只标的构建组合篮子，可一键送入「全市场组合回测」或「规则工坊动态选股池」，点击卡片「看K线」精查单标
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10.5px]">
                      <button
                        type="button"
                        onClick={() => setSelectedBasket(snapshotItems.slice(0, 5).map((i) => i.symbol))}
                        className="rounded-md border border-border bg-card px-2 py-1 text-text-2 hover:border-accent/45 hover:text-text"
                      >
                        选当前 Top-5
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const syms = selectedBasket.length >= 2 ? selectedBasket : activeBasket.slice(0, 5);
                          navigate(
                            `/factory?tab=compose&market=${encodeURIComponent(market)}&sector=${encodeURIComponent(sector)}&symbols=${encodeURIComponent(syms.join(","))}`
                          );
                        }}
                        className="rounded-md border border-accent/40 bg-accent-soft px-2.5 py-1 font-semibold text-accent-text hover:brightness-110"
                      >
                        带选股池建策略 →
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
                    {snapshotItems.slice(0, 8).map((item) => {
                      const inBasket = selectedBasket.includes(item.symbol);
                      const isChartSym = symbol === item.symbol;
                      const bull = item.change_24h_pct >= 0;
                      return (
                        <div
                          key={`${item.market_id}:${item.symbol}`}
                          className={cn(
                            "flex flex-col justify-between rounded-lg border p-2.5 transition",
                            isChartSym
                              ? "border-accent bg-accent-soft/40"
                              : "border-border bg-card hover:border-border-hover"
                          )}
                        >
                          <div className="flex items-start justify-between gap-1.5">
                            <button
                              type="button"
                              onClick={() => toggleBasketSymbol(item.symbol)}
                              className="flex min-w-0 items-center gap-1.5 text-left"
                              title="加入/移出策略组合篮子"
                            >
                              {inBasket ? (
                                <CheckSquare className="size-3.5 shrink-0 text-accent-text" />
                              ) : (
                                <Square className="size-3.5 shrink-0 text-text-3" />
                              )}
                              <div className="min-w-0">
                                <div className="truncate font-mono text-[12px] font-bold text-text">{item.symbol}</div>
                                <div className="truncate font-mono text-[9.5px] text-text-3">
                                  {item.sector_name || item.market_id}
                                </div>
                              </div>
                            </button>
                            <span className={cn("shrink-0 font-mono text-[11px] font-bold", bull ? "text-bull" : "text-bear")}>
                              {bull ? "+" : ""}
                              {item.change_24h_pct.toFixed(2)}%
                            </span>
                          </div>
                          <div className="mt-2 flex items-center justify-between font-mono text-[10.5px] text-text-2">
                            <span>
                              {currencyPrefixForSymbol(item.symbol)}
                              {item.price < 1 ? item.price.toFixed(5) : item.price.toLocaleString("en-US", { maximumFractionDigits: 2 })}
                            </span>
                            <span>量比 {item.volume_ratio.toFixed(1)}x</span>
                          </div>
                          <div className="mt-2 flex items-center justify-between border-t border-border/60 pt-1.5 font-mono text-[10px]">
                            <button
                              type="button"
                              onClick={() => {
                                setSymbol(item.symbol);
                                setShowChartPanel(true);
                              }}
                              className={cn("font-semibold", isChartSym ? "text-accent-text" : "text-text-2 hover:text-text")}
                            >
                              {isChartSym ? "● 正在精查" : "看K线结构"}
                            </button>
                            <button
                              type="button"
                              onClick={() => navigate(`/research?tab=ai&symbol=${encodeURIComponent(item.symbol)}`)}
                              className="text-text-3 hover:text-accent-text"
                            >
                              AI 透视 →
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Block 3: 同步单标精查 K线 (Collapsible Inspector) */}
                {showChartPanel && (
                  <div className="overflow-hidden rounded-xl border border-border bg-card">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3.5 py-2">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="rounded bg-surface px-1.5 py-0.5 font-mono text-[10px] text-text-3">
                          单标精查视角
                        </span>
                        <span className="font-mono text-[13.5px] font-bold text-text">{symbol}</span>
                        {lastBar && (
                          <span className="tnum font-mono text-[12px] text-text">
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
                          trackColor={isDark ? "#141821" : "#eef2f6"}
                          thumbColor="#e5a93c"
                          textColor={isDark ? "#949ba6" : "#475569"}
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
                              showStructure ? "border-[#14c878]/50 bg-[#14c878]/10 text-bull" : "border-border text-text-3"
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
                              showManipMarkers ? "border-accent/50 bg-accent-soft text-accent-text" : "border-border text-text-3"
                            )}
                          >
                            庄家标注 ({markers.length})
                          </button>
                        </WarmTooltip>
                      </div>
                    </div>

                    <div className={cn("relative h-[260px] transition-[height] duration-300", zenMode && "h-[360px]")}>
                      {candles.length > 0 ? (
                        <>
                          <DeskChart candles={candles} priceLines={priceLines} markers={markers} volume />
                          {lastBar && (
                            <div className="pointer-events-none absolute left-3 top-2.5 z-10 flex flex-wrap items-center gap-2.5 rounded-lg border border-border bg-card/85 px-2.5 py-1 font-mono text-[10.5px] text-text-2 backdrop-blur-md">
                              <span>O <strong className="text-text">{lastBar.open}</strong></span>
                              <span>H <strong className="text-bull">{lastBar.high}</strong></span>
                              <span>L <strong className="text-bear">{lastBar.low}</strong></span>
                              <span>C <strong className="text-accent-text">{lastBar.close}</strong></span>
                              <span>· {structure?.market_regime ?? "SMC"} · {priceLines.length} 标尺线</span>
                            </div>
                          )}
                        </>
                      ) : candlesQ.isLoading ? (
                        <div className="relative flex h-full flex-col items-center justify-center gap-2 overflow-hidden bg-surface font-mono text-[12px] text-text-3">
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
                        <div className="relative flex h-full flex-col items-center justify-center overflow-hidden bg-surface px-6 text-center">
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
                          <div className="relative z-10 max-w-md space-y-2 rounded-2xl border border-border bg-card/90 p-4 backdrop-blur-md">
                            <div className="font-display text-[14px] font-bold text-text">
                              {symbol} · 公开 K 线流暂不可用
                            </div>
                            <p className="text-[11.5px] leading-relaxed text-text-2">
                              上方「全市场/行业热力矩阵」与「多标的组合篮子」可照常开展多资产扫描与组合回测；连接交易所/行情源后此处同步渲染实时K线。
                            </p>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="grid shrink-0 grid-cols-1 divide-y divide-border border-t border-border bg-surface/75 px-3.5 py-2 font-mono text-[11px] sm:grid-cols-3 sm:divide-x sm:divide-y-0 xl:px-4">
                <div className="flex min-w-0 items-center gap-1.5 py-0.5 sm:py-0 sm:pr-2">
                  <StatusMark status={selectedBasket.length > 0 ? "running" : "done"} size={11} color="#14c878" />
                  <span className="shrink-0 whitespace-nowrap text-text-3">当前篮子:</span>
                  <span className="truncate text-text">
                    {selectedBasket.length} 标的 · {sectorMeta ? sectorMeta.shortName : meta.shortLabel}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 whitespace-nowrap py-0.5 sm:py-0 sm:pl-3">
                  <span className="text-text-3">活跃实盘持仓:</span>
                  <span className="text-text"><CountUp to={book?.positions.length ?? 0} from={0} /> 笔</span>
                </div>
                <div className="flex items-center gap-1.5 whitespace-nowrap py-0.5 sm:py-0 sm:pl-3">
                  <span className="text-text-3">进行中 Paper:</span>
                  <span className="text-accent-text"><CountUp to={openPapers.length} from={0} /> 笔</span>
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
                  trackColor={isDark ? "#141821" : "#eef2f6"}
                  thumbColor="#e5a93c"
                  textColor={isDark ? "#949ba6" : "#475569"}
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
                          <div key={pos.id} className="rounded-lg border border-border bg-surface p-2.5 font-mono text-[11px]">
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-text">{pos.symbol} · {pos.side.toUpperCase()}</span>
                              <span className={pos.unrealized_pnl >= 0 ? "text-bull" : "text-bear"}>
                                {pos.unrealized_pnl >= 0 ? "+" : ""}${pos.unrealized_pnl.toFixed(2)}
                              </span>
                            </div>
                            <div className="mt-1 text-[10px] text-text-2">
                              数量 {pos.quantity} · 开仓 {pos.avg_entry_price} · 现价 {pos.current_price}
                            </div>
                          </div>
                        ))}
                        {(book?.orders ?? []).map((ord) => (
                          <div key={ord.id} className="rounded-lg border border-border bg-surface p-2.5 font-mono text-[11px]">
                            <div className="flex items-center justify-between">
                              <span className="text-text">{ord.symbol} · {ord.side}</span>
                              <span className="text-accent-text">{ord.status}</span>
                            </div>
                            <div className="mt-1 text-[10px] text-text-3">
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
                        <div key={sig.id} className="space-y-2 rounded-lg border border-border bg-surface p-3">
                          <div className="flex items-center justify-between font-mono text-[11px]">
                            <span className="font-semibold text-text">
                              {sig.symbol} · {sig.direction.toUpperCase()}
                            </span>
                            <span className="rounded bg-card px-1.5 py-0.5 text-[10px] text-accent-text">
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
