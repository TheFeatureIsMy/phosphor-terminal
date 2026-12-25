import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { motion } from "motion/react";
import {
  AlertTriangle,
  ArrowRight,
  CandlestickChart,
  CheckCircle2,
  ChevronDown,
  Cpu,
  Download,
  History,
  Minus,
  Pause,
  Play,
  Plus,
  RefreshCcw,
  Shield,
  SlidersHorizontal,
  Square,
  TrendingDown,
  TrendingUp,
  XCircle,
} from "lucide-react";
import { EquityChartV5, type EquityChartHover } from "@/components/charts/EquityChartV5";
import {
  AnimatedNumber,
  SmoothCollapse,
  SpringPillTabs,
} from "@/components/clarity/MotionPrimitives";
import { api } from "@/lib/api";
import { backtestRequestBody } from "@/lib/backtest-request";
import { formatExitReasonCn, formatStatusCn } from "@/lib/format";
import { useBacktestDetail, useControlStrategyRun, useCreateVersion, useValidateDSL } from "@/lib/hooks";
import { inferMarketFromSymbol, useMarketScope } from "@/lib/market";
import { countPassedReadinessChecks } from "@/lib/readinessStatus";
import type { ReadinessCheck } from "@/lib/types";
import { statusTone } from "@/lib/statusTone";
import { useToast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/shell/EmptyState";
import { SymbolIcon } from "@/components/shell/SymbolIcon";
import WarmTooltip from "@/components/WarmTooltip";
import { InteractiveLogicTree, computeDslDiffs } from "./InteractiveLogicTree";
import { PublishFlow } from "./PublishFlow";
import { RunCompareStrip } from "./RunCompareStrip";
import {
  StrategyActivityFeed,
  StrategyBindingsPanel,
  type WorkspaceActivityItem,
  type WorkspaceBindingItem,
} from "./StrategyBindingsPanel";
import { DeepTearsheetPanel, StrategyEvolutionPanel } from "./StudioDeepDiagnostics";
import { TradeReplayDrawer, type BacktestTradeRecord } from "./TradeReplayDrawer";
import {
  RANK_LABEL,
  asProfitFactor,
  asWinRate,
  calcDrawdowns,
  normalizeIntelTab,
  sliceCurve,
  summarizeRule,
  type EquityPt,
  type IntelTab,
  type TimeframeId,
  type VisibleIntelTab,
} from "./studioMetrics";
import { StudioMonthlyHeatmap } from "./StudioMonthlyHeatmap";
import { VersionTimeline, type VersionItem } from "./VersionTimeline";

type ChartMode = "equity" | "dd";
type TicketTab = "tune" | "deploy";

export interface StrategyStudioViewProps {
  strategyId: string;
  strategyName?: string;
  latest: Record<string, unknown> | undefined;
  latestVersionId: string;
  versions: Record<string, unknown>[];
  backtests: Record<string, unknown>[];
  dryruns: Record<string, unknown>[];
  bindings?: WorkspaceBindingItem[];
  activities?: WorkspaceActivityItem[];
  readiness: Record<string, unknown> | undefined;
  initialTicketTab?: TicketTab;
  initialIntelTab?: IntelTab;
  onOpenCanvas: () => void;
  onOpenReadinessDrawer: () => void;
  onOpenRunsLedger?: (runId?: number | null) => void;
}

export function StrategyStudioView({
  strategyId,
  strategyName,
  latest,
  latestVersionId,
  versions,
  backtests,
  dryruns,
  bindings = [],
  activities = [],
  readiness,
  initialTicketTab = "tune",
  initialIntelTab = "pipeline",
  onOpenCanvas,
  onOpenReadinessDrawer,
  onOpenRunsLedger,
}: StrategyStudioViewProps) {
  const qc = useQueryClient();
  const { notify } = useToast();
  const { market, meta } = useMarketScope();
  const controlRun = useControlStrategyRun();

  const baseDsl = (latest?.rule_dsl as Record<string, unknown> | undefined) ?? null;
  const draftStorageKey = strategyId && latestVersionId ? `alphaloop-dsl-draft:${strategyId}:${latestVersionId}` : null;
  const [draftDsl, setDraftDsl] = useState<Record<string, unknown> | null>(() => {
    if (draftStorageKey && typeof window !== "undefined") {
      try {
        const raw = window.sessionStorage.getItem(draftStorageKey);
        if (raw) return JSON.parse(raw) as Record<string, unknown>;
      } catch {
        // ignore storage read error
      }
    }
    return baseDsl ? structuredClone(baseDsl) : null;
  });
  const [undoStack, setUndoStack] = useState<Array<Record<string, unknown>>>([]);
  const [redoStack, setRedoStack] = useState<Array<Record<string, unknown>>>([]);

  useEffect(() => {
    if (draftStorageKey && typeof window !== "undefined") {
      try {
        const raw = window.sessionStorage.getItem(draftStorageKey);
        if (raw) {
          const restored = JSON.parse(raw) as Record<string, unknown>;
          setDraftDsl(restored);
          setUndoStack([]);
          setRedoStack([]);
          return;
        }
      } catch {
        // ignore storage read error
      }
    }
    setDraftDsl(baseDsl ? structuredClone(baseDsl) : null);
    setUndoStack([]);
    setRedoStack([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latestVersionId, draftStorageKey]);

  const applyDraftDsl = (next: Record<string, unknown>) => {
    if (draftDsl) {
      setUndoStack((prev) => [...prev.slice(-29), structuredClone(draftDsl)]);
    }
    setRedoStack([]);
    setDraftDsl(next);
  };

  const handleUndoDsl = () => {
    if (undoStack.length === 0) return;
    const prevDsl = undoStack[undoStack.length - 1];
    if (draftDsl) {
      setRedoStack((r) => [...r.slice(-29), structuredClone(draftDsl)]);
    }
    setUndoStack((u) => u.slice(0, -1));
    setDraftDsl(prevDsl);
  };

  const handleRedoDsl = () => {
    if (redoStack.length === 0) return;
    const nextDsl = redoStack[redoStack.length - 1];
    if (draftDsl) {
      setUndoStack((u) => [...u.slice(-29), structuredClone(draftDsl)]);
    }
    setRedoStack((r) => r.slice(0, -1));
    setDraftDsl(nextDsl);
  };

  useEffect(() => {
    const onUndoKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z") return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.shiftKey) {
        if (redoStack.length > 0) {
          e.preventDefault();
          handleRedoDsl();
        }
      } else if (undoStack.length > 0) {
        e.preventDefault();
        handleUndoDsl();
      }
    };
    window.addEventListener("keydown", onUndoKey);
    return () => window.removeEventListener("keydown", onUndoKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [undoStack, redoStack, draftDsl]);

  const dsl = draftDsl ?? baseDsl;
  const univCfg = (dsl?.universe ?? {}) as Record<string, unknown>;
  const riskCfg = (dsl?.risk ?? {}) as Record<string, unknown>;
  const baseUnivCfg = (baseDsl?.universe ?? {}) as Record<string, unknown>;
  const baseRiskCfg = (baseDsl?.risk ?? {}) as Record<string, unknown>;
  const symbols = useMemo(
    () =>
      Array.isArray(dsl?.symbols) && dsl.symbols.length > 0
        ? (dsl.symbols as unknown[]).map(String)
        : meta.watchSymbols.slice(0, 5),
    [dsl, meta.watchSymbols],
  );

  // Backtest selection (default: latest run) + user-selectable A/B comparison baseline run
  const [selectedRunId, setSelectedRunId] = useState<number | null>(() => {
    const firstId = Number(backtests[0]?.id);
    return Number.isFinite(firstId) && firstId > 0 ? firstId : null;
  });
  const [compareRunId, setCompareRunId] = useState<number | null>(null);
  useEffect(() => {
    const firstId = Number(backtests[0]?.id);
    if (Number.isFinite(firstId) && firstId > 0) {
      setSelectedRunId((prev) =>
        prev != null && backtests.some((b) => Number(b.id) === prev) ? prev : firstId,
      );
    } else {
      setSelectedRunId(null);
    }
  }, [backtests]);

  const defaultPrevRunId = useMemo(() => {
    if (backtests.length < 2) return null;
    const alt = backtests.find((b) => Number(b.id) !== selectedRunId);
    const id = Number(alt?.id);
    return Number.isFinite(id) && id > 0 ? id : null;
  }, [backtests, selectedRunId]);

  const prevRunId = useMemo(() => {
    if (
      compareRunId != null &&
      compareRunId !== selectedRunId &&
      backtests.some((b) => Number(b.id) === compareRunId)
    ) {
      return compareRunId;
    }
    return defaultPrevRunId;
  }, [compareRunId, selectedRunId, backtests, defaultPrevRunId]);

  const { data: btDetailRaw, isLoading: btLoading } = useBacktestDetail(selectedRunId);
  const { data: prevDetailRaw } = useBacktestDetail(prevRunId);
  const btDetail = btDetailRaw as Record<string, unknown> | undefined;
  const prevDetail = prevDetailRaw as Record<string, unknown> | undefined;

  // Chart, Tab & Trade Replay Drawer States
  const [chartMode, setChartMode] = useState<ChartMode>("equity");
  const [tf, setTf] = useState<TimeframeId>("ALL");
  const [showPrevOverlay, setShowPrevOverlay] = useState(true);
  const [chartHover, setChartHover] = useState<EquityChartHover | null>(null);
  const [intelTab, setIntelTab] = useState<VisibleIntelTab>(() => normalizeIntelTab(initialIntelTab));
  const [ticketTab, setTicketTab] = useState<TicketTab>(initialTicketTab);
  const [showAllTrades, setShowAllTrades] = useState(false);
  const [showAdvancedRisk, setShowAdvancedRisk] = useState(false);
  const [replayTradeIdx, setReplayTradeIdx] = useState<number | null>(null);
  const [pollErrors, setPollErrors] = useState(0);
  const [confirmStopDryrunId, setConfirmStopDryrunId] = useState<string | null>(null);

  useEffect(() => {
    setTicketTab(initialTicketTab);
  }, [initialTicketTab]);
  useEffect(() => {
    setIntelTab(normalizeIntelTab(initialIntelTab));
  }, [initialIntelTab]);

  // Inline DSL validation (replaces dead-end Validation Tab)
  const validate = useValidateDSL();
  const [showValDetails, setShowValDetails] = useState(false);
  useEffect(() => {
    if (baseDsl && latestVersionId) {
      validate.mutate(baseDsl);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latestVersionId]);

  // Tactile Ticket Controls — two-way synced with draftDsl (Single Source of Truth!)
  const baseStopPct = Math.max(1, Math.min(30, Math.round(Math.abs(Number(baseRiskCfg.stoploss ?? -0.08)) * 100)));
  const baseSlots = Math.max(1, Math.min(30, Number(baseUnivCfg.max_open_trades ?? baseRiskCfg.max_open_trades ?? 5)));
  const stopPct = Math.max(1, Math.min(30, Math.round(Math.abs(Number(riskCfg.stoploss ?? -0.08)) * 100)));
  const slots = Math.max(1, Math.min(30, Number(univCfg.max_open_trades ?? riskCfg.max_open_trades ?? 5)));
  // Prioritize strategy's own DSL market / primary symbol before falling back to global market scope
  const strategyMarket = useMemo(() => {
    const uMkt = String(univCfg.market_id ?? "").toLowerCase();
    if (uMkt === "a_share" || uMkt === "hk_stock" || uMkt === "us_stock" || uMkt === "crypto") {
      return uMkt;
    }
    const rawSyms = Array.isArray(dsl?.symbols) ? (dsl.symbols as unknown[]).map(String) : [];
    if (rawSyms.length > 0) {
      return inferMarketFromSymbol(rawSyms[0]);
    }
    return market;
  }, [univCfg.market_id, dsl, market]);
  const isEquity = strategyMarket === "a_share" || strategyMarket === "us_stock" || strategyMarket === "hk_stock";
  const defaultCap = isEquity ? 100000 : 10000;
  const [capital, setCapital] = useState(defaultCap);
  const [capitalDraft, setCapitalDraft] = useState(() => String(defaultCap));
  const [stopPctDraft, setStopPctDraft] = useState(() => String(stopPct));
  const [slotsDraft, setSlotsDraft] = useState(() => String(slots));

  useEffect(() => {
    setCapital(defaultCap);
    setCapitalDraft(String(defaultCap));
  }, [defaultCap]);
  useEffect(() => {
    setCapitalDraft(String(capital));
  }, [capital]);
  useEffect(() => {
    setStopPctDraft(String(stopPct));
  }, [stopPct]);
  useEffect(() => {
    setSlotsDraft(String(slots));
  }, [slots]);
  useEffect(() => {
    if (validate.data && !validate.data.valid) {
      setShowAdvancedRisk(true);
      setShowValDetails(true);
    }
  }, [validate.data]);

  const setStopPct = (updater: number | ((v: number) => number)) => {
    if (!dsl) return;
    const nextVal = typeof updater === "function" ? updater(stopPct) : updater;
    const clamped = Math.max(2, Math.min(25, Math.round(nextVal)));
    const clone = structuredClone(dsl);
    clone.risk = { ...((clone.risk as Record<string, unknown>) ?? {}), stoploss: -Number((clamped / 100).toFixed(4)) };
    applyDraftDsl(clone);
  };

  const setSlots = (updater: number | ((v: number) => number)) => {
    if (!dsl) return;
    const nextVal = typeof updater === "function" ? updater(slots) : updater;
    const clamped = Math.max(1, Math.min(25, Math.round(nextVal)));
    const clone = structuredClone(dsl);
    clone.risk = { ...((clone.risk as Record<string, unknown>) ?? {}), max_open_trades: clamped };
    if (clone.universe && typeof clone.universe === "object") {
      clone.universe = { ...(clone.universe as Record<string, unknown>), max_open_trades: clamped };
    }
    applyDraftDsl(clone);
  };

  const dslDiffs = useMemo(() => computeDslDiffs(baseDsl, draftDsl), [baseDsl, draftDsl]);
  const paramsModified = dslDiffs.length > 0;
  const stakeAmount = Math.round(((capital * 0.99) / Math.max(1, slots)) * 100) / 100;

  // Auto-persist unsaved DSL draft in sessionStorage & guard browser reload when modified
  useEffect(() => {
    if (!draftStorageKey || typeof window === "undefined") return;
    try {
      if (paramsModified && draftDsl) {
        window.sessionStorage.setItem(draftStorageKey, JSON.stringify(draftDsl));
      } else {
        window.sessionStorage.removeItem(draftStorageKey);
      }
    } catch {
      // ignore quota errors
    }
  }, [draftStorageKey, paramsModified, draftDsl]);

  useEffect(() => {
    if (!paramsModified) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [paramsModified]);

  // Live Backtest Submission + Polling + Elapsed Timer
  const createVersion = useCreateVersion(strategyId);
  const [starting, setStarting] = useState(false);
  const [universeStarting, setUniverseStarting] = useState(false);
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState<"info" | "bear">("info");
  const [activeJob, setActiveJob] = useState<{
    commandId: string;
    status: string;
    startedAt: number;
    error?: string | null;
  } | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (!activeJob || ["succeeded", "completed", "failed", "cancelled", "timeout"].includes(activeJob.status)) {
      return;
    }
    setElapsedSec(Math.max(0, Math.floor((Date.now() - activeJob.startedAt) / 1000)));
    const t = window.setInterval(() => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - activeJob.startedAt) / 1000)));
    }, 1000);
    return () => window.clearInterval(t);
  }, [activeJob]);

  const refreshWorkspace = () => {
    void qc.invalidateQueries({ queryKey: ["strategies", strategyId, "workspace"] });
    void qc.invalidateQueries({ queryKey: ["backtest", "list"] });
  };

  useEffect(() => {
    if (!activeJob) return;
    if (["succeeded", "completed", "failed", "cancelled", "timeout"].includes(activeJob.status)) return;
    let cancelled = false;
    const poll = async () => {
      try {
        const res = await api.get<{
          command_id: string;
          command_status: string;
          error_message?: string | null;
          backtest_run?: { id: number } | null;
        }>(`/api/v2/backtest/status/${activeJob.commandId}`);
        if (cancelled) return;
        setPollErrors(0);
        const st = res.command_status || "unknown";
        const runId = res.backtest_run?.id ?? null;
        setActiveJob((prev) => ({
          commandId: res.command_id,
          status: st,
          startedAt: prev?.startedAt ?? Date.now(),
          error: res.error_message,
        }));
        if (["succeeded", "completed"].includes(st)) {
          setMessageTone("info");
          setMessage(`回测已完成${runId ? ` (#${runId})` : ""}，主图已刷新。`);
          notify("回测已完成", runId ? `记录 #${runId}` : "结果已更新", "bull");
          if (runId != null) setSelectedRunId(runId);
          refreshWorkspace();
        } else if (["failed", "cancelled", "timeout"].includes(st)) {
          setMessageTone("bear");
          setMessage(`回测失败：${res.error_message || formatStatusCn(st)}`);
          notify("回测失败", res.error_message || formatStatusCn(st), "bear");
          refreshWorkspace();
        }
      } catch {
        if (!cancelled) {
          setPollErrors((c) => c + 1);
        }
      }
    };
    const timer = window.setInterval(() => void poll(), 1500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeJob, strategyId]);

  const buildEffectiveDsl = (): Record<string, unknown> | null => dsl;

  const handleSaveDraftVersion = async () => {
    if (!dsl || !paramsModified) return;
    try {
      const saved = (await createVersion.mutateAsync({
        rule_dsl: dsl,
        created_by: "web-studio-inline",
      })) as { version_no?: number } | undefined;
      if (draftStorageKey && typeof window !== "undefined") {
        try { window.sessionStorage.removeItem(draftStorageKey); } catch { /* ignore */ }
      }
      notify("策略新版本已保存", saved?.version_no ? `v${saved.version_no} 已生效` : "已生成新版本", "bull");
      refreshWorkspace();
    } catch (err) {
      notify("保存新版本失败", err instanceof Error ? err.message : "请检查规则参数", "bear");
    }
  };

  const handleStartBacktest = async () => {
    if (!latestVersionId || !dsl) return;
    setStarting(true);
    setMessage("");
    try {
      let targetVersionId = latestVersionId;
      const effectiveDsl = buildEffectiveDsl() ?? dsl;
      if (paramsModified) {
        const saved = (await createVersion.mutateAsync({
          rule_dsl: effectiveDsl,
          created_by: "web-studio",
        })) as { id?: string } | undefined;
        if (saved?.id) targetVersionId = saved.id;
        if (draftStorageKey && typeof window !== "undefined") {
          try { window.sessionStorage.removeItem(draftStorageKey); } catch { /* ignore */ }
        }
      }
      const res = await api.post<{ command_id: string; status: string }>(
        "/api/v2/backtest",
        backtestRequestBody({
          dsl: effectiveDsl,
          strategyVersionId: targetVersionId,
          symbols: symbols.length > 0 ? symbols : [meta.defaultSymbol],
          initialCapital: capital,
          maxOpenTrades: slots,
          stakeAmount,
        }),
      );
      setActiveJob({ commandId: res.command_id, status: res.status || "pending", startedAt: Date.now() });
      setMessageTone("info");
      setMessage(`回测已提交 (${res.command_id.slice(0, 8)} · ${formatStatusCn(res.status || "pending")})，正在实时追踪…`);
      notify("回测已提交", `ID: ${res.command_id.slice(0, 8)}`, "amber");
      refreshWorkspace();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "提交失败";
      setMessageTone("bear");
      setMessage(msg);
      notify("回测提交失败", msg, "bear");
    } finally {
      setStarting(false);
    }
  };

  const handleUniverseBacktest = async () => {
    if (!dsl) return;
    setUniverseStarting(true);
    setMessage("");
    try {
      const effectiveDsl = buildEffectiveDsl() ?? dsl;
      const res = await api.post<{
        backtest_run_id: number | null;
        universe_symbols: string[];
        source_mode?: string;
        metrics: Record<string, unknown>;
      }>("/api/v2/scanner/universe-backtest", {
        strategy_version_id: latestVersionId || undefined,
        dsl: effectiveDsl,
        mode: String(univCfg.mode ?? "dynamic_screener") as "dynamic_screener" | "scanner_replay",
        market_id: String(univCfg.market_id ?? market),
        sector_id: String(univCfg.sector_id ?? "all"),
        rank_by: String(univCfg.rank_by ?? "volume_surge"),
        top_k: Number(univCfg.top_k ?? 6),
        rebalance_interval: String(univCfg.rebalance_interval ?? "4h"),
        max_open_trades: slots,
        initial_capital: capital,
        stake_amount: stakeAmount,
        allow_offline_benchmark: true,
        persist: true,
      });
      if (res.backtest_run_id != null) setSelectedRunId(res.backtest_run_id);
      const srcNote = res.source_mode === "offline_benchmark" ? " · 离线基准回退" : "";
      setMessageTone("info");
      setMessage(
        `全市场组合回测已完成 (#${res.backtest_run_id ?? "—"} · ${res.universe_symbols.length} 只 · 收益 ${Number(res.metrics?.total_return ?? 0).toFixed(2)}%${srcNote})`,
      );
      notify("组合回测已完成", `#${res.backtest_run_id ?? "—"}${srcNote}`, "bull");
      refreshWorkspace();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "组合回测提交失败";
      setMessageTone("bear");
      setMessage(msg);
      notify("组合回测失败", msg, "bear");
    } finally {
      setUniverseStarting(false);
    }
  };

  // Equity curve & derived series
  const fullCurve = useMemo<EquityPt[]>(() => {
    const raw = (btDetail?.equity_curve ?? []) as Array<Record<string, unknown>>;
    return raw
      .map((p) => ({
        date: String(p.date ?? p.timestamp ?? ""),
        value: Number(p.value ?? p.equity ?? 0),
      }))
      .filter((p) => p.date && Number.isFinite(p.value) && p.value > 0);
  }, [btDetail]);

  const prevFullCurve = useMemo<EquityPt[]>(() => {
    const raw = (prevDetail?.equity_curve ?? []) as Array<Record<string, unknown>>;
    return raw
      .map((p) => ({
        date: String(p.date ?? p.timestamp ?? ""),
        value: Number(p.value ?? p.equity ?? 0),
      }))
      .filter((p) => p.date && Number.isFinite(p.value) && p.value > 0);
  }, [prevDetail]);

  const curve = useMemo(() => sliceCurve(fullCurve, tf), [fullCurve, tf]);
  const normCurve = useMemo(() => {
    if (curve.length < 2) return [];
    const base = curve[0].value;
    return curve.map((p) => ({ date: p.date, raw: p.value, nav: base > 0 ? p.value / base : 1 }));
  }, [curve]);

  const prevNormNavs = useMemo(() => {
    if (!showPrevOverlay || prevFullCurve.length < 2 || normCurve.length < 2) return [];
    const sliced = sliceCurve(prevFullCurve, tf);
    const base = sliced[0]?.value ?? 1;
    // Resample to normCurve length so both overlay smoothly on X
    return normCurve.map((_, i) => {
      const srcIdx = Math.round((i / Math.max(normCurve.length - 1, 1)) * (sliced.length - 1));
      const v = sliced[srcIdx]?.value ?? base;
      return base > 0 ? v / base : 1;
    });
  }, [showPrevOverlay, prevFullCurve, normCurve, tf]);

  const ddVals = useMemo(() => calcDrawdowns(normCurve.map((p) => p.nav)), [normCurve]);

  const primarySeriesData = useMemo(
    () => normCurve.map((p) => ({ date: p.date, value: (p.nav - 1) * 100 })),
    [normCurve]
  );
  const overlaySeriesData = useMemo(
    () =>
      prevNormNavs.length === normCurve.length
        ? normCurve.map((p, i) => ({ date: p.date, value: (prevNormNavs[i] - 1) * 100 }))
        : [],
    [normCurve, prevNormNavs]
  );
  const drawdownSeriesData = useMemo(
    () => normCurve.map((p, i) => ({ date: p.date, value: ddVals[i] ?? 0 })),
    [normCurve, ddVals]
  );

  // Headline Hero Stats (live-updated when hovering lightweight-charts v5!)
  const activeSummaryBt = backtests.find((b) => Number(b.id) === selectedRunId) ?? backtests[0];
  const resObj = (btDetail?.result ?? {}) as Record<string, unknown>;
  const isUniverseRun = Boolean(resObj.universe_mode);
  const alphaPct = resObj.alpha_pct as number | undefined;
  const benchPct = resObj.benchmark_return_pct as number | undefined;

  const hoveredPointIdx = useMemo(() => {
    if (!chartHover || normCurve.length === 0) return null;
    const found = normCurve.findIndex((p) => p.date.slice(0, 10) === chartHover.date.slice(0, 10));
    return found >= 0 ? found : null;
  }, [chartHover, normCurve]);

  const activeIdx = hoveredPointIdx ?? Math.max(0, normCurve.length - 1);

  const displayReturnPct = useMemo(() => {
    if (chartHover?.values.primary != null) return chartHover.values.primary;
    if (normCurve.length >= 2 && tf !== "ALL") {
      return (normCurve[activeIdx].nav - 1) * 100;
    }
    const raw = btDetail?.total_return ?? activeSummaryBt?.total_return;
    return raw != null ? Number(raw) : null;
  }, [chartHover, normCurve, tf, activeIdx, btDetail, activeSummaryBt]);

  const displayEquity = normCurve.length >= 2 ? normCurve[activeIdx]?.raw : null;
  const isPositive = (displayReturnPct ?? 0) >= 0;

  // Trades & CSV Export
  const trades = (btDetail?.trades ?? []) as Record<string, unknown>[];
  const exportTradesCsv = () => {
    if (!trades.length) return;
    const headers = ["pair", "side", "open_time", "close_time", "open_price", "close_price", "quantity", "profit", "profit_pct", "exit_reason"];
    const rows = trades.map((t) => headers.map((h) => JSON.stringify(t[h] ?? "")).join(","));
    const blob = new Blob([[headers.join(","), ...rows].join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `alphaloop-backtest-${selectedRunId ?? "run"}-trades.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Human-readable universe summary for cold-start onboarding
  const universeSummary = useMemo(() => {
    const rankStr = univCfg.rank_by ? (RANK_LABEL[String(univCfg.rank_by)] ?? String(univCfg.rank_by)) : null;
    return rankStr
      ? `${rankStr} · Top-${String(univCfg.top_k ?? 10)} · 换仓 ${String(univCfg.rebalance_interval ?? "1M")}`
      : `${symbols.slice(0, 4).join(", ")}${symbols.length > 4 ? ` 等 ${symbols.length} 只` : ""}`;
  }, [univCfg, symbols]);

  // Readiness summary for right ticket deploy tab (unified pass/passed/healthy check)
  const readinessChecks = Array.isArray(readiness?.checks)
    ? (readiness.checks as ReadinessCheck[])
    : undefined;
  const computedReadiness = readinessChecks
    ? countPassedReadinessChecks(readinessChecks)
    : {
        passed: Number(readiness?.passed_count ?? 0),
        total: Number(readiness?.total ?? 11),
        pct:
          Number(readiness?.total ?? 11) > 0
            ? Math.round((Number(readiness?.passed_count ?? 0) / Number(readiness?.total ?? 11)) * 100)
            : 0,
      };
  const readinessPassed = computedReadiness.passed;
  const readinessTotal = computedReadiness.total;
  const readinessPct = computedReadiness.pct;

  const capPresets = isEquity ? [100000, 500000, 1000000] : [10000, 50000, 100000];
  const sharpeVal = btDetail?.sharpe_ratio ?? activeSummaryBt?.sharpe_ratio;
  const mddVal = btDetail?.max_drawdown ?? activeSummaryBt?.max_drawdown;
  const wrVal = btDetail?.win_rate ?? activeSummaryBt?.win_rate;
  const pfVal = btDetail?.profit_factor;
  const currSym = strategyMarket === "a_share" ? "¥" : strategyMarket === "hk_stock" ? "HK$" : "$";
  const projectedEnd = displayReturnPct != null ? capital * (1 + displayReturnPct / 100) : null;
  const projectedProfit = displayReturnPct != null ? capital * (displayReturnPct / 100) : null;
  const projectedMaxLoss = mddVal != null ? -Math.abs(capital * (Number(mddVal) / 100)) : null;
  const projectedAlpha = alphaPct != null ? capital * (alphaPct / 100) : null;
  const hasValidationIssue = Boolean(validate.data && (!validate.data.valid || validate.data.warning_count > 0));

  return (
    <div className="quant-canvas flex h-full min-h-0 w-full flex-col gap-3.5 p-3.5 font-sans lg:p-4 xl:flex-row">
      {/* ================= CENTER RESEARCH CANVAS (Elevated Porcelain/Obsidian Sheet over Quant Grid) ================= */}
      <div className="quant-card min-w-0 flex-1 overflow-y-auto rounded-2xl">
        {/* Top Hero Return + Interactive TradingView Lightweight Charts v5 */}
        <section className="border-b border-border px-6 py-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="text-[12px] font-medium text-text-3">
                {chartMode === "dd" ? "历史水下回撤深度" : "策略历史累计收益率"}
              </div>
              <div className="mt-1 flex flex-wrap items-baseline gap-3">
                {displayReturnPct != null ? (
                  <AnimatedNumber
                    value={displayReturnPct}
                    decimals={2}
                    showSign
                    suffix="%"
                    className={cn(
                      "font-display text-[40px] font-bold leading-none tracking-[-0.035em]",
                      isPositive ? "text-bull" : "text-bear",
                    )}
                  />
                ) : (
                  <span className="font-display text-[30px] font-bold leading-none tracking-[-0.03em] text-text-3">
                    尚未回测
                  </span>
                )}
                {displayEquity != null && (
                  <span className="tnum font-display text-[14.5px] font-semibold text-text">
                    净值 {displayEquity.toLocaleString(undefined, { maximumFractionDigits: 0 })} {meta.settlement}
                  </span>
                )}
                {alphaPct != null && (
                  <span
                    className={cn(
                      "tnum rounded-full px-2.5 py-0.5 text-[12px] font-semibold",
                      alphaPct >= 0 ? "bg-bull-soft text-bull" : "bg-bear-soft text-bear",
                    )}
                  >
                    跑赢基准 {alphaPct >= 0 ? "+" : ""}{alphaPct.toFixed(1)}%
                  </span>
                )}
              </div>
              <div className="tnum mt-1.5 text-[12.5px] text-text-3">
                {normCurve.length >= 2 ? (
                  chartHover ? (
                    <>
                      {chartHover.date} 当日水下回撤{" "}
                      <span className="font-semibold text-bear">
                        {(ddVals[activeIdx] ?? 0).toFixed(2)}%
                      </span>
                      {benchPct != null ? `，同期基准 ${benchPct >= 0 ? "+" : ""}${benchPct.toFixed(2)}%` : ""}
                    </>
                  ) : (
                    <>
                      区间 {normCurve[0].date.slice(0, 10)} 至 {normCurve[normCurve.length - 1].date.slice(0, 10)}
                      {selectedRunId != null ? `（记录 #${selectedRunId}）` : ""}
                    </>
                  )
                ) : (
                  "点击下方或右侧「启动回测」，立即解锁实时交互曲线、深度归因报告与金额试算"
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {prevRunId != null && chartMode === "equity" && (
                <button
                  type="button"
                  onClick={() => setShowPrevOverlay((v) => !v)}
                  className={cn(
                    "h-8 rounded-full border px-3 text-[12px] font-semibold transition-colors",
                    showPrevOverlay
                      ? "border-accent/40 bg-accent-soft text-accent-text"
                      : "border-border bg-card text-text-2 hover:bg-surface hover:text-text",
                  )}
                >
                  对比 #{prevRunId}
                </button>
              )}
              <SpringPillTabs
                size="sm"
                items={[
                  { id: "equity", label: "净值曲线" },
                  { id: "dd", label: "水下回撤" },
                ]}
                value={chartMode}
                onChange={setChartMode}
              />
            </div>
          </div>

          {/* Real TradingView Lightweight Charts v5 Canvas OR Friendly Cold-Start Onboarding */}
          <div className="mt-4">
            {btLoading && selectedRunId != null ? (
              <div className="flex h-[300px] items-center justify-center rounded-xl bg-surface/60 text-[13px] font-medium text-text-2">
                正在加载回测 #{selectedRunId} 净值数据…
              </div>
            ) : normCurve.length < 2 ? (
              <div className="flex h-[268px] flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border bg-surface/45 px-6 text-center">
                <div className="grid size-11 place-items-center rounded-2xl bg-accent-soft text-accent-text">
                  <History className="size-5" />
                </div>
                <div className="max-w-md space-y-1">
                  <div className="font-display text-[16px] font-bold text-text">准备好验证这套策略了吗？</div>
                  <div className="text-[13px] leading-relaxed text-text-2">
                    当前策略覆盖 <span className="font-semibold text-text">{universeSummary}</span>，运行一次历史回测即可查看净值曲线、回撤修复周期与逐笔归因明细。
                  </div>
                </div>
                <button
                  type="button"
                  disabled={starting || !latestVersionId || !dsl}
                  onClick={() => void handleStartBacktest()}
                  className="quant-btn-primary mt-1 inline-flex h-10 items-center gap-2 rounded-full px-5 text-[13px] font-semibold disabled:opacity-45"
                >
                  <History className="size-4" />
                  {starting ? "提交回测中…" : "立即跑一次历史回测"}
                </button>
              </div>
            ) : (
              <>
                <EquityChartV5
                  mode={chartMode}
                  primaryData={primarySeriesData}
                  overlayData={showPrevOverlay ? overlaySeriesData : []}
                  drawdownData={drawdownSeriesData}
                  positive={isPositive}
                  height={308}
                  onHover={setChartHover}
                />

                {/* Spring Timeframe Pills + Deep Report & Ledger Links */}
                <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                  <SpringPillTabs
                    size="sm"
                    items={[
                      { id: "3M", label: "近3月" },
                      { id: "6M", label: "近6月" },
                      { id: "1Y", label: "近1年" },
                      { id: "ALL", label: "全部" },
                    ]}
                    value={tf}
                    onChange={(next) => {
                      setTf(next);
                      setChartHover(null);
                    }}
                  />
                  {selectedRunId != null && (
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setIntelTab("tearsheet")}
                        className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-accent-text hover:underline"
                      >
                        查看完整绩效报告
                        <ArrowRight className="size-3.5" />
                      </button>
                      {onOpenRunsLedger && (
                        <button
                          type="button"
                          onClick={() => onOpenRunsLedger(selectedRunId)}
                          className="text-[12px] font-medium text-text-3 hover:text-text"
                        >
                          在账本中打开
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Hairline-Divided 4-Metric Institutional Strip */}
          <div className="mt-4 grid grid-cols-2 divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface/50 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="px-4 py-3">
              <WarmTooltip content="夏普比率：每承担 1 单位波动风险换取的超额收益。一般 >1.0 较稳健，>2.0 为优秀。">
                <span tabIndex={0} className="inline-block cursor-help text-[11.5px] text-text-3 underline decoration-dotted underline-offset-4">夏普比率</span>
              </WarmTooltip>
              <div className="tnum mt-1 font-display text-[18px] font-bold text-text">
                {sharpeVal != null ? Number(sharpeVal).toFixed(2) : "—"}
              </div>
            </div>
            <div className="px-4 py-3">
              <WarmTooltip content="最大回撤：历史净值从阶段最高点回落到最低点的最大跌幅，用来衡量最坏情况下的心理与资金承受力。">
                <span tabIndex={0} className="inline-block cursor-help text-[11.5px] text-text-3 underline decoration-dotted underline-offset-4">最大回撤</span>
              </WarmTooltip>
              <div className="tnum mt-1 font-display text-[18px] font-bold text-bear">
                {mddVal != null ? `${Number(mddVal).toFixed(1)}%` : "—"}
              </div>
            </div>
            <div className="px-4 py-3">
              <WarmTooltip content="交易胜率：盈利平仓笔数占总平仓笔数的比例。趋势策略常为 35%–50%，需配合盈亏比一起看。">
                <span tabIndex={0} className="inline-block cursor-help text-[11.5px] text-text-3 underline decoration-dotted underline-offset-4">交易胜率</span>
              </WarmTooltip>
              <div className="tnum mt-1 font-display text-[18px] font-bold text-text">
                {wrVal != null ? asWinRate(wrVal, !isUniverseRun && Number(wrVal) > 0 && Number(wrVal) <= 1) : "—"}
              </div>
            </div>
            <div className="px-4 py-3">
              <WarmTooltip content="盈亏比（Profit Factor）：总盈利额除以总亏损额。>1.5 表示策略长期具备正期望值。">
                <span tabIndex={0} className="inline-block cursor-help text-[11.5px] text-text-3 underline decoration-dotted underline-offset-4">盈亏比</span>
              </WarmTooltip>
              <div className="tnum mt-1 font-display text-[18px] font-bold text-text">
                {pfVal !== undefined ? asProfitFactor(pfVal) : "—"}
              </div>
            </div>
          </div>

          {/* Side-by-Side A/B Run Comparison + Version DSL Diff */}
          <RunCompareStrip
            backtests={backtests}
            selectedRunId={selectedRunId}
            compareRunId={prevRunId}
            onSelectCompareRun={(id) => {
              setCompareRunId(id);
              if (id != null) setShowPrevOverlay(true);
            }}
            versions={versions}
          />
        </section>

        {/* Lower Seamless Research Tabs — Consolidated to 4 Focused Modules (<=4 cognitive cap) */}
        <section className="px-6 py-5">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <SpringPillTabs
                items={[
                  { id: "pipeline", label: "策略逻辑" },
                  { id: "tearsheet", label: "深度绩效与月度" },
                  { id: "trades", label: `成交明细 (${trades.length})` },
                  { id: "evolution", label: `归因与版本 (${versions.length})` },
                ]}
                value={intelTab}
                onChange={setIntelTab}
              />
              {intelTab === "pipeline" && (
                <button
                  type="button"
                  onClick={onOpenCanvas}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-card px-3.5 text-[12px] font-semibold text-text-2 transition-colors hover:border-border-hover hover:bg-surface hover:text-text"
                >
                  <Cpu className="size-3.5 text-accent-text" />
                  在 16 节点画布中编辑
                </button>
              )}
            </div>

            {/* Tab 1: Composer.trade Inline Editable Logic Flow */}
            {intelTab === "pipeline" && (
              <InteractiveLogicTree
                draftDsl={dsl}
                baseDsl={baseDsl}
                symbols={symbols}
                savingVersion={createVersion.isPending}
                canUndo={undoStack.length > 0}
                canRedo={redoStack.length > 0}
                onUndo={handleUndoDsl}
                onRedo={handleRedoDsl}
                onChangeDsl={applyDraftDsl}
                onResetDraft={() => {
                  setUndoStack([]);
                  setRedoStack([]);
                  setDraftDsl(baseDsl ? structuredClone(baseDsl) : null);
                }}
                onSaveAsVersion={() => void handleSaveDraftVersion()}
                onOpenCanvas={onOpenCanvas}
              />
            )}

            {/* Tab 2: Institutional Deep Tearsheet + Monthly Return Heatmap */}
            {intelTab === "tearsheet" && (
              <div className="space-y-5">
                <DeepTearsheetPanel resultObj={resObj} curve={fullCurve} selectedRunId={selectedRunId} />
                <StudioMonthlyHeatmap curve={fullCurve} />
              </div>
            )}

            {/* Tab 2: Backtest History Switcher + Trade Blotter */}
            {intelTab === "trades" && (
              <div className="space-y-4">
                {backtests.length > 0 && (
                  <div className="overflow-x-auto rounded-xl border border-border bg-card">
                    <table className="w-full border-collapse text-left">
                      <thead>
                        <tr className="border-b border-border bg-surface/40 text-[11px] font-medium text-text-3">
                          <th className="py-2 pl-4 pr-2 font-medium">回测记录</th>
                          <th className="px-2 py-2 font-medium">状态</th>
                          <th className="px-2 py-2 text-right font-medium">总收益</th>
                          <th className="px-2 py-2 text-right font-medium">夏普</th>
                          <th className="px-2 py-2 text-right font-medium">最大回撤</th>
                          <th className="pl-2 pr-4 py-2 text-right font-medium">时间</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/50">
                        {backtests.map((bt) => {
                          const idNum = Number(bt.id);
                          const isSel = idNum === selectedRunId;
                          const ret = bt.total_return != null ? Number(bt.total_return) : null;
                          const tone = statusTone(String(bt.status ?? ""));
                          return (
                            <tr
                              key={String(bt.id)}
                              tabIndex={0}
                              onClick={() => {
                                if (Number.isFinite(idNum)) {
                                  setSelectedRunId(idNum);
                                  setChartHover(null);
                                }
                              }}
                              onKeyDown={(e) => {
                                if (e.target !== e.currentTarget) return;
                                if ((e.key === "Enter" || e.key === " ") && Number.isFinite(idNum)) {
                                  e.preventDefault();
                                  setSelectedRunId(idNum);
                                  setChartHover(null);
                                }
                              }}
                              className={cn(
                                "cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent",
                                isSel ? "bg-accent-soft/45" : "hover:bg-surface-hover/60",
                              )}
                            >
                              <td className="py-2.5 pl-4 pr-2 font-mono text-[12px] font-bold text-text">
                                #{String(bt.id)}
                              </td>
                              <td className="px-2 py-2.5">
                                <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium" style={{ color: tone }}>
                                  <span className="size-1.5 rounded-full" style={{ background: tone }} />
                                  {formatStatusCn(String(bt.status ?? ""))}
                                </span>
                              </td>
                              <td className="tnum px-2 py-2.5 text-right font-mono text-[12px] font-bold">
                                {ret != null ? (
                                  <span className={ret >= 0 ? "text-bull" : "text-bear"}>
                                    {ret >= 0 ? "+" : ""}{ret.toFixed(2)}%
                                  </span>
                                ) : (
                                  "—"
                                )}
                              </td>
                              <td className="tnum px-2 py-2.5 text-right font-mono text-[12px] text-text-2">
                                {bt.sharpe_ratio != null ? Number(bt.sharpe_ratio).toFixed(2) : "—"}
                              </td>
                              <td className="tnum px-2 py-2.5 text-right font-mono text-[12px] text-bear">
                                {bt.max_drawdown != null ? `${Number(bt.max_drawdown).toFixed(1)}%` : "—"}
                              </td>
                              <td className="tnum pl-2 pr-4 py-2.5 text-right font-mono text-[11px] text-text-3">
                                {bt.completed_at
                                  ? new Date(String(bt.completed_at)).toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
                                  : "—"}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                {trades.length > 0 ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between font-mono text-[11.5px] text-text-3">
                      <span>回测 #{selectedRunId} 成交明细 · 共 {trades.length} 笔（点击任意行弹出 K 线买卖点复盘）</span>
                      <div className="flex items-center gap-2">
                        {trades.length > 20 && (
                          <button
                            type="button"
                            onClick={() => setShowAllTrades((v) => !v)}
                            className="rounded-md border border-border px-2 py-0.5 text-text-2 hover:text-text"
                          >
                            {showAllTrades ? "收起" : `展开全部 ${trades.length} 笔`}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={exportTradesCsv}
                          className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-0.5 text-accent-text hover:border-accent/50"
                        >
                          <Download className="size-3" />
                          CSV
                        </button>
                      </div>
                    </div>
                    <div className="max-h-[340px] overflow-auto rounded-xl border border-border bg-card [scroll-padding-top:40px]">
                      <table className="w-full border-collapse text-left">
                        <thead className="sticky top-0 bg-surface">
                          <tr className="border-b border-border text-[11px] font-medium text-text-3">
                            <th className="py-2 pl-4 pr-2 font-medium">标的</th>
                            <th className="px-2 py-2 font-medium">退出原因</th>
                            <th className="px-2 py-2 text-right font-medium">收益</th>
                            <th className="px-2 py-2 text-right font-medium">平仓日</th>
                            <th className="pl-2 pr-4 py-2 text-right font-medium">复盘</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/50">
                          {(showAllTrades ? trades : trades.slice(0, 20)).map((t, i) => {
                            const hasPct = t.profit_pct != null;
                            const p = Number(t.profit_pct ?? t.profit ?? 0);
                            const win = p >= 0;
                            const rawClose = t.close_time ?? t.close_date;
                            const d = rawClose ? new Date(String(rawClose)) : null;
                            return (
                              <tr
                                key={i}
                                tabIndex={0}
                                onClick={() => setReplayTradeIdx(i)}
                                onKeyDown={(e) => {
                                  if (e.target !== e.currentTarget) return;
                                  if (e.key === "Enter" || e.key === " ") {
                                    e.preventDefault();
                                    setReplayTradeIdx(i);
                                  }
                                }}
                                className="group cursor-pointer transition-colors hover:bg-accent-soft/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
                              >
                                <td className="py-2 pl-4 pr-2">
                                  <span className="inline-flex items-center gap-2 font-mono text-[12px] font-semibold text-text">
                                    {t.symbol || t.pair ? (
                                      <SymbolIcon symbol={String(t.symbol ?? t.pair)} size={18} />
                                    ) : win ? (
                                      <TrendingUp className="size-3.5 text-bull" />
                                    ) : (
                                      <TrendingDown className="size-3.5 text-bear" />
                                    )}
                                    <span>{String(t.symbol ?? t.pair ?? "—")}</span>
                                  </span>
                                </td>
                                <td className="px-2 py-2 text-[11.5px] text-text-2">
                                  {formatExitReasonCn(String(t.exit_reason ?? ""))}
                                </td>
                                <td className={cn("tnum px-2 py-2 text-right font-mono text-[12px] font-bold", win ? "text-bull" : "text-bear")}>
                                  {win ? "+" : ""}{p.toFixed(2)}{hasPct ? "%" : ""}
                                </td>
                                <td className="tnum px-2 py-2 text-right font-mono text-[11px] text-text-3">
                                  {d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString("zh-CN") : "—"}
                                </td>
                                <td className="pl-2 pr-4 py-2 text-right">
                                  <span className="inline-flex items-center gap-1 rounded-full bg-surface px-2 py-0.5 text-[11px] font-semibold text-accent-text group-hover:bg-accent group-hover:text-on-accent">
                                    <CandlestickChart className="size-3" />
                                    K线
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : (
                  <EmptyState compact icon={<History />} title="暂无成交记录" description="启动一次回测后，逐笔成交与指标将显示在这里。" />
                )}
              </div>
            )}

            {/* Tab 4: Strategy-Scoped Evolution + Version Timeline & Audit Activity */}
            {intelTab === "evolution" && (
              <div className="space-y-5">
                <StrategyEvolutionPanel strategyId={strategyId} strategyName={strategyName} />
                <div className="grid grid-cols-1 gap-5 pt-1 2xl:grid-cols-2">
                  <VersionTimeline
                    strategyId={strategyId}
                    versions={versions as unknown as VersionItem[]}
                    latestVersionId={latestVersionId}
                  />
                  <StrategyActivityFeed activities={activities} />
                </div>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* ================= RIGHT ELEVATED EXECUTION TICKET RAIL ================= */}
      <aside className="quant-card w-full shrink-0 rounded-2xl p-4.5 xl:h-full xl:w-[376px] xl:overflow-y-auto">
        {/* Accessible Radiogroup Switcher — keeps exact "回测" radio name for E2E smoke test */}
        <div
          role="radiogroup"
          aria-label="运行模式"
          className="cyber-segment-shell grid w-full grid-cols-2 rounded-[10px] border border-border bg-surface p-[3px]"
        >
          {(
            [
              { id: "tune", label: "回测" },
              { id: "deploy", label: "模拟运行" },
            ] as const
          ).map((item) => {
            const active = ticketTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setTicketTab(item.id)}
                className={cn(
                  "relative z-10 rounded-[7px] py-1.5 text-[13px] font-semibold transition-colors",
                  active ? "text-on-nav-sel" : "text-text-2 hover:text-text",
                )}
              >
                {active && (
                  <motion.span
                    layoutId="studio-ticket-radio-pill"
                    transition={{ type: "spring", stiffness: 480, damping: 35 }}
                    className="cyber-tab-active absolute inset-0 -z-10 rounded-[7px] bg-nav-sel shadow-card"
                  />
                )}
                {item.label}
              </button>
            );
          })}
        </div>

          {ticketTab === "tune" ? (
            <div className="mt-5 space-y-4">
              {/* Capital Input & Quick Chips */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[12.5px] font-medium text-text-2">
                  <span>假设投入本金</span>
                  <span className="font-mono text-[12px] text-text-3">{meta.settlement}</span>
                </div>
                <div className="rounded-xl border border-border bg-surface px-3.5 py-2.5 focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/30">
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="flex min-w-0 flex-1 items-baseline gap-1">
                      <span className="font-mono text-[16px] font-bold text-text-3">{currSym}</span>
                      <input
                        type="number"
                        min={1000}
                        max={100000000}
                        step={1000}
                        value={capitalDraft}
                        onChange={(e) => setCapitalDraft(e.target.value)}
                        onBlur={() => {
                          const v = Number(capitalDraft.trim());
                          if (Number.isFinite(v) && capitalDraft.trim() !== "") {
                            const clamped = Math.max(1000, Math.min(100000000, Math.round(v)));
                            setCapital(clamped);
                            setCapitalDraft(String(clamped));
                          } else {
                            setCapitalDraft(String(capital));
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") (e.currentTarget as HTMLInputElement).blur();
                        }}
                        aria-label="假设投入本金"
                        className="tnum w-full min-w-0 bg-transparent font-mono text-[22px] font-bold tracking-tight text-text focus:outline-none"
                      />
                    </div>
                    <span className="tnum shrink-0 font-mono text-[12px] text-text-3">
                      单槽 {currSym}{stakeAmount.toLocaleString()}
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {capPresets.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCapital(c)}
                      className={cn(
                        "tnum rounded-[8px] border py-1.5 font-mono text-[12px] font-semibold transition-colors",
                        capital === c
                          ? "volt-nav-active bg-nav-sel text-accent-text"
                          : "border-border bg-card text-text-2 hover:border-border-hover hover:bg-surface hover:text-text",
                      )}
                    >
                      {c >= 10000 ? `${c / 10000}万` : c.toLocaleString()}
                    </button>
                  ))}
                </div>
              </div>

              {/* Polymarket × Wealthfront Monetary Outcome Card */}
              <div className="rounded-2xl border border-border bg-surface/75 p-4">
                {projectedEnd != null && projectedProfit != null ? (
                  <div className="space-y-3">
                    <div>
                      <div className="text-[12px] font-medium text-text-3">历史模拟期末资产</div>
                      <div className="mt-0.5 flex items-baseline justify-between gap-2">
                        <AnimatedNumber
                          value={projectedEnd}
                          decimals={0}
                          prefix={currSym}
                          formatLocale
                          className="font-display text-[24px] font-bold tracking-[-0.03em] text-text"
                        />
                        <AnimatedNumber
                          value={projectedProfit}
                          decimals={0}
                          prefix={currSym}
                          showSign
                          formatLocale
                          className={cn(
                            "font-display text-[14px] font-bold",
                            projectedProfit >= 0 ? "text-bull" : "text-bear",
                          )}
                        />
                      </div>
                    </div>
                    <div className="space-y-1.5 border-t border-border pt-2.5 text-[12.5px]">
                      {projectedMaxLoss != null && (
                        <div className="flex items-center justify-between">
                          <span className="text-text-2">历史最深浮亏</span>
                          <AnimatedNumber
                            value={projectedMaxLoss}
                            decimals={0}
                            prefix={currSym}
                            formatLocale
                            className="font-display font-semibold text-bear"
                          />
                        </div>
                      )}
                      {projectedAlpha != null && (
                        <div className="flex items-center justify-between">
                          <span className="text-text-2">对比基准多赚</span>
                          <AnimatedNumber
                            value={projectedAlpha}
                            decimals={0}
                            prefix={currSym}
                            showSign
                            formatLocale
                            className={cn(
                              "font-display font-semibold",
                              projectedAlpha >= 0 ? "text-bull" : "text-bear",
                            )}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1.5 text-[12.5px]">
                    <div className="font-semibold text-text">投入试算待解锁</div>
                    <p className="leading-relaxed text-text-2">
                      按当前配置每槽位将分配 <strong className="tnum text-text">{currSym}{stakeAmount.toLocaleString()}</strong>，完成首次回测后此处自动换算历史期末资产与最大浮亏。
                    </p>
                  </div>
                )}
              </div>

              {/* Progressive Disclosure: Risk & DSL Validation Accordion */}
              <div className="rounded-xl border border-border bg-card">
                <button
                  type="button"
                  aria-expanded={showAdvancedRisk}
                  onClick={() => setShowAdvancedRisk((v) => !v)}
                  className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left"
                >
                  <span className="inline-flex items-center gap-2 text-[12.5px] font-semibold text-text">
                    <SlidersHorizontal className="size-3.5 text-text-3" />
                    风控与高级参数
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[11.5px] text-text-2">
                    <span className="tnum">止损 -{stopPct}% · {slots}槽</span>
                    {validate.data?.valid ? (
                      <CheckCircle2 className="size-3.5 text-bull" />
                    ) : hasValidationIssue ? (
                      <AlertTriangle className="size-3.5 text-warn" />
                    ) : null}
                    <ChevronDown
                      className={cn("size-3.5 text-text-3 transition-transform duration-200", showAdvancedRisk && "rotate-180")}
                    />
                  </span>
                </button>

                <SmoothCollapse open={showAdvancedRisk}>
                  <div className="space-y-3.5 border-t border-border px-3.5 py-3.5">
                    {/* DSL Validation Status */}
                    <div className="rounded-xl bg-surface/75 px-3 py-2">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setShowValDetails((v) => !v)}
                          className="flex items-center gap-1.5 text-left text-[12px] font-semibold"
                        >
                          {validate.isPending ? (
                            <RefreshCcw className="size-3.5 animate-spin text-accent-text" />
                          ) : validate.data?.valid ? (
                            <CheckCircle2 className="size-3.5 text-bull" />
                          ) : validate.data ? (
                            <XCircle className="size-3.5 text-bear" />
                          ) : (
                            <Shield className="size-3.5 text-text-3" />
                          )}
                          <span className={validate.data?.valid ? "text-bull" : validate.data ? "text-bear" : "text-text-2"}>
                            {validate.isPending
                              ? "校验规则中…"
                              : validate.data?.valid
                                ? `规则校验通过${validate.data.warning_count > 0 ? ` (${validate.data.warning_count} 提示)` : ""}`
                                : validate.data
                                  ? `校验失败 (${validate.data.error_count} 错误)`
                                  : "待校验"}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => dsl && validate.mutate(buildEffectiveDsl() ?? dsl)}
                          className="text-[11.5px] font-medium text-accent-text hover:underline"
                        >
                          重检
                        </button>
                      </div>
                      {(showValDetails || (validate.data && !validate.data.valid)) && validate.data && (validate.data.errors.length > 0 || validate.data.warnings.length > 0) && (
                        <div className="mt-2 space-y-1.5 border-t border-border pt-2 text-[11.5px]">
                          {validate.data.errors.map((e, i) => (
                            <div key={`e-${i}`} className="flex items-start gap-1.5 text-bear">
                              <XCircle className="mt-0.5 size-3 shrink-0" />
                              <span>{e.message}</span>
                            </div>
                          ))}
                          {validate.data.warnings.map((w, i) => (
                            <div key={`w-${i}`} className="flex items-start gap-1.5 text-warn">
                              <AlertTriangle className="mt-0.5 size-3 shrink-0" />
                              <span>{w.message}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Stop-loss Stepper (Keyboard Editable + Min/Max Disabled Guards) */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[12px] text-text-2">
                        <span>单标的硬止损</span>
                        <span className="text-[11.5px] text-text-3">{stopPct !== baseStopPct ? `原 -${baseStopPct}%` : "自动止损"}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface p-1">
                        <button
                          type="button"
                          disabled={stopPct <= 2}
                          aria-label="减少止损幅度"
                          onClick={() => setStopPct((v) => Math.max(2, v - 1))}
                          className="grid size-8 shrink-0 place-items-center rounded-lg bg-card text-text shadow-card hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-35"
                        >
                          <Minus className="size-3.5" />
                        </button>
                        <div className="flex items-center justify-center gap-0.5 font-mono text-[14px] font-bold text-text">
                          <span>-</span>
                          <input
                            type="number"
                            min={2}
                            max={25}
                            step={1}
                            value={stopPctDraft}
                            aria-label="单标的硬止损百分比"
                            onChange={(e) => setStopPctDraft(e.target.value)}
                            onBlur={() => {
                              const n = Number(stopPctDraft.trim());
                              if (Number.isFinite(n) && stopPctDraft.trim() !== "") {
                                const clamped = Math.max(2, Math.min(25, Math.round(n)));
                                setStopPct(clamped);
                                setStopPctDraft(String(clamped));
                              } else {
                                setStopPctDraft(String(stopPct));
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") (e.currentTarget as HTMLInputElement).blur();
                            }}
                            className="tnum w-12 bg-transparent text-center font-mono text-[14px] font-bold text-text"
                          />
                          <span>%</span>
                        </div>
                        <button
                          type="button"
                          disabled={stopPct >= 25}
                          aria-label="增加止损幅度"
                          onClick={() => setStopPct((v) => Math.min(25, v + 1))}
                          className="grid size-8 shrink-0 place-items-center rounded-lg bg-card text-text shadow-card hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-35"
                        >
                          <Plus className="size-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Slots Stepper (Keyboard Editable + Min/Max Disabled Guards) */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[12px] text-text-2">
                        <span>并发持仓槽位</span>
                        <span className="tnum text-[11.5px] text-text-3">{symbols.length} 只标的池</span>
                      </div>
                      <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface p-1">
                        <button
                          type="button"
                          disabled={slots <= 1}
                          aria-label="减少持仓槽位"
                          onClick={() => setSlots((v) => Math.max(1, v - 1))}
                          className="grid size-8 shrink-0 place-items-center rounded-lg bg-card text-text shadow-card hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-35"
                        >
                          <Minus className="size-3.5" />
                        </button>
                        <div className="flex items-center justify-center gap-1 font-mono text-[14px] font-bold text-text">
                          <input
                            type="number"
                            min={1}
                            max={25}
                            step={1}
                            value={slotsDraft}
                            aria-label="并发持仓槽位数量"
                            onChange={(e) => setSlotsDraft(e.target.value)}
                            onBlur={() => {
                              const n = Number(slotsDraft.trim());
                              if (Number.isFinite(n) && slotsDraft.trim() !== "") {
                                const clamped = Math.max(1, Math.min(25, Math.round(n)));
                                setSlots(clamped);
                                setSlotsDraft(String(clamped));
                              } else {
                                setSlotsDraft(String(slots));
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") (e.currentTarget as HTMLInputElement).blur();
                            }}
                            className="tnum w-12 bg-transparent text-center font-mono text-[14px] font-bold text-text"
                          />
                          <span className="font-sans text-[12.5px] font-semibold text-text-2">只</span>
                        </div>
                        <button
                          type="button"
                          disabled={slots >= 25}
                          aria-label="增加持仓槽位"
                          onClick={() => setSlots((v) => Math.min(25, v + 1))}
                          className="grid size-8 shrink-0 place-items-center rounded-lg bg-card text-text shadow-card hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-35"
                        >
                          <Plus className="size-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </SmoothCollapse>
              </div>

              {/* Primary CTA (Preserves exact "启动回测" text for e2e!) */}
              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  disabled={starting || !latestVersionId || !dsl || validate.data?.valid === false}
                  title={validate.data?.valid === false ? "规则校验未通过，请先修正错误后再启动回测" : undefined}
                  onClick={() => void handleStartBacktest()}
                  className="quant-btn-primary flex h-11 w-full items-center justify-center gap-2 rounded-[10px] text-[13.5px] font-semibold disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <History className="size-4" />
                  {starting ? "提交中…" : "启动回测"}
                </button>
                {(!latestVersionId || !dsl || validate.data?.valid === false) && (
                  <p className="text-center text-[11.5px] text-text-3">
                    {validate.data?.valid === false
                      ? "规则校验未通过，请展开「风控与高级参数」查看错误"
                      : "当前版本尚未配置策略规则，请进入 16 节点画布或用 AI 共创生成"}
                  </p>
                )}
                <button
                  type="button"
                  disabled={universeStarting || !dsl || validate.data?.valid === false}
                  title={validate.data?.valid === false ? "规则校验未通过，请先修正错误后再启动组合回测" : undefined}
                  onClick={() => void handleUniverseBacktest()}
                  className="h-9.5 w-full rounded-[10px] border border-border bg-card text-[12.5px] font-medium text-text-2 transition-colors hover:border-border-hover hover:bg-surface hover:text-text disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {universeStarting ? "全市场测算中…" : "全市场 / 行业组合回测"}
                </button>
              </div>

              {/* Honest Backtest Job Status & Poll Error Recovery ("回测已提交" preserved for e2e!) */}
              {(activeJob || message || universeStarting) && (
                <div
                  role="status"
                  aria-live="polite"
                  className="space-y-2 rounded-xl border border-border bg-card px-3.5 py-3 text-[12px] shadow-card"
                >
                  {(activeJob || universeStarting) && (() => {
                    const st = universeStarting ? "running" : (activeJob?.status ?? "pending");
                    const isDone = ["succeeded", "completed"].includes(st);
                    const isErr = ["failed", "cancelled", "timeout"].includes(st);
                    return (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                            style={{
                              color: statusTone(st),
                              background: `color-mix(in srgb, ${statusTone(st)} 14%, transparent)`,
                            }}
                          >
                            {!isDone && !isErr && (
                              <span
                                className="size-1.5 animate-pulse rounded-full"
                                style={{ background: statusTone(st) }}
                                aria-hidden="true"
                              />
                            )}
                            {isDone
                              ? "回测已完成"
                              : isErr
                              ? `执行异常 (${formatStatusCn(st)})`
                              : st === "running"
                              ? "回测引擎计算中…"
                              : "已进入后端回测队列"}
                          </span>
                          {!isDone && !isErr && (
                            <span className="tnum font-mono text-[11px] text-text-3">
                              已耗时 {elapsedSec}s
                            </span>
                          )}
                        </div>
                        {pollErrors >= 2 && !isDone && !isErr && (
                          <div className="flex items-center justify-between gap-2 rounded-lg bg-warn/12 px-2.5 py-1.5 text-[11.5px] text-warn">
                            <span>状态轮询连续波动（{pollErrors} 次），仍在后台自动重试</span>
                            <button
                              type="button"
                              onClick={() => {
                                setPollErrors(0);
                                refreshWorkspace();
                              }}
                              className="shrink-0 font-semibold underline"
                            >
                              手动刷新
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                  {message && (
                    <div
                      role={messageTone === "bear" ? "alert" : "status"}
                      className={cn(
                        "leading-relaxed",
                        messageTone === "bear" ? "text-bear" : "text-accent-text",
                      )}
                    >
                      {message}
                    </div>
                  )}
                </div>
              )}

              {/* Clean 3-Step Strategy Lifecycle Journey */}
              <div className="border-t border-border pt-3.5">
                <div className="grid grid-cols-3 gap-1.5 text-center text-[11.5px]">
                  <div className={cn("rounded-xl px-2 py-2", backtests.length > 0 ? "bg-bull-soft text-bull font-semibold" : "bg-surface text-text-2")}>
                    1. 历史回测
                  </div>
                  <button
                    type="button"
                    onClick={() => setTicketTab("deploy")}
                    className={cn("rounded-xl px-2 py-2 transition-colors", dryruns.length > 0 ? "bg-accent-soft text-accent-text font-semibold" : "bg-surface text-text-2 hover:text-text")}
                  >
                    2. 模拟观察
                  </button>
                  <button
                    type="button"
                    onClick={onOpenReadinessDrawer}
                    className={cn("rounded-xl px-2 py-2 transition-colors", readinessPct >= 100 ? "bg-bull-soft text-bull font-semibold" : "bg-surface text-text-2 hover:text-text")}
                  >
                    3. 实盘上线
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              {/* Readiness Mini Progress */}
              <div className="rounded-xl border border-border bg-surface/60 p-3">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-semibold text-text">实盘准入门禁</span>
                  <span className="tnum font-mono font-bold text-accent-text">
                    {readinessPassed}/{readinessTotal}
                  </span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-card">
                  <div
                    className="h-full rounded-full transition-[width] duration-500"
                    style={{
                      width: `${readinessPct}%`,
                      background: readinessPct >= 80 ? "var(--bull)" : "var(--accent)",
                    }}
                  />
                </div>
                <div className="mt-2.5 flex items-center justify-between">
                  <span className="text-[11px] text-text-3">72h 观察期与系统门禁</span>
                  <button
                    type="button"
                    onClick={onOpenReadinessDrawer}
                    className="text-[11.5px] font-semibold text-accent-text hover:underline"
                  >
                    查看全部 11 项 →
                  </button>
                </div>
              </div>

              {/* Capital Pool & Risk Policy Bindings (aligned with /api/v2/strategies/{id}/bindings) */}
              <StrategyBindingsPanel
                strategyId={strategyId}
                latestVersionId={latestVersionId}
                bindings={bindings}
              />

              {/* Publish Flow (inherits capital & slots from Backtest Ticket) */}
              <PublishFlow
                version={
                  latest
                    ? {
                        id: latestVersionId,
                        version_no: Number(latest.version_no ?? 0),
                        status: String(latest.status ?? "draft"),
                      }
                    : null
                }
                dslSymbols={symbols}
                initialWallet={capital}
                maxOpenTrades={slots}
                currencySymbol={currSym}
                onGoto={(tab) => {
                  setTicketTab("tune");
                  if (tab === "validation") {
                    setShowAdvancedRisk(true);
                    setShowValDetails(true);
                  }
                }}
              />

              {/* Recent Dryruns with real Pause / Resume / Stop Command Bus controls */}
              {dryruns.length > 0 && (
                <div className="space-y-1.5 border-t border-border pt-3">
                  <div className="text-[11.5px] font-semibold text-text-2">
                    近期模拟进程 ({dryruns.length})
                  </div>
                  {dryruns.slice(0, 4).map((dr) => {
                    const idStr = String(dr.id ?? "");
                    const st = String(dr.status ?? "").toLowerCase();
                    const isRunning = st === "running" || st === "pending";
                    const isPaused = st === "paused" || st === "stopped";
                    const confirmingStop = confirmStopDryrunId === idStr;
                    return (
                      <div
                        key={idStr}
                        className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-2.5 py-2 font-mono text-[11.5px]"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-text">#{idStr.slice(0, 8)}</span>
                          <span className="ml-2 font-sans font-medium" style={{ color: statusTone(st) }}>
                            {formatStatusCn(st)}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {isRunning && !confirmingStop && (
                            <>
                              <button
                                type="button"
                                disabled={controlRun.isPending}
                                title="暂停模拟进程"
                                aria-label={`暂停模拟进程 #${idStr.slice(0, 8)}`}
                                onClick={() =>
                                  controlRun.mutate(
                                    { runId: idStr, action: "pause" },
                                    {
                                      onSuccess: () => notify("已发送暂停指令", `#${idStr.slice(0, 8)}`, "amber"),
                                      onError: (e) => notify("暂停失败", e instanceof Error ? e.message : "请重试", "bear"),
                                    },
                                  )
                                }
                                className="grid size-8 place-items-center rounded-full border border-border bg-surface text-text-2 hover:text-text"
                              >
                                <Pause className="size-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={controlRun.isPending}
                                title="停止模拟进程"
                                aria-label={`停止模拟进程 #${idStr.slice(0, 8)}`}
                                onClick={() => setConfirmStopDryrunId(idStr)}
                                className="grid size-8 place-items-center rounded-full border border-border bg-surface text-bear hover:bg-bear-soft"
                              >
                                <Square className="size-3.5" />
                              </button>
                            </>
                          )}
                          {isRunning && confirmingStop && (
                            <>
                              <button
                                type="button"
                                onClick={() => setConfirmStopDryrunId(null)}
                                className="rounded-full px-2 py-1 font-sans text-[11px] text-text-3 hover:text-text"
                              >
                                取消
                              </button>
                              <button
                                type="button"
                                disabled={controlRun.isPending}
                                onClick={() => {
                                  controlRun.mutate(
                                    { runId: idStr, action: "stop" },
                                    {
                                      onSuccess: () => notify("已发送停止指令", `#${idStr.slice(0, 8)}`, "amber"),
                                      onError: (e) => notify("停止失败", e instanceof Error ? e.message : "请重试", "bear"),
                                    },
                                  );
                                  setConfirmStopDryrunId(null);
                                }}
                                className="rounded-full bg-bear px-2.5 py-1 font-sans text-[11px] font-semibold text-on-bear"
                              >
                                确认停止
                              </button>
                            </>
                          )}
                          {isPaused && (
                            <button
                              type="button"
                              disabled={controlRun.isPending}
                              title="恢复运行"
                              aria-label={`恢复模拟进程 #${idStr.slice(0, 8)}`}
                              onClick={() =>
                                controlRun.mutate(
                                  { runId: idStr, action: "resume" },
                                  {
                                    onSuccess: () => notify("已发送恢复指令", `#${idStr.slice(0, 8)}`, "bull"),
                                    onError: (e) => notify("恢复失败", e instanceof Error ? e.message : "请重试", "bear"),
                                  },
                                )
                              }
                              className="grid size-8 place-items-center rounded-full border border-border bg-surface text-bull hover:bg-bull-soft"
                            >
                              <Play className="size-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
        )}
      </aside>

      {/* Single-Trade K-Line Replay Drawer (Real TradingView Candlesticks + Buy/Sell Markers) */}
      <TradeReplayDrawer
        trades={trades as BacktestTradeRecord[]}
        activeIndex={replayTradeIdx}
        timeframe={String(dsl?.timeframe ?? "1d")}
        stopLossPct={stopPct}
        onSelectIndex={setReplayTradeIdx}
        onClose={() => setReplayTradeIdx(null)}
      />
    </div>
  );
}
