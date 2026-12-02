import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Cpu, Crosshair, History, Radar, Send, ShieldAlert, TrendingUp } from "lucide-react";
import { fetchWsTicket } from "@/lib/api";
import { apiUrl } from "@/shared/config";
import { EmptyState } from "@/components/shell/EmptyState";
import { PageHeader } from "@/components/shell/PageHeader";
import { VoltButton } from "@/components/shell/VoltButton";
import { VoltCard } from "@/components/shell/VoltCard";
import { FadeIn } from "@/components/effects/FadeIn";
import {
  useHistoricalScanManipulation,
  useManipulationCaseDetail,
  useManipulationCases,
  useManipulationScores,
  useManipulationSimilarCases,
  useManipulationTrainingStats,
  usePushManipulationSignal,
  useScanManipulation,
  useTrainManipulationModel,
} from "@/lib/hooks";
import { cn } from "@/lib/utils";

const QUICK_SYMBOLS = ["BTC/USDT", "ETH/USDT", "SOL/USDT", "PEPE/USDT", "DOGE/USDT"];
const LAYER_LABELS: Record<string, string> = {
  A_price: "A 量价",
  B_orderbook: "B 盘口",
  C_onchain: "C 链上",
  D_social: "D 舆情",
  E_cross_market: "E 合约",
};

function normalizePct(val: number): number {
  const scaled = val > 1 ? val : val * 100;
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
        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: tone }} />
      </div>
      <span className="tnum w-10 text-right font-mono text-[11px] font-semibold" style={{ color: tone }}>
        {pct.toFixed(0)}
      </span>
    </div>
  );
}

