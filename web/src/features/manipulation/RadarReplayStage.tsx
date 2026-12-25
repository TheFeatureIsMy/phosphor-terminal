import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  Check,
  Clock,
  Eye,
  FileClock,
  Flame,
  Layers,
  Pause,
  Play,
  Radar as RadarIcon,
  Radio,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Swords,
} from "lucide-react";
import { AnimatedNumber, SpringPillTabs } from "@/components/clarity/MotionPrimitives";
import { DeskChart, type DeskCandle, type DeskMarker, type DeskPriceLine } from "@/components/desk/DeskChart";
import { EmptyState } from "@/components/shell/EmptyState";
import { SymbolIcon } from "@/components/shell/SymbolIcon";
import { VoltButton } from "@/components/shell/VoltButton";
import { api } from "@/lib/api";
import { formatHotspotSourceCn, formatPrice, formatVolume } from "@/lib/format";
import { useHotspotsFeed, useManipulationSimilarCases, useManipulationStrategyImpact } from "@/lib/hooks";
import { currencyPrefixForSymbol } from "@/lib/market";
import { cn } from "@/lib/utils";
import { useTheme } from "@/theme/ThemeProvider";
import type {
  ManipulationCaseDetail,
  ManipulationCaseSummary,
  ManipulationScore,
  ScannerHitItem,
  SectorHeatmapEntry,
} from "@/lib/types";
import type { RadarViewMode } from "./RadarTopBar";
import {
  formatManipulationTypeCn,
  formatRiskLevelCn,
  formatStageCn,
  FSM_STAGES,
  isCaseClosed,
  isPlainAsciiSentence,
  LAYER_LABELS,
  normalizeEvidenceFeatures,
  normalizePct,
  normalizeStageKey,
} from "./radarHelpers";

export { normalizeEvidenceFeatures };

interface RealCaseStep {
  step: number;
  time: string;
  tsSec: number | null;
  phase: string;
  title: string;
  detail: string;
  metric: string;
  tone: "warn" | "bear" | "bull";
}

function fmtDateTime(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 16);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  return `${mm}-${dd} ${hh}:${mi}`;
}

function toUnixSec(iso?: string | null): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
}

function nearestCandleTime(candles: DeskCandle[], tsSec: number | null, fallbackRatio: number): number {
  if (candles.length === 0) return 0;
  if (tsSec !== null) {
    let best = candles[0];
    let bestDiff = Math.abs(candles[0].time - tsSec);
    for (const c of candles) {
      const diff = Math.abs(c.time - tsSec);
      if (diff < bestDiff) {
        best = c;
        bestDiff = diff;
      }
    }
    return best.time;
  }
  const idx = Math.min(candles.length - 1, Math.max(0, Math.round(fallbackRatio * (candles.length - 1))));
  return candles[idx].time;
}

/**
 * Center Elevated Forensic Stage with strict separation between:
 * - `live` (实时监控): calm normal-state UX, zero fake manipulation markers, zero lifecycle stepper
 * - `cases` (历史操纵案例): event-driven case dossier, auto-adapted window (no 5m/15m/1h switcher),
 *   connected 5-stage lifecycle stepper, and ONLY real timeline markers.
 */
