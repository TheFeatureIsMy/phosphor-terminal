import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Crosshair,
  History,
  Plus,
  Radar as RadarIcon,
  ShieldAlert,
  Sparkles,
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
import {
  useHistoricalScanManipulation,
  useManipulationAlerts,
  useManipulationCaseDetail,
  useManipulationCases,
  useManipulationRadar,
  useManipulationScores,
  useManipulationSignals,
  useManipulationSimilar,
  useManipulationStrategyImpact,
  useManipulationTrainingStats,
  useScanManipulation,
} from "@/lib/hooks";
import { useToast } from "@/lib/toast";
import { cn } from "@/lib/utils";

const QUICK_SYMBOLS = ["BTC/USDT", "ETH/USDT", "SOL/USDT", "DOGE/USDT", "PEPE/USDT"];
const TIMEFRAMES = ["5m", "15m", "1h", "4h"];
const FSM_STAGES = [
  { key: "suspected", label: "1. SUSPECT 嫌疑" },
  { key: "accumulating", label: "2. ACCUM 吸筹" },
  { key: "markup", label: "3. MARKUP 拉升" },
  { key: "distribute", label: "4. DISTRIB 派发" },
  { key: "collapse", label: "5. COLLAPSE 砸盘" },
];

function riskTone(level: string): string {
  const k = level.toLowerCase();
  if (k === "low") return "var(--bull)";
  if (k === "medium") return "var(--warn)";
  return "var(--bear)";
}