export default function ManipulationRadarPage() {
  const qc = useQueryClient();
  const [symbol, setSymbol] = useState("BTC/USDT");
  const [timeframe, setTimeframe] = useState("1h");
  const [activeOnly, setActiveOnly] = useState(true);
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [wsLive, setWsLive] = useState(false);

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
  const { data: caseDetail } = useManipulationCaseDetail(selectedCaseId);
  const { data: similarResp } = useManipulationSimilarCases(selectedCaseId);
  const { data: trainStats } = useManipulationTrainingStats();

  const scanMut = useScanManipulation();
  const histMut = useHistoricalScanManipulation();
  const pushMut = usePushManipulationSignal();
  const trainMut = useTrainManipulationModel();

  const handleScan = () => {
    setFeedback(null);
    scanMut.mutate(
      { symbol: symbol.trim().toUpperCase(), timeframe },
      {
        onSuccess: (res) =>
          setFeedback(`已完成 ${res.symbol} (${res.timeframe}) 5 层扫描：综合风险 ${normalizePct(res.manipulation_score).toFixed(0)}`),
        onError: (err) => setFeedback(`扫描失败：${err instanceof Error ? err.message : "数据源不可用"}`),
      },
    );
  };

  const handleHistScan = () => {
    setFeedback(null);
    histMut.mutate(
      { symbol: symbol.trim().toUpperCase(), limit: 500 },
      {
        onSuccess: (res) =>
          setFeedback(`历史扫描 ${res.symbol} ${res.scanned_candles} 根 K 线，发现 ${res.events_detected} 处异常，确认并入库 ${res.confirmed_cases} 条案例。`),
        onError: (err) => setFeedback(`历史扫描失败：${err instanceof Error ? err.message : "请求异常"}`),
      },
    );
  };

  const handlePushSignal = (profile: "aggressive" | "conservative") => {
    if (!selectedCaseId) return;
    setFeedback(null);
    pushMut.mutate(
      { caseId: selectedCaseId, profile, timeframe },
      {
        onSuccess: (res) =>
          setFeedback(`已推送至信号中枢 (${res.profile === "aggressive" ? "跟庄" : "避险"} · ${res.action} · ${res.direction})`),
        onError: (err) => setFeedback(`推送失败：${err instanceof Error ? err.message : "请检查信号中枢状态"}`),
      },
    );
  };

  return (
    <div className="mx-auto w-full max-w-[1340px] space-y-4 px-7 py-6">
      <FadeIn index={0}>
        <PageHeader
          eyebrow="CRYPTO SPOT & PERP · 5-LAYER RADAR"
          title="操纵雷达"
          subtitle="量价 · 盘口 Spoof · 链上筹码 · 舆情 · 合约挤兑 5 维识庄 · 保守避险 / 激进搭车双向信号 · Route 1 直推信号中枢"
          trailing={
            <span
              className={cn(
                "rounded-md px-2.5 py-1 font-mono text-[11px] font-semibold",
                wsLive ? "bg-bull/12 text-bull" : "bg-surface text-text-3",
              )}
            >
              {wsLive ? "WS 实时推送" : "轮询模式"}
            </span>
          }
        />
      </FadeIn>

      {/* 扫描控制栏 */}
      <FadeIn index={1}>
        <VoltCard className="p-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5">
              {QUICK_SYMBOLS.map((sym) => (
                <button
                  key={sym}
                  type="button"
                  onClick={() => setSymbol(sym)}
                  className={cn(
                    "rounded-md border px-2.5 py-1 font-mono text-[11px] transition-colors",
                    symbol === sym
                      ? "border-accent bg-accent-soft text-accent-text"
                      : "border-border text-text-3 hover:text-text",
                  )}
                >
                  {sym}
                </button>
              ))}
            </div>
            <input
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
              placeholder="BTC/USDT"
              className="w-32 rounded-md border border-border bg-bg px-2.5 py-1.5 font-mono text-[12px] text-text outline-none focus:border-accent-text"
            />
            <select
              value={timeframe}
              onChange={(e) => setTimeframe(e.target.value)}
              className="rounded-md border border-border bg-bg px-2.5 py-1.5 font-mono text-[12px] text-text outline-none"
            >
              <option value="15m">15m</option>
              <option value="1h">1h</option>
              <option value="4h">4h</option>
            </select>
            <VoltButton size="sm" onClick={handleScan} disabled={scanMut.isPending}>
              <Radar className="size-3.5" />
              {scanMut.isPending ? "扫描中…" : "实时 5 层扫描"}
            </VoltButton>
            <VoltButton size="sm" variant="secondary" onClick={handleHistScan} disabled={histMut.isPending}>
              <History className="size-3.5" />
              {histMut.isPending ? "回扫中…" : "扫描历史案例入库"}
            </VoltButton>
            <VoltButton
              size="sm"
              variant="ghost"
              disabled={trainMut.isPending}
              onClick={() => {
                setFeedback(null);
                trainMut.mutate(undefined, {
                  onSuccess: (r) =>
                    setFeedback(
                      r.trained
                        ? `ML 模型训练完成 (${r.model_type} · ${r.sample_count} 样本)`
                        : `当前仅 ${r.sample_count}/${r.min_samples} 条有效训练样本（需 >=2 类操纵样本），继续使用规则推理`,
                    ),
                  onError: (e) => setFeedback(`ML 训练失败：${e instanceof Error ? e.message : "请求异常"}`),
                });
              }}
            >
              <Cpu className="size-3.5" />
              {trainMut.isPending
                ? "训练中…"
                : `训练 ML (${trainStats?.total_samples ?? 0}/${trainStats?.ml_model_status?.min_samples ?? 20})`}
            </VoltButton>
            <Link
              to="/signals"
              className="ml-auto font-mono text-[11px] text-accent-text hover:underline"
            >
              查看信号中枢 →
            </Link>
          </div>
          {feedback && (
            <p className="mt-2.5 font-mono text-[11px] text-accent-text">{feedback}</p>
          )}
        </VoltCard>
      </FadeIn>

      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
        {/* 实时操纵评分 */}
        <FadeIn index={2}>
          <VoltCard spotlight className="overflow-hidden">
            <div className="border-b border-border px-5 py-3.5 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
              多维操纵评分
            </div>
            {(scores ?? []).length === 0 ? (
              <div className="flex flex-col items-center gap-3 py-12">
                <ShieldAlert className="size-7 text-accent-text" />
                <div className="text-[13px] text-text-2">暂无评分数据，点击上方「实时 5 层扫描」开始检测。</div>
              </div>
            ) : (
              <div className="divide-y divide-border/50">
                {scores!.slice(0, 8).map((s) => (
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
                                  ok ? "bg-bull/12 text-bull" : "bg-surface text-text-3",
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

        {/* 案例追踪与历史剧本 */}
        <FadeIn index={3}>
          <VoltCard spotlight className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-border px-5 py-3">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
                庄家案例库 ({(cases ?? []).length})
              </span>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => setActiveOnly(true)}
                  className={cn(
                    "rounded px-2 py-0.5 font-mono text-[10px]",
                    activeOnly ? "bg-accent-soft text-accent-text" : "text-text-3",
                  )}
                >
                  进行中
                </button>
                <button
                  type="button"
                  onClick={() => setActiveOnly(false)}
                  className={cn(
                    "rounded px-2 py-0.5 font-mono text-[10px]",
                    !activeOnly ? "bg-accent-soft text-accent-text" : "text-text-3",
                  )}
                >
                  全部/历史学习
                </button>
              </div>
            </div>
            {(cases ?? []).length === 0 ? (
              <EmptyState
                compact
                icon={<Crosshair />}
                title="暂无追踪案例"
                description="发现疑似操纵或执行历史扫库后，案例会持久化到这里，支持点击查看双向策略信号。"
              />
            ) : (
              <div className="divide-y divide-border/50">
                {cases!.map((c) => {
                  const selected = c.id === selectedCaseId;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedCaseId(c.id)}
                      className={cn(
                        "flex w-full items-center gap-3 px-5 py-3 text-left transition-colors hover:bg-surface/60",
                        selected && "bg-accent-soft/40",
                      )}
                    >
                      <span className="font-semibold text-text">{c.symbol}</span>
                      <span className="rounded-md bg-violet/12 px-2 py-0.5 text-[11px] font-semibold text-violet">
                        {c.manipulation_type}
                      </span>
                      <span className="font-mono text-[11px] text-text-3">{c.lifecycle_stage}</span>
                      {c.trading_signal_action && (
                        <span className="rounded bg-surface px-1.5 py-0.5 font-mono text-[10px] text-accent-text">
                          {c.trading_signal_action}
                        </span>
                      )}
                      <span className="tnum ml-auto font-mono text-[12px] font-semibold text-accent-text">
                        {(normalizePct(c.confidence)).toFixed(0)}%
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </VoltCard>
        </FadeIn>
      </div>

      {/* 选中案例深度裁决台 */}
      {selectedCaseId && caseDetail && (
        <FadeIn index={4}>
          <VoltCard className="space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
              <div>
                <div className="font-mono text-[10px] uppercase tracking-wider text-text-3">
                  CASE DECISION DESK · 完整性 {(caseDetail.completeness * 100).toFixed(0)}%
                </div>
                <h3 className="text-[16px] font-semibold text-text">
                  {caseDetail.symbol} · {caseDetail.manipulation_type} · 当前阶段{" "}
                  <span className="text-accent-text">{caseDetail.lifecycle_stage}</span>
                </h3>
              </div>
              <div className="flex flex-wrap gap-2">
                <VoltButton
                  size="sm"
                  onClick={() => handlePushSignal("aggressive")}
                  disabled={pushMut.isPending}
                >
                  <TrendingUp className="size-3.5" />
                  推送跟庄信号 → 信号中枢
                </VoltButton>
                <VoltButton
                  size="sm"
                  variant="secondary"
                  onClick={() => handlePushSignal("conservative")}
                  disabled={pushMut.isPending}
                >
                  <Send className="size-3.5" />
                  推送避险警戒 → 信号中枢
                </VoltButton>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
              <div className="rounded-lg border border-border bg-bg/60 p-4">
                <div className="mb-1.5 flex items-center justify-between font-mono text-[11px]">
                  <span className="text-text-3">激进模式 (顺风搭车 / 埋伏 / 反空)</span>
                  <span className="font-semibold text-accent-text">
                    {caseDetail.trading_signal.aggressive.action} ({caseDetail.trading_signal.aggressive.direction})
                  </span>
                </div>
                <p className="text-[12px] text-text-2">{caseDetail.trading_signal.aggressive.rationale}</p>
                <div className="mt-2 font-mono text-[10px] text-text-3">
                  建议仓位: {caseDetail.trading_signal.aggressive.sizing} · 止损方式: {caseDetail.trading_signal.aggressive.stop_loss}
                </div>
              </div>

              <div className="rounded-lg border border-border bg-bg/60 p-4">
                <div className="mb-1.5 flex items-center justify-between font-mono text-[11px]">
                  <span className="text-text-3">保守模式 (防割避险 / 清仓警戒)</span>
                  <span className="font-semibold text-warn">
                    {caseDetail.trading_signal.conservative.action}
                  </span>
                </div>
                <p className="text-[12px] text-text-2">{caseDetail.trading_signal.conservative.rationale}</p>
                <div className="mt-2 font-mono text-[10px] text-text-3">
                  风险等级: {caseDetail.trading_signal.conservative.risk_level}
                </div>
              </div>
            </div>

            {/* ML 阶段转移预测 */}
            {caseDetail.ml_prediction && (
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-bg/50 px-3.5 py-2.5 font-mono text-[11px]">
                <Cpu className="size-3.5 text-accent-text" />
                <span className="text-text-2">
                  阶段推理 ({caseDetail.ml_prediction.is_trained ? caseDetail.ml_prediction.model_type : "规则兜底"}):
                </span>
                <span className="font-semibold text-text">
                  类型 {caseDetail.ml_prediction.manipulation_type} ({(caseDetail.ml_prediction.confidence * 100).toFixed(0)}%)
                </span>
                {caseDetail.ml_prediction.stage_prediction && (
                  <span className="text-accent-text">
                    下一阶段倾向 → {caseDetail.ml_prediction.stage_prediction} ({(caseDetail.ml_prediction.stage_confidence * 100).toFixed(0)}%)
                  </span>
                )}
              </div>
            )}

            {/* 5层证据贡献 */}
            {caseDetail.evidence_layers && (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                {Object.entries(LAYER_LABELS).map(([key, label]) => {
                  const layer = caseDetail.evidence_layers?.[key];
                  const ok = Boolean(layer?.available);
                  const val = layer?.score != null ? normalizePct(layer.score).toFixed(0) : "—";
                  return (
                    <div key={key} className="rounded border border-border px-3 py-2">
                      <div className="flex items-center justify-between font-mono text-[10px]">
                        <span className="text-text-3">{label}</span>
                        <span className={ok ? "text-bull" : "text-text-3"}>{ok ? "在线" : "缺口"}</span>
                      </div>
                      <div className="mt-1 font-mono text-[15px] font-semibold text-text">{val}</div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* 相似历史剧本 */}
            <div>
              <div className="mb-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-text-2">
                相似历史操盘剧本 Top-5 (Cosine Similarity)
              </div>
              {(similarResp?.similar ?? []).length === 0 ? (
                <p className="font-mono text-[11px] text-text-3">
                  暂无可对照的历史已完结案例，可先点击上方「扫描历史案例入库」积累前科剧本。
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {similarResp!.similar.map((sim) => {
                    const peak = sim.outcome?.peak_price_change_pct;
                    const drop = sim.outcome?.collapse_depth_pct;
                    return (
                      <div key={sim.id} className="rounded border border-border bg-bg/50 px-3 py-2.5 font-mono text-[11px]">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-text">{sim.symbol} · {sim.manipulation_type}</span>
                          <span className="text-accent-text">{(sim.similarity * 100).toFixed(1)}%</span>
                        </div>
                        <div className="mt-1 text-[10px] text-text-3">
                          历史峰值: {peak != null ? `+${peak}%` : "—"} / 后续崩盘: {drop != null ? `${drop}%` : "—"}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </VoltCard>
        </FadeIn>
      )}
    </div>
  );
}