export function RadarReplayStage({
  viewMode,
  symbol,
  lead,
  leadScorePct,
  activeCase,
  caseDetail,
  activeHit,
  sectorHeatmap,
  radarSector,
  onSelectSector,
  onOpenCreate,
  onJumpToCase,
}: {
  viewMode: RadarViewMode;
  symbol: string;
  lead?: ManipulationScore;
  leadScorePct: number;
  activeCase?: ManipulationCaseSummary;
  caseDetail?: ManipulationCaseDetail;
  activeHit?: ScannerHitItem;
  sectorHeatmap: SectorHeatmapEntry[];
  radarSector: string;
  onSelectSector: (sectorId: string) => void;
  onOpenCreate: (mode?: "realtime" | "historical") => void;
  onJumpToCase?: (c: ManipulationCaseSummary) => void;
}) {
  const { palette, isDark, isCnPolarity } = useTheme();
  // Live surveillance uses a clean chart zoom (intraday 1h vs swing 4h); cases auto-adapt with zero manual picker
  const [liveChartZoom, setLiveChartZoom] = useState<"1h" | "4h">("1h");
  const [stepIdx, setStepIdx] = useState(0);
  const [autoReplay, setAutoReplay] = useState(false);
  const [liveTab, setLiveTab] = useState<"fingerprint" | "micro" | "sectors">("fingerprint");
  const [caseTab, setCaseTab] = useState<"fingerprint" | "micro" | "precedents">("fingerprint");
  const [selectedLayerKey, setSelectedLayerKey] = useState<string>("D_social");

  const effectiveTimeframe = viewMode === "cases" ? "1h" : liveChartZoom;
  const effectiveLimit = viewMode === "cases" ? 500 : 240;

  const { data: hotspotsData } = useHotspotsFeed(symbol);
  const socialFeedItems = hotspotsData?.items ?? [];

  const { data: similarData } = useManipulationSimilarCases(
    viewMode === "cases" ? (activeCase?.id ?? null) : null
  );
  const { data: impactData } = useManipulationStrategyImpact(
    viewMode === "cases" ? (activeCase?.id ?? null) : null
  );

  const candlesQ = useQuery({
    queryKey: ["radar", "candles", symbol, effectiveTimeframe, effectiveLimit],
    queryFn: () =>
      api.get<{ candles: DeskCandle[] }>(
        `/api/v2/trace/candles?symbol=${encodeURIComponent(symbol)}&timeframe=${encodeURIComponent(effectiveTimeframe)}&limit=${effectiveLimit}`
      ),
    retry: false,
    enabled: Boolean(symbol) && (viewMode === "live" || Boolean(activeCase)),
    refetchInterval: viewMode === "live" ? 15_000 : false,
  });

  const candles = candlesQ.data?.candles ?? [];

  const isDanger = leadScorePct >= 65;
  const isWarn = !isDanger && leadScorePct >= 40;
  const ccy = currencyPrefixForSymbol(symbol);
  const chg24h = activeHit?.change_24h_pct;

  // Real case timeline steps — ONLY populated in `cases` mode from REAL backend timeline / case record (zero fabrication)
  const realCaseSteps = useMemo<RealCaseStep[]>(() => {
    if (viewMode !== "cases" || !activeCase) return [];
    const timeline = caseDetail?.timeline ?? [];
    if (timeline.length > 0) {
      return timeline.map((ev, i) => {
        const st = ev.stage.toLowerCase();
        const conf = ev.confidence != null ? `${Math.round(normalizePct(ev.confidence))}%` : "已确认";
        const iso = ev.timestamp ?? ev.entered_at;
        const rawRationale = caseDetail?.trading_signal?.aggressive?.rationale;
        const cnRationale = rawRationale && !isPlainAsciiSentence(rawRationale) ? rawRationale : null;
        return {
          step: i + 1,
          time: fmtDateTime(iso),
          tsSec: toUnixSec(iso),
          phase: formatStageCn(st),
          title: `进入「${formatStageCn(st)}」`,
          detail:
            i === timeline.length - 1 && cnRationale
              ? cnRationale
              : `案件演化至「${formatStageCn(st)}」阶段，模型置信度 ${conf}。`,
          metric: `置信 ${conf}`,
          tone:
            st === "collapse" || st === "distribute" || st === "markdown"
              ? "bear"
              : st === "accumulating" || st === "accumulate"
              ? "bull"
              : "warn",
        };
      });
    }
    const st = (caseDetail?.lifecycle_stage ?? activeCase.lifecycle_stage ?? "suspected").toLowerCase();
    const conf = `${Math.round(normalizePct(caseDetail?.confidence ?? activeCase.confidence))}%`;
    const typeCn = formatManipulationTypeCn(activeCase.manipulation_type);
    return [
      {
        step: 1,
        time: fmtDateTime(activeCase.created_at),
        tsSec: toUnixSec(activeCase.created_at),
        phase: formatStageCn(st),
        title: `立案确认：${typeCn}`,
        detail: `系统于 ${fmtDateTime(activeCase.created_at)} 识别并归档「${typeCn}」案件，当前状态：${formatStageCn(st)}。`,
        metric: `置信 ${conf}`,
        tone: st === "collapse" || st === "distribute" ? "bear" : "warn",
      },
    ];
  }, [viewMode, activeCase, caseDetail]);

  useEffect(() => {
    setStepIdx(Math.max(0, realCaseSteps.length - 1));
    setAutoReplay(false);
  }, [activeCase?.id, realCaseSteps.length]);

  useEffect(() => {
    if (!autoReplay || realCaseSteps.length <= 1) return;
    const t = window.setInterval(() => {
      setStepIdx((prev) => {
        if (prev >= realCaseSteps.length - 1) {
          setAutoReplay(false);
          return prev;
        }
        return prev + 1;
      });
    }, 1400);
    return () => window.clearInterval(t);
  }, [autoReplay, realCaseSteps.length]);

  const curCaseStep = realCaseSteps[stepIdx] ?? realCaseSteps[realCaseSteps.length - 1];

  const chartColors = useMemo(() => {
    const isCyber = palette === "cyber";
    const greenHex = isCyber ? "#00ff9d" : "#3df584";
    const redHex = isCyber ? "#ff3b3b" : "#ff4d6d";
    const bullHex = isCnPolarity ? redHex : greenHex;
    const bearHex = isCnPolarity ? greenHex : redHex;
    const accentHex = isCyber ? "#00ff9d" : "#d8ff3d";
    const warnHex = isCyber ? "#ffb800" : "#ffb84d";
    return { bullHex, bearHex, accentHex, warnHex };
  }, [palette, isCnPolarity]);

  const priceLines = useMemo<DeskPriceLine[]>(() => {
    if (candles.length === 0) return [];
    const highs = candles.map((c) => c.high);
    const lows = candles.map((c) => c.low);
    const peak = Math.max(...highs);
    const trough = Math.min(...lows);
    const out: DeskPriceLine[] = [
      { price: peak, color: chartColors.bearHex, title: "区间高点", dashed: true },
      { price: trough, color: chartColors.bullHex, title: "区间低点", dashed: true },
    ];
    if (viewMode === "live" && activeHit?.price) {
      out.push({ price: activeHit.price, color: chartColors.accentHex, title: "当前监控价", dashed: false });
    }
    return out;
  }, [candles, viewMode, activeHit, chartColors]);

  // HONEST MARKERS:
  // - Live mode: ZERO fabricated manipulation arrows! Clean K-line unless truly needed.
  // - Cases mode: ONLY real case timeline events mapped to actual candle timestamps!
  const markers = useMemo<DeskMarker[]>(() => {
    if (candles.length === 0) return [];
    if (viewMode === "live") {
      return [];
    }
    const total = Math.max(1, realCaseSteps.length);
    return realCaseSteps.slice(0, stepIdx + 1).map((st, idx) => ({
      time: nearestCandleTime(candles, st.tsSec, (idx + 1) / (total + 1)),
      position: st.tone === "bull" ? "belowBar" : "aboveBar",
      color:
        st.tone === "bear"
          ? chartColors.bearHex
          : st.tone === "bull"
          ? chartColors.bullHex
          : chartColors.warnHex,
      shape: st.tone === "bull" ? "arrowUp" : st.tone === "bear" ? "arrowDown" : "circle",
      text: `${st.phase}`,
    }));
  }, [candles, viewMode, realCaseSteps, stepIdx, chartColors]);

  const stopHuntPct = Math.round(normalizePct(lead?.stop_hunt_score ?? caseDetail?.evidence_layers?.A_price?.score));
  const pumpDumpPct = Math.round(normalizePct(lead?.pump_dump_score));
  const liqTrapPct = Math.round(normalizePct(lead?.liquidity_trap_score ?? caseDetail?.evidence_layers?.B_orderbook?.score));
  const holderPct = Math.round(normalizePct(lead?.holder_concentration_score ?? caseDetail?.evidence_layers?.C_onchain?.score));
  const fundingSqPct = Math.round(normalizePct(lead?.funding_squeeze_score ?? caseDetail?.evidence_layers?.E_cross_market?.score));

  const bFeatures = normalizeEvidenceFeatures(caseDetail?.evidence_layers?.B_orderbook?.features);
  const cFeatures = normalizeEvidenceFeatures(caseDetail?.evidence_layers?.C_onchain?.features);

  const layerFallbackScores: Record<string, number | null> = {
    A_price: lead ? Math.max(normalizePct(lead.stop_hunt_score), normalizePct(lead.pump_dump_score)) : null,
    B_orderbook: lead ? normalizePct(lead.liquidity_trap_score) : null,
    C_onchain: lead ? normalizePct(lead.holder_concentration_score) : null,
    D_social: lead ? normalizePct(lead.manipulation_score) : null,
    E_cross_market: lead ? normalizePct(lead.funding_squeeze_score) : null,
  };
  const selectedLayerDetail = caseDetail?.evidence_layers?.[selectedLayerKey];
  const selectedLayerQuality = selectedLayerDetail?.quality ?? selectedLayerDetail?.data_quality ?? 0;
  const selectedLayerFeatures = normalizeEvidenceFeatures(selectedLayerDetail?.features);

  const layerEntries = Object.entries(LAYER_LABELS);
  const layerValues = layerEntries.map(([key, label]) => {
    const layer = caseDetail?.evidence_layers?.[key];
    const rawScore = layer?.score ?? layerFallbackScores[key];
    const scorePct = rawScore !== null && rawScore !== undefined ? Math.round(normalizePct(rawScore)) : null;
    return { key, label, scorePct };
  });
  const hasLayerDanger = layerValues.some((v) => (v.scorePct ?? 0) >= 65);

  /* ================= EMPTY STATE FOR HISTORICAL CASES MODE WHEN NO CASE EXISTS ================= */
  if (viewMode === "cases" && !activeCase) {
    return (
      <div className="quant-card flex min-h-[460px] min-w-0 flex-1 flex-col items-center justify-center rounded-2xl p-8 text-center xl:h-full">
        <EmptyState
          icon={<FileClock />}
          title="当前市场暂无历史操纵案例"
          description="系统仅在检出明确异常操纵特征或执行历史 K 线回溯建案后生成案例档案，不会对正常波动的标的强行贴上操纵标签。"
          action={
            <VoltButton variant="primary" icon={<FileClock className="size-4" />} onClick={() => onOpenCreate("historical")}>
              发起历史 K 线回溯建案
            </VoltButton>
          }
        />
      </div>
    );
  }

  const caseStageKey = caseDetail?.lifecycle_stage ?? activeCase?.lifecycle_stage ?? "suspected";
  const normCaseStage = normalizeStageKey(caseStageKey);
  const activeStageIdx = FSM_STAGES.findIndex((s) => s.key === normCaseStage);
  const caseConfPct = activeCase ? Math.round(normalizePct(caseDetail?.confidence ?? activeCase.confidence)) : 0;
  const caseResolved = isCaseClosed(caseStageKey);
  const caseTypeCn = formatManipulationTypeCn(caseDetail?.manipulation_type ?? activeCase?.manipulation_type);
  const outcome = caseDetail?.outcome;
  const hasCaseOutcome =
    viewMode === "cases" &&
    outcome &&
    (outcome.peak_price_change_pct != null || outcome.collapse_depth_pct != null);

  const renderMicrostructure = () => (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-[13px] font-semibold text-text">
          <Flame className="size-4 text-accent-text" />
          <span>盘口与量价异常读数</span>
        </div>
        <div className="space-y-2.5">
          {[
            {
              label: "A · 猎杀止损插针",
              pct: stopHuntPct,
              note: stopHuntPct >= 65 ? "插针高危" : stopHuntPct >= 40 ? "需关注" : "平稳",
              tone: stopHuntPct >= 65 ? "bear" : stopHuntPct >= 40 ? "warn" : "bull",
            },
            {
              label: "A · 拉砸洗盘振幅",
              pct: pumpDumpPct,
              note: pumpDumpPct >= 65 ? "洗盘剧烈" : pumpDumpPct >= 40 ? "波动放大" : "温和",
              tone: pumpDumpPct >= 65 ? "warn" : "bull",
            },
            {
              label: "B · 盘口假墙 / 流动性陷阱",
              pct: liqTrapPct,
              note: liqTrapPct >= 65 ? "疑似撤单诱捕" : liqTrapPct >= 40 ? "挂单偏薄" : "承接正常",
              tone: liqTrapPct >= 65 ? "bear" : liqTrapPct >= 40 ? "warn" : "bull",
            },
          ].map((row) => (
            <div key={row.label} className="space-y-1">
              <div className="flex items-center justify-between text-[12px]">
                <span className="text-text-2">{row.label}</span>
                <span
                  className={cn(
                    "tnum font-mono font-semibold",
                    row.tone === "bear" ? "text-bear" : row.tone === "warn" ? "text-warn" : "text-bull"
                  )}
                >
                  {row.pct}分 · {row.note}
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-surface">
                <div
                  className={cn(
                    "h-full rounded-full transition-all duration-500",
                    row.tone === "bear" ? "bg-bear" : row.tone === "warn" ? "bg-warn" : "bg-bull"
                  )}
                  style={{ width: `${Math.max(3, row.pct)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
        {bFeatures.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1 font-mono text-[11px] text-text-2">
            {bFeatures.slice(0, 4).map((f) => (
              <span key={f.name} className="rounded-lg border border-border bg-surface px-2 py-0.5">
                {f.name}: {f.value}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-4">
        <div className="flex items-center justify-between text-[13px]">
          <span className="flex items-center gap-2 font-semibold text-text">
            <Swords className="size-4 text-accent-text" />
            <span>筹码分布与合约压力</span>
          </span>
          {activeHit?.funding_rate != null && (
            <span className="tnum font-mono text-[11.5px] text-text-2">
              费率 {(activeHit.funding_rate * 100).toFixed(4)}%
            </span>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="flex justify-between font-mono text-[11.5px]">
            <span className="font-semibold text-bear">大资金集中度 {holderPct}%</span>
            <span className="font-semibold text-bull">市场分散筹码 {100 - holderPct}%</span>
          </div>
          <div className="flex h-3 w-full overflow-hidden rounded-full bg-surface">
            <div className="h-full bg-bear/85 transition-all duration-500" style={{ width: `${holderPct}%` }} />
            <div className="h-full bg-bull/70 transition-all duration-500" style={{ width: `${100 - holderPct}%` }} />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 border-t border-border pt-3.5 text-[12px]">
          <div>
            <div className="text-[11px] text-text-3">E · 费率 / 合约挤压指数</div>
            <div className={cn("tnum mt-1 font-display text-[18px] font-bold", fundingSqPct >= 65 ? "text-bear" : "text-text")}>
              {fundingSqPct} <span className="text-[12px] font-normal text-text-3">/ 100</span>
            </div>
          </div>
          <div>
            <div className="text-[11px] text-text-3">{cFeatures.length > 0 ? cFeatures[0].name : "24h 成交额"}</div>
            <div className="tnum mt-1 font-display text-[18px] font-bold text-text">
              {cFeatures.length > 0
                ? cFeatures[0].value
                : activeHit
                ? formatVolume(activeHit.quote_volume_24h, ccy)
                : "—"}
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  const renderFingerprint = () => {
    const cx = 80;
    const cy = 80;
    const maxR = 56;
    const pointAt = (idx: number, pct: number) => {
      const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / 5;
      const r = (Math.max(12, pct) / 100) * maxR;
      return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)] as const;
    };
    const polygonPts = layerValues
      .map((v, i) => pointAt(i, v.scorePct ?? 14).map((n) => n.toFixed(1)).join(","))
      .join(" ");
    const rings = [33, 66, 100];

    return (
      <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-[200px_minmax(0,1fr)]">
        <svg
          viewBox="0 0 160 160"
          className="mx-auto size-[168px] shrink-0 overflow-visible"
          role="img"
          aria-label={`${symbol} 五维特征雷达图`}
        >
          {rings.map((ring) => {
            const rPts = layerEntries
              .map((_, i) => pointAt(i, ring).map((n) => n.toFixed(1)).join(","))
              .join(" ");
            return (
              <polygon
                key={ring}
                points={rPts}
                fill="none"
                stroke="var(--border)"
                strokeDasharray={ring < 100 ? "2 2" : undefined}
              />
            );
          })}
          {layerEntries.map((_, i) => {
            const [px, py] = pointAt(i, 100);
            const [lx, ly] = pointAt(i, 120);
            return (
              <g key={i}>
                <line x1={cx} y1={cy} x2={px} y2={py} stroke="var(--border)" />
                <text x={lx} y={ly + 4} textAnchor="middle" className="fill-text-2 font-mono text-[11px] font-bold">
                  {["A", "B", "C", "D", "E"][i]}
                </text>
              </g>
            );
          })}
          <polygon
            points={polygonPts}
            fill={
              hasLayerDanger
                ? "color-mix(in srgb, var(--bear) 18%, transparent)"
                : "color-mix(in srgb, var(--accent) 18%, transparent)"
            }
            stroke={hasLayerDanger ? "var(--bear)" : "var(--accent)"}
            strokeWidth="2"
          />
          {layerValues.map((v, i) => {
            const [vx, vy] = pointAt(i, v.scorePct ?? 14);
            return (
              <circle
                key={v.key}
                cx={vx}
                cy={vy}
                r={selectedLayerKey === v.key ? 4 : 2.6}
                fill={
                  (v.scorePct ?? 0) >= 65
                    ? "var(--bear)"
                    : selectedLayerKey === v.key
                    ? "var(--accent)"
                    : "var(--text-2)"
                }
              />
            );
          })}
        </svg>

        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {layerValues.map(({ key, label, scorePct }) => {
              const active = selectedLayerKey === key;
              const danger = scorePct !== null && scorePct >= 65;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedLayerKey(key)}
                  className={cn(
                    "flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition",
                    active
                      ? "border-accent bg-accent-soft/70"
                      : "border-border bg-surface/50 hover:border-border-hover hover:bg-surface"
                  )}
                >
                  <span className="text-[12px] font-semibold text-text">{label}</span>
                  <div className="flex w-24 items-center gap-2">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-card">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${scorePct ?? 0}%`,
                          background: danger ? "var(--bear)" : "var(--accent)",
                        }}
                      />
                    </div>
                    <span
                      className={cn(
                        "tnum w-7 text-right font-mono text-[12px] font-bold",
                        scorePct === null ? "text-text-3" : danger ? "text-bear" : "text-accent-text"
                      )}
                    >
                      {scorePct === null ? "--" : scorePct}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="rounded-xl border border-border bg-surface/50 px-4 py-3 text-[12.5px]">
            <div className="flex items-center justify-between gap-2 text-[11.5px]">
              <span className="font-semibold text-accent-text">
                {LAYER_LABELS[selectedLayerKey] ?? selectedLayerKey} · 维度解读
              </span>
              <span className="text-text-3">
                {selectedLayerDetail
                  ? selectedLayerDetail.available
                    ? `数据完整度 ${Math.round(normalizePct(selectedLayerQuality))}%`
                    : "数据源待接入"
                  : lead
                  ? "实时采样"
                  : "待采样"}
              </span>
            </div>
            <p className="mt-1.5 leading-relaxed text-text-2">
              {selectedLayerDetail?.reason
                ? selectedLayerDetail.reason
                : lead
                ? `${symbol} 当前 ${LAYER_LABELS[selectedLayerKey]} 读数为 ${
                    layerFallbackScores[selectedLayerKey] !== null
                      ? `${Math.round(layerFallbackScores[selectedLayerKey]!)} / 100`
                      : "--"
                  }，处于正常波动区间。`
                : `发起扫盘或体检后，将在此展示 ${symbol} 该维度的异常明细与特征值。`}
            </p>
            {selectedLayerFeatures.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {selectedLayerFeatures.slice(0, 4).map((f) => (
                  <span
                    key={f.name}
                    className="rounded-md border border-border bg-card px-2 py-0.5 font-mono text-[11px] text-text-2"
                  >
                    {f.name}: <span className="text-accent-text">{f.value}</span>
                  </span>
                ))}
              </div>
            )}
            {selectedLayerKey === "D_social" && socialFeedItems.length > 0 && (
              <div className="mt-3 space-y-1.5 border-t border-border pt-2.5">
                <div className="flex items-center justify-between font-mono text-[11px] text-text-3">
                  <span>实时舆情与快讯佐证（{socialFeedItems.length} 条）</span>
                  <Link to="/research?tab=sentiment" className="text-accent-text hover:underline">
                    查看全部情绪流 →
                  </Link>
                </div>
                {socialFeedItems.slice(0, 3).map((item) => (
                  <div
                    key={item.id}
                    className="flex items-start justify-between gap-2 rounded-lg border border-border/70 bg-card/70 px-2.5 py-1.5 text-[11.5px]"
                  >
                    {item.url ? (
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="line-clamp-1 flex-1 text-text transition hover:text-accent-text hover:underline"
                      >
                        {item.title}
                      </a>
                    ) : (
                      <span className="line-clamp-1 flex-1 text-text">{item.title}</span>
                    )}
                    <span className="shrink-0 font-mono text-[11px] text-text-3">
                      {formatHotspotSourceCn(item.source)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="quant-card min-w-0 flex-1 overflow-y-auto rounded-2xl xl:h-full">
      {/* ================= Section 1: Mode-Specific Hero + Chart ================= */}
      <section className="border-b border-border px-5 py-5 lg:px-6">
        {viewMode === "live" ? (
          <>
            {/* LIVE SURVEILLANCE HEADER (Honest calm state vs anomaly alert) */}
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-[12px] font-medium text-text-3">
                  <Radio className="size-3.5 text-bull" />
                  <SymbolIcon symbol={symbol} size="md" />
                  <span className="font-mono text-[14px] font-bold text-text">{symbol}</span>
                  {activeHit?.price != null && (
                    <span className="tnum font-mono text-[13px] font-semibold text-text-2">
                      {formatPrice(activeHit.price, symbol)}
                    </span>
                  )}
                  {chg24h != null && (
                    <span
                      className={cn(
                        "tnum rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold",
                        chg24h >= 0 ? "bg-bull-soft text-bull" : "bg-bear-soft text-bear"
                      )}
                    >
                      24h {chg24h >= 0 ? "+" : ""}
                      {chg24h.toFixed(2)}%
                    </span>
                  )}
                  <span>· 实时盘面监控</span>
                </div>

                <div className="mt-2 flex flex-wrap items-baseline gap-3">
                  <div className="flex items-baseline gap-1">
                    <AnimatedNumber
                      value={leadScorePct}
                      decimals={0}
                      className={cn(
                        "font-display text-[44px] font-bold leading-none tracking-[-0.035em]",
                        isDanger ? "text-bear" : isWarn ? "text-warn" : "text-bull"
                      )}
                    />
                    <span className="font-display text-[16px] font-semibold text-text-3">/ 100</span>
                  </div>

                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold",
                      isDanger
                        ? "bg-bear-soft text-bear"
                        : isWarn
                        ? "bg-warn/15 text-warn"
                        : "bg-bull-soft text-bull"
                    )}
                  >
                    {isDanger ? (
                      <ShieldAlert className="size-3.5" />
                    ) : (
                      <ShieldCheck className="size-3.5" />
                    )}
                    {isDanger
                      ? `实时高危预警 · ${formatRiskLevelCn(lead?.risk_level)}`
                      : isWarn
                      ? "轻度异动 · 持续观察"
                      : "当前盘面平稳 · 未检出明显操纵"}
                  </span>
                </div>
              </div>

              {/* Quiet Chart View Zoom (ONLY for live market chart browsing) */}
              <div className="flex items-center gap-2">
                <SpringPillTabs
                  size="sm"
                  value={liveChartZoom}
                  onChange={(z) => setLiveChartZoom(z)}
                  items={[
                    { id: "1h" as const, label: "日内走势" },
                    { id: "4h" as const, label: "波段走势" },
                  ]}
                />
              </div>
            </div>

            {/* If this symbol ALSO has a confirmed active manipulation case, show an explicit bridge banner */}
            {activeCase && onJumpToCase && (
              <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-bear/30 bg-bear-soft/60 px-4 py-2.5 text-[12px]">
                <div className="flex items-center gap-2 text-text">
                  <ShieldAlert className="size-4 shrink-0 text-bear" />
                  <span>
                    该标的关联一笔操纵案例：
                    <strong className="ml-1 text-bear">{formatManipulationTypeCn(activeCase.manipulation_type)}</strong>（
                    {formatStageCn(activeCase.lifecycle_stage)}）
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onJumpToCase(activeCase)}
                  className="inline-flex items-center gap-1 font-semibold text-bear hover:underline"
                >
                  <span>切换至案例档案复盘</span>
                  <ArrowRight className="size-3.5" />
                </button>
              </div>
            )}
          </>
        ) : (
          <>
            {/* HISTORICAL / ACTIVE CASE FORENSIC HEADER (NO 5m/15m/1h timeframe switcher!) */}
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-[12px] font-medium text-text-3">
                  <FileClock className={cn("size-3.5", caseResolved ? "text-text-2" : "text-bear")} />
                  <span className="font-mono text-[14px] font-bold text-text">{activeCase!.symbol}</span>
                  <span
                    className={cn(
                      "rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                      caseResolved ? "bg-surface text-text-2" : "bg-bear-soft text-bear"
                    )}
                  >
                    {caseResolved ? "历史结案复盘" : "活跃案件追踪"}
                  </span>
                  <span className="tnum inline-flex items-center gap-1 font-mono text-[11.5px] text-text-3">
                    <Clock className="size-3" />
                    立案 {fmtDateTime(activeCase!.created_at)}
                  </span>
                </div>

                <div className="mt-2 flex flex-wrap items-baseline gap-3">
                  <div className="flex items-baseline gap-1">
                    <AnimatedNumber
                      value={caseConfPct}
                      decimals={0}
                      suffix="%"
                      className="font-display text-[44px] font-bold leading-none tracking-[-0.035em] text-bear"
                    />
                    <span className="text-[13px] font-medium text-text-3">案件置信度</span>
                  </div>
                  <span className="rounded-full bg-violet/15 px-3 py-1 text-[12px] font-semibold text-violet">
                    {caseTypeCn}
                  </span>
                  <span className="rounded-full border border-border bg-surface px-2.5 py-0.5 text-[11.5px] font-medium text-text-2">
                    状态：{formatStageCn(caseStageKey)}
                  </span>
                </div>
              </div>

              {/* Event-Driven Window Badge + Replay (ONLY if case has multi-step timeline) */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-border bg-surface px-3 py-1.5 text-[11.5px] font-medium text-text-2">
                  事件窗口 · 自动适配周期
                </span>
                {realCaseSteps.length > 1 && (
                  <VoltButton
                    size="sm"
                    variant={autoReplay ? "secondary" : "primary"}
                    onClick={() => {
                      if (!autoReplay && stepIdx >= realCaseSteps.length - 1) setStepIdx(0);
                      setAutoReplay((v) => !v);
                    }}
                  >
                    {autoReplay ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
                    <span>{autoReplay ? "暂停回放" : "回放作案演化"}</span>
                  </VoltButton>
                )}
              </div>
            </div>

            {/* Connected 5-Stage Manipulation Lifecycle Stepper — ONLY rendered for real Manipulation Cases! */}
            <div className="mt-4 flex items-center justify-between gap-1 overflow-x-auto rounded-2xl border border-border bg-surface/50 px-4 py-3">
              {FSM_STAGES.map((st, idx) => {
                const passed = activeStageIdx >= 0 && idx < activeStageIdx;
                const current = idx === activeStageIdx;
                return (
                  <div key={st.key} className="flex min-w-0 flex-1 items-center">
                    <div className="flex shrink-0 items-center gap-2">
                      <span
                        className={cn(
                          "flex size-5 items-center justify-center rounded-full border font-mono text-[11px] font-bold transition",
                          current
                            ? "border-bear bg-bear text-on-bear"
                            : passed
                            ? "border-bull bg-bull-soft text-bull"
                            : "border-border bg-card text-text-3"
                        )}
                      >
                        {passed ? <Check className="size-3" /> : idx + 1}
                      </span>
                      <span
                        className={cn(
                          "whitespace-nowrap text-[12px]",
                          current ? "font-semibold text-text" : passed ? "font-medium text-text-2" : "text-text-3"
                        )}
                      >
                        {st.label}
                      </span>
                    </div>
                    {idx < FSM_STAGES.length - 1 && (
                      <div
                        className={cn(
                          "mx-2.5 h-px min-w-[16px] flex-1",
                          passed ? "bg-bull/60" : "bg-border"
                        )}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* Full-Bleed K-Line Chart (Clean in Live Mode; Real Case Markers in Cases Mode) */}
        <div className="mt-4 h-[clamp(270px,36vh,400px)] overflow-hidden rounded-xl border border-border bg-card">
          {candles.length > 0 ? (
            <DeskChart candles={candles} priceLines={priceLines} markers={markers} volume />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-3 bg-surface/40 px-6 text-center">
              <EmptyState
                compact
                icon={<RadarIcon />}
                title={
                  candlesQ.isLoading
                    ? `正在拉取 ${symbol} 行情 K 线…`
                    : candlesQ.isError
                    ? `${symbol} 实时行情通道暂不可用`
                    : `暂无 ${symbol} 行情 K 线`
                }
                description={
                  candlesQ.isError
                    ? "当前公开行情未返回该标的 K 线，可重试拉取、切换左侧标的或配置行情源。"
                    : "可点击下方按钮发起实时体检或历史 K 线回溯建案。"
                }
              />
              <div className="flex flex-wrap items-center justify-center gap-2 text-[11.5px]">
                {candlesQ.isError && (
                  <VoltButton
                    size="sm"
                    variant="secondary"
                    loading={candlesQ.isFetching}
                    onClick={() => candlesQ.refetch()}
                  >
                    <RefreshCw className="size-3.5" /> 重新拉取
                  </VoltButton>
                )}
                <VoltButton
                  size="sm"
                  variant="primary"
                  onClick={() => onOpenCreate(viewMode === "cases" ? "historical" : "realtime")}
                >
                  {viewMode === "cases" ? "历史 K 线回溯建案" : "指定标的体检"}
                </VoltButton>
                <Link
                  to="/settings?tab=connections"
                  className="rounded-full border border-border bg-card px-3 py-1.5 font-medium text-text-2 transition hover:border-border-hover hover:text-text"
                >
                  配置行情源 →
                </Link>
              </div>
            </div>
          )}
        </div>

        {/* Real Case Timeline Scrubber — ONLY shown in Historical/Active Case Mode! */}
        {viewMode === "cases" && realCaseSteps.length > 0 && (
          <>
            <div
              className={cn(
                "mt-3.5 grid divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface/35 sm:divide-x sm:divide-y-0",
                realCaseSteps.length === 1
                  ? "grid-cols-1"
                  : realCaseSteps.length === 2
                  ? "grid-cols-2"
                  : realCaseSteps.length === 3
                  ? "grid-cols-1 sm:grid-cols-3"
                  : "grid-cols-2 sm:grid-cols-4"
              )}
            >
              {realCaseSteps.slice(-4).map((st, idx) => {
                const isCur = idx === stepIdx;
                const toneClass =
                  st.tone === "bear" ? "text-bear" : st.tone === "bull" ? "text-bull" : "text-warn";
                return (
                  <button
                    key={`${st.step}-${st.time}`}
                    type="button"
                    aria-pressed={isCur}
                    onClick={() => {
                      setAutoReplay(false);
                      setStepIdx(idx);
                    }}
                    className={cn(
                      "relative flex flex-col gap-0.5 px-3.5 py-2.5 text-left transition-colors",
                      isCur ? "bg-accent-soft/55" : "hover:bg-surface"
                    )}
                  >
                    {isCur && (
                      <span className="absolute inset-x-0 top-0 h-[2px] bg-accent" aria-hidden="true" />
                    )}
                    <div className="flex items-center justify-between gap-1 font-mono text-[11px]">
                      <span className={cn("font-semibold", toneClass)}>
                        {st.step}. {st.phase}
                      </span>
                      <span className="text-text-3">{st.time}</span>
                    </div>
                    <div className="truncate text-[12px] font-semibold text-text">{st.title}</div>
                  </button>
                );
              })}
            </div>

            {curCaseStep && (
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 px-1 text-[12px] text-text-2">
                <div className="flex items-center gap-2">
                  <Eye className="size-3.5 shrink-0 text-accent-text" />
                  <span>
                    <strong className="text-text">[{curCaseStep.time} · {curCaseStep.phase}]</strong>{" "}
                    {curCaseStep.detail}
                  </span>
                </div>
                <span className="tnum shrink-0 font-mono text-[11.5px] font-semibold text-accent-text">
                  {curCaseStep.metric}
                </span>
              </div>
            )}
          </>
        )}
      </section>

      {/* ================= Section 2: Mode-Specific Hairline 4-Metric Strip ================= */}
      <section className="grid grid-cols-2 divide-y divide-border border-b border-border bg-surface/25 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        {hasCaseOutcome ? (
          <>
            <div className="px-5 py-3.5">
              <div className="text-[11.5px] font-medium text-text-3">拉升峰值涨幅</div>
              <div className="tnum mt-1 font-display text-[22px] font-bold leading-none text-bull">
                +{Number(outcome!.peak_price_change_pct ?? 0).toFixed(1)}%
              </div>
            </div>
            <div className="px-5 py-3.5">
              <div className="text-[11.5px] font-medium text-text-3">砸盘崩盘深度</div>
              <div className="tnum mt-1 font-display text-[22px] font-bold leading-none text-bear">
                {Number(outcome!.collapse_depth_pct ?? 0).toFixed(1)}%
              </div>
            </div>
            <div className="px-5 py-3.5">
              <div className="text-[11.5px] font-medium text-text-3">起涨 → 峰值价</div>
              <div className="tnum mt-1 font-mono text-[14px] font-bold leading-snug text-text">
                {outcome!.start_price != null ? formatPrice(outcome!.start_price, symbol) : "—"} →{" "}
                {outcome!.peak_price != null ? formatPrice(outcome!.peak_price, symbol) : "—"}
              </div>
            </div>
            <div className="px-5 py-3.5">
              <div className="text-[11.5px] font-medium text-text-3">
                {outcome!.event_start_at ? "事件窗口起止" : "五层证据完整度"}
              </div>
              <div className="tnum mt-1 font-mono text-[13px] font-semibold leading-snug text-text-2">
                {outcome!.event_start_at
                  ? `${fmtDateTime(outcome!.event_start_at)} ~ ${fmtDateTime(outcome!.event_end_at)}`
                  : `${Math.round(normalizePct(caseDetail?.completeness))}%`}
              </div>
            </div>
          </>
        ) : (
          [
            { label: "A · 量价扫损", val: stopHuntPct, hint: stopHuntPct >= 65 ? "插针高危" : stopHuntPct >= 40 ? "关注" : "平稳" },
            { label: "B · 盘口假墙", val: liqTrapPct, hint: liqTrapPct >= 65 ? "撤单诱捕" : liqTrapPct >= 40 ? "偏薄" : "正常" },
            { label: "C · 筹码集中", val: holderPct, hint: holderPct >= 65 ? "高度控盘" : holderPct >= 40 ? "偏集中" : "分散" },
            { label: "E · 费率挤压", val: fundingSqPct, hint: fundingSqPct >= 65 ? "极端挤压" : fundingSqPct >= 40 ? "升温" : "温和" },
          ].map((m) => {
            const danger = m.val >= 65;
            const warn = !danger && m.val >= 40;
            return (
              <div key={m.label} className="px-5 py-3.5">
                <div className="text-[11.5px] font-medium text-text-3">{m.label}</div>
                <div className="mt-1 flex items-baseline justify-between gap-2">
                  <span
                    className={cn(
                      "tnum font-display text-[22px] font-bold leading-none",
                      danger ? "text-bear" : warn ? "text-warn" : "text-text"
                    )}
                  >
                    {m.val}
                  </span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[11px] font-medium",
                      danger ? "bg-bear-soft text-bear" : warn ? "bg-warn/12 text-warn" : "bg-surface text-text-3"
                    )}
                  >
                    {m.hint}
                  </span>
                </div>
              </div>
            );
          })
        )}
      </section>

      {/* ================= Section 3: Clean Tabbed Forensics ================= */}
      <section className="px-5 py-5 lg:px-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          {viewMode === "live" ? (
            <SpringPillTabs
              size="sm"
              value={liveTab}
              onChange={(id) => setLiveTab(id)}
              items={[
                { id: "fingerprint" as const, label: "五维实时雷达 (A–E)" },
                { id: "micro" as const, label: "实时盘口与筹码" },
                {
                  id: "sectors" as const,
                  label: "行业异动热力",
                  badge: sectorHeatmap.length > 0 ? sectorHeatmap.length : undefined,
                },
              ]}
            />
          ) : (
            <SpringPillTabs
              size="sm"
              value={caseTab}
              onChange={(id) => setCaseTab(id)}
              items={[
                { id: "fingerprint" as const, label: "五维取证指纹 (A–E)" },
                { id: "micro" as const, label: "案件盘口与筹码切片" },
                {
                  id: "precedents" as const,
                  label: "相似历史案与策略影响",
                  badge:
                    (similarData?.similar?.length ?? 0) + (impactData?.affected_strategies?.length ?? 0) > 0
                      ? (similarData?.similar?.length ?? 0) + (impactData?.affected_strategies?.length ?? 0)
                      : undefined,
                },
              ]}
            />
          )}

          {viewMode === "live" && activeHit && (
            <span className="tnum font-mono text-[11.5px] text-text-3">
              {activeHit.spread_bps != null ? `点差 ${Number(activeHit.spread_bps).toFixed(1)} bps · ` : ""}
              量比 {Number(activeHit.volume_ratio ?? 0).toFixed(2)}x · 24h{" "}
              {formatVolume(activeHit.quote_volume_24h, ccy)}
            </span>
          )}
        </div>

        {viewMode === "live" ? (
          <>
            {liveTab === "micro" && renderMicrostructure()}
            {liveTab === "fingerprint" && renderFingerprint()}
            {liveTab === "sectors" && (
              <div>
                {sectorHeatmap.length === 0 ? (
                  <EmptyState
                    compact
                    icon={<Layers />}
                    title="暂无行业异动热力数据"
                    description="点击右上「全市场扫盘」即可按行业赛道聚合量比与异动聚集区。"
                  />
                ) : (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {sectorHeatmap.map((sec) => {
                      const activeSec = radarSector === sec.sector_id;
                      const highBeta = sec.avg_volume_ratio >= 2.5 || Math.abs(sec.avg_change_pct) >= 5.0;
                      return (
                        <button
                          key={sec.sector_id}
                          type="button"
                          aria-pressed={activeSec}
                          onClick={() => onSelectSector(activeSec ? "all" : sec.sector_id)}
                          className={cn(
                            "flex flex-col justify-between gap-2 rounded-xl border p-3.5 text-left transition",
                            activeSec
                              ? "border-accent bg-accent-soft/70 ring-1 ring-accent/25"
                              : highBeta
                              ? "border-warn/40 bg-warn/5 hover:border-warn"
                              : "border-border bg-surface/50 hover:border-border-hover hover:bg-surface"
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-[13px] font-semibold text-text">
                              {sec.sector_name}
                            </span>
                            <span
                              className={cn(
                                "tnum shrink-0 font-mono text-[12px] font-bold",
                                sec.avg_change_pct >= 0 ? "text-bull" : "text-bear"
                              )}
                            >
                              {sec.avg_change_pct >= 0 ? "+" : ""}
                              {Number(sec.avg_change_pct ?? 0).toFixed(1)}%
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[11px] text-text-3">
                            <span>平均量比</span>
                            <span className={cn("tnum font-mono font-semibold", highBeta ? "text-warn" : "text-text-2")}>
                              {Number(sec.avg_volume_ratio ?? 0).toFixed(2)}x
                            </span>
                          </div>
                          <div className="h-1.5 overflow-hidden rounded-full bg-card">
                            <div
                              className={cn("h-full rounded-full", highBeta ? "bg-warn" : "bg-accent")}
                              style={{ width: `${Math.min(100, Math.round((Number(sec.avg_volume_ratio ?? 0) / 4) * 100))}%` }}
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
          <>
            {caseTab === "fingerprint" && renderFingerprint()}
            {caseTab === "micro" && renderMicrostructure()}
            {caseTab === "precedents" && (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="space-y-2.5">
                  <div className="text-[13px] font-semibold text-text">
                    相似历史作案样本 ({similarData?.similar?.length ?? 0})
                  </div>
                  {(similarData?.similar?.length ?? 0) === 0 ? (
                    <div className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-[12px] text-text-3">
                      样本库积累更多历史案件后，将自动匹配手法相似度与历史后续跌幅统计。
                    </div>
                  ) : (
                    <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface/40">
                      {similarData!.similar.map((sim, idx) => (
                        <div key={sim.id ?? idx} className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-[12px]">
                          <div className="min-w-0">
                            <span className="font-mono font-semibold text-text">{sim.symbol}</span>
                            <span className="ml-2 text-text-2">{formatManipulationTypeCn(sim.manipulation_type)}</span>
                          </div>
                          <span className="tnum shrink-0 rounded-full bg-accent-soft px-2 py-0.5 font-mono text-[11px] font-semibold text-accent-text">
                            相似 {Math.round(normalizePct(sim.similarity))}%
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2.5">
                  <div className="text-[13px] font-semibold text-text">
                    受影响策略评估 ({impactData?.total_affected ?? 0})
                  </div>
                  {(impactData?.affected_strategies?.length ?? 0) === 0 ? (
                    <div className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-[12px] text-text-3">
                      当前策略库中暂无暴露在该标的下的运行策略。
                    </div>
                  ) : (
                    <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface/40">
                      {impactData!.affected_strategies.map((st, idx) => {
                        const isProtected = Boolean(st.manipulation_filter?.enabled || st.manipulation_filter?.would_block);
                        return (
                          <div key={st.strategy_id ?? idx} className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-[12px]">
                            <div className="min-w-0">
                              <div className="truncate font-semibold text-text">
                                {st.name || `策略 #${st.strategy_id ?? idx + 1}`}
                              </div>
                              {(st.impact || st.action) && (
                                <div className="truncate text-[11px] text-text-3">
                                  {st.impact || st.action}
                                </div>
                              )}
                            </div>
                            <span
                              className={cn(
                                "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold",
                                isProtected ? "bg-bull-soft text-bull" : "bg-bear-soft text-bear"
                              )}
                            >
                              {isProtected ? "已加护盾" : "未防护"}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
