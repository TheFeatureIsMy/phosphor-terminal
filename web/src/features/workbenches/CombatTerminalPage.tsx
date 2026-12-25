import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import type { DeskCandle, DeskMarker, DeskPriceLine } from "@/components/desk/DeskChart";
import { AutomationPipelineRail } from "@/features/combat/AutomationPipelineRail";
import { CombatTopBar } from "@/features/combat/CombatTopBar";
import { OpportunityMatrixPanel, type OpportunityRow } from "@/features/combat/OpportunityMatrixPanel";
import { QuantPortfolioHero } from "@/features/combat/QuantPortfolioHero";
import { SymbolChartDrawer, type DrawerTab } from "@/features/combat/SymbolChartDrawer";
import { api } from "@/lib/api";
import { useMarketTickStream } from "@/lib/useMarketStream";
import {
  useBootstrapScannerProfiles,
  useClosePaperSignal,
  useDashboard,
  useDashboardKPIs,
  useDeleteScannerProfile,
  useEquityCurve,
  useExecutionCenter,
  useHotspotsFeed,
  useManipulationCases,
  useManipulationScores,
  useMarketStructure,
  useObservePaper,
  useOrdersPositions,
  usePaperSignalPositions,
  usePromoteScannerHit,
  useRefreshPaperPositions,
  useRiskOverview,
  useRunMarketScan,
  useScannerHits,
  useScannerPresets,
  useScannerProfiles,
  useSignals,
  useSignalSourceStats,
  useSignalTransition,
} from "@/lib/hooks";
import { getSectorMeta, inferMarketFromSymbol, symbolMatchesMarket, useMarketScope } from "@/lib/market";
import { useThesisStore } from "@/lib/thesisStore";
import { useToast } from "@/lib/toast";
import type { MarketBreadthSummary, MarketScanResponse, ScannerHitItem, SectorHeatmapEntry } from "@/lib/types";
import { useZenMode } from "@/lib/zen";
import { useTheme } from "@/theme/ThemeProvider";

const STAGE_STYLE: Record<
  string,
  { label: string; color: string; position: DeskMarker["position"]; shape: DeskMarker["shape"] }
> = {
  accumulate: { label: "吸筹", color: "#0052ff", position: "belowBar", shape: "circle" },
  accumulating: { label: "吸筹", color: "#0052ff", position: "belowBar", shape: "circle" },
  markup: { label: "拉盘", color: "#00a86b", position: "belowBar", shape: "arrowUp" },
  distribute: { label: "派发", color: "#d97706", position: "aboveBar", shape: "circle" },
  markdown: { label: "出货", color: "#e5484d", position: "aboveBar", shape: "arrowDown" },
  collapse: { label: "砸盘", color: "#e5484d", position: "aboveBar", shape: "arrowDown" },
  suspected: { label: "疑似", color: "#7c3aed", position: "aboveBar", shape: "square" },
};

function normalizeTickerForMarket(rawTicker: string, market: string): string {
  const tk = rawTicker.trim().toUpperCase();
  if (!tk) return tk;
  if (tk.includes("/") || tk.includes(".")) return tk;
  if (/^\d{4,6}$/.test(tk)) return tk;
  if (market === "a_share" || market === "us_stock" || market === "hk_stock") return tk;
  const inferred = inferMarketFromSymbol(tk);
  if (inferred !== "crypto") return tk;
  return `${tk}/USDT`;
}

