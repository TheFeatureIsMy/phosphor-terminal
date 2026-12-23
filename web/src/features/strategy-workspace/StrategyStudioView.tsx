import { useEffect, useId, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  Download,
  History,
  Minus,
  Plus,
  RefreshCcw,
  Shield,
  TrendingDown,
  TrendingUp,
  XCircle,
} from "lucide-react";
import { api } from "@/lib/api";
import { backtestRequestBody } from "@/lib/backtest-request";
import { useBacktestDetail, useCreateVersion, useValidateDSL } from "@/lib/hooks";
import { useMarketScope } from "@/lib/market";
import { statusTone } from "@/lib/statusTone";
import { useToast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/shell/EmptyState";
import { VoltButton } from "@/components/shell/VoltButton";
import { PublishFlow } from "./PublishFlow";
import { VersionTimeline, type VersionItem } from "./VersionTimeline";

type ChartMode = "equity" | "dd";
type TimeframeId = "3M" | "6M" | "1Y" | "ALL";
type IntelTab = "pipeline" | "trades" | "heatmap" | "versions";
type TicketTab = "tune" | "deploy";

interface EquityPt {
  date: string;
  value: number;
}

const RULE_OP_LABEL: Record<string, string> = {
  "<": "<",
  "<=": "≤",
  ">": ">",
  ">=": "≥",
  "==": "=",
  crosses_above: "上穿",
  crosses_below: "下穿",
};

const RANK_LABEL: Record<string, string> = {
  low_vol_quality_momentum: "低波质量动量 (Q-Mom)",
  momentum: "动量趋势",
  volume_surge: "放量突破",
  rs_leaders: "相对强弱 (RS)",
  oversold_reversal: "超卖反转",
  composite: "多因子共振",
};

function summarizeRule(rule: Record<string, unknown>): string {
  const type = String(rule.type ?? "");
  const ind = String(rule.indicator ?? "").toUpperCase();
  const params = (rule.params ?? {}) as Record<string, unknown>;
  const period = params.period != null ? `(${params.period})` : "";
  if (type === "indicator_cross") {
    const crossInd = String(rule.cross_indicator ?? "").toUpperCase();
    const cParams = (rule.cross_params ?? {}) as Record<string, unknown>;
    const cPeriod = cParams.period != null ? `(${cParams.period})` : "";
    const dir = RULE_OP_LABEL[String(rule.direction ?? "")] ?? String(rule.direction ?? "交叉");
    return `${ind}${period} ${dir} ${crossInd}${cPeriod}`;
  }
  if (type === "indicator_threshold") {
    const op = RULE_OP_LABEL[String(rule.operator ?? "")] ?? String(rule.operator ?? "");
    return `${ind}${period} ${op} ${String(rule.value ?? "")}`;
  }
  if (type === "news_heat_filter") {
    return `热点热度 ${String(rule.operator ?? ">=")} ${String(rule.value ?? 55)}`;
  }
  if (type === "sentiment_filter") {
    return `舆情情绪 ${String(rule.operator ?? ">=")} ${String(rule.value ?? 0)}`;
  }
  if (type === "manipulation_score_filter") {
    return `反操纵雷达得分 ≤ ${String(rule.max_score ?? 0.5)}`;
  }
  return type || "自定义规则";
}

function asProfitFactor(value: unknown): string {
  if (value == null) return "∞";
  const n = Number(value);
  return Number.isNaN(n) ? "—" : n.toFixed(2);
}

function asWinRate(value: unknown, isRatio: boolean): string {
  if (value == null || Number.isNaN(Number(value))) return "—";
  const n = Number(value);
  return `${(isRatio ? n * 100 : n).toFixed(1)}%`;
}

function sliceCurve(curve: EquityPt[], tf: TimeframeId): EquityPt[] {
  if (curve.length < 2 || tf === "ALL") return curve;
  const lastMs = new Date(curve[curve.length - 1].date).getTime();
  const days = tf === "3M" ? 92 : tf === "6M" ? 184 : 366;
  if (Number.isNaN(lastMs)) {
    const keep = tf === "3M" ? 65 : tf === "6M" ? 130 : 252;
    return curve.slice(-Math.min(keep, curve.length));
  }
  const cutoff = lastMs - days * 86_400_000;
  const sliced = curve.filter((p) => new Date(p.date).getTime() >= cutoff);
  return sliced.length >= 2 ? sliced : curve;
}

function smoothPath(pts: [number, number][]): string {
  if (!pts.length) return "";
  let d = `M ${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const cx = (pts[i - 1][0] + pts[i][0]) / 2;
    d += ` C ${cx.toFixed(1)},${pts[i - 1][1].toFixed(1)} ${cx.toFixed(1)},${pts[i][1].toFixed(1)} ${pts[i][0].toFixed(1)},${pts[i][1].toFixed(1)}`;
  }
  return d;
}

function calcDrawdowns(vals: number[]): number[] {
  let peak = vals[0] ?? 1;
  return vals.map((v) => {
    if (v > peak) peak = v;
    return peak > 0 ? ((v - peak) / peak) * 100 : 0;
  });
}

export interface StrategyStudioViewProps {
  strategyId: string;
  latest: Record<string, unknown> | undefined;
  latestVersionId: string;
  versions: Record<string, unknown>[];
  backtests: Record<string, unknown>[];
  dryruns: Record<string, unknown>[];
  readiness: Record<string, unknown> | undefined;
  initialTicketTab?: TicketTab;
  initialIntelTab?: IntelTab;
  onOpenCanvas: () => void;
  onOpenReadinessDrawer: () => void;
}

export function StrategyStudioView({
  strategyId,
  latest,
  latestVersionId,
  versions,
  backtests,
  dryruns,
  readiness,
  initialTicketTab = "tune",
  initialIntelTab = "pipeline",
  onOpenCanvas,
  onOpenReadinessDrawer,
}: StrategyStudioViewProps) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { notify } = useToast();
  const { market, meta } = useMarketScope();
  const gradUid = useId().replace(/:/g, "");

  const dsl = (latest?.rule_dsl as Record<string, unknown> | undefined) ?? null;
  const univCfg = (dsl?.universe ?? {}) as Record<string, unknown>;
  const riskCfg = (dsl?.risk ?? {}) as Record<string, unknown>;
  const sizingCfg = (dsl?.position_sizing ?? {}) as Record<string, unknown>;
  const symbols = useMemo(
    () =>
      Array.isArray(dsl?.symbols) && dsl.symbols.length > 0
        ? (dsl.symbols as unknown[]).map(String)
        : meta.watchSymbols.slice(0, 5),
    [dsl, meta.watchSymbols],
  );

  // Backtest selection (default: latest run) + optional previous run overlay
  const [selectedRunId, setSelectedRunId] = useState<number | null>(() => {
    const firstId = Number(backtests[0]?.id);
    return Number.isFinite(firstId) && firstId > 0 ? firstId : null;
  });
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

  const prevRunId = useMemo(() => {
    if (backtests.length < 2) return null;
    const alt = backtests.find((b) => Number(b.id) !== selectedRunId);
    const id = Number(alt?.id);
    return Number.isFinite(id) && id > 0 ? id : null;
  }, [backtests, selectedRunId]);

  const { data: btDetailRaw, isLoading: btLoading } = useBacktestDetail(selectedRunId);
  const { data: prevDetailRaw } = useBacktestDetail(prevRunId);
  const btDetail = btDetailRaw as Record<string, unknown> | undefined;
  const prevDetail = prevDetailRaw as Record<string, unknown> | undefined;

  // Chart & Tab States
  const [chartMode, setChartMode] = useState<ChartMode>("equity");
  const [tf, setTf] = useState<TimeframeId>("ALL");
  const [showPrevOverlay, setShowPrevOverlay] = useState(true);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [intelTab, setIntelTab] = useState<IntelTab>(initialIntelTab);
  const [ticketTab, setTicketTab] = useState<TicketTab>(initialTicketTab);
  const [selectedPipeStep, setSelectedPipeStep] = useState(0);
  const [showAllTrades, setShowAllTrades] = useState(false);

  useEffect(() => {
    setTicketTab(initialTicketTab);
  }, [initialTicketTab]);
  useEffect(() => {
    setIntelTab(initialIntelTab);
  }, [initialIntelTab]);

  // Inline DSL validation (replaces dead-end Validation Tab)
  const validate = useValidateDSL();
  const [showValDetails, setShowValDetails] = useState(false);
  useEffect(() => {
    if (dsl && latestVersionId) {
      validate.mutate(dsl);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latestVersionId]);

  // Tactile Ticket Controls synced with DSL
  const baseStopPct = Math.max(1, Math.min(30, Math.round(Math.abs(Number(riskCfg.stoploss ?? -0.08)) * 100)));
  const baseSlots = Math.max(1, Math.min(30, Number(univCfg.max_open_trades ?? riskCfg.max_open_trades ?? 5)));
  const isEquity = market === "a_share" || market === "us_stock" || market === "hk_stock";
  const defaultCap = isEquity ? 100000 : 10000;

  const [stopPct, setStopPct] = useState(baseStopPct);
  const [slots, setSlots] = useState(baseSlots);
  const [capital, setCapital] = useState(defaultCap);

  useEffect(() => {
    setStopPct(baseStopPct);
    setSlots(baseSlots);
  }, [baseStopPct, baseSlots, latestVersionId]);

  const paramsModified = stopPct !== baseStopPct || slots !== baseSlots;
  const stakeAmount = Math.round(((capital * 0.99) / Math.max(1, slots)) * 100) / 100;

  // Live Backtest Submission + Polling
  const createVersion = useCreateVersion(strategyId);
  const [starting, setStarting] = useState(false);
  const [universeStarting, setUniverseStarting] = useState(false);
  const [message, setMessage] = useState("");
  const [activeJob, setActiveJob] = useState<{
    commandId: string;
    status: string;
    error?: string | null;
  } | null>(null);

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
        const st = res.command_status || "unknown";
        const runId = res.backtest_run?.id ?? null;
        setActiveJob({ commandId: res.command_id, status: st, error: res.error_message });
        if (["succeeded", "completed"].includes(st)) {
          setMessage(`回测已完成${runId ? ` (#${runId})` : ""}，主图已刷新。`);
          notify("回测已完成", runId ? `记录 #${runId}` : "结果已更新", "bull");
          if (runId != null) setSelectedRunId(runId);
          refreshWorkspace();
        } else if (["failed", "cancelled", "timeout"].includes(st)) {
          setMessage(`回测失败：${res.error_message || st}`);
          notify("回测失败", res.error_message || st, "bear");
          refreshWorkspace();
        }
      } catch {
        // Retry silently on transient error
      }
    };
    const timer = window.setInterval(() => void poll(), 1500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeJob, strategyId]);

  const buildEffectiveDsl = (): Record<string, unknown> | null => {
    if (!dsl) return null;
    if (!paramsModified) return dsl;
    const next = structuredClone(dsl);
    next.risk = {
      ...((next.risk as Record<string, unknown>) ?? {}),
      stoploss: -Number((stopPct / 100).toFixed(4)),
      max_open_trades: slots,
    };
    if (next.universe && typeof next.universe === "object") {
      next.universe = {
        ...(next.universe as Record<string, unknown>),
        max_open_trades: slots,
      };
    }
    return next;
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
      setActiveJob({ commandId: res.command_id, status: res.status || "pending" });
      setMessage(`回测已提交 (${res.command_id.slice(0, 8)} · ${res.status || "pending"})，正在实时追踪…`);
      notify("回测已提交", `ID: ${res.command_id.slice(0, 8)}`, "amber");
      refreshWorkspace();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "提交失败";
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
      setMessage(
        `全市场组合回测已完成 (#${res.backtest_run_id ?? "—"} · ${res.universe_symbols.length} 只 · 收益 ${Number(res.metrics?.total_return ?? 0).toFixed(2)}%)`,
      );
      notify("组合回测已完成", `#${res.backtest_run_id ?? "—"}`, "bull");
      refreshWorkspace();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "组合回测提交失败";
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
  const activeIdx = hoverIdx != null && normCurve.length > 0 ? Math.min(hoverIdx, normCurve.length - 1) : normCurve.length - 1;

  // Headline Hero Stats (live-scrubbed when hovering chart!)
  const activeSummaryBt = backtests.find((b) => Number(b.id) === selectedRunId) ?? backtests[0];
  const resObj = (btDetail?.result ?? {}) as Record<string, unknown>;
  const isUniverseRun = Boolean(resObj.universe_mode);
  const alphaPct = resObj.alpha_pct as number | undefined;
  const benchPct = resObj.benchmark_return_pct as number | undefined;

  const displayReturnPct = useMemo(() => {
    if (normCurve.length >= 2) {
      if (hoverIdx != null || tf !== "ALL") {
        return (normCurve[activeIdx].nav - 1) * 100;
      }
    }
    const raw = btDetail?.total_return ?? activeSummaryBt?.total_return;
    return raw != null ? Number(raw) : null;
  }, [normCurve, hoverIdx, tf, activeIdx, btDetail, activeSummaryBt]);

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

  // Human-readable 4-step Strategy Pipeline parsed from real DSL
  const pipelineSteps = useMemo(() => {
    const entryRules = Array.isArray((dsl?.entry as Record<string, unknown> | undefined)?.rules)
      ? ((dsl!.entry as Record<string, unknown>).rules as Record<string, unknown>[])
      : [];
    const exitRules = Array.isArray((dsl?.exit as Record<string, unknown> | undefined)?.rules)
      ? ((dsl!.exit as Record<string, unknown>).rules as Record<string, unknown>[])
      : [];
    const filters = Array.isArray(dsl?.filters) ? (dsl!.filters as Record<string, unknown>[]) : [];
    const tfStr = String(dsl?.timeframe ?? "1d");
    const rankStr = univCfg.rank_by ? (RANK_LABEL[String(univCfg.rank_by)] ?? String(univCfg.rank_by)) : null;

    return [
      {
        step: "01",
        title: univCfg.mode === "dynamic_screener" ? "动态标的宇宙" : "固定资产篮子",
        desc: rankStr
          ? `${rankStr} · Top-${String(univCfg.top_k ?? 10)} · 换仓 ${String(univCfg.rebalance_interval ?? "1M")}`
          : `${symbols.slice(0, 4).join(", ")}${symbols.length > 4 ? ` 等 ${symbols.length} 只` : ""}`,
        stat: `${tfStr} · ${symbols.length} 只`,
      },
      {
        step: "02",
        title: "入场与过滤条件",
        desc:
          entryRules.length > 0
            ? entryRules.map(summarizeRule).join(` ${String((dsl?.entry as Record<string, unknown>)?.logic ?? "AND")} `)
            : "暂无入场规则，可在画布添加",
        stat: `${entryRules.length} 入场${filters.length > 0 ? ` · ${filters.length} 过滤` : ""}`,
      },
      {
        step: "03",
        title: "出场与止盈条件",
        desc:
          exitRules.length > 0
            ? exitRules.map(summarizeRule).join(` ${String((dsl?.exit as Record<string, unknown>)?.logic ?? "OR")} `)
            : "由硬止损 / 轮动换仓控制离场",
        stat: `${exitRules.length} 条规则`,
      },
      {
        step: "04",
        title: "仓位与风控护盾",
        desc: `单标的硬止损 -${stopPct}% · 并发上限 ${slots} 槽位 · 单仓 ${Math.round(Number(sizingCfg.position_pct ?? 0.1) * 100)}%${univCfg.hold_rank_buffer ? ` · 缓冲 Top-${String(univCfg.hold_rank_buffer)}` : ""}`,
        stat: `-${stopPct}% / ${slots}槽`,
      },
    ];
  }, [dsl, univCfg, sizingCfg, symbols, stopPct, slots]);

  // Readiness summary for right ticket deploy tab
  const readinessPassed = Number(readiness?.passed_count ?? 0);
  const readinessTotal = Number(readiness?.total ?? 11);
  const readinessPct = readinessTotal > 0 ? Math.round((readinessPassed / readinessTotal) * 100) : 0;

  // Chart SVG rendering math
  const W = 720, H = 228, padL = 6, padR = 54, padT = 14, padB = 24;
  const iw = W - padL - padR;
  const ih = H - padT - padB;

  const chartGeom = useMemo(() => {
    if (normCurve.length < 2) return null;
    const xAt = (i: number) => padL + (i / Math.max(normCurve.length - 1, 1)) * iw;

    if (chartMode === "dd") {
      const minD = Math.min(...ddVals, -3);
      const yAt = (v: number) => padT + (v / minD) * ih;
      const pts: [number, number][] = ddVals.map((v, i) => [xAt(i), yAt(v)]);
      const line = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
      const area = `M ${padL},${padT} ${pts.map((p) => `L ${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ")} L ${xAt(normCurve.length - 1).toFixed(1)},${padT} Z`;
      const ticks = [0, 0.5, 1].map((t) => ({ y: yAt(t * minD), label: `${(t * minD).toFixed(1)}%` }));
      return { xAt, pts, line, area, ticks, prevLine: "", curY: pts[activeIdx][1], yLabel: `${ddVals[activeIdx].toFixed(1)}%` };
    }

    const navs = normCurve.map((p) => p.nav);
    const pool = [...navs, ...prevNormNavs, 1];
    const minV = Math.min(...pool) * 0.992;
    const maxV = Math.max(...pool) * 1.008;
    const yAt = (v: number) => padT + (1 - (v - minV) / Math.max(maxV - minV, 1e-6)) * ih;
    const pts: [number, number][] = navs.map((v, i) => [xAt(i), yAt(v)]);
    const activePts = pts.slice(0, activeIdx + 1);
    const tailPts = pts.slice(activeIdx);
    const activeLine = smoothPath(activePts);
    const tailLine = tailPts.length > 1 ? smoothPath(tailPts) : "";
    const area =
      activePts.length > 1
        ? `${activeLine} L ${activePts[activePts.length - 1][0].toFixed(1)},${H - padB} L ${activePts[0][0].toFixed(1)},${H - padB} Z`
        : "";
    const prevLine =
      prevNormNavs.length === normCurve.length
        ? smoothPath(prevNormNavs.map((v, i) => [xAt(i), yAt(v)] as [number, number]))
        : "";
    const ticks = [0, 0.33, 0.66, 1].map((t) => {
      const v = minV + t * (maxV - minV);
      const pct = (v - 1) * 100;
      return { y: yAt(v), label: `${pct >= 0 ? "+" : ""}${pct.toFixed(0)}%` };
    });
    const baseLineY = yAt(1);
    const pctAtCur = (navs[activeIdx] - 1) * 100;
    return {
      xAt,
      pts,
      activeLine,
      tailLine,
      area,
      prevLine,
      ticks,
      baseLineY,
      curY: pts[activeIdx][1],
      yLabel: `${pctAtCur >= 0 ? "+" : ""}${pctAtCur.toFixed(1)}%`,
    };
  }, [normCurve, prevNormNavs, ddVals, chartMode, activeIdx, iw, ih]);

  const handleScrub = (clientX: number, rect: DOMRect) => {
    if (normCurve.length < 2) return;
    const pL = padL / W;
    const pR = padR / W;
    const rel = (clientX - rect.left) / Math.max(rect.width, 1);
    const norm = Math.min(1, Math.max(0, (rel - pL) / (1 - pL - pR)));
    setHoverIdx(Math.round(norm * (normCurve.length - 1)));
  };

  const capPresets = isEquity ? [100000, 500000, 1000000] : [10000, 50000, 100000];
  const sharpeVal = btDetail?.sharpe_ratio ?? activeSummaryBt?.sharpe_ratio;
  const mddVal = btDetail?.max_drawdown ?? activeSummaryBt?.max_drawdown;
  const wrVal = btDetail?.win_rate ?? activeSummaryBt?.win_rate;
  const pfVal = btDetail?.profit_factor;

  return (
    <div className="mx-auto w-full max-w-[1440px] px-5 py-5 xl:px-7 2xl:px-8">
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_344px]">
        {/* ================= LEFT MAIN STAGE (Coinbase x OKX Hero + Intelligence) ================= */}
        <div className="min-w-0 space-y-5">
          {/* Hero Metric + Mode Switcher */}
          <div className="space-y-2 border-b border-border pb-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-baseline gap-3">
                  <span
                    className={cn(
                      "tnum font-display text-[32px] font-bold leading-none tracking-tight",
                      displayReturnPct == null ? "text-text-3" : isPositive ? "text-bull" : "text-bear",
                    )}
                  >
                    {displayReturnPct != null
                      ? `${displayReturnPct >= 0 ? "+" : ""}${displayReturnPct.toFixed(2)}%`
                      : "待回测"}
                  </span>
                  {displayEquity != null && (
                    <span className="tnum font-mono text-[14px] font-semibold text-text">
                      {displayEquity.toLocaleString(undefined, { maximumFractionDigits: 0 })} {meta.settlement}
                    </span>
                  )}
                  {alphaPct != null && (
                    <span className={cn("tnum font-mono text-[13px] font-semibold", alphaPct >= 0 ? "text-bull" : "text-bear")}>
                      Alpha {alphaPct >= 0 ? "+" : ""}{alphaPct.toFixed(1)}%
                    </span>
                  )}
                </div>
                <div className="tnum font-mono text-[11.5px] text-text-3">
                  {normCurve.length >= 2 ? (
                    hoverIdx != null ? (
                      <>
                        {normCurve[activeIdx].date.slice(0, 10)} · 水下回撤{" "}
                        <span className="text-bear">{ddVals[activeIdx].toFixed(2)}%</span>
                        {benchPct != null ? ` · 同期基准 ${benchPct >= 0 ? "+" : ""}${benchPct.toFixed(2)}%` : ""}
                      </>
                    ) : (
                      <>
                        {normCurve[0].date.slice(0, 10)} → {normCurve[normCurve.length - 1].date.slice(0, 10)}
                        {selectedRunId != null ? ` · 回测 #${selectedRunId}` : ""} · 划动曲线实时查看切片
                      </>
                    )
                  ) : (
                    "在右侧「回测调优」点击启动回测，立即生成样本外净值与回撤曲线"
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {prevRunId != null && chartMode === "equity" && (
                  <button
                    type="button"
                    onClick={() => setShowPrevOverlay((v) => !v)}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                      showPrevOverlay
                        ? "border-accent/50 bg-accent-soft text-accent-text"
                        : "border-border text-text-3 hover:text-text",
                    )}
                  >
                    叠 #{prevRunId} 虚线
                  </button>
                )}
                <div className="inline-flex rounded-lg border border-border bg-surface p-0.5">
                  {(
                    [
                      { id: "equity", label: "净值曲线" },
                      { id: "dd", label: "水下回撤" },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setChartMode(m.id)}
                      className={cn(
                        "rounded-md px-2.5 py-1 text-[11.5px] font-semibold transition-colors",
                        chartMode === m.id ? "bg-card text-text shadow-sm" : "text-text-3 hover:text-text",
                      )}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Main Scrubbable SVG Stage */}
            {btLoading && selectedRunId != null ? (
              <div className="flex h-[228px] items-center justify-center rounded-xl border border-border/60 bg-surface/30 font-mono text-[12px] text-text-3">
                正在加载回测 #{selectedRunId} 净值数据…
              </div>
            ) : !chartGeom ? (
              <div className="flex h-[210px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-surface/25 px-6 text-center">
                <History className="size-6 text-text-3" />
                <div className="text-[13.5px] font-semibold text-text">暂无净值曲线数据</div>
                <div className="max-w-sm text-[12px] text-text-3">
                  点击右侧「启动回测」或「全市场组合回测」后，净值曲线、水下回撤与逐笔成交将自动渲染于此。
                </div>
              </div>
            ) : (
              <div className="pt-1">
                <svg
                  viewBox={`0 0 ${W} ${H}`}
                  className="h-[232px] w-full cursor-crosshair select-none overflow-visible"
                  onMouseMove={(e) => handleScrub(e.clientX, e.currentTarget.getBoundingClientRect())}
                  onMouseLeave={() => setHoverIdx(null)}
                >
                  <defs>
                    <linearGradient id={`studioEq-${gradUid}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={isPositive ? "var(--bull)" : "var(--bear)"} stopOpacity="0.2" />
                      <stop offset="100%" stopColor={isPositive ? "var(--bull)" : "var(--bear)"} stopOpacity="0" />
                    </linearGradient>
                  </defs>

                  {chartGeom.ticks.map((tk, i) => (
                    <g key={i}>
                      <line
                        x1={padL}
                        y1={tk.y}
                        x2={W - padR}
                        y2={tk.y}
                        stroke="var(--border)"
                        strokeWidth="1"
                        strokeDasharray="2 3"
                      />
                      <text
                        x={W - padR + 7}
                        y={tk.y + 3.5}
                        fill="var(--text-3)"
                        fontSize="10.5"
                        fontFamily="var(--font-mono)"
                      >
                        {tk.label}
                      </text>
                    </g>
                  ))}

                  {chartMode === "equity" && chartGeom.baseLineY != null && (
                    <line
                      x1={padL}
                      y1={chartGeom.baseLineY}
                      x2={W - padR}
                      y2={chartGeom.baseLineY}
                      stroke="var(--text-3)"
                      strokeWidth="1"
                      strokeDasharray="4 4"
                      opacity="0.45"
                    />
                  )}

                  {chartMode === "equity" && chartGeom.prevLine && (
                    <path
                      d={chartGeom.prevLine}
                      fill="none"
                      stroke="var(--accent)"
                      strokeWidth="1.4"
                      strokeDasharray="3 3"
                      opacity="0.7"
                    />
                  )}

                  {chartMode === "dd" ? (
                    <>
                      <path d={chartGeom.area} fill="color-mix(in srgb, var(--bear) 18%, transparent)" />
                      <path d={chartGeom.line} fill="none" stroke="var(--bear)" strokeWidth="2" />
                    </>
                  ) : (
                    <>
                      {chartGeom.area && <path d={chartGeom.area} fill={`url(#studioEq-${gradUid})`} />}
                      {chartGeom.tailLine && (
                        <path
                          d={chartGeom.tailLine}
                          fill="none"
                          stroke={isPositive ? "var(--bull)" : "var(--bear)"}
                          strokeWidth="2"
                          opacity="0.24"
                          strokeLinecap="round"
                        />
                      )}
                      {chartGeom.activeLine && (
                        <path
                          d={chartGeom.activeLine}
                          fill="none"
                          stroke={isPositive ? "var(--bull)" : "var(--bear)"}
                          strokeWidth="2.3"
                          strokeLinecap="round"
                        />
                      )}
                    </>
                  )}

                  {/* X-axis dates */}
                  {[0, Math.floor((normCurve.length - 1) * 0.33), Math.floor((normCurve.length - 1) * 0.66), normCurve.length - 1].map(
                    (mi, k) => (
                      <text
                        key={k}
                        x={chartGeom.xAt(mi)}
                        y={H - 5}
                        textAnchor={k === 0 ? "start" : k === 3 ? "end" : "middle"}
                        fill="var(--text-3)"
                        fontSize="10.5"
                        fontFamily="var(--font-mono)"
                      >
                        {normCurve[mi]?.date.slice(2, 10)}
                      </text>
                    ),
                  )}

                  {/* Active dot + OKX crosshair price/date pills */}
                  {(() => {
                    const cx = chartGeom.xAt(activeIdx);
                    const cy = chartGeom.curY;
                    const dotColor = chartMode === "dd" ? "var(--bear)" : isPositive ? "var(--bull)" : "var(--bear)";
                    const pillX = Math.max(36, Math.min(W - padR - 36, cx));
                    return (
                      <>
                        {hoverIdx != null && (
                          <>
                            <line
                              x1={cx}
                              y1={padT}
                              x2={cx}
                              y2={H - padB}
                              stroke="var(--text)"
                              strokeOpacity="0.28"
                              strokeWidth="1"
                              strokeDasharray="3 3"
                            />
                            <line
                              x1={padL}
                              y1={cy}
                              x2={W - padR}
                              y2={cy}
                              stroke="var(--text)"
                              strokeOpacity="0.2"
                              strokeWidth="1"
                              strokeDasharray="3 3"
                            />
                            <rect x={W - padR + 2} y={cy - 9} width="50" height="18" rx="4" fill="var(--text)" />
                            <text
                              x={W - padR + 27}
                              y={cy + 3.5}
                              textAnchor="middle"
                              fill="var(--bg)"
                              fontSize="10"
                              fontWeight="700"
                              fontFamily="var(--font-mono)"
                            >
                              {chartGeom.yLabel}
                            </text>
                            <rect x={pillX - 32} y={H - 18} width="64" height="16" rx="4" fill="var(--text)" />
                            <text
                              x={pillX}
                              y={H - 6.5}
                              textAnchor="middle"
                              fill="var(--bg)"
                              fontSize="9.5"
                              fontWeight="700"
                              fontFamily="var(--font-mono)"
                            >
                              {normCurve[activeIdx]?.date.slice(2, 10)}
                            </text>
                          </>
                        )}
                        <circle cx={cx} cy={cy} r="7" fill={dotColor} fillOpacity="0.2" />
                        <circle cx={cx} cy={cy} r="3.5" fill={dotColor} stroke="var(--bg)" strokeWidth="1.5" />
                      </>
                    );
                  })()}
                </svg>

                {/* Timeframe Pills + Tearsheet Jump */}
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1">
                    {(["3M", "6M", "1Y", "ALL"] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => {
                          setTf(t);
                          setHoverIdx(null);
                        }}
                        className={cn(
                          "rounded-full px-2.5 py-1 font-mono text-[11.5px] font-semibold transition-colors",
                          tf === t ? "bg-surface text-text" : "text-text-3 hover:text-text",
                        )}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                  {selectedRunId != null && (
                    <button
                      type="button"
                      onClick={() => navigate(`/factory?tab=backtest&run=${selectedRunId}`)}
                      className="inline-flex items-center gap-1 text-[12px] font-medium text-accent-text hover:opacity-80"
                    >
                      查看完整 Tearsheet
                      <ArrowRight className="size-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Lower Borderless Intelligence Tabs */}
          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border">
              <div className="flex items-center gap-5 overflow-x-auto">
                {(
                  [
                    { id: "pipeline", label: "策略流水线" },
                    { id: "trades", label: `回测与成交 (${backtests.length})` },
                    { id: "heatmap", label: "月度热力与回撤" },
                    { id: "versions", label: `版本线 (${versions.length})` },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setIntelTab(t.id)}
                    className={cn(
                      "-mb-px whitespace-nowrap border-b-2 pb-2.5 text-[12.5px] font-semibold transition-colors",
                      intelTab === t.id
                        ? "border-text text-text"
                        : "border-transparent text-text-3 hover:text-text",
                    )}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              {intelTab === "pipeline" && (
                <button
                  type="button"
                  onClick={onOpenCanvas}
                  className="mb-1.5 inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-[11.5px] font-semibold text-text-2 transition-colors hover:border-accent/50 hover:text-text"
                >
                  <Cpu className="size-3.5 text-accent-text" />
                  打开 16 节点全屏画布
                </button>
              )}
            </div>

            {/* Tab 1: Human-Readable Interactive Strategy Pipeline */}
            {intelTab === "pipeline" && (
              <div className="space-y-2">
                {pipelineSteps.map((p, idx) => {
                  const selected = selectedPipeStep === idx;
                  return (
                    <div
                      key={p.step}
                      role="button"
                      tabIndex={0}
                      onClick={() => setSelectedPipeStep(idx)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelectedPipeStep(idx);
                        }
                      }}
                      className={cn(
                        "flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-4 py-3 transition-colors",
                        selected
                          ? "border-accent/60 bg-accent-soft/25"
                          : "border-border bg-card hover:border-border-hover",
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className={cn(
                            "grid size-6 shrink-0 place-items-center rounded-md font-mono text-[11px] font-bold",
                            selected ? "bg-accent text-on-accent" : "bg-surface text-text-3",
                          )}
                        >
                          {p.step}
                        </span>
                        <div className="min-w-0">
                          <div className="text-[13px] font-semibold text-text">{p.title}</div>
                          <div className="mt-0.5 truncate font-mono text-[11.5px] text-text-2">{p.desc}</div>
                        </div>
                      </div>
                      <span className="tnum shrink-0 rounded-md bg-surface px-2.5 py-1 font-mono text-[11px] font-semibold text-text">
                        {p.stat}
                      </span>
                    </div>
                  );
                })}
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
                          <th className="px-2 py-2 text-right font-medium">Sharpe</th>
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
                              onClick={() => {
                                if (Number.isFinite(idNum)) {
                                  setSelectedRunId(idNum);
                                  setHoverIdx(null);
                                }
                              }}
                              className={cn(
                                "cursor-pointer transition-colors",
                                isSel ? "bg-accent-soft/45" : "hover:bg-surface-hover/60",
                              )}
                            >
                              <td className="py-2.5 pl-4 pr-2 font-mono text-[12px] font-bold text-text">
                                #{String(bt.id)}
                              </td>
                              <td className="px-2 py-2.5">
                                <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium" style={{ color: tone }}>
                                  <span className="size-1.5 rounded-full" style={{ background: tone }} />
                                  {String(bt.status ?? "—")}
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
                      <span>回测 #{selectedRunId} 成交明细 · 共 {trades.length} 笔</span>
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
                    <div className="max-h-[320px] overflow-auto rounded-xl border border-border bg-card">
                      <table className="w-full border-collapse text-left">
                        <thead className="sticky top-0 bg-surface">
                          <tr className="border-b border-border text-[11px] font-medium text-text-3">
                            <th className="py-2 pl-4 pr-2 font-medium">标的</th>
                            <th className="px-2 py-2 font-medium">退出原因</th>
                            <th className="px-2 py-2 text-right font-medium">收益</th>
                            <th className="pl-2 pr-4 py-2 text-right font-medium">平仓日</th>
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
                              <tr key={i} className="hover:bg-surface-hover/50">
                                <td className="py-2 pl-4 pr-2">
                                  <span className="inline-flex items-center gap-1.5 font-mono text-[12px] font-semibold text-text">
                                    {win ? <TrendingUp className="size-3.5 text-bull" /> : <TrendingDown className="size-3.5 text-bear" />}
                                    {String(t.symbol ?? t.pair ?? "—")}
                                  </span>
                                </td>
                                <td className="px-2 py-2 text-[11.5px] text-text-3">
                                  {String(t.exit_reason ?? "—")}
                                </td>
                                <td className={cn("tnum px-2 py-2 text-right font-mono text-[12px] font-bold", win ? "text-bull" : "text-bear")}>
                                  {win ? "+" : ""}{p.toFixed(2)}{hasPct ? "%" : ""}
                                </td>
                                <td className="tnum pl-2 pr-4 py-2 text-right font-mono text-[11px] text-text-3">
                                  {d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString("zh-CN") : "—"}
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

            {/* Tab 3: Monthly Heatmap */}
            {intelTab === "heatmap" && <StudioMonthlyHeatmap curve={fullCurve} />}

            {/* Tab 4: Version Timeline */}
            {intelTab === "versions" && (
              <div className="rounded-xl border border-border bg-card p-5">
                <VersionTimeline
                  strategyId={strategyId}
                  versions={versions as unknown as VersionItem[]}
                  latestVersionId={latestVersionId}
                />
              </div>
            )}
          </div>
        </div>

        {/* ================= RIGHT STICKY ACTION TICKET (OKX / Polymarket Style) ================= */}
        <aside className="rounded-2xl border border-border bg-card p-4 xl:sticky xl:top-16">
          {/* 2-Tab Ticket Switch */}
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface p-1">
            <button
              type="button"
              onClick={() => setTicketTab("tune")}
              className={cn(
                "rounded-lg py-2 text-[12px] font-semibold transition-all",
                ticketTab === "tune" ? "bg-card text-text shadow-sm" : "text-text-3 hover:text-text",
              )}
            >
              回测调优
            </button>
            <button
              type="button"
              onClick={() => setTicketTab("deploy")}
              className={cn(
                "rounded-lg py-2 text-[12px] font-semibold transition-all",
                ticketTab === "deploy" ? "bg-card text-text shadow-sm" : "text-text-3 hover:text-text",
              )}
            >
              模拟 / 上线
            </button>
          </div>

          {ticketTab === "tune" ? (
            <div className="mt-4 space-y-4">
              {/* Inline Live DSL Validation Pill */}
              <div className="rounded-xl border border-border bg-surface/60 px-3 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setShowValDetails((v) => !v)}
                    className="flex items-center gap-2 text-left text-[12px] font-semibold"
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
                        ? "校验 DSL 中…"
                        : validate.data?.valid
                          ? `DSL 校验通过${validate.data.warning_count > 0 ? ` (${validate.data.warning_count} 警告)` : ""}`
                          : validate.data
                            ? `校验失败 (${validate.data.error_count} 错误)`
                            : "待校验规则"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => dsl && validate.mutate(buildEffectiveDsl() ?? dsl)}
                    className="font-mono text-[11px] text-text-3 hover:text-text"
                  >
                    重检
                  </button>
                </div>
                {showValDetails && validate.data && (validate.data.errors.length > 0 || validate.data.warnings.length > 0) && (
                  <div className="mt-2 space-y-1.5 border-t border-border pt-2 text-[11px]">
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

              {/* Asset Pool Compact Summary */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11.5px] text-text-3">
                  <span>资产池 ({symbols.length} 只)</span>
                  <span className="font-mono">{String(dsl?.timeframe ?? "1d")}</span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {symbols.slice(0, 4).map((s) => (
                    <span key={s} className="rounded-md bg-surface px-2 py-0.5 font-mono text-[11px] text-text-2">
                      {s}
                    </span>
                  ))}
                  {symbols.length > 4 && (
                    <span className="rounded-md bg-surface px-2 py-0.5 font-mono text-[11px] text-text-3">
                      +{symbols.length - 4}
                    </span>
                  )}
                </div>
              </div>

              {/* Stop-loss Stepper */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11.5px] text-text-3">
                  <span>单标的硬止损</span>
                  <span className="font-mono">{stopPct !== baseStopPct ? `原 -${baseStopPct}%` : "风控层"}</span>
                </div>
                <div className="flex items-center justify-between rounded-xl border border-border bg-surface p-1">
                  <button
                    type="button"
                    aria-label="减少止损幅度"
                    onClick={() => setStopPct((v) => Math.max(2, v - 1))}
                    className="grid size-7 place-items-center rounded-lg bg-card text-text transition-opacity hover:opacity-80"
                  >
                    <Minus className="size-3.5" />
                  </button>
                  <span className="tnum font-mono text-[13.5px] font-bold text-text">-{stopPct}%</span>
                  <button
                    type="button"
                    aria-label="增加止损幅度"
                    onClick={() => setStopPct((v) => Math.min(25, v + 1))}
                    className="grid size-7 place-items-center rounded-lg bg-card text-text transition-opacity hover:opacity-80"
                  >
                    <Plus className="size-3.5" />
                  </button>
                </div>
              </div>

              {/* Slots Stepper */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11.5px] text-text-3">
                  <span>并发持仓槽位</span>
                  <span className="tnum font-mono">单槽 {stakeAmount.toLocaleString()}</span>
                </div>
                <div className="flex items-center justify-between rounded-xl border border-border bg-surface p-1">
                  <button
                    type="button"
                    aria-label="减少持仓槽位"
                    onClick={() => setSlots((v) => Math.max(1, v - 1))}
                    className="grid size-7 place-items-center rounded-lg bg-card text-text transition-opacity hover:opacity-80"
                  >
                    <Minus className="size-3.5" />
                  </button>
                  <span className="tnum font-mono text-[13.5px] font-bold text-text">{slots} 只</span>
                  <button
                    type="button"
                    aria-label="增加持仓槽位"
                    onClick={() => setSlots((v) => Math.min(25, v + 1))}
                    className="grid size-7 place-items-center rounded-lg bg-card text-text transition-opacity hover:opacity-80"
                  >
                    <Plus className="size-3.5" />
                  </button>
                </div>
              </div>

              {/* Capital Quick Chips */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11.5px] text-text-3">
                  <span>回测本金 ({meta.settlement})</span>
                  <span className="tnum font-mono text-text-2">{capital.toLocaleString()}</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {capPresets.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCapital(c)}
                      className={cn(
                        "tnum rounded-full border py-1.5 font-mono text-[11px] font-semibold transition-colors",
                        capital === c
                          ? "border-accent/60 bg-accent-soft text-accent-text"
                          : "border-border bg-surface text-text-2 hover:text-text",
                      )}
                    >
                      {c >= 10000 ? `${c / 10000}万` : c.toLocaleString()}
                    </button>
                  ))}
                </div>
              </div>

              {/* Summary Metrics */}
              <div className="space-y-2 border-t border-border pt-3 text-[12px]">
                <div className="flex items-center justify-between">
                  <span className="text-text-3">Sharpe 比率</span>
                  <span className="tnum font-mono font-semibold text-text">
                    {sharpeVal != null ? Number(sharpeVal).toFixed(2) : "—"}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-text-3">最大回撤</span>
                  <span className="tnum font-mono font-semibold text-bear">
                    {mddVal != null ? `${Number(mddVal).toFixed(1)}%` : "—"}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-text-3">胜率 / 盈亏比</span>
                  <span className="tnum font-mono font-semibold text-text">
                    {wrVal != null ? asWinRate(wrVal, !isUniverseRun && Number(wrVal) > 0 && Number(wrVal) <= 1) : "—"}
                    {" · "}
                    {pfVal !== undefined ? asProfitFactor(pfVal) : "—"}
                  </span>
                </div>
              </div>

              {/* Primary CTA (Preserves exact "启动回测" text for e2e!) */}
              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  disabled={starting || !latestVersionId || !dsl}
                  onClick={() => void handleStartBacktest()}
                  className="flex w-full items-center justify-center gap-2 rounded-full bg-accent py-2.5 text-[13px] font-bold text-on-accent transition-all hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <History className="size-4" />
                  {starting ? "提交中…" : "启动回测"}
                </button>
                <button
                  type="button"
                  disabled={universeStarting || !dsl}
                  onClick={() => void handleUniverseBacktest()}
                  className="w-full rounded-full border border-border bg-surface py-2 text-[12px] font-semibold text-text-2 transition-colors hover:border-border-hover hover:text-text disabled:opacity-45"
                >
                  {universeStarting ? "全市场测算中…" : "全市场 / 行业组合回测"}
                </button>
                {paramsModified && (
                  <div className="text-center font-mono text-[11px] text-accent-text">
                    已调整风控参数 · 启动回测时自动保存为新版本
                  </div>
                )}
              </div>

              {/* Live Job Tracker + Message ("回测已提交" preserved for e2e!) */}
              {(activeJob || message) && (
                <div className="rounded-xl border border-border bg-surface px-3 py-2.5 font-mono text-[11.5px]">
                  {activeJob && (
                    <div className="mb-1 flex items-center justify-between">
                      <span
                        className="rounded px-1.5 py-0.5 text-[10.5px] font-bold uppercase"
                        style={{
                          color: statusTone(activeJob.status),
                          background: `color-mix(in srgb, ${statusTone(activeJob.status)} 14%, transparent)`,
                        }}
                      >
                        {activeJob.status}
                      </span>
                      {["pending", "running", "retry_waiting"].includes(activeJob.status) && (
                        <span className="animate-pulse text-[11px] text-accent-text">实时追踪中…</span>
                      )}
                    </div>
                  )}
                  {message && <div className="leading-relaxed text-accent-text">{message}</div>}
                </div>
              )}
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

              {/* Publish Flow */}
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
                onGoto={() => setTicketTab("tune")}
              />

              {/* Recent Dryruns */}
              {dryruns.length > 0 && (
                <div className="space-y-1.5 border-t border-border pt-3">
                  <div className="text-[11.5px] font-semibold text-text-2">
                    近期模拟记录 ({dryruns.length})
                  </div>
                  {dryruns.slice(0, 3).map((dr) => (
                    <div key={String(dr.id)} className="flex items-center justify-between rounded-lg bg-surface px-2.5 py-2 font-mono text-[11px]">
                      <span className="text-text">#{String(dr.id).slice(0, 8)}</span>
                      <span style={{ color: statusTone(String(dr.status ?? "")) }}>
                        {String(dr.status ?? "—")}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

function StudioMonthlyHeatmap({ curve }: { curve: EquityPt[] }) {
  const monthly = useMemo(() => {
    const byMonth = new Map<string, { start: number; end: number }>();
    let prevEnd: number | null = null;
    for (const p of curve) {
      const ym = p.date.slice(0, 7);
      if (!byMonth.has(ym)) byMonth.set(ym, { start: prevEnd ?? p.value, end: p.value });
      byMonth.get(ym)!.end = p.value;
      prevEnd = p.value;
    }
    return [...byMonth.entries()].map(([ym, { start, end }]) => ({
      ym,
      ret: start > 0 ? ((end - start) / start) * 100 : 0,
    }));
  }, [curve]);

  if (monthly.length === 0) {
    return (
      <EmptyState
        compact
        icon={<History />}
        title="暂无月度热力数据"
        description="完成一次覆盖多月区间的回测后，将自动生成月度收益矩阵。"
      />
    );
  }

  const years = [...new Set(monthly.map((m) => m.ym.slice(0, 4)))];
  const months = ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"];
  const map = new Map(monthly.map((m) => [m.ym, m.ret]));

  const cellBg = (ret: number | undefined) => {
    if (ret == null || Math.abs(ret) < 1e-6) return "var(--surface)";
    if (ret > 5) return "color-mix(in srgb, var(--bull) 50%, transparent)";
    if (ret > 0) return "color-mix(in srgb, var(--bull) 20%, transparent)";
    if (ret < -5) return "color-mix(in srgb, var(--bear) 50%, transparent)";
    return "color-mix(in srgb, var(--bear) 20%, transparent)";
  };

  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="mb-3 grid grid-cols-[44px_repeat(12,minmax(0,1fr))] gap-1 text-center font-mono text-[11px] text-text-3">
        <div />
        {months.map((m) => (
          <div key={m}>{Number(m)}月</div>
        ))}
      </div>
      <div className="space-y-1.5">
        {years.map((yr) => (
          <div key={yr} className="grid grid-cols-[44px_repeat(12,minmax(0,1fr))] items-center gap-1">
            <div className="font-mono text-[11.5px] font-semibold text-text-2">{yr}</div>
            {months.map((m) => {
              const r = map.get(`${yr}-${m}`);
              const rounded = r != null ? (Object.is(Math.round(r), -0) ? 0 : Math.round(r)) : null;
              return (
                <div
                  key={m}
                  title={r != null ? `${yr}-${m}: ${r >= 0 ? "+" : ""}${r.toFixed(2)}%` : `${yr}-${m}`}
                  className="tnum flex h-8 items-center justify-center rounded-md font-mono text-[11px] font-semibold"
                  style={{ background: cellBg(r), color: r != null ? "var(--text)" : "var(--text-3)" }}
                >
                  {rounded != null ? `${rounded > 0 ? "+" : ""}${rounded}` : ""}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
