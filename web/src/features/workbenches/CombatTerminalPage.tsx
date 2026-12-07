import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import {
  BarChart3,
  Brain,
  Flame,
  Layers,
  Play,
  Radar,
  Search,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import BorderGlow from "@/components/BorderGlow";
import Counter from "@/components/Counter";
import CountUp from "@/components/CountUp";
import FuseButton from "@/components/FuseButton";
import LatticeLoader from "@/components/LatticeLoader";
import RubberSegment from "@/components/RubberSegment";
import SpecularButton from "@/components/SpecularButton";
import SpotlightCard from "@/components/SpotlightCard";
import StatusMark from "@/components/StatusMark";
import Topography from "@/components/Topography";
import WarmTooltip from "@/components/WarmTooltip";
import { DeskChart, type DeskCandle, type DeskMarker, type DeskPriceLine } from "@/components/desk/DeskChart";
import { VoltButton } from "@/components/shell/VoltButton";
import { VoltCard } from "@/components/shell/VoltCard";
import { WorkbenchEmbedProvider } from "@/components/shell/WorkbenchSection";
import { api } from "@/lib/api";
import { useMarketTickStream } from "@/lib/useMarketStream";
import {
  useBootstrapScannerProfiles,
  useClosePaperSignal,
  useDashboard,
  useDashboardKPIs,
  useHotspotsFeed,
  useManipulationCases,
  useManipulationScores,
  useMarketStructure,
  useObservePaper,
  useOrdersPositions,
  usePaperSignalPositions,
  usePromoteScannerHit,
  useRefreshPaperPositions,
  useRunMarketScan,
  useScannerHits,
  useScannerPresets,
  useSignals,
  useSignalSourceStats,
  useSignalTransition,
} from "@/lib/hooks";
import { currencyPrefixForSymbol, getSectorMeta, symbolMatchesMarket, useMarketScope } from "@/lib/market";
import { useThesisStore } from "@/lib/thesisStore";
import { useToast } from "@/lib/toast";
import type { MarketBreadthSummary, MarketScanResponse, ScannerHitItem, SectorHeatmapEntry } from "@/lib/types";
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
  const { market, meta } = useMarketScope();
  const { demoMode, setDemoMode, excludedSymbols, setBasketSymbols } = useThesisStore();

  const [tab, setTab] = useUrlTab("combat", TABS);
  const [scanPreset, setScanPreset] = useState<string>("volume_surge");
  const [localSector, setLocalSector] = useState<string>("all");
  const [lastScan, setLastScan] = useState<MarketScanResponse | null>(null);
  const [expandAllSectors, setExpandAllSectors] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<"signals" | "chart" | "hotspots">("signals");
  const [symbol, setSymbol] = useState(meta.defaultSymbol);
  const [customPair, setCustomPair] = useState("");
  const [timeframe, setTimeframe] = useState("15m");
  const [showStructure, setShowStructure] = useState(true);
  const [showManipMarkers, setShowManipMarkers] = useState(true);

  const localSectorMeta = getSectorMeta(localSector);

  useEffect(() => {
    setLocalSector("all");
    setSymbol(meta.defaultSymbol);
    setLastScan(null);
  }, [market, meta.defaultSymbol]);

  useEffect(() => {
    if (localSectorMeta) {
      setSymbol(localSectorMeta.benchmarkSymbol);
    }
  }, [localSectorMeta]);

  const { data: dash } = useDashboard();
  const { data: kpis } = useDashboardKPIs();
  const { data: sourceStats } = useSignalSourceStats();
  const { data: scores } = useManipulationScores();
  const { data: manipCases } = useManipulationCases(false);
  const { data: hotspots } = useHotspotsFeed(undefined, undefined);
  const { data: structure } = useMarketStructure(symbol, timeframe);
  const { data: signals } = useSignals();
  const { data: paperResp } = usePaperSignalPositions("open", true);
  const { data: book } = useOrdersPositions();
  const marketStream = useMarketTickStream(true);

  const marketScanMut = useRunMarketScan();
  const bootstrapScannerMut = useBootstrapScannerProfiles();
  const refreshPaperMut = useRefreshPaperPositions();
  const promoteHitMut = usePromoteScannerHit();
  const { data: scannerPresetsResp } = useScannerPresets();
  const { data: scannerHitsResp } = useScannerHits(scanPreset, 30, market, localSector);
  const observeMut = useObservePaper();
  const transitionMut = useSignalTransition();
  const closePaperMut = useClosePaperSignal();

  const snapshotQ = useQuery({
    queryKey: ["combat", "universe-snapshot", market, localSector, demoMode],
    queryFn: () => {
      const qs = new URLSearchParams({
        market_id: market,
        sector_id: localSector,
        allow_offline_benchmark: String(demoMode),
        limit: "50",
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
    staleTime: 5_000,
    refetchInterval: 10_000,
  });

  const triggerFullMarketScan = (allowOffline = demoMode) => {
    marketScanMut.mutate(
      {
        preset_id: scanPreset,
        market_id: market,
        sector_id: localSector,
        quote_asset: meta.quoteAsset === "*" ? undefined : meta.quoteAsset,
        top_k: 16,
        cooldown_minutes: 0,
        force_refresh: !allowOffline,
        allow_offline_benchmark: allowOffline,
      },
      {
        onSuccess: (res) => {
          setLastScan(res);
          const cnt = res.hits.length || res.candidates.length;
          if (res.source_mode === "unavailable") {
            notify("未连接到交易所实时源", "已提供多资产离线基准用于验证流程", "amber");
          } else {
            notify(
              "全市场扫描完成",
              `扫描 ${res.funnel.total_scanned} 标的 → 入围 ${res.funnel.l0_passed} → 命中 ${cnt} 机会`,
              "bull"
            );
          }
        },
        onError: (e) => notify("全市场扫描失败", e instanceof Error ? e.message : "请重试", "bear"),
      }
    );
  };

  const breadth: MarketBreadthSummary | undefined = lastScan?.breadth ?? snapshotQ.data?.breadth;
  const sectorHeatmap: SectorHeatmapEntry[] = useMemo(
    () => (lastScan?.sector_heatmap?.length ? lastScan.sector_heatmap : snapshotQ.data?.sector_heatmap ?? []),
    [lastScan, snapshotQ.data]
  );

  const screenerRows: ScannerHitItem[] = useMemo(() => {
    const candidatePool =
      lastScan && lastScan.preset_id === scanPreset && lastScan.market_id === market
        ? lastScan.candidates.length > 0
          ? lastScan.candidates
          : lastScan.hits
        : snapshotQ.data?.items?.length
        ? snapshotQ.data.items
        : scannerHitsResp?.items ?? [];

    // Attach latest persisted score/hit id if available
    const hitBySym = new Map<string, ScannerHitItem>();
    for (const h of scannerHitsResp?.items ?? []) {
      if (!hitBySym.has(h.symbol)) hitBySym.set(h.symbol, h);
    }

    const q = customPair.trim().toUpperCase();
    const seen = new Set<string>();
    const out: ScannerHitItem[] = [];
    for (const item of candidatePool) {
      const mktOk = market === "all" || item.market_id === market || symbolMatchesMarket(item.symbol, market);
      const secOk = localSector === "all" || !item.sector_id || item.sector_id === localSector;
      const queryOk = !q || item.symbol.toUpperCase().includes(q) || (item.sector_name ?? "").toUpperCase().includes(q);
      if (!mktOk || !secOk || !queryOk || seen.has(item.symbol)) continue;
      seen.add(item.symbol);
      const persisted = hitBySym.get(item.symbol);
      const wsTick = marketStream.ticksBySymbol[item.symbol];
      const livePrice = wsTick && wsTick.price > 0 ? wsTick.price : item.price;
      const liveChg = wsTick && Number.isFinite(wsTick.change_24h_pct) ? wsTick.change_24h_pct : item.change_24h_pct;
      out.push({
        ...item,
        id: item.id ?? persisted?.id,
        price: livePrice,
        change_24h_pct: liveChg,
        score: item.score ?? persisted?.score ?? Math.min(96, Math.max(45, 52 + (item.volume_ratio - 1) * 14)),
      });
    }
    return out;
  }, [lastScan, scanPreset, snapshotQ.data, scannerHitsResp, market, localSector, customPair, marketStream.ticksBySymbol]);

  const candlesQ = useQuery({
    queryKey: ["combat", "candles", symbol, timeframe],
    queryFn: () =>
      api.get<{ candles: DeskCandle[] }>(
        `/api/v2/trace/candles?symbol=${encodeURIComponent(symbol)}&timeframe=${encodeURIComponent(timeframe)}`
      ),
    retry: false,
    refetchInterval: 10_000,
  });

  const candles = useMemo(() => {
    const base = candlesQ.data?.candles ?? [];
    const tick = marketStream.ticksBySymbol[symbol];
    if (!tick || tick.price <= 0 || base.length === 0) return base;
    const next = base.slice();
    const tail = { ...next[next.length - 1] };
    tail.close = tick.price;
    tail.high = Math.max(tail.high, tick.price);
    tail.low = Math.min(tail.low, tick.price);
    next[next.length - 1] = tail;
    return next;
  }, [candlesQ.data?.candles, marketStream.ticksBySymbol, symbol]);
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
        .slice(0, 12),
    [signals, market]
  );
  const openPapers = useMemo(
    () => (paperResp?.positions ?? []).filter((p) => market === "all" || symbolMatchesMarket(p.symbol, market)),
    [paperResp, market]
  );
  const scopedScores = useMemo(
    () => (scores ?? []).filter((s) => market === "all" || symbolMatchesMarket(s.symbol, market)),
    [scores, market]
  );

  const equity = dash?.account?.equity ?? 0;
  const totalPnl = kpis?.total_pnl ?? 0;
  const sharpe = kpis?.sharpe_ratio ?? 0;
  const activeZonesCount = (structure?.zones ?? []).filter((z) => z.status === "active").length;
  const avgPaperWin = useMemo(() => {
    const list = sourceStats?.sources ?? [];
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
      notify("已开启 Paper 模拟仓位", "实时跟踪入场价与未实现盈亏", "bull");
    } catch (e) {
      notify("开启模拟观察失败", e instanceof Error ? e.message : "请重试", "bear");
    }
  };

  const applyCustomPair = () => {
    const clean = customPair.trim().toUpperCase();
    if (!clean) return;
    const next = clean.includes("/") || clean.includes(".") || (market !== "crypto" && market !== "all") ? clean : `${clean}/USDT`;
    setSymbol(next);
    setInspectorTab("chart");
    setCustomPair("");
  };

  const launchUniverseBacktest = () => {
    const cleanRows = screenerRows
      .map((r) => r.symbol)
      .filter((s) => !excludedSymbols.includes(s));
    if (cleanRows.length > 0) {
      setBasketSymbols(cleanRows.slice(0, 8));
    }
    const qs = new URLSearchParams({
      tab: "backtest",
      universe: "1",
      market,
      sector: localSector,
    });
    if (cleanRows.length > 0) {
      qs.set("symbols", cleanRows.slice(0, 8).join(","));
    }
    navigate(`/factory?${qs.toString()}`);
  };

  const activeSourceMode = lastScan?.source_mode ?? snapshotQ.data?.source_mode ?? "unavailable";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <WorkbenchTabBar
        eyebrow="WHOLE-MARKET COMBAT DESK"
        title="作战终端"
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "combat", label: "全市场 / 行业机会矩阵", badge: screenerRows.length, icon: Layers },
          { id: "radar", label: "全景反操纵雷达", badge: scopedScores.length, icon: Radar },
          { id: "structure", label: "SMC 多周期结构", icon: TrendingUp },
        ]}
        trailing={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setDemoMode(!demoMode)}
              title="默认严格使用真实行情；如网络受限可开启离线演练基准"
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[10.5px] font-semibold transition",
                activeSourceMode === "offline_benchmark" || demoMode
                  ? "border-warn/50 bg-warn/10 text-warn"
                  : activeSourceMode === "live_exchange"
                  ? "border-bull/40 bg-bull-soft text-bull"
                  : "border-border bg-surface text-text-3"
              )}
            >
              <span
                className={cn(
                  "size-1.5 rounded-full",
                  activeSourceMode === "offline_benchmark" || demoMode
                    ? "bg-warn"
                    : activeSourceMode === "live_exchange"
                    ? "bg-bull"
                    : "bg-text-3"
                )}
              />
              {activeSourceMode === "offline_benchmark"
                ? "离线演练基准"
                : activeSourceMode === "live_exchange"
                ? marketStream.connected
                  ? "WS 秒级实时"
                  : "LIVE 实时源"
                : demoMode
                ? "演练模式 ON"
                : "仅真实行情"}
              {(marketStream.lastTickAt > 0 || snapshotQ.dataUpdatedAt > 0) && (
                <span className="ml-1 opacity-75">
                  · {new Date(Math.max(marketStream.lastTickAt, snapshotQ.dataUpdatedAt)).toLocaleTimeString([], { hour12: false })}
                </span>
              )}
            </button>
            <VoltButton
              size="sm"
              variant="secondary"
              disabled={bootstrapScannerMut.isPending}
              onClick={() =>
                bootstrapScannerMut.mutate(
                  { autoPaper: true, runNow: true },
                  {
                    onSuccess: (r) =>
                      notify(
                        "24/7 自动巡检已激活",
                        `已启用 ${r.profiles.length} 条巡检计划 · 立即扫描 ${r.scans_executed} 轮并开启 Paper 盯盘`,
                        "bull"
                      ),
                    onError: (e) => notify("激活巡检失败", e instanceof Error ? e.message : "请重试", "bear"),
                  }
                )
              }
            >
              <Play className="size-3.5" />
              {bootstrapScannerMut.isPending ? "启动中…" : "激活 24/7 自动巡检"}
            </VoltButton>
            <VoltButton
              size="sm"
              variant="secondary"
              disabled={marketScanMut.isPending}
              onClick={() => triggerFullMarketScan(demoMode)}
            >
              <Radar className="size-3.5" />
              {marketScanMut.isPending ? "扫描中…" : "扫描更新全市场"}
            </VoltButton>
            <VoltButton
              size="sm"
              variant="ghost"
              disabled={refreshPaperMut.isPending}
              onClick={() =>
                refreshPaperMut.mutate(undefined, {
                  onSuccess: (r) =>
                    notify("Paper 盯盘已刷新", `在跑 ${r.open} · 更新 ${r.updated} · 触发止盈止损 ${r.closed}`, "bull"),
                })
              }
            >
              盯盘刷新
            </VoltButton>
            <SpecularButton size="sm" tint="#e5a93c" tintOpacity={0.32} onClick={launchUniverseBacktest}>
              <Layers className="size-3.5" />
              <span>组合回测当前机会池</span>
            </SpecularButton>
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
        <div className="flex min-h-0 w-full flex-1 flex-col gap-3 px-4 py-3 lg:px-6 xl:px-7 2xl:px-8">
          {/* 顶部 3 维紧凑全景状态带（Zen 模式下隐藏） */}
          <AnimatePresence initial={false}>
            {!zenMode && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.2 }}
                className="shrink-0 overflow-hidden"
              >
                <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
                  {/* Card 1: BorderGlow Market Breadth Horizon Card */}
                  <BorderGlow
                    glowColor="40 76 57"
                    backgroundColor={isDark ? "#0f1218" : "#ffffff"}
                    borderRadius={12}
                  >
                    <div className="flex h-full flex-col justify-between gap-2 p-3.5">
                      <div className="flex items-center justify-between gap-2 font-mono text-[10.5px] text-text-3">
                        <span className="truncate font-semibold text-text-2">
                          市场宽度 · {localSectorMeta ? localSectorMeta.shortName : meta.shortLabel}
                        </span>
                        <span className={cn("tnum font-bold", (breadth?.avg_change_pct ?? 0) >= 0 ? "text-bull" : "text-bear")}>
                          均值 {(breadth?.avg_change_pct ?? 0) >= 0 ? "+" : ""}
                          {(breadth?.avg_change_pct ?? 0).toFixed(2)}%
                        </span>
                      </div>

                      <div className="flex items-baseline justify-between gap-2">
                        <div className="tnum flex items-baseline gap-2 font-display text-xl font-bold text-text">
                          <span>{breadth?.adv_ratio_pct?.toFixed(1) ?? "0.0"}%</span>
                          <span className="font-mono text-[11px] font-semibold">
                            <span className="text-bull">{breadth?.advancers ?? 0}↑</span>
                            <span className="mx-1 text-text-3">/</span>
                            <span className="text-bear">{breadth?.decliners ?? 0}↓</span>
                          </span>
                        </div>
                        <span className="tnum font-mono text-[10px] text-text-3">
                          24h ${((breadth?.total_volume_24h ?? 0) / 1e9).toFixed(1)}B
                        </span>
                      </div>

                      <div className="space-y-1">
                        <div className="relative flex h-2 w-full overflow-hidden rounded-full bg-surface">
                          <div
                            className="h-full bg-bull transition-all duration-300"
                            style={{ width: `${Math.min(96, Math.max(4, breadth?.adv_ratio_pct ?? 50))}%` }}
                          />
                          <div className="h-full flex-1 bg-bear/80" />
                          <span className="absolute inset-y-0 left-1/2 w-[1.5px] -translate-x-1/2 bg-card/90" />
                        </div>
                        <div className="flex items-center justify-between font-mono text-[10px] text-text-3">
                          <span className="truncate">领涨：{breadth?.top_sector ?? "待刷新"}</span>
                          <span className="tnum shrink-0">{breadth?.total ?? 0} 标的</span>
                        </div>
                      </div>
                    </div>
                  </BorderGlow>

                  {/* Card 2: SpotlightCard Multi-Stage Funnel Card */}
                  <SpotlightCard
                    className="obsidian-hairline flex flex-col justify-between gap-2 rounded-xl border border-border bg-card p-3.5 shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-border-hover hover:shadow-elevated"
                    spotlightColor={isDark ? "rgba(229, 169, 60, 0.16)" : "rgba(194, 109, 11, 0.08)"}
                  >
                    <div className="flex items-center justify-between gap-2 font-mono text-[10.5px] text-text-3">
                      <span className="truncate font-semibold text-text-2">
                        机会漏斗 · {scannerPresetsResp?.presets.find((p) => p.id === scanPreset)?.name ?? scanPreset}
                      </span>
                      <span
                        className={cn(
                          "rounded border px-1.5 py-0.5 text-[9.5px] font-semibold",
                          snapshotQ.data?.source_mode === "live_exchange"
                            ? "border-bull/35 bg-bull-soft text-bull"
                            : "border-accent/35 bg-accent-soft text-accent-text"
                        )}
                      >
                        {snapshotQ.data?.source_mode === "live_exchange" ? "LIVE" : "BENCHMARK"}
                      </span>
                    </div>

                    <div className="tnum flex items-baseline justify-between gap-2">
                      <div className="flex items-baseline gap-2 font-display text-xl font-bold text-text">
                        <span className="inline-flex items-baseline gap-1">
                          <Counter value={screenerRows.length} fontSize={20} fontWeight={700} textColor="var(--text)" tabular />
                          <span>只入围</span>
                        </span>
                        <span className="font-mono text-[11px] font-normal text-text-2">
                          L0 {snapshotQ.data?.l0_eligible_pairs ?? screenerRows.length} / {snapshotQ.data?.total_pairs ?? 0}
                        </span>
                      </div>
                      <Link
                        to="/factory?tab=compose"
                        className="shrink-0 font-mono text-[10.5px] font-semibold text-accent-text hover:underline"
                      >
                        建全市场策略 →
                      </Link>
                    </div>

                    {(() => {
                      const totalN = Math.max(1, snapshotQ.data?.total_pairs ?? screenerRows.length, 1);
                      const l0N = snapshotQ.data?.l0_eligible_pairs ?? screenerRows.length;
                      const l0Pct = Math.min(100, Math.round((l0N / totalN) * 100));
                      const hitPct = Math.min(100, Math.round((screenerRows.length / totalN) * 100));
                      return (
                        <div className="space-y-1">
                          <div className="grid grid-cols-3 gap-1">
                            <div className="h-1.5 overflow-hidden rounded-full bg-surface">
                              <div className="h-full w-full bg-text-3/45" />
                            </div>
                            <div className="h-1.5 overflow-hidden rounded-full bg-surface">
                              <div className="h-full bg-accent/70 transition-all" style={{ width: `${Math.max(12, l0Pct)}%` }} />
                            </div>
                            <div className="h-1.5 overflow-hidden rounded-full bg-surface">
                              <div className="h-full bg-bull transition-all" style={{ width: `${Math.max(10, hitPct)}%` }} />
                            </div>
                          </div>
                          <div className="truncate font-mono text-[10px] text-text-3">
                            领跑：{screenerRows.slice(0, 3).map((r) => r.symbol).join(", ") || "待扫盘"}
                          </div>
                        </div>
                      );
                    })()}
                  </SpotlightCard>

                  {/* Card 3: SpotlightCard Account Equity & Sparkline Card */}
                  <SpotlightCard
                    className="obsidian-hairline flex flex-col justify-between gap-2 rounded-xl border border-border bg-card p-3.5 shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-border-hover hover:shadow-elevated"
                    spotlightColor={isDark ? "rgba(20, 200, 120, 0.14)" : "rgba(5, 150, 105, 0.08)"}
                  >
                    <div className="flex items-center justify-between gap-2 font-mono text-[10.5px] text-text-3">
                      <span className="font-semibold text-text-2">账户净值与 Paper 战绩</span>
                      <Link to="/research?tab=signals" className="font-semibold text-accent-text hover:underline">
                        战绩榜 →
                      </Link>
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <div className="tnum flex items-baseline gap-2 font-display text-xl font-bold text-text">
                        <CountUp to={equity} from={0} prefix="$" decimals={2} />
                        <span className={cn("font-mono text-xs font-semibold", totalPnl >= 0 ? "text-bull" : "text-bear")}>
                          {totalPnl >= 0 ? "+" : ""}
                          {totalPnl.toFixed(2)}
                        </span>
                      </div>

                      {(() => {
                        const pts = openPapers.slice(0, 8).map((p) => p.pnl_pct);
                        const sparkValues = pts.length >= 2 ? pts : [0, totalPnl >= 0 ? 0.6 : -0.6, totalPnl >= 0 ? 1 : -1];
                        const minV = Math.min(...sparkValues);
                        const maxV = Math.max(...sparkValues);
                        const span = Math.max(0.01, maxV - minV);
                        const d = sparkValues
                          .map((val, idx) => {
                            const x = (idx / Math.max(1, sparkValues.length - 1)) * 74;
                            const y = 18 - ((val - minV) / span) * 14;
                            return `${idx === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
                          })
                          .join(" ");
                        const stroke = totalPnl >= 0 ? "var(--bull)" : "var(--bear)";
                        return (
                          <svg width="76" height="22" viewBox="0 0 76 22" className="shrink-0 overflow-visible" aria-hidden="true">
                            <line x1="0" y1="11" x2="76" y2="11" stroke="var(--border)" strokeDasharray="2 2" />
                            <path d={d} fill="none" stroke={stroke} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        );
                      })()}
                    </div>

                    <div className="flex items-center justify-between font-mono text-[10px] text-text-3">
                      <span className="tnum">Sharpe {sharpe.toFixed(2)}</span>
                      <span className="tnum">Paper {openPapers.length} 笔（胜率 {avgPaperWin.toFixed(0)}%）</span>
                    </div>
                  </SpotlightCard>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* 2栏布局：左/中 全市场/行业机会矩阵 | 右 信号&Paper · K线精查 · 热点X 三合一实战轨 */}
          <div className="grid min-h-0 flex-1 grid-cols-1 items-stretch gap-3.5 xl:grid-cols-[minmax(0,1.65fr)_400px] 2xl:grid-cols-[minmax(0,1.78fr)_440px]">
            {/* 左/中主舞台：全市场 / 行业机会矩阵 */}
            <VoltCard voltBorder className="flex min-h-[540px] flex-col overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <BarChart3 className="size-4 text-accent-text" />
                  <span className="font-display text-[13.5px] font-bold text-text">
                    {localSectorMeta ? `${meta.shortLabel} · ${localSectorMeta.name}` : `${meta.label} · 行业轮动与机会矩阵`}
                  </span>
                  {localSector !== "all" && (
                    <button
                      type="button"
                      onClick={() => setLocalSector("all")}
                      className="rounded-md border border-accent/40 bg-accent-soft px-2 py-0.5 font-mono text-[10px] font-semibold text-accent-text"
                    >
                      返回全部行业 ×
                    </button>
                  )}
                </div>

                {/* Preset Pills */}
                <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10.5px]">
                  {(scannerPresetsResp?.presets ?? [
                    { id: "volume_surge", name: "放量突破" },
                    { id: "rs_leaders", name: "相对强弱" },
                    { id: "funding_squeeze", name: "费率挤压" },
                    { id: "oversold_reversal", name: "超卖反抽" },
                    { id: "composite", name: "综合榜" },
                  ]).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setScanPreset(p.id)}
                      className={cn(
                        "rounded-md border px-2 py-1 transition",
                        scanPreset === p.id
                          ? "border-accent bg-accent-soft font-semibold text-accent-text"
                          : "border-transparent bg-surface text-text-2 hover:text-text"
                      )}
                    >
                      {p.name.replace("雷达", "")}
                    </button>
                  ))}
                </div>
              </div>

              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3.5">
                {/* Zone A: 行业轮动热力矩阵 */}
                {sectorHeatmap.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between font-mono text-[10.5px] uppercase tracking-[0.06em] text-text-2">
                      <span>行业 / 赛道热力分布 (点击下钻过滤，或直接发起组合回测 / AI 研判)</span>
                      <div className="flex items-center gap-2">
                        {localSector !== "all" && (
                          <button
                            type="button"
                            onClick={() =>
                              navigate(`/research?tab=ai&symbol=${encodeURIComponent(`SECTOR:${localSector}`)}`)
                            }
                            className="rounded border border-accent/40 bg-accent-soft px-2 py-0.5 text-[10px] font-semibold text-accent-text hover:brightness-110"
                          >
                            AI 研判该行业 →
                          </button>
                        )}
                        {sectorHeatmap.length > 4 && (
                          <button
                            type="button"
                            onClick={() => setExpandAllSectors((v) => !v)}
                            className="rounded border border-border bg-surface px-2 py-0.5 text-[10px] text-accent-text hover:border-accent/45"
                          >
                            {expandAllSectors ? "仅看前 4 热门" : `展开全部赛道 (${sectorHeatmap.length})`}
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {(expandAllSectors ? sectorHeatmap : sectorHeatmap.slice(0, 4)).map((sec) => {
                        const activeSec = localSector === sec.sector_id;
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
                            onClick={() => setLocalSector(activeSec ? "all" : sec.sector_id)}
                            className={cn(
                              "flex flex-col justify-between rounded-xl border px-3 py-2 text-left transition",
                              activeSec
                                ? "border-accent bg-accent-soft/80 shadow-[0_0_16px_rgba(229,169,60,0.14)]"
                                : "border-border bg-surface/80 hover:border-border-hover hover:bg-surface"
                            )}
                          >
                            <div className="flex items-start justify-between gap-1">
                              <span className="line-clamp-1 font-display text-[12px] font-bold text-text">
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
                              <span>{sec.advancers}涨/{sec.decliners}跌</span>
                              <span>量比 {sec.avg_volume_ratio.toFixed(1)}x</span>
                            </div>
                            <div className="mt-1.5 flex flex-wrap gap-1">
                              {(sec.leaders ?? []).slice(0, 2).map((ld) => (
                                <span
                                  key={ld.symbol}
                                  className="rounded border border-border/70 bg-card/85 px-1.5 py-0.5 font-mono text-[9.5px] text-text-2"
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

                {/* Zone B: 全市场多标的机会评分矩阵（点击行在右轨查K线，行内直达 Paper/AI） */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-text">
                      多标的机会矩阵 ({screenerRows.length} 只入围 · 点击行在右栏精查 K 线)
                    </span>
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-2 top-1/2 size-3 -translate-y-1/2 text-text-3" />
                      <input
                        value={customPair}
                        onChange={(e) => setCustomPair(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && applyCustomPair()}
                        placeholder="过滤或输入标的回车查 K 线"
                        className="w-52 rounded-lg border border-border bg-surface py-1 pl-6 pr-2 font-mono text-[10.5px] text-text outline-none focus:border-accent"
                      />
                    </div>
                  </div>

                  <div
                    role="region"
                    tabIndex={0}
                    aria-label="全市场多标的机会矩阵"
                    className="matrix-scroll rounded-xl border border-border bg-card shadow-card"
                  >
                    <table className="matrix-table w-full text-left font-mono text-[11.5px]">
                      <thead>
                        <tr className="border-b border-border text-[10px] tracking-[0.04em] text-text-3">
                          <th className="sticky-col px-3 py-2.5 font-semibold">标的</th>
                          <th className="px-3 py-2.5 font-semibold">板块归属</th>
                          <th className="px-3 py-2.5 text-right font-semibold">最新价</th>
                          <th className="px-3 py-2.5 text-right font-semibold">24h 动量</th>
                          <th className="col-optional px-3 py-2.5 text-right font-semibold">24h 成交额</th>
                          <th className="col-optional px-3 py-2.5 text-right font-semibold">量比</th>
                          <th className="px-3 py-2.5 text-right font-semibold">机会评分</th>
                          <th className="px-3 py-2.5 text-right font-semibold">快捷操作</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/50">
                        {screenerRows.slice(0, 18).map((item) => {
                          const isSelected = symbol === item.symbol;
                          const bull = item.change_24h_pct >= 0;
                          const pfx = currencyPrefixForSymbol(item.symbol);
                          const scoreVal = Number(item.score ?? 0);
                          const momentumW = Math.min(100, Math.max(8, Math.abs(item.change_24h_pct) * 7));
                          return (
                            <tr
                              key={`${item.market_id}:${item.symbol}`}
                              data-selected={isSelected ? "true" : "false"}
                              onClick={() => {
                                setSymbol(item.symbol);
                                setInspectorTab("chart");
                              }}
                              className={cn(
                                "cursor-pointer transition-colors",
                                isSelected ? "bg-accent-soft/45" : "hover:bg-surface-hover"
                              )}
                            >
                              <td className="sticky-col px-3 py-2 font-bold text-text">
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className={cn(
                                      "size-1.5 shrink-0 rounded-full",
                                      isSelected ? "bg-accent" : bull ? "bg-bull/70" : "bg-bear/70"
                                    )}
                                  />
                                  <span>{item.symbol}</span>
                                </div>
                              </td>
                              <td className="px-3 py-2 text-[10.5px] text-text-2">
                                <span className="rounded border border-border bg-surface px-1.5 py-0.5 text-[10px]">
                                  {item.sector_name || item.market_id}
                                </span>
                              </td>
                              <td className="tnum px-3 py-2 text-right font-medium text-text">
                                {pfx}
                                {item.price < 1
                                  ? item.price.toFixed(5)
                                  : item.price.toLocaleString("en-US", { maximumFractionDigits: 2 })}
                              </td>
                              <td className="tnum px-3 py-2 text-right">
                                <div className="inline-flex flex-col items-end gap-0.5">
                                  <span className={cn("font-semibold", bull ? "text-bull" : "text-bear")}>
                                    {bull ? "+" : ""}
                                    {item.change_24h_pct.toFixed(2)}%
                                  </span>
                                  <span className="block h-[3px] w-14 overflow-hidden rounded-full bg-surface">
                                    <span
                                      className={cn("block h-full rounded-full", bull ? "ml-auto bg-bull" : "bg-bear")}
                                      style={{ width: `${momentumW}%` }}
                                    />
                                  </span>
                                </div>
                              </td>
                              <td className="col-optional tnum px-3 py-2 text-right text-text-2">
                                {pfx}
                                {(item.quote_volume_24h / 1e6).toFixed(0)}M
                              </td>
                              <td className="col-optional tnum px-3 py-2 text-right text-text-2">
                                {item.volume_ratio.toFixed(1)}x
                              </td>
                              <td className="tnum px-3 py-2 text-right">
                                <span
                                  className={cn(
                                    "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10.5px] font-bold",
                                    scoreVal >= 72
                                      ? "border-accent/45 bg-accent-soft text-accent-text"
                                      : "border-border bg-surface text-text-2"
                                  )}
                                >
                                  {scoreVal.toFixed(0)}
                                </span>
                              </td>
                              <td className="px-3 py-2 text-right" onClick={(e) => e.stopPropagation()}>
                                <div className="inline-flex items-center gap-2 text-[10.5px]">
                                  {item.id && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        promoteHitMut.mutate(
                                          { hitId: item.id!, openPaper: true },
                                          {
                                            onSuccess: (r) => {
                                              notify("已开启 Paper 模拟", `${r.symbol} 已加入模拟跟踪`, "bull");
                                              setInspectorTab("signals");
                                            },
                                          }
                                        )
                                      }
                                      className="font-semibold text-bull hover:underline"
                                    >
                                      +Paper
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      navigate(`/research?tab=ai&symbol=${encodeURIComponent(item.symbol)}`)
                                    }
                                    className="text-text-2 hover:text-accent-text"
                                  >
                                    AI评
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </VoltCard>

            {/* 右侧实战行动轨：信号 & Paper 观察 | K 线结构精查 | 突发热点 & X */}
            <VoltCard spotlight className="flex min-h-[480px] flex-col overflow-hidden">
              <div className="space-y-2 border-b border-border p-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-text-2">
                    实战行动轨 · {symbol}
                  </span>
                  <button
                    type="button"
                    onClick={() => navigate(`/research?tab=ai&symbol=${encodeURIComponent(symbol)}`)}
                    className="inline-flex items-center gap-1 font-mono text-[10.5px] text-accent-text hover:underline"
                  >
                    <Brain className="size-3" /> 深度研判
                  </button>
                </div>
                <RubberSegment
                  items={[
                    { value: "signals", label: `信号/Paper (${openPapers.length + actionableSignals.length})` },
                    { value: "chart", label: "K线结构精查" },
                    { value: "hotspots", label: `热点X (${hotspots?.items?.length ?? 0})` },
                  ]}
                  value={inspectorTab}
                  onChange={(v) => setInspectorTab(v as "signals" | "chart" | "hotspots")}
                  size="sm"
                  trackColor={isDark ? "#141821" : "#eef2f6"}
                  thumbColor="#e5a93c"
                  textColor={isDark ? "#949ba6" : "#475569"}
                  activeTextColor="#08090c"
                />
              </div>

              <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-3">
                {inspectorTab === "chart" && (
                  <div className="flex flex-1 flex-col gap-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-baseline gap-2">
                        <span className="font-mono text-[14px] font-bold text-text">{symbol}</span>
                        {lastBar && (
                          <span className="tnum font-mono text-[12px] text-text">
                            {currencyPrefixForSymbol(symbol)}
                            {lastBar.close.toLocaleString("en-US", { maximumFractionDigits: 4 })}
                            {rangePct != null && (
                              <span className={cn("ml-1 text-[11px]", rangePct >= 0 ? "text-bull" : "text-bear")}>
                                {rangePct >= 0 ? "+" : ""}
                                {rangePct.toFixed(2)}%
                              </span>
                            )}
                          </span>
                        )}
                      </div>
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

                    <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10.5px]">
                      <WarmTooltip content="在 K 线叠加激活的 FVG / Order Block 区间价格线">
                        <button
                          type="button"
                          onClick={() => setShowStructure((v) => !v)}
                          className={cn(
                            "rounded-md border px-2 py-0.5 transition",
                            showStructure ? "border-bull/50 bg-bull-soft text-bull" : "border-border text-text-3"
                          )}
                        >
                          FVG/OB ({activeZonesCount})
                        </button>
                      </WarmTooltip>
                      <WarmTooltip content="标注历史与实时识别的庄家生命周期阶段">
                        <button
                          type="button"
                          onClick={() => setShowManipMarkers((v) => !v)}
                          className={cn(
                            "rounded-md border px-2 py-0.5 transition",
                            showManipMarkers ? "border-accent/50 bg-accent-soft text-accent-text" : "border-border text-text-3"
                          )}
                        >
                          庄家标注 ({markers.length})
                        </button>
                      </WarmTooltip>
                    </div>

                    <div className="relative min-h-[270px] flex-1 overflow-hidden rounded-xl border border-border bg-surface">
                      {candles.length > 0 ? (
                        <>
                          <DeskChart candles={candles} priceLines={priceLines} markers={markers} volume />
                          {lastBar && (
                            <div className="pointer-events-none absolute left-2.5 top-2 z-10 flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card/85 px-2 py-1 font-mono text-[10px] text-text-2 backdrop-blur-md">
                              <span>O <strong className="text-text">{lastBar.open}</strong></span>
                              <span>H <strong className="text-bull">{lastBar.high}</strong></span>
                              <span>L <strong className="text-bear">{lastBar.low}</strong></span>
                              <span>C <strong className="text-accent-text">{lastBar.close}</strong></span>
                            </div>
                          )}
                        </>
                      ) : candlesQ.isLoading ? (
                        <div className="flex h-full items-center justify-center">
                          <LatticeLoader pattern="dots" color="#e5a93c" label={`SYNCING ${symbol}`} />
                        </div>
                      ) : (
                        <div className="relative flex h-full flex-col items-center justify-center p-4 text-center">
                          <Topography color="#e5a93c" lineCount={10} lineWidth={1} opacity={0.18} speed={0.3} elevation={1} mouseInteraction={false} />
                          <div className="relative z-10 rounded-xl border border-border bg-card/90 p-4">
                            <div className="font-display text-[13px] font-bold text-text">{symbol} 公开 K 线暂不可用</div>
                            <p className="mt-1 text-[11px] text-text-2">不影响左侧多标的筛选与组合回测；接入交易所密钥可查看实时分时结构。</p>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1 font-mono text-[10.5px]">
                      <div className="rounded-lg border border-border bg-surface px-2.5 py-1.5">
                        <div className="text-text-3">市场体制</div>
                        <div className="mt-0.5 font-semibold text-text">{structure?.market_regime ?? "识别中"}</div>
                      </div>
                      <div className="rounded-lg border border-border bg-surface px-2.5 py-1.5">
                        <div className="text-text-3">实盘 / Paper 敞口</div>
                        <div className="mt-0.5 font-semibold text-accent-text">
                          {book?.positions.length ?? 0} 实盘 · {openPapers.length} Paper
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {inspectorTab === "signals" && (
                  <div className="space-y-2.5">
                    {openPapers.length > 0 && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-accent-text">
                          <span>运行中 Paper 跟踪 ({openPapers.length})</span>
                          <StatusMark status="running" size={11} color="#e5a93c" />
                        </div>
                        {openPapers.map((p) => {
                          const hasBounds = p.stop_loss != null && p.take_profit != null && p.take_profit !== p.stop_loss;
                          const minBound = hasBounds ? Math.min(p.stop_loss!, p.take_profit!) : p.entry_price * 0.96;
                          const maxBound = hasBounds ? Math.max(p.stop_loss!, p.take_profit!) : p.entry_price * 1.08;
                          const range = Math.max(1e-9, maxBound - minBound);
                          const currEst = p.entry_price * (1 + (p.side === "short" ? -1 : 1) * (p.pnl_pct / 100));
                          const entryPos = Math.min(94, Math.max(6, ((p.entry_price - minBound) / range) * 100));
                          const currPos = Math.min(96, Math.max(4, ((currEst - minBound) / range) * 100));
                          return (
                            <div key={p.id} className="rounded-lg border border-accent/35 bg-accent-soft/45 p-2.5 font-mono text-[11px]">
                              <div className="flex items-center justify-between">
                                <span className="font-semibold text-text">{p.symbol} · {p.side.toUpperCase()}</span>
                                <span className={cn("tnum font-bold", p.pnl_pct >= 0 ? "text-bull" : "text-bear")}>
                                  {p.pnl_pct >= 0 ? "+" : ""}{p.pnl_pct.toFixed(2)}%
                                </span>
                              </div>
                              {/* Visual SL -> Entry -> Current -> TP Risk Corridor */}
                              <div className="mt-2 space-y-1">
                                <div className="relative h-2 w-full rounded-full bg-card/90 ring-1 ring-border">
                                  <span
                                    className="absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-border bg-text-2"
                                    style={{ left: `${entryPos}%` }}
                                    title={`入场 ${p.entry_price}`}
                                  />
                                  <span
                                    className={cn(
                                      "absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-card",
                                      p.pnl_pct >= 0 ? "bg-bull" : "bg-bear"
                                    )}
                                    style={{ left: `${currPos}%` }}
                                    title={`当前估值 ${currEst.toFixed(2)}`}
                                  />
                                </div>
                                <div className="tnum flex items-center justify-between text-[9.5px] text-text-3">
                                  <span>SL {p.stop_loss ?? "—"}</span>
                                  <span>入场 {p.entry_price}</span>
                                  <span>TP {p.take_profit ?? "—"}</span>
                                </div>
                              </div>
                              <div className="mt-2 flex justify-end">
                                <FuseButton
                                  size="sm"
                                  label="按市价平仓结算"
                                  undoLabel="撤回"
                                  doneLabel="已结算"
                                  color="var(--accent-text)"
                                  background="var(--card)"
                                  fuseColor="var(--accent)"
                                  undoWindow={1800}
                                  commitOn="fuseEnd"
                                  disabled={closePaperMut.isPending}
                                  onCommit={() =>
                                    closePaperMut.mutate(
                                      { signalId: p.signal_id },
                                      { onSuccess: () => notify("Paper 仓位已结算", `${p.symbol} 已计入战绩榜`, "bull") }
                                    )
                                  }
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <div className="font-mono text-[10px] uppercase tracking-wider text-text-3">
                      待决策信号队列 ({actionableSignals.length})
                    </div>
                    {actionableSignals.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-border p-4 text-center text-[12px] text-text-3">
                        暂无待决策信号。可在左侧机会矩阵点击 +Paper，或在投研室发布 AI 信号。
                      </div>
                    ) : (
                      actionableSignals.map((sig) => (
                        <div key={sig.id} className="space-y-2 rounded-lg border border-border bg-surface p-2.5">
                          <div className="flex items-center justify-between font-mono text-[11px]">
                            <span className="font-semibold text-text">{sig.symbol} · {sig.direction.toUpperCase()}</span>
                            <span className="rounded bg-card px-1.5 py-0.5 text-[10px] text-accent-text">{sig.source_type}</span>
                          </div>
                          <div className="flex gap-1.5">
                            <VoltButton
                              size="sm"
                              disabled={observeMut.isPending || transitionMut.isPending}
                              onClick={() => handleQuickPaper(sig.id, sig.status)}
                            >
                              <Play className="size-3" /> Paper 跟踪
                            </VoltButton>
                            <VoltButton size="sm" variant="ghost" onClick={() => navigate("/factory?tab=compose")}>
                              建策略
                            </VoltButton>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {inspectorTab === "hotspots" && (
                  <div className="space-y-2">
                    {(hotspots?.items ?? []).length === 0 ? (
                      <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border p-6 text-center text-[12px] text-text-3">
                        <Flame className="size-5 text-accent-text" />
                        <span>暂无实时突发热点或 X 推送</span>
                        <Link to="/settings?tab=connections" className="font-mono text-[11px] text-accent-text hover:underline">
                          去配 CryptoPanic / X →
                        </Link>
                      </div>
                    ) : (
                      (hotspots?.items ?? []).slice(0, 12).map((h) => {
                        const tk = h.tickers?.[0];
                        return (
                          <div key={h.id} className="space-y-1.5 rounded-lg border border-border bg-surface p-2.5">
                            <div className="flex items-center justify-between font-mono text-[10px]">
                              <span className="rounded bg-card px-1.5 py-0.5 text-accent-text">{h.source}</span>
                              <span className={h.sentiment_score >= 0.15 ? "text-bull" : h.sentiment_score <= -0.15 ? "text-bear" : "text-text-3"}>
                                热度 {h.heat_score.toFixed(0)} · {h.sentiment_label}
                              </span>
                            </div>
                            <p className="line-clamp-2 text-[12px] leading-snug text-text">{h.title}</p>
                            {tk && (
                              <div className="flex items-center justify-between pt-1 font-mono text-[10px]">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const s = tk.includes("/") ? tk : `${tk}/USDT`;
                                    setSymbol(s);
                                    setInspectorTab("chart");
                                  }}
                                  className="text-accent-text hover:underline"
                                >
                                  +${tk} 查结构
                                </button>
                                <div className="flex items-center gap-2.5">
                                  <button
                                    type="button"
                                    onClick={() => navigate(`/factory?tab=compose&keyword=${encodeURIComponent(tk)}`)}
                                    className="font-semibold text-accent-text hover:underline"
                                  >
                                    用此搭策略 →
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => navigate(`/research?tab=ai&symbol=${encodeURIComponent(`${tk}/USDT`)}`)}
                                    className="inline-flex items-center gap-0.5 text-text-2 hover:text-text"
                                  >
                                    <Sparkles className="size-2.5" /> AI 评
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            </VoltCard>
          </div>
        </div>
      )}
    </div>
  );
}