export default function CombatTerminalPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const { notify } = useToast();
  const { zenMode } = useZenMode();
  const { isCnPolarity, isCyber } = useTheme();
  const { market, meta } = useMarketScope();
  const {
    demoMode,
    setDemoMode,
    basketSymbols,
    excludedSymbols,
    cleanBasket,
    toggleBasketSymbol,
    setBasketSymbols,
  } = useThesisStore();

  // Redirect legacy /?tab=radar to /radar; open drawer on MTF tab for legacy /?tab=structure
  const rawTab = searchParams.get("tab");
  const [drawerOpen, setDrawerOpen] = useState(() => rawTab === "structure");
  const [drawerTab, setDrawerTab] = useState<DrawerTab>(() => (rawTab === "structure" ? "mtf" : "chart"));

  useEffect(() => {
    if (rawTab === "radar") {
      navigate("/radar", { replace: true });
    } else if (rawTab === "structure") {
      setDrawerTab("mtf");
      setDrawerOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete("tab");
      setSearchParams(next, { replace: true });
    }
  }, [rawTab, navigate, searchParams, setSearchParams]);

  const [scanPreset, setScanPreset] = useState<string>("volume_surge");
  const [localSector, setLocalSector] = useState<string>("all");
  const [lastScan, setLastScan] = useState<MarketScanResponse | null>(null);
  const [symbol, setSymbol] = useState(meta.defaultSymbol);
  const [trackingSymbol, setTrackingSymbol] = useState<string | null>(null);
  const [customPair, setCustomPair] = useState("");
  const [timeframe, setTimeframe] = useState("15m");
  const [showStructure, setShowStructure] = useState(true);
  const [showManipMarkers, setShowManipMarkers] = useState(true);

  const { data: dash } = useDashboard();
  const { data: kpis } = useDashboardKPIs();
  const { data: equityCurve } = useEquityCurve();
  const { data: execution } = useExecutionCenter();
  const { data: riskOverview } = useRiskOverview();
  const { data: signals } = useSignals();
  const { data: paperResp } = usePaperSignalPositions("open", true);
  const { data: sourceStats } = useSignalSourceStats();
  const { data: manipCases } = useManipulationCases(false);
  const { data: manipScores } = useManipulationScores();
  const { data: hotspots } = useHotspotsFeed();
  const { data: structure } = useMarketStructure(symbol, timeframe);
  const { data: book } = useOrdersPositions();
  const { data: scannerPresetsResp } = useScannerPresets();
  const { data: scannerProfilesResp } = useScannerProfiles();
  const { data: scannerHitsResp } = useScannerHits(
    scanPreset,
    60,
    market,
    localSector === "all" ? undefined : localSector
  );

  const marketScanMut = useRunMarketScan();
  const bootstrapScannerMut = useBootstrapScannerProfiles();
  const deleteProfileMut = useDeleteScannerProfile();
  const promoteHitMut = usePromoteScannerHit();
  const transitionMut = useSignalTransition();
  const observeMut = useObservePaper();
  const closePaperMut = useClosePaperSignal();
  const refreshPaperMut = useRefreshPaperPositions();

  // Verified backend contract: GET /api/v2/scanner/snapshot?market_id=...&sector_id=...&allow_offline_benchmark=...
  const snapshotQ = useQuery({
    queryKey: ["combat", "scanner-snapshot", market, localSector, demoMode],
    queryFn: () => {
      const qs = new URLSearchParams({
        market_id: market,
        sector_id: localSector,
        limit: "100",
        allow_offline_benchmark: demoMode ? "true" : "false",
      });
      return api.get<{
        market_id: string;
        sector_id: string;
        source_mode: string;
        total_pairs: number;
        l0_eligible_pairs: number;
        breadth?: MarketBreadthSummary;
        sector_heatmap?: SectorHeatmapEntry[];
        items: Array<{
          symbol: string;
          market_id: string;
          sector_id?: string | null;
          sector_name?: string | null;
          price: number;
          change_24h_pct: number;
          quote_volume_24h: number;
          volume_ratio: number;
        }>;
      }>(`/api/v2/scanner/snapshot?${qs.toString()}`);
    },
    refetchInterval: 15_000,
    retry: false,
  });

  useEffect(() => {
    setSymbol(meta.defaultSymbol);
    setLocalSector("all");
    setLastScan(null);
  }, [market, meta.defaultSymbol]);

  const localSectorMeta = localSector === "all" ? null : getSectorMeta(localSector);
  const marketCcy = market === "a_share" ? "¥" : market === "hk_stock" ? "HK$" : "$";
  const breadth = lastScan?.breadth ?? snapshotQ.data?.breadth;
  const sectorHeatmap = lastScan?.sector_heatmap ?? snapshotQ.data?.sector_heatmap ?? [];

  const marketStream = useMarketTickStream(true);

  const inspectSymbol = (sym: string, tab: DrawerTab = "chart") => {
    setSymbol(sym);
    setDrawerTab(tab);
    setDrawerOpen(true);
  };

  const triggerFullMarketScan = (
    allowFallback: boolean,
    opts?: { presetId?: string; forceRefresh?: boolean; silent?: boolean }
  ) => {
    const targetPreset = opts?.presetId ?? scanPreset;
    const forceRefresh = opts?.forceRefresh ?? true;
    const silent = opts?.silent ?? false;

    marketScanMut.mutate(
      {
        preset_id: targetPreset,
        top_k: 36,
        market_id: market,
        sector_id: localSector === "all" ? undefined : localSector,
        force_refresh: forceRefresh,
        allow_offline_benchmark: allowFallback,
      },
      {
        onSuccess: (res) => {
          setLastScan(res);
          const count = res.hits.length;
          if (count > 0 && !drawerOpen) setSymbol(res.hits[0].symbol);
          if (!silent) {
            const presetLabel =
              scannerPresetsResp?.presets.find((p) => p.id === res.preset_id)?.name ?? res.preset_id;
            notify(
              `因子重算完成 · ${presetLabel}`,
              `扫描 ${res.funnel.total_scanned} 只标的，筛出 ${count} 个高机会候选`,
              count > 0 ? "bull" : "amber"
            );
          }
        },
        onError: (e) => {
          notify(
            silent ? "因子切换重算暂不可用" : "因子重算失败",
            silent
              ? "当前继续展示最新快照排行，可点击「重算」重试"
              : e instanceof Error
              ? e.message
              : "请重试",
            silent ? "amber" : "bear"
          );
        },
      }
    );
  };

  const handleSelectPreset = (nextPreset: string) => {
    setScanPreset(nextPreset);
    // Automatically run a fast cache-backed backend factor score for the chosen preset
    triggerFullMarketScan(demoMode, {
      presetId: nextPreset,
      forceRefresh: false,
      silent: true,
    });
  };

  const opportunityRows = useMemo<OpportunityRow[]>(() => {
    const persistedBySym = new Map<string, ScannerHitItem>();
    for (const h of scannerHitsResp?.items ?? []) {
      if (market === "all" || h.market_id === market || symbolMatchesMarket(h.symbol, market)) {
        if (!persistedBySym.has(h.symbol)) persistedBySym.set(h.symbol, h);
      }
    }

    const baseList =
      lastScan && lastScan.preset_id === scanPreset && lastScan.hits.length > 0
        ? lastScan.hits.map((h) => ({
            id: h.id,
            symbol: h.symbol,
            market_id: h.market_id,
            sector_id: h.sector_id,
            sector_name: h.sector_name,
            price: h.price,
            change_24h_pct: h.change_24h_pct,
            quote_volume_24h: h.quote_volume_24h,
            volume_ratio: h.volume_ratio,
            score: h.score,
            tags: h.tags,
          }))
        : (snapshotQ.data?.items ?? []).map((it) => {
            const persisted = persistedBySym.get(it.symbol);
            const fallbackScore = Math.min(96, Math.max(45, 52 + (it.volume_ratio - 1) * 14));
            return {
              id: persisted?.id,
              symbol: it.symbol,
              market_id: it.market_id,
              sector_id: it.sector_id,
              sector_name: it.sector_name,
              price: it.price,
              change_24h_pct: it.change_24h_pct,
              quote_volume_24h: it.quote_volume_24h,
              volume_ratio: it.volume_ratio,
              score: persisted?.score ?? fallbackScore,
              tags: persisted?.tags,
            };
          });

    const q = customPair.trim().toLowerCase();
    const out: OpportunityRow[] = [];
    for (const item of baseList) {
      if (localSector !== "all" && item.sector_id && item.sector_id !== localSector) continue;
      if (q && !`${item.symbol} ${item.sector_name ?? ""}`.toLowerCase().includes(q)) continue;
      const wsTick = marketStream.ticksBySymbol[item.symbol];
      out.push({
        ...item,
        price: wsTick && wsTick.price > 0 ? wsTick.price : item.price,
        change_24h_pct:
          wsTick && Number.isFinite(wsTick.change_24h_pct) ? wsTick.change_24h_pct : item.change_24h_pct,
      });
    }
    return out;
  }, [
    lastScan,
    scanPreset,
    snapshotQ.data,
    scannerHitsResp,
    market,
    localSector,
    customPair,
    marketStream.ticksBySymbol,
  ]);

  const candlesQ = useQuery({
    queryKey: ["combat", "candles", symbol, timeframe],
    queryFn: () =>
      api.get<{ candles: DeskCandle[] }>(
        `/api/v2/trace/candles?symbol=${encodeURIComponent(symbol)}&timeframe=${encodeURIComponent(timeframe)}`
      ),
    enabled: drawerOpen,
    retry: false,
    refetchInterval: drawerOpen ? 10_000 : false,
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

  const priceLines = useMemo<DeskPriceLine[]>(() => {
    const out: DeskPriceLine[] = [];
    const greenHex = isCyber ? "#00ff9d" : "#3df584";
    const redHex = isCyber ? "#ff3b3b" : "#ff4d6d";
    const entryHex = isCyber ? "#00ff9d" : "#d8ff3d";
    const bullHex = isCnPolarity ? redHex : greenHex;
    const bearHex = isCnPolarity ? greenHex : redHex;
    if (showStructure) {
      for (const z of (structure?.zones ?? []).filter((z) => z.status === "active").slice(0, 5)) {
        const color = z.direction === "bullish" ? bullHex : bearHex;
        const kind = z.direction === "bullish" ? "支撑" : "压力";
        out.push({ price: z.price_top, title: `${kind}上沿`, color });
        out.push({ price: z.price_bottom, title: `${kind}下沿`, color });
      }
    }
    for (const p of (paperResp?.positions ?? []).filter((x) => x.symbol === symbol)) {
      out.push({ price: p.entry_price, title: `模拟入场`, color: entryHex, dashed: false });
      if (p.stop_loss) out.push({ price: p.stop_loss, title: "模拟止损", color: bearHex });
    }
    return out;
  }, [showStructure, structure, paperResp, symbol, isCnPolarity, isCyber]);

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
      const stageKey = c.lifecycle_stage.toLowerCase();
      const greenHex = isCyber ? "#00ff9d" : "#3df584";
      const redHex = isCyber ? "#ff3b3b" : "#ff4d6d";
      const markerColor =
        stageKey === "markup"
          ? isCnPolarity ? redHex : greenHex
          : stageKey === "markdown" || stageKey === "collapse"
          ? isCnPolarity ? greenHex : redHex
          : st.color;
      out.push({
        time: snapTime(tsSec),
        position: st.position,
        color: markerColor,
        shape: st.shape,
        text: `${c.manipulation_type}·${st.label}`,
      });
    }
    return out;
  }, [showManipMarkers, candles, manipCases, symbol, isCnPolarity, isCyber]);

  const actionableSignals = useMemo(
    () =>
      (signals ?? [])
        .filter(
          (s) =>
            (s.status === "pending" || s.status === "active") &&
            (market === "all" || symbolMatchesMarket(s.symbol, market))
        )
        .slice(0, 12),
    [signals, market]
  );

  const openPapers = useMemo(
    () => (paperResp?.positions ?? []).filter((p) => market === "all" || symbolMatchesMarket(p.symbol, market)),
    [paperResp, market]
  );

  const trackedPaperSymbols = useMemo(
    () => new Set(openPapers.map((p) => p.symbol)),
    [openPapers]
  );

  const riskScoreBySymbol = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of manipScores ?? []) {
      const raw = Number(s.manipulation_score ?? 0);
      map[s.symbol] = raw <= 1 ? raw * 100 : raw;
    }
    return map;
  }, [manipScores]);

  const activeRow = useMemo(
    () => opportunityRows.find((r) => r.symbol === symbol),
    [opportunityRows, symbol]
  );

  const activePaperForSymbol = useMemo(
    () => openPapers.find((p) => p.symbol === symbol),
    [openPapers, symbol]
  );

  const stepDrawerSymbol = (delta: -1 | 1) => {
    if (opportunityRows.length === 0) return;
    const idx = opportunityRows.findIndex((r) => r.symbol === symbol);
    const nextIdx =
      idx < 0
        ? 0
        : (idx + delta + opportunityRows.length) % opportunityRows.length;
    setSymbol(opportunityRows[nextIdx].symbol);
  };

  useEffect(() => {
    if (!drawerOpen || opportunityRows.length === 0) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if ((e.altKey && e.key === "ArrowDown") || e.key === "]") {
        e.preventDefault();
        stepDrawerSymbol(1);
      } else if ((e.altKey && e.key === "ArrowUp") || e.key === "[") {
        e.preventDefault();
        stepDrawerSymbol(-1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen, opportunityRows, symbol]);

  const handleUniversalQuickTrack = async (target: OpportunityRow | string) => {
    const sym = typeof target === "string" ? target : target.symbol;
    const rowObj = typeof target === "string" ? opportunityRows.find((r) => r.symbol === target) : target;
    if (trackingSymbol) return;
    setTrackingSymbol(sym);
    try {
      if (rowObj?.id) {
        await promoteHitMut.mutateAsync({ hitId: rowObj.id, openPaper: true });
      } else {
        const expiresAt = new Date(Date.now() + 72 * 3600 * 1000).toISOString();
        const price = rowObj?.price ?? candles[candles.length - 1]?.close ?? 0;
        const created = await api.post<{ id: string }>("/api/v2/signals", {
          source_type: "combat_terminal",
          symbol: sym,
          direction: "long",
          confidence: Math.min(0.95, Math.max(0.55, (rowObj?.score ?? 70) / 100)),
          risk_level: (riskScoreBySymbol[sym] ?? 0) >= 65 ? "high" : "medium",
          expires_at: expiresAt,
          reasoning: `量化指挥台一键模拟跟踪 (${sym})`,
          trigger_condition:
            price > 0
              ? {
                  entry_price: price,
                  stop_loss: Number((price * 0.95).toFixed(price < 1 ? 5 : 2)),
                  take_profit: Number((price * 1.1).toFixed(price < 1 ? 5 : 2)),
                }
              : undefined,
        });
        await transitionMut.mutateAsync({
          id: created.id,
          target_status: "active",
          reason: "combat_quick_track",
        });
        await observeMut.mutateAsync(created.id);
        qc.invalidateQueries({ queryKey: ["signals"] });
        qc.invalidateQueries({ queryKey: ["paper-signals"] });
      }
      notify("已开启模拟跟踪", `${sym} 已加入模拟盯盘，右侧实时追踪盈亏`, "bull");
    } catch (e) {
      notify("开启模拟跟踪失败", e instanceof Error ? e.message : "请重试", "bear");
    } finally {
      setTrackingSymbol(null);
    }
  };

  const equity = dash?.account?.equity ?? 0;
  const totalPnl = kpis?.total_pnl ?? 0;
  const sharpe = kpis?.sharpe_ratio ?? 0;
  const maxDrawdownPct = Number(kpis?.max_drawdown ?? 0);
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
        await transitionMut.mutateAsync({
          id: sigId,
          target_status: "active",
          reason: "combat_terminal_confirm",
        });
      }
      await observeMut.mutateAsync(sigId);
      notify("已开启模拟跟踪", "系统将实时盯盘计算浮动盈亏与止盈止损", "bull");
    } catch (e) {
      notify("开启模拟跟踪失败", e instanceof Error ? e.message : "请重试", "bear");
    }
  };

  const applyCustomPair = () => {
    const clean = customPair.trim().toUpperCase();
    if (!clean) return;
    inspectSymbol(normalizeTickerForMarket(clean, market));
    setCustomPair("");
  };

  const launchUniverseBacktest = () => {
    const chosen =
      cleanBasket.length > 0
        ? cleanBasket
        : opportunityRows
            .map((r) => r.symbol)
            .filter((s) => !excludedSymbols.includes(s))
            .slice(0, 8);
    if (chosen.length > 0) setBasketSymbols(chosen);
    const qs = new URLSearchParams({
      view: "runs",
      universe: "1",
      market,
      sector: localSector,
    });
    if (chosen.length > 0) qs.set("symbols", chosen.join(","));
    navigate(`/factory?${qs.toString()}`);
  };

  const presetList = scannerPresetsResp?.presets ?? [
    { id: "volume_surge", name: "放量突破" },
    { id: "rs_leaders", name: "相对强弱" },
    { id: "funding_squeeze", name: "费率挤压" },
    { id: "oversold_reversal", name: "超卖反抽" },
    { id: "composite", name: "综合榜" },
  ];
  const activeSourceMode = lastScan?.source_mode ?? snapshotQ.data?.source_mode ?? "unavailable";
  const lastUpdatedAt = Math.max(marketStream.lastTickAt, snapshotQ.dataUpdatedAt);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <CombatTopBar
        screenerCount={opportunityRows.length}
        activeSourceMode={activeSourceMode}
        demoMode={demoMode}
        onToggleDemoMode={() => setDemoMode(!demoMode)}
        wsConnected={marketStream.connected}
        lastUpdatedAt={lastUpdatedAt}
        cleanBasketCount={cleanBasket.length}
        excludedCount={excludedSymbols.length}
        onSendToRadar={() => navigate("/radar")}
        onLaunchUniverseBacktest={launchUniverseBacktest}
        profiles={scannerProfilesResp?.items ?? []}
        onBootstrap247={() =>
          bootstrapScannerMut.mutate(
            { autoPaper: true, runNow: true },
            {
              onSuccess: (r) =>
                notify(
                  "24/7 自动巡检已激活",
                  `已启用 ${r.profiles.length} 条巡检计划 · 立即扫描 ${r.scans_executed} 轮并开启模拟盯盘`,
                  "bull"
                ),
              onError: (e) => notify("激活巡检失败", e instanceof Error ? e.message : "请重试", "bear"),
            }
          )
        }
        bootstrapping={bootstrapScannerMut.isPending}
        onDeleteProfile={(profileId, name) =>
          deleteProfileMut.mutate(profileId, {
            onSuccess: () => notify("已停用巡检规则", `「${name}」已从 24/7 自动巡检队列移除`, "amber"),
            onError: (e) => notify("停用失败", e instanceof Error ? e.message : "请重试", "bear"),
          })
        }
        deletingProfile={deleteProfileMut.isPending}
        onRefreshPaper={() =>
          refreshPaperMut.mutate(undefined, {
            onSuccess: (r) =>
              notify("模拟盯盘已刷新", `在跑 ${r.open} · 更新 ${r.updated} · 触发止盈止损 ${r.closed}`, "bull"),
            onError: (e) => notify("刷新失败", e instanceof Error ? e.message : "请重试", "bear"),
          })
        }
        refreshingPaper={refreshPaperMut.isPending}
      />

      <div className="quant-canvas flex min-h-0 flex-1 flex-col">
        {/* HERO STAGE: Quant Account & Running Strategies + Market Temperature & Sector Heat */}
        <AnimatePresence initial={false}>
          {!zenMode && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2 }}
              className="shrink-0 overflow-hidden"
            >
              <QuantPortfolioHero
                market={market}
                scopeLabel={localSectorMeta ? localSectorMeta.shortName : meta.shortLabel}
                marketCcy={marketCcy}
                equity={equity}
                equityCurve={equityCurve ?? []}
                totalPnl={totalPnl}
                sharpe={sharpe}
                maxDrawdownPct={maxDrawdownPct}
                openLivePositionsCount={book?.positions.length ?? 0}
                openPapers={openPapers}
                avgPaperWin={avgPaperWin}
                execution={execution}
                riskOverview={riskOverview}
                breadth={breadth}
                sectorHeatmap={sectorHeatmap}
                localSector={localSector}
                onSelectSector={setLocalSector}
                onSelectSymbol={(sym) => inspectSymbol(sym, "chart")}
                onJumpAI={(target) => navigate(`/research?tab=ai&symbol=${encodeURIComponent(target)}`)}
                onLaunchIdea={(idea) =>
                  navigate(idea ? `/factory?ai=1&idea=${encodeURIComponent(idea)}` : "/factory?ai=1")
                }
              />
            </motion.div>
          )}
        </AnimatePresence>

        {/* MAIN WORKSPACE: Left Cross-Sectional Opportunity Matrix | Right Automated Pipeline Rail */}
        <div className="grid min-h-0 flex-1 grid-cols-1 xl:grid-cols-[minmax(0,1fr)_390px] 2xl:grid-cols-[minmax(0,1fr)_420px]">
          <OpportunityMatrixPanel
            scopeTitle={
              localSectorMeta
                ? `${meta.shortLabel} · ${localSectorMeta.name}机会池`
                : `${meta.label} · 因子机会池`
            }
            localSector={localSector}
            onClearSector={() => setLocalSector("all")}
            presets={presetList}
            scanPreset={scanPreset}
            onSelectPreset={handleSelectPreset}
            rows={opportunityRows}
            activeSymbol={symbol}
            onInspectSymbol={(sym) => inspectSymbol(sym, "chart")}
            customPair={customPair}
            onCustomPairChange={setCustomPair}
            onApplyCustomPair={applyCustomPair}
            basketSymbols={basketSymbols}
            excludedSymbols={excludedSymbols}
            riskScoreBySymbol={riskScoreBySymbol}
            trackedPaperSymbols={trackedPaperSymbols}
            onToggleBasket={toggleBasketSymbol}
            onSetBasket={setBasketSymbols}
            onQuickTrackSymbol={(row) => void handleUniversalQuickTrack(row)}
            trackingSymbol={trackingSymbol}
            onJumpRadar={(sym) => navigate(sym ? `/radar?symbol=${encodeURIComponent(sym)}` : "/radar")}
            onJumpAI={(target) => navigate(`/research?tab=ai&symbol=${encodeURIComponent(target)}`)}
            onLaunchBacktest={launchUniverseBacktest}
            scanning={marketScanMut.isPending}
            isDeepScored={Boolean(lastScan && lastScan.preset_id === scanPreset && lastScan.hits.length > 0)}
            onRescanFactor={() => triggerFullMarketScan(demoMode, { forceRefresh: true, silent: false })}
            loading={snapshotQ.isLoading}
            loadError={
              snapshotQ.isError
                ? snapshotQ.error instanceof Error
                  ? snapshotQ.error.message
                  : "行情快照服务暂不可用"
                : null
            }
            onRetryLoad={() => void snapshotQ.refetch()}
          />

          <AutomationPipelineRail
            openLivePositionsCount={book?.positions.length ?? 0}
            openPapers={openPapers}
            actionableSignals={actionableSignals}
            hotspots={hotspots?.items ?? []}
            onInspectSymbol={(sym) => inspectSymbol(sym, "chart")}
            onQuickPaper={handleQuickPaper}
            quickPaperPending={observeMut.isPending || transitionMut.isPending}
            onClosePaper={(signalId, symName) =>
              closePaperMut.mutate(
                { signalId },
                {
                  onSuccess: () => notify("模拟仓位已结算", `${symName} 已计入战绩榜`, "bull"),
                  onError: (e) => notify("结算失败", e instanceof Error ? e.message : "请重试", "bear"),
                }
              )
            }
            closePaperPending={closePaperMut.isPending}
            onJumpAI={(sym) => navigate(`/research?tab=ai&symbol=${encodeURIComponent(sym)}`)}
            onJumpFactory={(q) => navigate(q ? `/factory?${q}` : "/factory")}
            normalizeTicker={(tk) => normalizeTickerForMarket(tk, market)}
          />
        </div>

        {/* Slide-Over Spacious K-Line & Multi-Timeframe Structure Verification Drawer (ANY symbol) */}
        <SymbolChartDrawer
          open={drawerOpen}
          initialTab={drawerTab}
          symbol={symbol}
          row={activeRow}
          manipulationScore={riskScoreBySymbol[symbol]}
          activePaper={activePaperForSymbol}
          onClose={() => setDrawerOpen(false)}
          onStepSymbol={opportunityRows.length > 1 ? stepDrawerSymbol : undefined}
          timeframe={timeframe}
          onTimeframeChange={setTimeframe}
          candles={candles}
          candlesLoading={candlesQ.isLoading}
          candlesError={candlesQ.isError}
          onRetryCandles={() => void candlesQ.refetch()}
          priceLines={priceLines}
          markers={markers}
          showStructure={showStructure}
          onToggleStructure={() => setShowStructure((v) => !v)}
          showManipMarkers={showManipMarkers}
          onToggleManipMarkers={() => setShowManipMarkers((v) => !v)}
          structure={structure}
          inBasket={basketSymbols.includes(symbol)}
          isBlacklisted={excludedSymbols.includes(symbol)}
          onToggleBasket={toggleBasketSymbol}
          onStartPaper={(sym) => void handleUniversalQuickTrack(sym)}
          startingPaper={trackingSymbol === symbol}
          onJumpRadar={(sym) => {
            setDrawerOpen(false);
            navigate(`/radar?symbol=${encodeURIComponent(sym)}`);
          }}
          onJumpAI={(sym) => {
            setDrawerOpen(false);
            navigate(`/research?tab=ai&symbol=${encodeURIComponent(sym)}`);
          }}
          onCreateStrategy={(idea) => {
            setDrawerOpen(false);
            navigate(`/factory?ai=1&idea=${encodeURIComponent(idea)}`);
          }}
        />
      </div>
    </div>
  );
}
