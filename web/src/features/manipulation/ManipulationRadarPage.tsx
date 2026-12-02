import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Cpu,
  Crosshair,
  History,
  Plus,
  Radar as RadarIcon,
  Send,
  ShieldAlert,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { CustomSurveillanceRadar } from "@/components/radar/CustomSurveillanceRadar";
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
import { fetchWsTicket } from "@/lib/api";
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
  usePushManipulationSignal,
  useScanManipulation,
  useTrainManipulationModel,
} from "@/lib/hooks";
import { useToast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { apiUrl } from "@/shared/config";

const QUICK_SYMBOLS = ["BTC/USDT", "ETH/USDT", "SOL/USDT", "DOGE/USDT", "PEPE/USDT"];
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

function riskTone(level: string): string {
  const k = level.toLowerCase();
  if (k === "low") return "var(--bull)";
  if (k === "medium") return "var(--warn)";
  return "var(--bear)";
}

function ScoreBar({ label, value }: { label: string; value: number }) {
  const pct = normalizePct(value);
  const tone = pct < 35 ? "var(--bull)" : pct < 60 ? "var(--warn)" : "var(--bear)";
  return (
    <div className="flex items-center gap-2.5">
      <span className="w-24 font-mono text-[10px] uppercase tracking-wide text-text-3">{label}</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface">
        <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${pct}%`, background: tone }} />
      </div>
      <span className="tnum w-10 text-right font-mono text-[11px] font-semibold" style={{ color: tone }}>
        {pct.toFixed(0)}
      </span>
    </div>
  );
}

/* ---------------- 雷达创建 / 扫描弹窗 ---------------- */

function RadarCreateModal({ onClose, initialSymbol = "BTC/USDT" }: { onClose: () => void; initialSymbol?: string }) {
  const { notify } = useToast();
  const scanRealtime = useScanManipulation();
  const scanHistorical = useHistoricalScanManipulation();
  const [mode, setMode] = useState<"realtime" | "historical">("realtime");
  const [symbol, setSymbol] = useState(initialSymbol);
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
      { symbol: cleanSym, market: "crypto", limit: candleLimit },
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
            placeholder="BTC/USDT"
            className="w-full rounded-lg border border-white/10 bg-[#141821] px-3 py-2 font-mono text-[13px] text-[#eef0f3] outline-none focus:border-[#e5a93c]/60"
          />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {QUICK_SYMBOLS.map((s) => (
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
  const { notify } = useToast();
  const [wsLive, setWsLive] = useState(false);
  const [activeOnly, setActiveOnly] = useState(true);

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
  const trainMut = useTrainManipulationModel();

  const [searchParams, setSearchParams] = useSearchParams();
  const [showCreate, setShowCreate] = useState(() => searchParams.get("create") === "1");
  const [createSymbol, setCreateSymbol] = useState(() => searchParams.get("symbol") || "BTC/USDT");
  const [selectedSymbolIdx, setSelectedSymbolIdx] = useState(0);
  const [selectedAxis, setSelectedAxis] = useState("M1");
  const [stageFilter, setStageFilter] = useState<string>("all");
  const [activeCaseId, setActiveCaseId] = useState<string | null>(null);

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

  const scoreList = scores ?? [];
  const lead = scoreList[selectedSymbolIdx] ?? scoreList[0];

  const radarAxes = useMemo(
    () =>
      lead
        ? [
            { code: "M1", layer: "L1", label: "猎杀止损", score: Math.round(normalizePct(lead.stop_hunt_score)) },
            { code: "M2", layer: "L1", label: "拉砸洗盘", score: Math.round(normalizePct(lead.pump_dump_score)) },
            { code: "M3", layer: "L2", label: "流陷阱", score: Math.round(normalizePct(lead.liquidity_trap_score)) },
            { code: "M4", layer: "L3", label: "持仓集中", score: Math.round(normalizePct(lead.holder_concentration_score ?? 0)) },
            { code: "M5", layer: "L4", label: "费率挤压", score: Math.round(normalizePct(lead.funding_squeeze_score ?? 0)) },
            { code: "M6", layer: "L5", label: "综合指标", score: Math.round(normalizePct(lead.manipulation_score)) },
          ]
        : [],
    [lead]
  );

  const filteredCases = useMemo(() => {
    const all = cases ?? [];
    if (stageFilter === "all") return all;
    return all.filter((c) => c.lifecycle_stage.toLowerCase() === stageFilter);
  }, [cases, stageFilter]);

  const byStage = radarOverview?.by_stage ?? {};
  const leadScorePct = lead ? Math.round(normalizePct(lead.manipulation_score)) : 0;
  const firstSignal = signalsData?.signals?.[0]?.signal;

  return (
    <div className="mx-auto w-full max-w-[1520px] space-y-3.5 px-5 py-3.5">
      <FadeIn index={0}>
        <PageHeader
          eyebrow="CRYPTO SPOT & PERP · 5-LAYER RADAR"
          title="操纵雷达"
          subtitle="量价 · 盘口 · 链上 · 舆情 · 合约 5 维识庄 · 5 阶段 FSM · 保守避险 / 激进跟庄直推信号中枢"
          trailing={
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-[11px] font-semibold",
                  wsLive
                    ? "border-[#14c878]/35 bg-[#14c878]/10 text-[#14c878]"
                    : "border-white/[0.08] bg-[#121620] text-[#949ba6]"
                )}
              >
                <StatusMark status={wsLive ? "running" : "done"} size={12} color={wsLive ? "#14c878" : "#949ba6"} />
                {wsLive ? "WS 实时推送" : "轮询模式"}
              </span>
              <WarmTooltip content="使用持久化历史样本训练 LightGBM / GBDT 阶段转移预测模型">
                <VoltButton
                  size="sm"
                  variant="secondary"
                  disabled={trainMut.isPending}
                  onClick={() =>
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
                    })
                  }
                >
                  <Cpu className="size-3.5 text-[#e5a93c]" />
                  {trainMut.isPending
                    ? "训练中…"
                    : `训练 ML (${trainingStats?.total_samples ?? 0}/${trainingStats?.ml_model_status?.min_samples ?? 20})`}
                </VoltButton>
              </WarmTooltip>
              <Link
                to="/research?tab=signals"
                className="hidden items-center gap-1 rounded-lg border border-white/[0.08] bg-[#121620] px-2.5 py-1.5 font-mono text-[11px] text-[#e5a93c] hover:border-[#e5a93c]/40 sm:inline-flex"
              >
                <Sparkles className="size-3" /> 信号中枢 →
              </Link>
              <SpecularButton size="sm" tint="#e5a93c" tintOpacity={0.3} onClick={() => setShowCreate(true)}>
                <Plus className="size-3.5" /> 新建雷达扫描
              </SpecularButton>
            </div>
          }
        />
      </FadeIn>

      {/* 5-Stage Manipulation Lifecycle FSM */}
      <FadeIn index={1}>
        <div className="grid grid-cols-2 gap-2 rounded-xl border border-white/[0.08] bg-[#0f1218] p-3 font-mono text-xs md:grid-cols-6">
          <button
            type="button"
            onClick={() => setStageFilter("all")}
            className={cn(
              "rounded-lg border px-2.5 py-2 text-center transition",
              stageFilter === "all"
                ? "border-[#e5a93c] bg-[#e5a93c]/15 font-bold text-[#e5a93c]"
                : "border-white/[0.07] bg-[#141720] text-[#949ba6] hover:text-white"
            )}
          >
            全部 ({(cases ?? []).length})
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
                    ? "border-[#e5a93c] bg-[#e5a93c]/15 font-bold text-[#e5a93c]"
                    : count > 0
                    ? "border-[#14c878]/35 bg-[#14c878]/10 text-[#14c878]"
                    : "border-white/[0.07] bg-[#141720] text-[#6b7280] hover:text-[#cbd5e1]"
                )}
              >
                {st.label} ({count})
              </button>
            );
          })}
        </div>
      </FadeIn>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* 左栏：极坐标雷达 + 双策略组裁决 + 5层评分条 */}
        <FadeIn index={2}>
          <VoltCard spotlight className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-3.5">
              <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
                <RadarIcon className="size-4 text-[#e5a93c]" />
                操纵评分雷达
              </div>
              {scoreList.length > 1 && (
                <RubberSegment
                  items={scoreList.slice(0, 4).map((s, idx) => ({ value: String(idx), label: s.symbol }))}
                  value={String(selectedSymbolIdx)}
                  onChange={(v) => setSelectedSymbolIdx(Number(v))}
                  size="sm"
                  trackColor="#141821"
                  thumbColor="#e5a93c"
                  textColor="#949ba6"
                  activeTextColor="#08090c"
                />
              )}
            </div>

            {!lead ? (
              <div className="flex flex-col items-center gap-3 py-14">
                <ShieldAlert className="size-8 text-accent-text" />
                <div className="text-[14px] font-semibold text-text">暂无扫描评分</div>
                <div className="text-[12.5px] text-text-3">点击右上「新建雷达扫描」对交易对发起实时 5 层或历史 K 线扫描。</div>
                <VoltButton size="sm" icon={<Plus />} onClick={() => setShowCreate(true)}>
                  立即创建扫描
                </VoltButton>
              </div>
            ) : (
              <div className="divide-y divide-border/50">
                <div className="flex flex-col items-center gap-4 px-5 py-4">
                  <div className="flex w-full items-center justify-between text-[11px] text-text-3">
                    <span>极坐标威胁投影 · {lead.symbol} ({lead.timeframe})</span>
                    <span className="font-mono">点击外圈轴点筛选 · {selectedAxis}</span>
                  </div>
                  <CustomSurveillanceRadar
                    axes={radarAxes}
                    overallScore={leadScorePct}
                    selectedCode={selectedAxis}
                    onSelectAxis={setSelectedAxis}
                  />
                  {/* 双策略组防火墙裁决卡 */}
                  <div className="grid w-full grid-cols-2 gap-2.5 text-xs">
                    <GlareHover
                      width="100%"
                      height="auto"
                      borderRadius="10px"
                      background={leadScorePct >= 70 ? "rgba(239,69,90,0.1)" : "#141821"}
                      borderColor={leadScorePct >= 70 ? "rgba(239,69,90,0.4)" : "rgba(255,255,255,0.08)"}
                      glareColor={leadScorePct >= 70 ? "#ef455a" : "#14c878"}
                      glareOpacity={0.14}
                    >
                      <div className="w-full p-3">
                        <strong className="text-white">保守策略组</strong>
                        <div className={cn("mt-1 font-mono text-[11px]", leadScorePct >= 70 ? "text-bear" : "text-bull")}>
                          {firstSignal?.action ? `${firstSignal.action} (${firstSignal.sizing || "standard"})` : leadScorePct >= 70 ? "禁止新开多单 (HARD BLOCK)" : "正常放行 1.0x"}
                        </div>
                      </div>
                    </GlareHover>
                    <GlareHover
                      width="100%"
                      height="auto"
                      borderRadius="10px"
                      background={leadScorePct >= 70 ? "rgba(245,158,11,0.1)" : "#141821"}
                      borderColor={leadScorePct >= 70 ? "rgba(245,158,11,0.4)" : "rgba(255,255,255,0.08)"}
                      glareColor={leadScorePct >= 70 ? "#f59e0b" : "#14c878"}
                      glareOpacity={0.14}
                    >
                      <div className="w-full p-3">
                        <strong className="text-white">激进策略组</strong>
                        <div className={cn("mt-1 font-mono text-[11px]", leadScorePct >= 70 ? "text-warn" : "text-bull")}>
                          {leadScorePct >= 70 ? "仓位上限锁定 0.5x" : "正常放行 1.0x"}
                        </div>
                      </div>
                    </GlareHover>
                  </div>
                </div>

                {scoreList.slice(0, 6).map((s) => (
                  <div key={s.id} className="space-y-2 px-5 py-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-text">{s.symbol}</span>
                      <span className="font-mono text-[11px] text-text-3">{s.timeframe}</span>
                      {s.data_quality && (
                        <div className="flex gap-1">
                          {Object.entries(LAYER_LABELS).map(([k, label]) => {
                            const key = k.toLowerCase();
                            const layerKey = key.startsWith("a_") ? "layer_a"
                              : key.startsWith("b_") ? "layer_b"
                              : key.startsWith("c_") ? "layer_c"
                              : key.startsWith("d_") ? "layer_d"
                              : "layer_e";
                            const ok = Boolean(s.data_quality?.[layerKey]);
                            return (
                              <span
                                key={k}
                                className={cn(
                                  "rounded px-1.5 py-0.5 font-mono text-[9px]",
                                  ok ? "bg-bull/12 text-bull" : "bg-surface text-text-3"
                                )}
                              >
                                {label.slice(0, 1)}
                              </span>
                            );
                          })}
                        </div>
                      )}
                      <span
                        className="ml-auto rounded-md px-2 py-0.5 text-[11px] font-semibold"
                        style={{
                          color: riskTone(s.risk_level),
                          background: `color-mix(in srgb, ${riskTone(s.risk_level)} 12%, transparent)`,
                        }}
                      >
                        {s.risk_level}
                      </span>
                    </div>
                    <ScoreBar label="综合操纵" value={s.manipulation_score} />
                    <ScoreBar label="猎杀止损" value={s.stop_hunt_score} />
                    <ScoreBar label="拉砸洗盘" value={s.pump_dump_score} />
                    <ScoreBar label="流动性陷阱" value={s.liquidity_trap_score} />
                    <ScoreBar label="筹码集中" value={s.holder_concentration_score} />
                    <ScoreBar label="合约挤兑" value={s.funding_squeeze_score} />
                    {s.reasoning && (
                      <p className="font-mono text-[10px] text-text-3">{s.reasoning}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </VoltCard>
        </FadeIn>

        {/* 右栏：庄家案例库 + 实时威胁告警流 */}
        <div className="space-y-4">
          <FadeIn index={3}>
            <VoltCard spotlight className="overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-3">
                <span className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
                  <Crosshair className="size-4 text-[#e5a93c]" />
                  庄家案例库 ({filteredCases.length})
                </span>
                <div className="flex items-center gap-2">
                  <RubberSegment
                    items={[
                      { value: "active", label: "进行中" },
                      { value: "all", label: "全部/历史" },
                    ]}
                    value={activeOnly ? "active" : "all"}
                    onChange={(v) => setActiveOnly(v === "active")}
                    size="sm"
                    trackColor="#141821"
                    thumbColor="#e5a93c"
                    textColor="#949ba6"
                    activeTextColor="#08090c"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCreate(true)}
                    className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-[#e5a93c] hover:underline"
                  >
                    <History className="size-3" /> 建案
                  </button>
                </div>
              </div>
              {filteredCases.length === 0 ? (
                <EmptyState
                  compact
                  icon={<Crosshair />}
                  title="暂无匹配追踪案例"
                  description="点击右上「新建雷达扫描」运行历史 K 线建案或等待实时引擎捕获嫌疑结构，点击案例可裁决推送信号。"
                />
              ) : (
                <div className="divide-y divide-border/50">
                  {filteredCases.map((c) => {
                    const selected = c.id === activeCaseId;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setActiveCaseId(c.id)}
                        className={cn(
                          "flex w-full items-center gap-3 px-5 py-3 text-left transition hover:bg-white/[0.03]",
                          selected && "bg-[#e5a93c]/10"
                        )}
                      >
                        <span className="font-semibold text-text">{c.symbol}</span>
                        <span className="rounded-md bg-violet/12 px-2 py-0.5 text-[11px] font-semibold text-violet">
                          {c.manipulation_type}
                        </span>
                        <span className="font-mono text-[11px] text-text-3">{c.lifecycle_stage}</span>
                        {c.trading_signal_action && (
                          <span className="rounded bg-surface px-1.5 py-0.5 font-mono text-[10px] text-[#e5a93c]">
                            {c.trading_signal_action}
                          </span>
                        )}
                        <span className="tnum ml-auto font-mono text-[12px] font-semibold text-accent-text">
                          {normalizePct(c.confidence).toFixed(0)}%
                        </span>
                        <ArrowRight className="size-3.5 text-text-3" />
                      </button>
                    );
                  })}
                </div>
              )}
            </VoltCard>
          </FadeIn>

          <FadeIn index={4}>
            <VoltCard spotlight className="overflow-hidden">
              <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
                <span className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
                  <Activity className="size-4 text-[#e5a93c]" />
                  实时威胁告警流
                </span>
                <StatusMark status={(alerts ?? []).length > 0 ? "running" : "done"} size={14} color="#e5a93c" />
              </div>
              {(alerts ?? []).length === 0 ? (
                <div className="px-5 py-6 text-center text-xs text-text-3">暂无实时操纵告警推送。</div>
              ) : (
                <div className="divide-y divide-border/50">
                  {alerts!.slice(0, 6).map((a, idx) => (
                    <div key={a.id ?? idx} className="flex items-center justify-between px-5 py-2.5 text-xs">
                      <span className="font-mono font-semibold text-text">{a.symbol}</span>
                      <span className="text-text-2">{a.message ?? a.manipulation_type ?? "异常波动"}</span>
                      <span className="font-mono text-[11px] text-[#e5a93c]">{a.lifecycle_stage ?? a.severity ?? "ALERT"}</span>
                    </div>
                  ))}
                </div>
              )}
            </VoltCard>
          </FadeIn>
        </div>
      </div>

      {showCreate && <RadarCreateModal initialSymbol={createSymbol} onClose={() => setShowCreate(false)} />}
      {activeCaseId && <CaseDetailDrawer caseId={activeCaseId} onClose={() => setActiveCaseId(null)} />}
    </div>
  );
}