function ScoreBar({ label, value }: { label: string; value: number }) {
  const pct = Math.min(Math.max((Number.isFinite(value) ? value : 0) * 100, 0), 100);
  const tone = pct < 30 ? "var(--bull)" : pct < 60 ? "var(--warn)" : "var(--bear)";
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

function RadarCreateModal({ onClose }: { onClose: () => void }) {
  const { notify } = useToast();
  const scanRealtime = useScanManipulation();
  const scanHistorical = useHistoricalScanManipulation();
  const [mode, setMode] = useState<"realtime" | "historical">("realtime");
  const [symbol, setSymbol] = useState("BTC/USDT");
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
            notify("雷达扫描完成", `${res.symbol} (${res.timeframe}) 风险等级：${res.risk_level}`, "bull");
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
      eyebrow="RADAR SCANNER · 雷达创建"
      title="新建操纵雷达扫描 / 历史建案"
      subtitle="对指定标的发起实时多维操纵扫描，或批量扫描历史 K 线生成生命周期追踪案例。"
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
            {busy ? "扫描执行中…" : mode === "realtime" ? "发起实时雷达扫描" : "执行历史 K 线建案"}
          </SpecularButton>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <div className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-[#949ba6]">扫描模式</div>
          <RubberSegment
            items={[
              { value: "realtime", label: "实时雷达评分 (/scan)" },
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
                <span>实时扫描需要已配置的行情数据源；也可切换至「历史 K 线建案」生成模拟追踪案例。</span>
                <Link to="/connections?group=feed" className="inline-flex items-center gap-1 font-semibold text-[#e5a93c] hover:underline">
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

/* ---------------- 案例详情抽屉 ---------------- */

function CaseDetailDrawer({ caseId, onClose }: { caseId: string; onClose: () => void }) {
  const { data: detail, isLoading } = useManipulationCaseDetail(caseId);
  const { data: impact } = useManipulationStrategyImpact(caseId);
  const { data: similar } = useManipulationSimilar(caseId);

  const completenessPct = Math.round((detail?.completeness ?? 0) * 100);
  const layers = detail?.evidence_layers ?? {};

  return (
    <ObsidianDrawer
      open
      onClose={onClose}
      eyebrow="MANIPULATION CASE DETAIL"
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
                {(detail.confidence * 100).toFixed(0)}%
              </div>
            </div>
            <div className="rounded-xl border border-white/[0.08] bg-[#121620] p-3">
              <div className="font-mono text-[10px] text-[#949ba6]">A-E 五层完整度</div>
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

          {/* 证据层 */}
          <div className="rounded-xl border border-white/[0.08] bg-[#121620] p-4">
            <div className="mb-3 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#949ba6]">
              五层证据链校验 (L1–L5)
            </div>
            <div className="space-y-2">
              {["A_price", "B_orderbook", "C_onchain", "D_social", "E_cross_market"].map((k) => {
                const layer = layers[k];
                const avail = Boolean(layer?.available);
                return (
                  <div key={k} className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-[#0a0c11] px-3 py-2 text-xs">
                    <span className="font-mono text-[#eef0f3]">{k}</span>
                    <span className={cn("font-mono text-[11px] font-semibold", avail ? "text-[#14c878]" : "text-[#6b7280]")}>
                      {avail ? "AVAILABLE" : "MISSING"}
                    </span>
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

          {/* 相似历史案例 */}
          <div className="rounded-xl border border-white/[0.08] bg-[#121620] p-4">
            <div className="mb-2 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#949ba6]">
              相似历史案例 ({similar?.total ?? 0})
            </div>
            {(similar?.similar ?? []).length === 0 ? (
              <div className="text-xs text-[#6b7280]">暂无相似历史样本。</div>
            ) : (
              <div className="space-y-1.5">
                {similar!.similar.map((item, idx) => (
                  <div key={idx} className="flex items-center justify-between rounded-lg bg-[#0a0c11] px-3 py-2 font-mono text-xs text-[#cbd5e1]">
                    <span>{String(item.symbol ?? "—")} · {String(item.manipulation_type ?? "—")}</span>
                    <span className="text-[#14c878]">{String(item.similarity ?? item.lifecycle_stage ?? "—")}</span>
                  </div>
                ))}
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
  const { data: scores } = useManipulationScores();
  const { data: cases } = useManipulationCases();
  const { data: radarOverview } = useManipulationRadar();
  const { data: alerts } = useManipulationAlerts();
  const { data: signalsData } = useManipulationSignals("conservative");
  const { data: trainingStats } = useManipulationTrainingStats();

  const [showCreate, setShowCreate] = useState(false);
  const [selectedSymbolIdx, setSelectedSymbolIdx] = useState(0);
  const [selectedAxis, setSelectedAxis] = useState("M1");
  const [stageFilter, setStageFilter] = useState<string>("all");
  const [activeCaseId, setActiveCaseId] = useState<string | null>(null);

  const scoreList = scores ?? [];
  const lead = scoreList[selectedSymbolIdx] ?? scoreList[0];

  const radarAxes = useMemo(
    () =>
      lead
        ? [
            { code: "M1", layer: "L1", label: "猎杀止损", score: Math.round(lead.stop_hunt_score * 100) },
            { code: "M2", layer: "L1", label: "拉砸洗盘", score: Math.round(lead.pump_dump_score * 100) },
            { code: "M3", layer: "L2", label: "流陷阱", score: Math.round(lead.liquidity_trap_score * 100) },
            { code: "M4", layer: "L3", label: "持仓集中", score: Math.round((lead.holder_concentration_score ?? 0) * 100) },
            { code: "M5", layer: "L4", label: "费率挤压", score: Math.round((lead.funding_squeeze_score ?? 0) * 100) },
            { code: "M6", layer: "L5", label: "综合指标", score: Math.round(lead.manipulation_score * 100) },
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
  const leadScorePct = lead ? Math.round(lead.manipulation_score * 100) : 0;
  const firstSignal = signalsData?.signals?.[0]?.signal;

  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-4 px-7 py-6">
      <FadeIn index={0}>
        <PageHeader
          eyebrow="MANIPULATION RADAR · 操纵监视"
          title="操纵雷达"
          subtitle="新建标的扫描 · 五阶段生命周期 FSM · 多维极坐标雷达与策略联动防火墙"
          trailing={
            <div className="flex items-center gap-2.5">
              <WarmTooltip content="本地训练样本就绪度">
                <span className="hidden items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#121620] px-3 py-1.5 font-mono text-[11px] text-[#949ba6] sm:inline-flex">
                  <Sparkles className="size-3.5 text-[#e5a93c]" />
                  样本 {String(trainingStats?.total_samples ?? 0)}
                </span>
              </WarmTooltip>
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
        {/* 左栏：极坐标雷达 + 双策略组裁决 + 评分条 */}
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
                <div className="text-[12.5px] text-text-3">点击右上「新建雷达扫描」对交易对发起实时或历史 K 线扫描。</div>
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

                {scoreList.map((s) => (
                  <div key={s.id} className="space-y-2 px-5 py-4">
                    <div className="flex items-center gap-2.5">
                      <span className="font-semibold text-text">{s.symbol}</span>
                      <span className="font-mono text-[11px] text-text-3">{s.timeframe}</span>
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
                    <ScoreBar label="综合" value={s.manipulation_score} />
                    <ScoreBar label="猎杀止损" value={s.stop_hunt_score} />
                    <ScoreBar label="拉砸" value={s.pump_dump_score} />
                    <ScoreBar label="流动性陷阱" value={s.liquidity_trap_score} />
                  </div>
                ))}
              </div>
            )}
          </VoltCard>
        </FadeIn>

        {/* 右栏：主动案例流 + 告警流 */}
        <div className="space-y-4">
          <FadeIn index={3}>
            <VoltCard spotlight className="overflow-hidden">
              <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
                <span className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
                  <Crosshair className="size-4 text-[#e5a93c]" />
                  主动追踪案例 ({filteredCases.length})
                </span>
                <button
                  type="button"
                  onClick={() => setShowCreate(true)}
                  className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-[#e5a93c] hover:underline"
                >
                  <History className="size-3" /> 历史建案
                </button>
              </div>
              {filteredCases.length === 0 ? (
                <EmptyState
                  compact
                  icon={<Crosshair />}
                  title="暂无匹配追踪案例"
                  description="点击右上「新建雷达扫描」运行历史 K 线建案或等待实时引擎捕获嫌疑结构。"
                />
              ) : (
                <div className="divide-y divide-border/50">
                  {filteredCases.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setActiveCaseId(c.id)}
                      className="flex w-full items-center gap-3 px-5 py-3 text-left transition hover:bg-white/[0.03]"
                    >
                      <span className="font-semibold text-text">{c.symbol}</span>
                      <span className="rounded-md bg-violet/12 px-2 py-0.5 text-[11px] font-semibold text-violet">
                        {c.manipulation_type}
                      </span>
                      <span className="flex-1 font-mono text-[11px] text-text-3">{c.lifecycle_stage}</span>
                      <span className="tnum font-mono text-[12px] font-semibold text-accent-text">
                        {Number.isFinite(Number(c.confidence)) ? `${(Number(c.confidence) * 100).toFixed(0)}%` : "—"}
                      </span>
                      <ArrowRight className="size-3.5 text-text-3" />
                    </button>
                  ))}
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

      {showCreate && <RadarCreateModal onClose={() => setShowCreate(false)} />}
      {activeCaseId && <CaseDetailDrawer caseId={activeCaseId} onClose={() => setActiveCaseId(null)} />}
    </div>
  );
}
