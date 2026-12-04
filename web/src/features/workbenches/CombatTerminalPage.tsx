import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import {
  Activity,
  ArrowRight,
  BarChart3,
  Brain,
  CheckSquare,
  Flame,
  Layers,
  Play,
  Radar,
  Search,
  Sparkles,
  Square,
  TrendingUp,
} from "lucide-react";
import BorderGlow from "@/components/BorderGlow";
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
import {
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
  useRunMarketScan,
  useScannerHits,
  useScannerPresets,
  useSignals,
  useSignalSourceStats,
  useSignalTransition,
} from "@/lib/hooks";
import { currencyPrefixForSymbol, symbolMatchesMarket, useMarketScope } from "@/lib/market";
import { useQuantFlow } from "@/lib/quantFlow";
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
  const { market, meta, sector, sectorMeta, setSector, activeBasket } = useMarketScope();
  const { flow, cleanBasket, setBasket, toggleBasketSymbol } = useQuantFlow();

  const [tab, setTab] = useUrlTab("combat", TABS);
  const [scanPreset, setScanPreset] = useState<string>("volume_surge");
  const [lastScan, setLastScan] = useState<MarketScanResponse | null>(null);
  const [expandAllSectors, setExpandAllSectors] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<"chart" | "signals" | "hotspots">("chart");
  const [symbol, setSymbol] = useState(sectorMeta?.benchmarkSymbol || meta.defaultSymbol);
  const [customPair, setCustomPair] = useState("");
  const [timeframe, setTimeframe] = useState("15m");
  const [showStructure, setShowStructure] = useState(true);
  const [showManipMarkers, setShowManipMarkers] = useState(true);

  useEffect(() => {
    setSymbol(sectorMeta?.benchmarkSymbol || activeBasket[0] || meta.defaultSymbol);
    setLastScan(null);
  }, [market, sector, sectorMeta, activeBasket, meta.defaultSymbol]);

  const { data: dash } = useDashboard();
  const { data: kpis } = useDashboardKPIs();
  const { data: sourceStats } = useSignalSourceStats();
  const { data: scores } = useManipulationScores();
  const { data: manipCases } = useManipulationCases(false);
  const { data: hotspots } = useHotspotsFeed(undefined, undefined);
  const { data: structure } = useMarketStructure(symbol, timeframe);
  const { data: signals } = useSignals();
  const { data: paperResp } = usePaperSignalPositions("open", false);
  const { data: book } = useOrdersPositions();

  const marketScanMut = useRunMarketScan();
  const promoteHitMut = usePromoteScannerHit();
  const { data: scannerPresetsResp } = useScannerPresets();
  const { data: scannerHitsResp } = useScannerHits(scanPreset, 30, market, sector);
  const observeMut = useObservePaper();
  const transitionMut = useSignalTransition();
  const closePaperMut = useClosePaperSignal();

  const snapshotQ = useQuery({
    queryKey: ["combat", "universe-snapshot", market, sector],
    queryFn: () => {
      const qs = new URLSearchParams({
        market_id: market,
        sector_id: sector,
        allow_offline_benchmark: "true",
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
    staleTime: 25_000,
    refetchInterval: 45_000,
  });

  const triggerFullMarketScan = (allowOffline = true) => {
    marketScanMut.mutate(
      {
        preset_id: scanPreset,
        market_id: market,
        sector_id: sector,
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

    const seen = new Set<string>();
    const out: ScannerHitItem[] = [];
    for (const item of candidatePool) {
      const mktOk = market === "all" || item.market_id === market || symbolMatchesMarket(item.symbol, market);
      const secOk = sector === "all" || !item.sector_id || item.sector_id === sector;
      if (!mktOk || !secOk || seen.has(item.symbol)) continue;
      seen.add(item.symbol);
      const persisted = hitBySym.get(item.symbol);
      out.push({
        ...item,
        id: item.id ?? persisted?.id,
        score: item.score ?? persisted?.score ?? Math.min(96, Math.max(45, 52 + (item.volume_ratio - 1) * 14)),
      });
    }
    return out;
  }, [lastScan, scanPreset, snapshotQ.data, scannerHitsResp, market, sector]);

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
    if (!flow.basketSymbols.includes(next)) {
      toggleBasketSymbol(next);
    }
    setCustomPair("");
  };

  const proceedToRadarStep = () => {
    if (flow.basketSymbols.length === 0 && screenerRows.length > 0) {
      setBasket(screenerRows.slice(0, 5).map((r) => r.symbol));
    }
    navigate("/radar");
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <WorkbenchTabBar
        eyebrow="STEP 1 · MARKET DISCOVERY"
        title="作战终端"
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "combat", label: "全市场发现与选池", badge: screenerRows.length, icon: Layers },
          { id: "radar", label: "全景雷达排雷", badge: scopedScores.length, icon: Radar },
          { id: "structure", label: "SMC 多周期结构", icon: TrendingUp },
        ]}
        trailing={
          <div className="flex flex-wrap items-center gap-2">
            <VoltButton
              size="sm"
              variant="secondary"
              disabled={marketScanMut.isPending}
              onClick={() => triggerFullMarketScan(true)}
            >
              <Radar className="size-3.5" />
              {marketScanMut.isPending ? "扫描中…" : "扫描更新全市场"}
            </VoltButton>
            <SpecularButton size="sm" tint="#e5a93c" tintOpacity={0.32} onClick={proceedToRadarStep}>
              <span>送入 Step 2 雷达排雷 ({cleanBasket.length})</span>
              <ArrowRight className="size-3.5" />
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
          {/* 顶部 4 维简洁全景状态卡（Zen 模式下隐藏） */}
          <AnimatePresence initial={false}>
            {!zenMode && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.2 }}
                className="shrink-0 overflow-hidden"
              >
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  <BorderGlow
                    glowColor="40 76 57"
                    backgroundColor={isDark ? "#0f1218" : "#ffffff"}
                    borderRadius={12}
                  >
                    <div className="flex items-center justify-between gap-2 p-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.08em] text-text-2">
                          <span className="truncate">市场宽度 · {sectorMeta ? sectorMeta.shortName : meta.shortLabel}</span>
                          <span className={cn("font-semibold", (breadth?.avg_change_pct ?? 0) >= 0 ? "text-bull" : "text-bear")}>
                            {(breadth?.avg_change_pct ?? 0) >= 0 ? "+" : ""}
                            {(breadth?.avg_change_pct ?? 0).toFixed(2)}%
                          </span>
                        </div>
                        <div className="tnum mt-1 flex items-baseline gap-2 font-display text-xl font-bold text-text">
                          <span>{breadth?.adv_ratio_pct?.toFixed(1) ?? "0.0"}%</span>
                          <span className="font-mono text-[11px] font-semibold text-bull">
                            {breadth?.advancers ?? 0}↑ / {breadth?.decliners ?? 0}↓
                          </span>
                        </div>
                        <div className="mt-0.5 truncate font-mono text-[10.5px] text-text-2">
                          领涨：{breadth?.top_sector ?? "待刷新"} · {breadth?.total ?? 0} 标的
                        </div>
                      </div>
                      <div className="hidden w-14 shrink-0 flex-col items-end gap-1 sm:flex">
                        <div className="flex h-2 w-full overflow-hidden rounded-full bg-surface">
                          <div className="h-full bg-[#14c878]" style={{ width: `${Math.max(8, breadth?.adv_ratio_pct ?? 50)}%` }} />
                          <div className="h-full flex-1 bg-[#ef455a]/75" />
                        </div>
                        <span className="font-mono text-[9.5px] text-text-3">
                          ${((breadth?.total_volume_24h ?? 0) / 1e9).toFixed(1)}B
                        </span>
                      </div>
                    </div>
                  </BorderGlow>

                  <SpotlightCard
                    className="obsidian-hairline rounded-xl border border-border bg-card p-3"
                    spotlightColor="rgba(229, 169, 60, 0.14)"
                  >
                    <div className="flex items-center justify-between font-mono text-[10.5px] uppercase tracking-[0.08em] text-text-2">
                      <span>工作流篮子 (FLOW BASKET)</span>
                      <StatusMark status="running" size={11} color="#14c878" />
                    </div>
                    <div className="tnum mt-1 flex items-baseline gap-2 font-display text-xl font-bold text-bull">
                      <span>{cleanBasket.length} 只净池标的</span>
                      {flow.excludedSymbols.length > 0 && (
                        <span className="font-mono text-[11px] text-warn">已剔除 {flow.excludedSymbols.length}</span>
                      )}
                    </div>
                    <div className="mt-0.5 truncate font-mono text-[10.5px] text-text-2">
                      {cleanBasket.slice(0, 3).join(", ") || "勾选下表标的入池"}
                      {cleanBasket.length > 3 ? ` 等` : ""}
                    </div>
                  </SpotlightCard>

                  <SpotlightCard
                    className="obsidian-hairline rounded-xl border border-border bg-card p-3"
                    spotlightColor="rgba(20, 200, 120, 0.12)"
                  >
                    <div className="flex items-center justify-between font-mono text-[10.5px] uppercase tracking-[0.08em] text-text-2">
                      <span>账户净值 &amp; Paper 战绩</span>
                      <Link to="/research?tab=signals" className="text-accent-text hover:underline">
                        战绩榜 →
                      </Link>
                    </div>
                    <div className="tnum mt-1 flex items-baseline gap-2 font-display text-xl font-bold text-text">
                      <CountUp to={equity} from={0} prefix="$" decimals={2} />
                      <span className={cn("font-mono text-xs font-semibold", totalPnl >= 0 ? "text-bull" : "text-bear")}>
                        {totalPnl >= 0 ? "+" : ""}
                        {totalPnl.toFixed(2)}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate font-mono text-[10.5px] text-text-2">
                      Sharpe {sharpe.toFixed(2)} · Paper {openPapers.length} 笔 ({avgPaperWin.toFixed(0)}%)
                    </div>
                  </SpotlightCard>

                  <div className="obsidian-hairline flex flex-col justify-between rounded-xl border border-accent/35 bg-accent-soft/35 p-3">
                    <div className="flex items-center justify-between font-mono text-[10.5px] uppercase tracking-[0.08em] text-accent-text">
                      <span>闭环直通车 · NEXT STEP</span>
                      <span>{snapshotQ.data?.source_mode === "live_exchange" ? "LIVE" : "BENCHMARK"}</span>
                    </div>
                    <div className="mt-1 text-[12px] font-semibold text-text">
                      {flow.researchVerdict
                        ? `AI 结论已就绪 (${flow.researchVerdict.rating})`
                        : flow.radarAudited
                        ? "已完成排雷，去 Step 3 AI 论证"
                        : "选好行业与篮子后，送入雷达排雷"}
                    </div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={proceedToRadarStep}
                        className="rounded-md bg-accent px-2.5 py-1 font-mono text-[10.5px] font-bold text-on-accent transition hover:brightness-110"
                      >
                        ② 雷达排雷 →
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate("/factory?tab=backtest&universe=1")}
                        className="rounded-md border border-border bg-card px-2.5 py-1 font-mono text-[10.5px] font-semibold text-text hover:border-accent/50"
                      >
                        ④ 直接组合回测
                      </button>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* 2栏不对称工作区：左/中 行业热力与筛选器列表 | 右 联动标的 K 线与行动抽屉 */}
          <div className="grid min-h-0 flex-1 grid-cols-1 items-stretch gap-3.5 xl:grid-cols-[minmax(0,1.58fr)_400px] 2xl:grid-cols-[minmax(0,1.72fr)_440px]">
            {/* 左/中主区：Koyfin 风格全市场行业热力图 + 多资产筛选表格 */}
            <VoltCard voltBorder className="flex min-h-[520px] flex-col overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <BarChart3 className="size-4 text-accent-text" />
                  <span className="font-display text-[13.5px] font-bold text-text">
                    {sectorMeta ? `${meta.shortLabel} · ${sectorMeta.name}` : `${meta.label} · 行业轮动与筛选器`}
                  </span>
                  {sector !== "all" && (
                    <button
                      type="button"
                      onClick={() => setSector("all")}
                      className="rounded-md border border-accent/40 bg-accent-soft px-2 py-0.5 font-mono text-[10px] font-semibold text-accent-text"
                    >
                      查看全部行业 ×
                    </button>
                  )}
                </div>

                {/* Preset Pills + Quick Search */}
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
                      <span>行业/赛道热力分布 (点击过滤，自动聚焦对应行业筛选器)</span>
                      <div className="flex items-center gap-2">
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

                {/* Zone B: Koyfin 风格高精度筛选表格 (勾选组成 Flow Basket，行点击联动右栏 K 线) */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-text">
                        多标的筛选矩阵 ({screenerRows.length} 只入围 · 已入篮 {flow.basketSymbols.length} 只)
                      </span>
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-2 top-1/2 size-3 -translate-y-1/2 text-text-3" />
                        <input
                          value={customPair}
                          onChange={(e) => setCustomPair(e.target.value)}
                          onKeyDown={(e) => e.key === "Enter" && applyCustomPair()}
                          placeholder={`+ 自定义标的 (回车入篮)`}
                          className="w-44 rounded-lg border border-border bg-surface py-1 pl-6 pr-2 font-mono text-[10.5px] text-text outline-none focus:border-accent"
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10.5px]">
                      <button
                        type="button"
                        onClick={() => setBasket(screenerRows.slice(0, 5).map((r) => r.symbol))}
                        className="rounded-md border border-border bg-surface px-2.5 py-1 text-text-2 hover:border-accent/45 hover:text-text"
                      >
                        选当前 Top-5 入篮
                      </button>
                      <button
                        type="button"
                        onClick={() => setBasket(screenerRows.slice(0, 10).map((r) => r.symbol))}
                        className="rounded-md border border-border bg-surface px-2.5 py-1 text-text-2 hover:border-accent/45 hover:text-text"
                      >
                        选 Top-10
                      </button>
                      <button
                        type="button"
                        onClick={proceedToRadarStep}
                        className="rounded-md border border-accent/45 bg-accent-soft px-2.5 py-1 font-semibold text-accent-text hover:brightness-110"
                      >
                        带篮子去雷达排雷 →
                      </button>
                    </div>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-border bg-card">
                    <table className="w-full text-left font-mono text-[11.5px]">
                      <thead>
                        <tr className="border-b border-border bg-surface/65 text-[10px] uppercase tracking-[0.06em] text-text-3">
                          <th className="w-9 px-3 py-2">入篮</th>
                          <th className="px-3 py-2">标的</th>
                          <th className="px-3 py-2">所属行业</th>
                          <th className="px-3 py-2 text-right">最新价</th>
                          <th className="px-3 py-2 text-right">24h 涨跌</th>
                          <th className="px-3 py-2 text-right">24h 成交额</th>
                          <th className="px-3 py-2 text-right">量比</th>
                          <th className="px-3 py-2 text-right">评分</th>
                          <th className="px-3 py-2 text-right">操作</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/50">
                        {screenerRows.slice(0, 18).map((item) => {
                          const checked = flow.basketSymbols.includes(item.symbol);
                          const isExcluded = flow.excludedSymbols.includes(item.symbol);
                          const isSelected = symbol === item.symbol;
                          const bull = item.change_24h_pct >= 0;
                          const pfx = currencyPrefixForSymbol(item.symbol);
                          return (
                            <tr
                              key={`${item.market_id}:${item.symbol}`}
                              onClick={() => {
                                setSymbol(item.symbol);
                                setInspectorTab("chart");
                              }}
                              className={cn(
                                "cursor-pointer transition-colors",
                                isSelected ? "bg-accent-soft/45" : "hover:bg-surface-hover"
                              )}
                            >
                              <td
                                className="px-3 py-2"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleBasketSymbol(item.symbol);
                                }}
                              >
                                {checked ? (
                                  <CheckSquare className="size-3.5 text-accent-text" />
                                ) : (
                                  <Square className="size-3.5 text-text-3" />
                                )}
                              </td>
                              <td className="px-3 py-2 font-bold text-text">
                                <div className="flex items-center gap-1.5">
                                  <span>{item.symbol}</span>
                                  {isExcluded && (
                                    <span className="rounded bg-bear/15 px-1 py-0.5 text-[9px] font-semibold text-bear">
                                      雷达隔离
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="px-3 py-2 text-[10.5px] text-text-2">
                                {item.sector_name || item.market_id}
                              </td>
                              <td className="tnum px-3 py-2 text-right text-text">
                                {pfx}
                                {item.price < 1
                                  ? item.price.toFixed(5)
                                  : item.price.toLocaleString("en-US", { maximumFractionDigits: 2 })}
                              </td>
                              <td className={cn("tnum px-3 py-2 text-right font-semibold", bull ? "text-bull" : "text-bear")}>
                                {bull ? "+" : ""}
                                {item.change_24h_pct.toFixed(2)}%
                              </td>
                              <td className="tnum px-3 py-2 text-right text-text-2">
                                {pfx}
                                {(item.quote_volume_24h / 1e6).toFixed(0)}M
                              </td>
                              <td className="tnum px-3 py-2 text-right text-text-2">
                                {item.volume_ratio.toFixed(1)}x
                              </td>
                              <td className="tnum px-3 py-2 text-right font-bold text-accent-text">
                                {Number(item.score ?? 0).toFixed(0)}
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
                                            onSuccess: (r) =>
                                              notify("已开启 Paper 模拟", `${r.symbol} 已加入模拟跟踪`, "bull"),
                                          }
                                        )
                                      }
                                      className="text-bull hover:underline"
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

            {/* 右侧同步检查器：K线结构精查 / 信号与Paper / 热点X */}
            <VoltCard spotlight className="flex min-h-[480px] flex-col overflow-hidden">
              <div className="space-y-2 border-b border-border p-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-text-2">
                    右侧联动检视器 · {symbol}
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
                    { value: "chart", label: "K线结构精查" },
                    { value: "signals", label: `信号/Paper (${openPapers.length + actionableSignals.length})` },
                    { value: "hotspots", label: `热点X (${hotspots?.items?.length ?? 0})` },
                  ]}
                  value={inspectorTab}
                  onChange={(v) => setInspectorTab(v as "chart" | "signals" | "hotspots")}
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
                            showStructure ? "border-[#14c878]/50 bg-[#14c878]/10 text-bull" : "border-border text-text-3"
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
                        {openPapers.map((p) => (
                          <div key={p.id} className="rounded-lg border border-accent/35 bg-accent-soft/45 p-2.5 font-mono text-[11px]">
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
                                    { onSuccess: () => notify("Paper 仓位已结算", `${p.symbol} 已计入战绩榜`, "bull") }
                                  )
                                }
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="font-mono text-[10px] uppercase tracking-wider text-text-3">
                      待决策信号队列 ({actionableSignals.length})
                    </div>
                    {actionableSignals.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-border p-4 text-center text-[12px] text-text-3">
                        暂无待决策信号。可将左侧扫描命中标的 +Paper，或在 Step 3 AI 投研后一键发布信号。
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
                                    if (!flow.basketSymbols.includes(s)) toggleBasketSymbol(s);
                                    setInspectorTab("chart");
                                  }}
                                  className="text-accent-text hover:underline"
                                >
                                  +${tk} 入篮并查看
                                </button>
                                <button
                                  type="button"
                                  onClick={() => navigate(`/research?tab=ai&symbol=${encodeURIComponent(`${tk}/USDT`)}`)}
                                  className="inline-flex items-center gap-0.5 text-text-2 hover:text-text"
                                >
                                  <Sparkles className="size-2.5" /> AI 评估
                                </button>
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
