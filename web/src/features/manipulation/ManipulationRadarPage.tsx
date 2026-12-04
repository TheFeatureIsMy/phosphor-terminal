import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Ban,
  Brain,
  CheckCircle2,
  Cpu,
  Crosshair,
  Layers,
  MoreHorizontal,
  Plus,
  Radar as RadarIcon,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { RadarReplayStage } from "./RadarReplayStage";
import { RadarScannerRibbon } from "./RadarScannerRibbon";
import GlareHover from "@/components/GlareHover";
import LatticeLoader from "@/components/LatticeLoader";
import RubberSegment from "@/components/RubberSegment";
import SpecularButton from "@/components/SpecularButton";
import StatusMark from "@/components/StatusMark";
import WakeSlider from "@/components/WakeSlider";
import WarmTooltip from "@/components/WarmTooltip";
import { FadeIn } from "@/components/effects/FadeIn";
import { EmptyState } from "@/components/shell/EmptyState";
import { ObsidianDrawer } from "@/components/shell/ObsidianDrawer";
import { ObsidianModal } from "@/components/shell/ObsidianModal";
import { PageHeader } from "@/components/shell/PageHeader";
import { VoltButton } from "@/components/shell/VoltButton";
import { VoltCard } from "@/components/shell/VoltCard";
import { api, fetchWsTicket } from "@/lib/api";
import type { MarketBreadthSummary, ScannerHitItem, SectorHeatmapEntry } from "@/lib/types";
import { useTheme } from "@/theme/ThemeProvider";
import {
  useHistoricalScanManipulation,
  useManipulationAlerts,
  useManipulationCaseDetail,
  useManipulationCases,
  useManipulationRadar,
  useManipulationScores,
  useManipulationSignals,
  useManipulationSimilarCases,
  useManipulationStrategyImpact,
  useManipulationTrainingStats,
  usePromoteScannerHit,
  usePushManipulationSignal,
  useRunMarketScan,
  useScanManipulation,
  useScannerHits,
  useTrainManipulationModel,
} from "@/lib/hooks";
import { inferMarketFromSymbol, symbolMatchesMarket, useMarketScope } from "@/lib/market";
import { useQuantFlow } from "@/lib/quantFlow";
import { useToast } from "@/lib/toast";
import { useZenMode } from "@/lib/zen";
import { cn } from "@/lib/utils";
import { apiUrl } from "@/shared/config";

const TIMEFRAMES = ["5m", "15m", "1h", "4h"];
const LAYER_LABELS: Record<string, string> = {
  A_price: "A 量价",
  B_orderbook: "B 盘口",
  C_onchain: "C 链上",
  D_social: "D 舆情",
  E_cross_market: "E 合约",
};
const FSM_STAGES = [
  { key: "suspected", label: "1. SUSPECT 嫌疑" },
  { key: "accumulating", label: "2. ACCUM 吸筹" },
  { key: "markup", label: "3. MARKUP 拉升" },
  { key: "distribute", label: "4. DISTRIB 派发" },
  { key: "collapse", label: "5. COLLAPSE 砸盘" },
];

function normalizePct(val: number): number {
  const num = Number.isFinite(val) ? val : 0;
  const scaled = num > 1 ? num : num * 100;
  return Math.min(Math.max(scaled, 0), 100);
}

/* ---------------- 雷达创建 / 扫描弹窗 ---------------- */

function RadarCreateModal({ onClose, initialSymbol = "BTC/USDT" }: { onClose: () => void; initialSymbol?: string }) {
  const { notify } = useToast();
  const { market, meta } = useMarketScope();
  const scanRealtime = useScanManipulation();
  const scanHistorical = useHistoricalScanManipulation();
  const [mode, setMode] = useState<"realtime" | "historical">("realtime");
  const [symbol, setSymbol] = useState(initialSymbol || meta.defaultSymbol);
  const [timeframe, setTimeframe] = useState("1h");
  const [candleLimit, setCandleLimit] = useState(500);
  const [errorMsg, setErrorMsg] = useState("");
  const [providerMissing, setProviderMissing] = useState(false);

  const busy = scanRealtime.isPending || scanHistorical.isPending;

  const submit = () => {
    setErrorMsg("");
    setProviderMissing(false);
    const cleanSym = symbol.trim().toUpperCase();
    if (!cleanSym) return;

    if (mode === "realtime") {
      scanRealtime.mutate(
        { symbol: cleanSym, timeframe },
        {
          onSuccess: (res) => {
            notify(
              "5 层雷达扫描完成",
              `${res.symbol} (${res.timeframe}) 综合风险 ${normalizePct(res.manipulation_score).toFixed(0)} · ${res.risk_level}`,
              "bull"
            );
            onClose();
          },
          onError: (err) => {
            const msg = err instanceof Error ? err.message : "扫描失败";
            setErrorMsg(msg);
            if (msg.includes("provider") || msg.includes("data_source") || msg.includes("503")) {
              setProviderMissing(true);
            }
          },
        }
      );
      return;
    }

    scanHistorical.mutate(
      {
        symbol: cleanSym,
        market: market === "all" ? inferMarketFromSymbol(cleanSym) : market,
        limit: candleLimit,
      },
      {
        onSuccess: (res) => {
          notify(
            "历史扫描完成",
            `${res.symbol} 扫描 ${res.scanned_candles} 根K线 · 检出 ${res.events_detected} 事件 · 确认 ${res.confirmed_cases} 案例`,
            "bull"
          );
          onClose();
        },
        onError: (err) => {
          setErrorMsg(err instanceof Error ? err.message : "历史扫描失败");
        },
      }
    );
  };

  return (
    <ObsidianModal
      open
      onClose={onClose}
      tone="amber"
      maxWidth="max-w-[520px]"
      eyebrow="RADAR SCANNER · 5-LAYER CREATE"
      title="新建操纵雷达扫描 / 历史建案"
      subtitle="对指定标的发起 A–E 五层实时雷达扫描，或批量回溯历史 K 线生成生命周期追踪案例。"
      footer={
        <>
          <VoltButton variant="secondary" onClick={onClose}>取消</VoltButton>
          <SpecularButton
            size="sm"
            tint="#e5a93c"
            tintOpacity={0.32}
            disabled={busy || !symbol.trim()}
            onClick={submit}
          >
            {busy ? "扫描执行中…" : mode === "realtime" ? "发起实时 5 层扫描" : "执行历史 K 线建案"}
          </SpecularButton>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <div className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-[#949ba6]">扫描模式</div>
          <RubberSegment
            items={[
              { value: "realtime", label: "实时 5 层评分 (/scan)" },
              { value: "historical", label: "历史 K 线建案 (/historical-scan)" },
            ]}
            value={mode}
            onChange={(v) => {
              setMode(v as "realtime" | "historical");
              setErrorMsg("");
              setProviderMissing(false);
            }}
            size="sm"
            trackColor="#141821"
            thumbColor="#e5a93c"
            textColor="#949ba6"
            activeTextColor="#08090c"
          />
        </div>

        <div>
          <div className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-[#949ba6]">目标标的</div>
          <input
            value={symbol}
            onChange={(e) => setSymbol(e.target.value)}
            placeholder={meta.defaultSymbol}
            className="w-full rounded-lg border border-white/10 bg-[#141821] px-3 py-2 font-mono text-[13px] text-[#eef0f3] outline-none focus:border-[#e5a93c]/60"
          />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {meta.watchSymbols.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSymbol(s)}
                className={cn(
                  "rounded-md border px-2 py-0.5 font-mono text-[11px] transition",
                  symbol.toUpperCase() === s
                    ? "border-[#e5a93c]/60 bg-[#e5a93c]/15 text-[#e5a93c]"
                    : "border-white/[0.08] bg-[#141821] text-[#949ba6] hover:text-white"
                )}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        {mode === "realtime" ? (
          <div>
            <div className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-[#949ba6]">扫描周期</div>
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
        ) : (
          <div>
            <div className="mb-1.5 flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.08em] text-[#949ba6]">
              <span>回溯 K 线深度 (1H)</span>
              <span className="text-[#e5a93c]">{candleLimit} Bars</span>
            </div>
            <WakeSlider
              value={candleLimit}
              min={100}
              max={1000}
              step={50}
              fillColor="#e5a93c"
              trackColor="#1a1f2b"
              crestColor="#f5c96e"
              onChange={setCandleLimit}
            />
          </div>
        )}

        {errorMsg && (
          <div className="space-y-2 rounded-lg border border-warn/30 bg-warn/10 p-3 text-xs text-[#eef0f3]">
            <div className="flex items-center gap-2 font-semibold text-warn">
              <AlertTriangle className="size-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
            {providerMissing && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#949ba6]">
                <span>实时扫描需要已配置的行情数据源；也可切换至「历史 K 线建案」生成追踪案例。</span>
                <Link to="/settings?tab=connections" className="inline-flex items-center gap-1 font-semibold text-[#e5a93c] hover:underline">
                  去配置行情源 <ArrowRight className="size-3" />
                </Link>
              </div>
            )}
          </div>
        )}
      </div>
    </ObsidianModal>
  );
}

/* ---------------- 案例深度裁决抽屉 ---------------- */

function CaseDetailDrawer({ caseId, onClose }: { caseId: string; onClose: () => void }) {
  const { notify } = useToast();
  const { data: detail, isLoading } = useManipulationCaseDetail(caseId);
  const { data: impact } = useManipulationStrategyImpact(caseId);
  const { data: similarResp } = useManipulationSimilarCases(caseId);
  const pushMut = usePushManipulationSignal();

  const completenessPct = Math.round((detail?.completeness ?? 0) * 100);
  const layers = detail?.evidence_layers ?? {};

  const handlePushSignal = (profile: "aggressive" | "conservative") => {
    pushMut.mutate(
      { caseId, profile, timeframe: "1h" },
      {
        onSuccess: (res) => {
          notify(
            "已推送至信号中枢",
            `${res.profile === "aggressive" ? "激进跟庄" : "保守避险"} · ${res.action} · ${res.direction}`,
            "bull"
          );
        },
        onError: (err) => {
          notify("推送失败", err instanceof Error ? err.message : "请检查信号中枢状态", "bear");
        },
      }
    );
  };

  return (
    <ObsidianDrawer
      open
      onClose={onClose}
      eyebrow="CASE DECISION DESK · 深度裁决台"
      title={detail ? `${detail.symbol} · ${detail.manipulation_type}` : "加载案例详情…"}
      subtitle={detail ? `生命周期阶段：${detail.lifecycle_stage} · 风险评级：${detail.risk_level ?? "—"}` : undefined}
    >
      {isLoading || !detail ? (
        <div className="flex justify-center py-20">
          <LatticeLoader pattern="spiral" color="#e5a93c" label="LOADING CASE" />
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-xl border border-white/[0.08] bg-[#121620] p-3">
              <div className="font-mono text-[10px] text-[#949ba6]">判定置信度</div>
              <div className="tnum mt-1 font-display text-[22px] font-bold text-[#e5a93c]">
                {normalizePct(detail.confidence).toFixed(0)}%
              </div>
            </div>
            <div className="rounded-xl border border-white/[0.08] bg-[#121620] p-3">
              <div className="font-mono text-[10px] text-[#949ba6]">A–E 五层完整度</div>
              <div className="tnum mt-1 font-display text-[22px] font-bold text-[#14c878]">
                {completenessPct}%
              </div>
            </div>
            <div className="rounded-xl border border-white/[0.08] bg-[#121620] p-3">
              <div className="font-mono text-[10px] text-[#949ba6]">受保护策略</div>
              <div className="tnum mt-1 font-display text-[22px] font-bold text-white">
                {impact?.total_protected ?? 0} / {impact?.total_affected ?? 0}
              </div>
            </div>
          </div>

          {/* 双向策略信号直推信号中枢 */}
          <div className="rounded-xl border border-white/[0.08] bg-[#121620] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#949ba6]">
                Route 1 双向交易信号裁决
              </span>
              <Link to="/research?tab=signals" className="font-mono text-[11px] text-[#e5a93c] hover:underline">
                前往信号中枢 →
              </Link>
            </div>
            <div className="grid grid-cols-1 gap-2.5">
              {detail.trading_signal?.aggressive && (
                <div className="rounded-lg border border-white/[0.07] bg-[#0a0c11] p-3">
                  <div className="flex items-center justify-between font-mono text-[11px]">
                    <span className="text-[#949ba6]">激进模式 (顺风搭车 / 埋伏 / 反空)</span>
                    <span className="font-semibold text-[#e5a93c]">
                      {detail.trading_signal.aggressive.action} ({detail.trading_signal.aggressive.direction})
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#cbd5e1]">{detail.trading_signal.aggressive.rationale}</p>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[10px] text-[#6b7280]">
                      建议仓位: {detail.trading_signal.aggressive.sizing} · 止损: {detail.trading_signal.aggressive.stop_loss}
                    </span>
                    <SpecularButton
                      size="sm"
                      tint="#e5a93c"
                      tintOpacity={0.28}
                      disabled={pushMut.isPending}
                      onClick={() => handlePushSignal("aggressive")}
                    >
                      <TrendingUp className="size-3" /> 推送跟庄信号
                    </SpecularButton>
                  </div>
                </div>
              )}

              {detail.trading_signal?.conservative && (
                <div className="rounded-lg border border-white/[0.07] bg-[#0a0c11] p-3">
                  <div className="flex items-center justify-between font-mono text-[11px]">
                    <span className="text-[#949ba6]">保守模式 (防割避险 / 清仓警戒)</span>
                    <span className="font-semibold text-warn">{detail.trading_signal.conservative.action}</span>
                  </div>
                  <p className="mt-1 text-xs text-[#cbd5e1]">{detail.trading_signal.conservative.rationale}</p>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[10px] text-[#6b7280]">
                      风险等级: {detail.trading_signal.conservative.risk_level}
                    </span>
                    <VoltButton
                      size="sm"
                      variant="secondary"
                      disabled={pushMut.isPending}
                      onClick={() => handlePushSignal("conservative")}
                    >
                      <Send className="size-3" /> 推送避险警戒
                    </VoltButton>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* ML 阶段转移预测 */}
          {detail.ml_prediction && (
            <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-[#e5a93c]/25 bg-[#e5a93c]/[0.06] px-4 py-3 font-mono text-[11px]">
              <Cpu className="size-3.5 text-[#e5a93c]" />
              <span className="text-[#949ba6]">
                阶段推理 ({detail.ml_prediction.is_trained ? detail.ml_prediction.model_type : "规则兜底"}):
              </span>
              <span className="font-semibold text-white">
                类型 {detail.ml_prediction.manipulation_type} ({(detail.ml_prediction.confidence * 100).toFixed(0)}%)
              </span>
              {detail.ml_prediction.stage_prediction && (
                <span className="text-[#e5a93c]">
                  下一阶段倾向 → {detail.ml_prediction.stage_prediction} ({(detail.ml_prediction.stage_confidence * 100).toFixed(0)}%)
                </span>
              )}
            </div>
          )}

          {/* 五层证据链 */}
          <div className="rounded-xl border border-white/[0.08] bg-[#121620] p-4">
            <div className="mb-3 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#949ba6]">
              五层证据链贡献 (A–E)
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {Object.entries(LAYER_LABELS).map(([k, label]) => {
                const layer = layers[k];
                const avail = Boolean(layer?.available);
                const val = layer?.score != null ? normalizePct(layer.score).toFixed(0) : "—";
                return (
                  <div key={k} className="rounded-lg border border-white/[0.06] bg-[#0a0c11] px-3 py-2 text-xs">
                    <div className="flex items-center justify-between font-mono text-[10px]">
                      <span className="text-[#949ba6]">{label}</span>
                      <span className={avail ? "text-[#14c878]" : "text-[#6b7280]"}>{avail ? "在线" : "缺口"}</span>
                    </div>
                    <div className="tnum mt-1 font-mono text-[15px] font-bold text-[#eef0f3]">{val}</div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 策略联动影响 */}
          <div className="rounded-xl border border-white/[0.08] bg-[#121620] p-4">
            <div className="mb-2 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#949ba6]">
              策略受影响评估 ({impact?.affected_strategies.length ?? 0})
            </div>
            {(impact?.affected_strategies ?? []).length === 0 ? (
              <div className="text-xs text-[#6b7280]">当前运行策略未直接暴露在该风险敞口下。</div>
            ) : (
              <div className="space-y-1.5">
                {impact!.affected_strategies.map((st, idx) => (
                  <div key={idx} className="flex items-center justify-between rounded-lg bg-[#0a0c11] px-3 py-2 text-xs">
                    <span className="font-medium text-white">{st.name ?? st.strategy_id ?? `Strategy #${idx + 1}`}</span>
                    <span className="font-mono text-[#e5a93c]">{st.action ?? st.impact ?? "GUARDED"}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 相似历史剧本 */}
          <div className="rounded-xl border border-white/[0.08] bg-[#121620] p-4">
            <div className="mb-2 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#949ba6]">
              相似历史操盘剧本 Top-5 (Cosine Similarity · {similarResp?.total ?? 0})
            </div>
            {(similarResp?.similar ?? []).length === 0 ? (
              <div className="text-xs text-[#6b7280]">暂无可对照的历史已完结案例，可通过「新建雷达扫描 → 历史建案」积累前科剧本。</div>
            ) : (
              <div className="space-y-1.5">
                {similarResp!.similar.map((sim) => {
                  const peak = sim.outcome?.peak_price_change_pct;
                  const drop = sim.outcome?.collapse_depth_pct;
                  return (
                    <div key={sim.id} className="rounded-lg bg-[#0a0c11] px-3 py-2 font-mono text-xs text-[#cbd5e1]">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-white">{sim.symbol} · {sim.manipulation_type}</span>
                        <span className="text-[#e5a93c]">{(sim.similarity * 100).toFixed(1)}%</span>
                      </div>
                      <div className="mt-1 text-[10px] text-[#6b7280]">
                        历史峰值: {peak != null ? `+${String(peak)}%` : "—"} / 后续崩盘: {drop != null ? `${String(drop)}%` : "—"}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </ObsidianDrawer>
  );
}

/* ---------------- 主页面 ---------------- */

export default function ManipulationRadarPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { notify } = useToast();
  const { zenMode } = useZenMode();
  const { isDark } = useTheme();
  const { market, meta, sector, sectors, sectorMeta, setSector } = useMarketScope();
  const { flow, cleanBasket, setExcludedSymbols, toggleExcludeSymbol, markRadarAudited } = useQuantFlow();
  const [wsLive, setWsLive] = useState(false);
  const [activeOnly, setActiveOnly] = useState(true);
  const [showProTools, setShowProTools] = useState(false);

  useEffect(() => {
    let ws: WebSocket | null = null;
    let cancelled = false;
    fetchWsTicket()
      .then((ticket) => {
        if (cancelled) return;
        const httpUrl = apiUrl(`/api/v2/manipulation/stream?ticket=${encodeURIComponent(ticket)}`);
        const wsUrl = httpUrl.startsWith("http")
          ? httpUrl.replace(/^http/, "ws")
          : `${window.location.protocol === "https:" ? "wss:" : "ws:"}//${window.location.host}${httpUrl}`;
        ws = new WebSocket(wsUrl);
        ws.onopen = () => !cancelled && setWsLive(true);
        ws.onclose = () => !cancelled && setWsLive(false);
        ws.onerror = () => !cancelled && setWsLive(false);
        ws.onmessage = (ev) => {
          try {
            const msg = JSON.parse(String(ev.data)) as { type?: string };
            if (
              msg.type === "case_created" ||
              msg.type === "stage_changed" ||
              msg.type === "new_case" ||
              msg.type === "stage_change"
            ) {
              qc.invalidateQueries({ queryKey: ["manipulation"] });
            }
          } catch {
            // ignore non-json frame
          }
        };
      })
      .catch(() => {
        if (!cancelled) setWsLive(false);
      });
    return () => {
      cancelled = true;
      ws?.close();
    };
  }, [qc]);

  const { data: scores } = useManipulationScores();
  const { data: cases } = useManipulationCases(activeOnly);
  const { data: radarOverview } = useManipulationRadar();
  const { data: alerts } = useManipulationAlerts();
  const { data: signalsData } = useManipulationSignals("conservative");
  const { data: trainingStats } = useManipulationTrainingStats();
  const { data: marketHitsResp } = useScannerHits(undefined, 20, market, sector);
  const snapshotQ = useQuery({
    queryKey: ["radar", "universe-snapshot", market, sector],
    queryFn: () => {
      const qs = new URLSearchParams({
        market_id: market,
        sector_id: sector,
        allow_offline_benchmark: "true",
        limit: "36",
      });
      if (meta.quoteAsset !== "*") qs.set("quote_asset", meta.quoteAsset);
      return api.get<{
        source_mode: string;
        breadth?: MarketBreadthSummary;
        sector_heatmap?: SectorHeatmapEntry[];
        items: ScannerHitItem[];
      }>(`/api/v2/scanner/snapshot?${qs.toString()}`);
    },
    staleTime: 30_000,
  });
  const runMarketSweep = useRunMarketScan();
  const promoteHitMut = usePromoteScannerHit();
  const trainMut = useTrainManipulationModel();

  const [searchParams, setSearchParams] = useSearchParams();
  const [showCreate, setShowCreate] = useState(() => searchParams.get("create") === "1");
  const [createSymbol, setCreateSymbol] = useState(() => searchParams.get("symbol") || meta.defaultSymbol);
  const [selectedSymbolIdx, setSelectedSymbolIdx] = useState(0);
  const [lockedMarketSymbol, setLockedMarketSymbol] = useState<string | null>(null);
  const [selectedLayerKey, setSelectedLayerKey] = useState<string>("B_orderbook");
  const [stageFilter, setStageFilter] = useState<string>("all");
  const [activeCaseId, setActiveCaseId] = useState<string | null>(null);
  const pushSignalMut = usePushManipulationSignal();

  useEffect(() => {
    setCreateSymbol(meta.defaultSymbol);
    setLockedMarketSymbol(null);
    setSelectedSymbolIdx(0);
  }, [market, meta.defaultSymbol]);

  useEffect(() => {
    if (searchParams.get("create") === "1") {
      const sym = searchParams.get("symbol");
      if (sym) setCreateSymbol(sym);
      setShowCreate(true);
      const next = new URLSearchParams(searchParams);
      next.delete("create");
      next.delete("symbol");
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const scoreList = useMemo(
    () => (scores ?? []).filter((s) => market === "all" || symbolMatchesMarket(s.symbol, market)),
    [scores, market]
  );
  const marketHits = useMemo(() => {
    const base =
      marketHitsResp?.items && marketHitsResp.items.length > 0
        ? marketHitsResp.items
        : snapshotQ.data?.items ?? [];
    const seen = new Set<string>();
    const out = [];
    for (const h of base) {
      const mktOk = market === "all" || h.market_id === market || symbolMatchesMarket(h.symbol, market);
      const secOk = sector === "all" || !h.sector_id || h.sector_id === sector;
      if (mktOk && secOk && !seen.has(h.symbol)) {
        seen.add(h.symbol);
        out.push(h);
      }
    }
    return out;
  }, [marketHitsResp, snapshotQ.data, market, sector]);
  const radarSectorHeatmap = snapshotQ.data?.sector_heatmap ?? [];
  const highRiskBlacklist = useMemo(() => {
    const fromScores = scoreList.filter((s) => normalizePct(s.manipulation_score) >= 55).map((s) => s.symbol);
    const fromVolatility = marketHits.filter((h) => (h.volume_ratio ?? 1) >= 2.8 && Math.abs(h.change_24h_pct) >= 6.5).map((h) => h.symbol);
    return Array.from(new Set([...fromScores, ...fromVolatility])).slice(0, 8);
  }, [scoreList, marketHits]);
  const scopedCases = useMemo(
    () => (cases ?? []).filter((c) => market === "all" || symbolMatchesMarket(c.symbol, market)),
    [cases, market]
  );
  const scopedAlerts = useMemo(
    () => (alerts ?? []).filter((a) => market === "all" || symbolMatchesMarket(a.symbol, market)),
    [alerts, market]
  );

  const filteredCases = useMemo(() => {
    if (stageFilter === "all") return scopedCases;
    return scopedCases.filter((c) => c.lifecycle_stage.toLowerCase() === stageFilter);
  }, [scopedCases, stageFilter]);

  const byStage = radarOverview?.by_stage ?? {};
  const firstSignal = signalsData?.signals?.[0]?.signal;

  const activeTargetSymbol =
    lockedMarketSymbol ??
    marketHits[0]?.symbol ??
    scoreList[selectedSymbolIdx]?.symbol ??
    filteredCases[0]?.symbol ??
    meta.defaultSymbol;
  const lead = scoreList.find((s) => s.symbol === activeTargetSymbol) ?? scoreList[selectedSymbolIdx] ?? scoreList[0];
  const leadScorePct = lead ? Math.round(normalizePct(lead.manipulation_score)) : 0;

  const activeMarketHit = marketHits.find((h) => h.symbol === activeTargetSymbol) ?? marketHits[0];
  const activeStageCase =
    filteredCases.find((c) => c.symbol === activeTargetSymbol) ??
    scopedCases.find((c) => c.symbol === activeTargetSymbol);
  const { data: stageCaseDetail } = useManipulationCaseDetail(activeStageCase?.id ?? null);

  const handleFullMarketRadarSweep = () => {
    runMarketSweep.mutate(
      {
        preset_id: "composite",
        market_id: market,
        sector_id: sector,
        quote_asset: meta.quoteAsset,
        min_24h_volume: 10_000_000,
        top_k: 12,
        cooldown_minutes: 0,
        allow_offline_benchmark: true,
      },
      {
        onSuccess: (res) => {
          const first = res.hits[0] ?? res.candidates[0];
          if (first) setLockedMarketSymbol(first.symbol);
          notify(
            `全市场雷达扫盘完成 (${meta.shortLabel})`,
            `扫描 ${res.funnel.total_scanned} 标的 → 捕获 ${res.hits.length || res.candidates.length} 个异动目标打点在盘面`,
            "bull",
          );
        },
        onError: (e) => notify("全市场雷达扫盘失败", e instanceof Error ? e.message : "请重试", "bear"),
      },
    );
  };

  const layerFallbackScores: Record<string, number | null> = {
    A_price: lead ? Math.max(normalizePct(lead.stop_hunt_score), normalizePct(lead.pump_dump_score)) : null,
    B_orderbook: lead ? normalizePct(lead.liquidity_trap_score) : null,
    C_onchain: lead ? normalizePct(lead.holder_concentration_score) : null,
    D_social: lead ? normalizePct(lead.manipulation_score) : null,
    E_cross_market: lead ? normalizePct(lead.funding_squeeze_score) : null,
  };
  const selectedLayerDetail = stageCaseDetail?.evidence_layers?.[selectedLayerKey];
  const conservativeSignal = stageCaseDetail?.trading_signal?.conservative ?? firstSignal;
  const aggressiveSignal = stageCaseDetail?.trading_signal?.aggressive;

  return (
    <div className="w-full space-y-3.5 px-5 py-3.5 xl:px-7 2xl:px-8">
      <FadeIn index={0} className="space-y-3">
        <PageHeader
          eyebrow={`STEP 2 · ANTI-MANIPULATION SURVEILLANCE (${meta.shortLabel.toUpperCase()})`}
          title="全景雷达排雷控制室"
          subtitle={`正在审计工作流篮子 (${flow.basketSymbols.length} 只) 与「${meta.label}」全域异动：识别诱多骗炮标的并直接隔离出策略池。`}
          trailing={
            <div className="relative flex flex-wrap items-center gap-2">
              <VoltButton
                size="sm"
                variant="secondary"
                disabled={runMarketSweep.isPending}
                onClick={handleFullMarketRadarSweep}
              >
                <RadarIcon className="size-3.5" />
                {runMarketSweep.isPending ? "扫盘中…" : "扫盘更新异动"}
              </VoltButton>
              <SpecularButton
                size="sm"
                tint="#e5a93c"
                tintOpacity={0.32}
                onClick={() => {
                  markRadarAudited();
                  navigate("/research?tab=ai");
                }}
              >
                <Brain className="size-3.5" />
                <span>送入 Step 3 AI 深度研判 ({cleanBasket.length} 只净池)</span>
                <ArrowRight className="size-3.5" />
              </SpecularButton>
              <VoltButton size="sm" variant="ghost" icon={<Plus />} onClick={() => setShowCreate(true)}>
                建案精查
              </VoltButton>
              <button
                type="button"
                onClick={() => setShowProTools((v) => !v)}
                aria-label="专业工具"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-surface px-2.5 font-mono text-[11px] text-text-2 transition hover:border-border-hover hover:text-text"
              >
                <MoreHorizontal className="size-3.5" />
                <span>更多</span>
              </button>

              {showProTools && (
                <div className="absolute right-0 top-10 z-30 w-64 space-y-2 rounded-xl border border-border bg-card p-3 shadow-modal">
                  <div className="flex items-center justify-between text-[11px] text-text-2">
                    <span>实时通道</span>
                    <span className={wsLive ? "text-bull" : "text-text-3"}>
                      {wsLive ? "WS 实时推送" : "轮询模式"}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={trainMut.isPending}
                    onClick={() => {
                      setShowProTools(false);
                      trainMut.mutate(undefined, {
                        onSuccess: (r) =>
                          notify(
                            r.trained ? "ML 模型训练完成" : "样本暂不足训练阈值",
                            r.trained
                              ? `${r.model_type} · ${r.sample_count} 样本已上线推理`
                              : `当前仅 ${r.sample_count}/${r.min_samples} 条样本，继续使用规则推理兜底`,
                            r.trained ? "bull" : "amber"
                          ),
                        onError: (e) => notify("ML 训练失败", e instanceof Error ? e.message : "请求异常", "bear"),
                      });
                    }}
                    className="flex w-full items-center justify-between rounded-lg border border-white/[0.06] bg-[#141821] px-2.5 py-1.5 text-left font-mono text-[11px] text-[#cbd5e1] hover:border-[#e5a93c]/40"
                  >
                    <span className="flex items-center gap-1.5">
                      <Cpu className="size-3.5 text-[#e5a93c]" /> 训练阶段预测模型
                    </span>
                    <span className="text-text-3">
                      {trainingStats?.total_samples ?? 0}/{trainingStats?.ml_model_status?.min_samples ?? 20}
                    </span>
                  </button>
                  <Link
                    to="/research?tab=signals"
                    onClick={() => setShowProTools(false)}
                    className="flex w-full items-center justify-between rounded-lg border border-white/[0.06] bg-[#141821] px-2.5 py-1.5 font-mono text-[11px] text-[#e5a93c] hover:border-[#e5a93c]/40"
                  >
                    <span className="flex items-center gap-1.5">
                      <Sparkles className="size-3.5" /> 前往信号战绩榜
                    </span>
                    <ArrowRight className="size-3" />
                  </Link>
                </div>
              )}
            </div>
          }
        />

        {/* 顶部全域狩猎脉冲示波带 */}
        <RadarScannerRibbon
          hits={marketHits}
          scores={scoreList}
          cases={scopedCases}
          fallbackTickers={Array.from(
            new Set([
              ...cleanBasket,
              ...(sectorMeta?.tickers ?? []),
              ...sectors.flatMap((s) => s.tickers),
              ...meta.watchSymbols,
            ])
          )}
          activeSymbol={activeTargetSymbol}
          marketLabel={sectorMeta ? `${meta.shortLabel}·${sectorMeta.shortName}` : meta.shortLabel}
          wsLive={wsLive}
          scanning={runMarketSweep.isPending}
          onSelectSymbol={(sym) => {
            setLockedMarketSymbol(sym);
            const idx = scoreList.findIndex((s) => s.symbol === sym);
            if (idx >= 0) setSelectedSymbolIdx(idx);
          }}
        />

        {/* 全市场 & 行业风险热点矩阵 + 排雷工作流衔接 */}
        {!zenMode && (
          <div className="rounded-xl border border-border bg-card p-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <Layers className="size-4 text-accent-text" />
                <span className="font-display text-[13px] font-bold text-text">
                  行业异动密集度与排雷状态 ({meta.shortLabel})
                </span>
                <span className="rounded bg-surface px-2 py-0.5 font-mono text-[10px] text-text-2">
                  篮子 {flow.basketSymbols.length} 只 · 已隔离 {flow.excludedSymbols.length} 只 · 净池 {cleanBasket.length} 只
                </span>
                {sector !== "all" && (
                  <button
                    type="button"
                    onClick={() => setSector("all")}
                    className="rounded border border-accent/40 bg-accent-soft px-2 py-0.5 font-mono text-[10px] font-semibold text-accent-text"
                  >
                    已筛：{sectorMeta?.name} ×
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[10.5px] text-text-2">
                  高危提示：{highRiskBlacklist.length > 0 ? highRiskBlacklist.join(", ") : "当前安全"}
                </span>
                <VoltButton
                  size="sm"
                  variant="secondary"
                  disabled={highRiskBlacklist.length === 0}
                  onClick={() => {
                    setExcludedSymbols(highRiskBlacklist, true);
                    notify(
                      "已同步屏蔽列表至工作流",
                      `已隔离 ${highRiskBlacklist.length} 只高危标的；可直接前往 Step 3 AI 研判或 Step 4 构建策略`,
                      "bull",
                    );
                  }}
                >
                  <Ban className="size-3.5" /> 一键加入屏蔽列表 ({highRiskBlacklist.length})
                </VoltButton>
                <VoltButton
                  size="sm"
                  onClick={() => {
                    markRadarAudited();
                    navigate("/research?tab=ai");
                  }}
                >
                  进入 Step 3 AI 研判 ({cleanBasket.length}) →
                </VoltButton>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-6">
              {radarSectorHeatmap.slice(0, 6).map((sec) => {
                const activeSec = sector === sec.sector_id;
                const highBeta = sec.avg_volume_ratio >= 2.5 || Math.abs(sec.avg_change_pct) >= 5.0;
                return (
                  <button
                    key={sec.sector_id}
                    type="button"
                    onClick={() => setSector(activeSec ? "all" : sec.sector_id)}
                    className={cn(
                      "rounded-lg border px-2.5 py-2 text-left transition",
                      activeSec
                        ? "border-accent bg-accent-soft"
                        : highBeta
                        ? "border-warn/40 bg-warn/5 hover:border-warn"
                        : "border-border bg-surface hover:border-border-hover"
                    )}
                  >
                    <div className="truncate font-display text-[11.5px] font-bold text-text">{sec.sector_name}</div>
                    <div className="mt-1 flex items-center justify-between font-mono text-[10px]">
                      <span className={sec.avg_change_pct >= 0 ? "text-bull" : "text-bear"}>
                        {sec.avg_change_pct >= 0 ? "+" : ""}
                        {sec.avg_change_pct.toFixed(1)}%
                      </span>
                      <span className={highBeta ? "font-semibold text-warn" : "text-text-3"}>
                        量比 {sec.avg_volume_ratio.toFixed(1)}x
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </FadeIn>

      {/* 5-Stage Manipulation Lifecycle FSM (hidden in Focus Mode) */}
      {!zenMode && (
        <FadeIn index={1}>
          <div className="grid grid-cols-2 gap-2 rounded-xl border border-border bg-card p-2.5 font-mono text-xs md:grid-cols-6">
            <button
              type="button"
              onClick={() => setStageFilter("all")}
              className={cn(
                "rounded-lg border px-2.5 py-2 text-center transition",
                stageFilter === "all"
                  ? "border-accent bg-accent-soft font-bold text-accent-text"
                  : "border-border bg-surface text-text-2 hover:text-text"
              )}
            >
              全部 ({scopedCases.length})
            </button>
            {FSM_STAGES.map((st) => {
              const count = Number(byStage[st.key] ?? 0);
              const active = stageFilter === st.key;
              return (
                <button
                  key={st.key}
                  type="button"
                  onClick={() => setStageFilter(active ? "all" : st.key)}
                  className={cn(
                    "rounded-lg border px-2.5 py-2 text-center transition",
                    active
                      ? "border-accent bg-accent-soft font-bold text-accent-text"
                      : count > 0
                      ? "border-[#14c878]/35 bg-[#14c878]/10 text-bull"
                      : "border-border bg-surface text-text-3 hover:text-text"
                  )}
                >
                  {st.label} ({count})
                </button>
              );
            })}
          </div>
        </FadeIn>
      )}

      {/* 主战区：专注模式下隐藏右侧档案矩阵，使回放舞台 100% 全宽展开 */}
      <div className={cn(
        "grid grid-cols-1 items-start gap-3.5",
        !zenMode && "xl:grid-cols-[minmax(0,1.65fr)_440px] 2xl:grid-cols-[minmax(0,1.8fr)_500px]"
      )}>
        <FadeIn index={2}>
          <RadarReplayStage
            symbol={activeTargetSymbol}
            lead={lead}
            leadScorePct={leadScorePct}
            activeCase={activeStageCase}
            caseDetail={stageCaseDetail}
            activeHit={activeMarketHit}
            onOpenCreate={() => {
              setCreateSymbol(activeTargetSymbol);
              setShowCreate(true);
            }}
            onOpenCaseDetail={(id) => setActiveCaseId(id)}
          />
        </FadeIn>

        {/* 右翼档案与反制矩阵（专注模式隐藏以扩大主图舞台） */}
        {!zenMode && (
        <div className="flex flex-col gap-3.5">
          {/* 1. 扫盘目标 & 建案追踪 */}
          <FadeIn index={3}>
            <VoltCard spotlight className="flex flex-col overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
                <span className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
                  <Crosshair className="size-4 text-[#e5a93c]" />
                  扫盘目标 &amp; 建案追踪 ({marketHits.length + filteredCases.length})
                </span>
                <RubberSegment
                  items={[
                    { value: "active", label: "进行中" },
                    { value: "all", label: "全部" },
                  ]}
                  value={activeOnly ? "active" : "all"}
                  onChange={(v) => setActiveOnly(v === "active")}
                  size="sm"
                  trackColor={isDark ? "#141821" : "#eef2f6"}
                  thumbColor="#e5a93c"
                  textColor={isDark ? "#949ba6" : "#475569"}
                  activeTextColor="#08090c"
                />
              </div>

              <div className="max-h-[280px] divide-y divide-border/50 overflow-y-auto">
                {marketHits.slice(0, 8).map((h) => {
                  const isExcluded = flow.excludedSymbols.includes(h.symbol);
                  const inBasket = flow.basketSymbols.includes(h.symbol);
                  return (
                    <div
                      key={h.id ?? h.symbol}
                      onClick={() => {
                        setLockedMarketSymbol(h.symbol);
                        const idx = scoreList.findIndex((s) => s.symbol === h.symbol);
                        if (idx >= 0) setSelectedSymbolIdx(idx);
                      }}
                      className={cn(
                        "flex cursor-pointer items-center gap-2 px-4 py-2.5 text-left transition hover:bg-surface-hover",
                        activeTargetSymbol === h.symbol && "bg-accent-soft/50"
                      )}
                    >
                      <span className="font-mono text-xs font-semibold text-text">{h.symbol}</span>
                      {inBasket && (
                        <span className="rounded bg-accent-soft px-1 py-0.5 font-mono text-[9px] font-semibold text-accent-text">
                          篮子
                        </span>
                      )}
                      <span
                        className={cn(
                          "rounded px-1.5 py-0.5 font-mono text-[10px]",
                          h.direction === "short" ? "bg-bear/15 text-bear" : "bg-bull/15 text-bull"
                        )}
                      >
                        {h.direction.toUpperCase()}
                      </span>
                      <span className="min-w-0 flex-1 truncate font-mono text-[10px] text-text-3">
                        {h.sector_name || (h.tags ?? []).slice(0, 1).join(" · ")}
                      </span>
                      <span className="tnum font-mono text-xs font-bold text-accent-text">{Number(h.score ?? 50).toFixed(0)}分</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleExcludeSymbol(h.symbol);
                        }}
                        title={isExcluded ? "从隔离名单恢复" : "加入防骗炮黑名单"}
                        className={cn(
                          "inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[9.5px] transition",
                          isExcluded
                            ? "border-bear/50 bg-bear/15 font-semibold text-bear"
                            : "border-border bg-surface text-text-2 hover:border-bear/45 hover:text-bear"
                        )}
                      >
                        {isExcluded ? (
                          <>
                            <Ban className="size-2.5" /> 已隔离
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="size-2.5" /> 放行
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}

                {filteredCases.map((c) => {
                  const focused = c.symbol === activeTargetSymbol;
                  const drawerOpen = c.id === activeCaseId;
                  return (
                    <div
                      key={c.id}
                      className={cn(
                        "flex items-center gap-2 px-4 py-2.5 transition hover:bg-white/[0.03]",
                        (focused || drawerOpen) && "bg-[#e5a93c]/10"
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setLockedMarketSymbol(c.symbol);
                          const idx = scoreList.findIndex((s) => s.symbol === c.symbol);
                          if (idx >= 0) setSelectedSymbolIdx(idx);
                        }}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      >
                        <span className="font-mono text-xs font-semibold text-text">{c.symbol}</span>
                        <span className="rounded-md bg-violet/12 px-1.5 py-0.5 text-[10.5px] font-semibold text-violet">
                          {c.manipulation_type}
                        </span>
                        <span className="truncate font-mono text-[10.5px] text-text-3">{c.lifecycle_stage}</span>
                        <span className="tnum ml-auto font-mono text-xs font-semibold text-accent-text">
                          {normalizePct(c.confidence).toFixed(0)}%
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveCaseId(c.id)}
                        title="打开完整案件档案"
                        className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#141821] px-2 py-1 font-mono text-[10px] text-[#cbd5e1] transition hover:border-[#e5a93c]/45 hover:text-[#e5a93c]"
                      >
                        档案 <ArrowRight className="size-3" />
                      </button>
                    </div>
                  );
                })}

                {marketHits.length === 0 && filteredCases.length === 0 && (
                  <EmptyState
                    compact
                    icon={<Crosshair />}
                    title="等待扫盘捕获目标"
                    description="点击右上「扫全市场 · 发现异动」或创建指定标的审计任务，自动载入主舞台。"
                  />
                )}
              </div>
            </VoltCard>
          </FadeIn>

          {/* 2. 5 层操纵指纹矩阵 (A-E) */}
          <FadeIn index={4}>
            <VoltCard spotlight className="p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#eef0f3]">
                  5 层操纵指纹矩阵 (A–E) · {activeTargetSymbol}
                </span>
                <span className="rounded bg-[#e5a93c]/12 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[#e5a93c]">
                  {lead ? `${lead.risk_level.toUpperCase()} · ${leadScorePct}/100` : "待扫盘评分"}
                </span>
              </div>

              <div className="grid grid-cols-5 gap-1.5">
                {Object.entries(LAYER_LABELS).map(([key, label]) => {
                  const layer = stageCaseDetail?.evidence_layers?.[key];
                  const rawScore = layer?.score ?? layerFallbackScores[key];
                  const scorePct = rawScore !== null && rawScore !== undefined ? Math.round(normalizePct(rawScore)) : null;
                  const active = selectedLayerKey === key;
                  const danger = scorePct !== null && scorePct >= 70;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSelectedLayerKey(key)}
                      className={cn(
                        "rounded-lg border px-2 py-2 text-left transition",
                        active
                          ? "border-[#e5a93c] bg-[#e5a93c]/15"
                          : "border-white/[0.08] bg-[#121620] hover:border-white/20"
                      )}
                    >
                      <div className="truncate font-mono text-[10px] text-[#949ba6]">{label}</div>
                      <div
                        className={cn(
                          "tnum mt-1 font-mono text-sm font-bold",
                          scorePct === null ? "text-[#6b7280]" : danger ? "text-[#ef455a]" : "text-[#e5a93c]"
                        )}
                      >
                        {scorePct === null ? "--" : scorePct}
                      </div>
                      <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-white/[0.06]">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${scorePct ?? 0}%`,
                            background: danger ? "#ef455a" : "#e5a93c",
                          }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="mt-3 rounded-lg border border-white/[0.07] bg-[#0b0e14] p-3 text-xs">
                <div className="flex items-center justify-between gap-2 font-mono text-[10.5px]">
                  <span className="font-semibold text-[#e5a93c]">
                    {LAYER_LABELS[selectedLayerKey] ?? selectedLayerKey} 明细解读
                  </span>
                  <span className="text-text-3">
                    {selectedLayerDetail
                      ? selectedLayerDetail.available
                        ? `数据完整度 ${Math.round(normalizePct(selectedLayerDetail.data_quality))}%`
                        : "数据源待接入"
                      : lead
                      ? "实时雷达切片"
                      : "暂无案件快照"}
                  </span>
                </div>
                <p className="mt-1.5 leading-relaxed text-text-2">
                  {selectedLayerDetail?.reason
                    ? selectedLayerDetail.reason
                    : lead
                    ? `${activeTargetSymbol} 当前 ${LAYER_LABELS[selectedLayerKey]} 异常读数为 ${
                        layerFallbackScores[selectedLayerKey] !== null
                          ? `${Math.round(layerFallbackScores[selectedLayerKey]!)} / 100`
                          : "--"
                      }，点击上方「建案详情」可查看更多时序切片。`
                    : `点击右上角扫盘或创建 ${activeTargetSymbol} 审计后，此处展示该层的异常原因与原始特征数值。`}
                </p>
                {selectedLayerDetail?.features && selectedLayerDetail.features.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {selectedLayerDetail.features.slice(0, 4).map((f) => (
                      <span
                        key={f.name}
                        className="rounded border border-white/[0.08] bg-[#141821] px-2 py-0.5 font-mono text-[10px] text-[#cbd5e1]"
                      >
                        {f.name}: <span className="text-[#e5a93c]">{Number(f.value).toFixed(2)}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </VoltCard>
          </FadeIn>

          {/* 3. 双向反制与策略联动 */}
          <FadeIn index={5}>
            <VoltCard spotlight className="space-y-3 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#e5a93c]">
                  双向反制与策略联动 · {activeTargetSymbol}
                </span>
                <span className="font-mono text-[10px] text-text-3">直连策略工坊与 Paper 模拟盘</span>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 xl:grid-cols-1 2xl:grid-cols-3">
                <GlareHover
                  width="100%"
                  height="auto"
                  borderRadius="10px"
                  background="#0b0e14"
                  borderColor="rgba(239,69,90,0.28)"
                  glareColor="#ef455a"
                  glareOpacity={0.14}
                >
                  <button
                    type="button"
                    aria-label={`避险加过滤 · 拦截 ${activeTargetSymbol}`}
                    onClick={() => navigate(`/factory?tab=compose&keyword=${encodeURIComponent(activeTargetSymbol)}`)}
                    className="flex w-full flex-col items-start gap-1 p-2.5 text-left"
                  >
                    <span className="flex items-center gap-1.5 text-[12px] font-semibold text-bear">
                      <ShieldAlert className="size-3.5" /> ① 避险加过滤
                    </span>
                    <span className="text-[10.5px] leading-snug text-text-3">
                      拦截诱多/插针币对新开仓位
                    </span>
                  </button>
                </GlareHover>

                <GlareHover
                  width="100%"
                  height="auto"
                  borderRadius="10px"
                  background="#0b0e14"
                  borderColor="rgba(20,200,120,0.28)"
                  glareColor="#14c878"
                  glareOpacity={0.14}
                >
                  <button
                    type="button"
                    aria-label={`开启 ${activeTargetSymbol} Paper 跟单模拟验证`}
                    disabled={promoteHitMut.isPending || pushSignalMut.isPending}
                    onClick={() => {
                      if (activeStageCase?.id) {
                        pushSignalMut.mutate(
                          { caseId: activeStageCase.id, profile: "aggressive", timeframe: "15m" },
                          {
                            onSuccess: () =>
                              notify("已推入 Paper 跟单", `${activeTargetSymbol} 反庄信号已写入模拟策略队列`, "bull"),
                            onError: (e) => notify("跟单触发失败", e instanceof Error ? e.message : "请重试", "bear"),
                          }
                        );
                      } else if (activeMarketHit?.id) {
                        promoteHitMut.mutate(
                          { hitId: activeMarketHit.id, openPaper: true },
                          {
                            onSuccess: (r) =>
                              notify("已开启 Paper 跟单", `${r.symbol} 已生成信号并开始 72h 零资金模拟验证`, "bull"),
                            onError: (e) =>
                              notify("触发失败", e instanceof Error ? e.message : "请先扫描生成目标", "bear"),
                          }
                        );
                      } else {
                        handleFullMarketRadarSweep();
                      }
                    }}
                    className="flex w-full flex-col items-start gap-1 p-2.5 text-left"
                  >
                    <span className="flex items-center gap-1.5 text-[12px] font-semibold text-[#14c878]">
                      {activeStageCase?.id ? <Send className="size-3.5" /> : <ShieldCheck className="size-3.5" />} ② Paper 跟单
                    </span>
                    <span className="text-[10.5px] leading-snug text-text-3">
                      {activeStageCase?.id || activeMarketHit?.id
                        ? "按当前雷达反制信号开启模拟验证"
                        : "点击先全市场扫盘捕捉目标"}
                    </span>
                  </button>
                </GlareHover>

                <GlareHover
                  width="100%"
                  height="auto"
                  borderRadius="10px"
                  background="#0b0e14"
                  borderColor="rgba(229,169,60,0.28)"
                  glareColor="#e5a93c"
                  glareOpacity={0.14}
                >
                  <button
                    type="button"
                    aria-label="注入全市场历史回测验证"
                    onClick={() => navigate("/factory?tab=backtest")}
                    className="flex w-full flex-col items-start gap-1 p-2.5 text-left"
                  >
                    <span className="flex items-center gap-1.5 text-[12px] font-semibold text-[#e5a93c]">
                      <TrendingUp className="size-3.5" /> ③ 注入回测
                    </span>
                    <span className="text-[10.5px] leading-snug text-text-3">
                      在全市场历史回放验证盈亏比
                    </span>
                  </button>
                </GlareHover>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
                <div
                  className={cn(
                    "rounded-lg border p-2.5",
                    leadScorePct >= 70 ? "border-bear/35 bg-bear/10" : "border-white/[0.08] bg-[#141821]"
                  )}
                >
                  <div className="font-semibold text-white">保守避险策略组</div>
                  <div className={cn("mt-1 font-mono text-[11px]", leadScorePct >= 70 ? "text-bear" : "text-bull")}>
                    {conservativeSignal?.action
                      ? `${conservativeSignal.action} (${conservativeSignal.sizing || "standard"})`
                      : leadScorePct >= 70
                      ? "禁止新开多单 (HARD BLOCK)"
                      : "环境平稳 · 1.0x 正常放行"}
                  </div>
                </div>
                <div
                  className={cn(
                    "rounded-lg border p-2.5",
                    leadScorePct >= 70 ? "border-warn/35 bg-warn/10" : "border-white/[0.08] bg-[#141821]"
                  )}
                >
                  <div className="font-semibold text-white">激进趋势策略组</div>
                  <div className={cn("mt-1 font-mono text-[11px]", leadScorePct >= 70 ? "text-warn" : "text-bull")}>
                    {aggressiveSignal?.action
                      ? `${aggressiveSignal.action} (${aggressiveSignal.sizing || "reduced"})`
                      : leadScorePct >= 70
                      ? "仓位锁定 0.5x 严防反抽"
                      : "允许追踪量比与相对强弱突破"}
                  </div>
                </div>
              </div>
            </VoltCard>
          </FadeIn>

          {/* 4. 实时威胁告警流 */}
          <FadeIn index={6}>
            <VoltCard spotlight className="overflow-hidden">
              <div className="flex items-center justify-between border-b border-border px-4 py-3">
                <span className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
                  <Activity className="size-4 text-[#e5a93c]" />
                  实时威胁告警流
                </span>
                <div className="flex items-center gap-2">
                  {scopedAlerts.length > 0 && <AlertTriangle className="size-3.5 text-[#ef455a]" />}
                  <StatusMark status={scopedAlerts.length > 0 ? "running" : "done"} size={14} color="#e5a93c" />
                </div>
              </div>
              {scopedAlerts.length === 0 ? (
                <div className="px-4 py-4 text-center text-xs text-text-3">当前市场暂无极端操控告警推送。</div>
              ) : (
                <div className="divide-y divide-border/50">
                  {scopedAlerts.slice(0, 4).map((a, idx) => (
                    <button
                      key={a.id ?? idx}
                      type="button"
                      onClick={() => setLockedMarketSymbol(a.symbol)}
                      className="flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left text-xs transition hover:bg-white/[0.03]"
                    >
                      <span className="font-mono font-semibold text-text">{a.symbol}</span>
                      <span className="min-w-0 flex-1 truncate text-text-2">
                        {a.message ?? a.manipulation_type ?? "异常波动"}
                      </span>
                      <span className="font-mono text-[11px] text-[#e5a93c]">
                        {a.lifecycle_stage ?? a.severity ?? "ALERT"}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </VoltCard>
          </FadeIn>
        </div>
        )}
      </div>

      {showCreate && <RadarCreateModal initialSymbol={createSymbol} onClose={() => setShowCreate(false)} />}
      {activeCaseId && <CaseDetailDrawer caseId={activeCaseId} onClose={() => setActiveCaseId(null)} />}
    </div>
  );
}
