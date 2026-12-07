import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Ban,
  Cpu,
  Crosshair,
  Layers,
  MoreHorizontal,
  Plus,
  Radar as RadarIcon,
  Send,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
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
import { useThesisStore } from "@/lib/thesisStore";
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
  useManipulationWatchlist,
  usePromoteScannerHit,
  usePushManipulationSignal,
  useRunMarketScan,
  useScanManipulation,
  useScannerHits,
  useTrainManipulationModel,
  useUpdateManipulationWatchlist,
} from "@/lib/hooks";
import { getSectorMeta, inferMarketFromSymbol, symbolMatchesMarket, useMarketScope } from "@/lib/market";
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

function RadarWatchlistModal({ onClose }: { onClose: () => void }) {
  const { notify } = useToast();
  const { data, isLoading } = useManipulationWatchlist();
  const saveMut = useUpdateManipulationWatchlist();
  const [text, setText] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    if (data?.symbols) {
      setText(data.symbols.join(", "));
    }
  }, [data?.symbols]);

  const parseSymbols = () =>
    text
      .split(/[\s,，;；\n]+/)
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);

  const submit = (runNow: boolean) => {
    const syms = parseSymbols();
    if (syms.length === 0) {
      setErr("请至少保留一个有效的交易标的代码");
      return;
    }
    setErr("");
    saveMut.mutate(
      { symbols: syms, run_now: runNow },
      {
        onSuccess: (res) => {
          notify(
            runNow ? "后台关注池已保存并启动巡检" : "后台关注池已更新",
            `共 ${res.symbols.length} 个标的${res.swept != null ? ` · 已完成 ${res.swept} 个标的 5 层扫描` : ""}`,
            "bull"
          );
          onClose();
        },
        onError: (e) => setErr(e instanceof Error ? e.message : "保存关注池失败"),
      }
    );
  };

  return (
    <ObsidianModal
      open
      onClose={onClose}
      tone="amber"
      maxWidth="max-w-[520px]"
      eyebrow="BACKGROUND WATCHLIST · 5-LAYER SCHEDULER"
      title="后台 5 层深扫关注池设置"
      subtitle={`系统每隔 ${data?.interval_s ?? 120} 秒自动对关注池执行 A-E 五层雷达深扫；主动扫盘则会覆盖当前市场的全市场活跃标的。`}
      footer={
        <>
          <VoltButton variant="secondary" onClick={onClose}>取消</VoltButton>
          <VoltButton
            variant="secondary"
            disabled={saveMut.isPending || isLoading}
            onClick={() => submit(false)}
          >
            仅保存名单
          </VoltButton>
          <SpecularButton
            size="sm"
            tint="#e5a93c"
            tintOpacity={0.32}
            disabled={saveMut.isPending || isLoading}
            onClick={() => submit(true)}
          >
            {saveMut.isPending ? "执行中…" : "保存并立即深扫"}
          </SpecularButton>
        </>
      }
    >
      <div className="space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {[
            { label: "默认主流 (Crypto+龙头)", syms: "BTC/USDT, ETH/USDT, SOL/USDT, 600519.SH, NVDA, 00700.HK" },
            { label: "A 股人气核心", syms: "600519.SH, 300750.SZ, 002594.SZ, 601318.SH, 688981.SH" },
            { label: "美股科技 + Crypto", syms: "BTC/USDT, ETH/USDT, NVDA, TSLA, AAPL, MSFT" },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => setText(preset.syms)}
              className="rounded border border-border bg-surface px-2 py-1 font-mono text-[11px] text-text-2 transition hover:border-accent/50 hover:text-text"
            >
              {preset.label}
            </button>
          ))}
        </div>
        <label className="block space-y-1.5">
          <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-text-2">
            监控标的代码（逗号、空格或换行分隔，最多 30 个）
          </span>
          <textarea
            rows={4}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="BTC/USDT, ETH/USDT, 600519.SH, NVDA, 00700.HK"
            className="w-full rounded-lg border border-border bg-surface px-3 py-2 font-mono text-xs text-text outline-none focus:border-accent/60"
          />
        </label>
        {err && <div className="rounded border border-bear/40 bg-bear/10 px-3 py-2 text-xs text-bear">{err}</div>}
      </div>
    </ObsidianModal>
  );
}

/* ---------------- 雷达创建 / 扫描弹窗 ---------------- */

function RadarCreateModal({ onClose, initialSymbol = "BTC/USDT" }: { onClose: () => void; initialSymbol?: string }) {
  const { notify } = useToast();
  const { isDark } = useTheme();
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
          <div className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-text-2">扫描模式</div>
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
            trackColor={isDark ? "#141821" : "#f0f2f5"}
            thumbColor={isDark ? "#e5a93c" : "#c26d0b"}
            textColor={isDark ? "#949ba6" : "#475569"}
            activeTextColor={isDark ? "#08090c" : "#ffffff"}
          />
        </div>

        <div>
          <div className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-text-2">目标标的</div>
          <input
            value={symbol}
            onChange={(e) => setSymbol(e.target.value)}
            placeholder={meta.defaultSymbol}
            className="w-full rounded-lg border border-border bg-surface px-3 py-2 font-mono text-[13px] text-text outline-none focus:border-accent"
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
                    ? "border-accent/60 bg-accent-soft font-semibold text-accent-text"
                    : "border-border bg-surface text-text-2 hover:text-text"
                )}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        {mode === "realtime" ? (
          <div>
            <div className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-text-2">扫描周期</div>
            <RubberSegment
              items={TIMEFRAMES.map((tf) => ({ value: tf, label: tf }))}
              value={timeframe}
              onChange={setTimeframe}
              size="sm"
              trackColor={isDark ? "#141821" : "#f0f2f5"}
              thumbColor={isDark ? "#e5a93c" : "#c26d0b"}
              textColor={isDark ? "#949ba6" : "#475569"}
              activeTextColor={isDark ? "#08090c" : "#ffffff"}
            />
          </div>
        ) : (
          <div>
            <div className="mb-1.5 flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.08em] text-text-2">
              <span>回溯 K 线深度 (1H)</span>
              <span className="font-semibold text-accent-text">{candleLimit} Bars</span>
            </div>
            <WakeSlider
              value={candleLimit}
              min={100}
              max={1000}
              step={50}
              fillColor={isDark ? "#e5a93c" : "#c26d0b"}
              trackColor={isDark ? "#1a1f2b" : "#e2e6ed"}
              crestColor={isDark ? "#f5c96e" : "#9a4a06"}
              onChange={setCandleLimit}
            />
          </div>
        )}

        {errorMsg && (
          <div className="space-y-2 rounded-lg border border-warn/30 bg-warn/10 p-3 text-xs text-text">
            <div className="flex items-center gap-2 font-semibold text-warn">
              <AlertTriangle className="size-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
            {providerMissing && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-text-2">
                <span>实时扫描需要已配置的行情数据源；也可切换至「历史 K 线建案」生成追踪案例。</span>
                <Link to="/settings?tab=connections" className="inline-flex items-center gap-1 font-semibold text-accent-text hover:underline">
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
            <div className="rounded-xl border border-border bg-surface p-3">
              <div className="font-mono text-[10px] text-text-2">判定置信度</div>
              <div className="tnum mt-1 font-display text-[22px] font-bold text-accent-text">
                {normalizePct(detail.confidence).toFixed(0)}%
              </div>
            </div>
            <div className="rounded-xl border border-border bg-surface p-3">
              <div className="font-mono text-[10px] text-text-2">A–E 五层完整度</div>
              <div className="tnum mt-1 font-display text-[22px] font-bold text-bull">
                {completenessPct}%
              </div>
            </div>
            <div className="rounded-xl border border-border bg-surface p-3">
              <div className="font-mono text-[10px] text-text-2">受保护策略</div>
              <div className="tnum mt-1 font-display text-[22px] font-bold text-text">
                {impact?.total_protected ?? 0} / {impact?.total_affected ?? 0}
              </div>
            </div>
          </div>

          {/* 双向策略信号直推信号中枢 */}
          <div className="space-y-3 rounded-xl border border-border bg-surface p-4">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
                Route 1 双向交易信号裁决
              </span>
              <Link to="/research?tab=signals" className="font-mono text-[11px] text-accent-text hover:underline">
                前往信号中枢 →
              </Link>
            </div>
            <div className="grid grid-cols-1 gap-2.5">
              {detail.trading_signal?.aggressive && (
                <div className="rounded-lg border border-border bg-card p-3">
                  <div className="flex items-center justify-between font-mono text-[11px]">
                    <span className="text-text-2">激进模式 (顺风搭车 / 埋伏 / 反空)</span>
                    <span className="font-semibold text-accent-text">
                      {detail.trading_signal.aggressive.action} ({detail.trading_signal.aggressive.direction})
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-text-2">{detail.trading_signal.aggressive.rationale}</p>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[10px] text-text-3">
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
                <div className="rounded-lg border border-border bg-card p-3">
                  <div className="flex items-center justify-between font-mono text-[11px]">
                    <span className="text-text-2">保守模式 (防割避险 / 清仓警戒)</span>
                    <span className="font-semibold text-warn">{detail.trading_signal.conservative.action}</span>
                  </div>
                  <p className="mt-1 text-xs text-text-2">{detail.trading_signal.conservative.rationale}</p>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[10px] text-text-3">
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
            <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-accent/25 bg-accent-soft/60 px-4 py-3 font-mono text-[11px]">
              <Cpu className="size-3.5 text-accent-text" />
              <span className="text-text-2">
                阶段推理 ({detail.ml_prediction.is_trained ? detail.ml_prediction.model_type : "规则兜底"}):
              </span>
              <span className="font-semibold text-text">
                类型 {detail.ml_prediction.manipulation_type} ({(detail.ml_prediction.confidence * 100).toFixed(0)}%)
              </span>
              {detail.ml_prediction.stage_prediction && (
                <span className="text-accent-text">
                  下一阶段倾向 → {detail.ml_prediction.stage_prediction} ({(detail.ml_prediction.stage_confidence * 100).toFixed(0)}%)
                </span>
              )}
            </div>
          )}

          {/* 五层证据链 */}
          <div className="rounded-xl border border-border bg-surface p-4">
            <div className="mb-3 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
              五层证据链贡献 (A–E)
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {Object.entries(LAYER_LABELS).map(([k, label]) => {
                const layer = layers[k];
                const avail = Boolean(layer?.available);
                const val = layer?.score != null ? normalizePct(layer.score).toFixed(0) : "—";
                return (
                  <div key={k} className="rounded-lg border border-border bg-card px-3 py-2 text-xs">
                    <div className="flex items-center justify-between font-mono text-[10px]">
                      <span className="text-text-2">{label}</span>
                      <span className={avail ? "text-bull" : "text-text-3"}>{avail ? "在线" : "缺口"}</span>
                    </div>
                    <div className="tnum mt-1 font-mono text-[15px] font-bold text-text">{val}</div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 策略联动影响 */}
          <div className="rounded-xl border border-border bg-surface p-4">
            <div className="mb-2 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
              策略受影响评估 ({impact?.affected_strategies.length ?? 0})
            </div>
            {(impact?.affected_strategies ?? []).length === 0 ? (
              <div className="text-xs text-text-3">当前运行策略未直接暴露在该风险敞口下。</div>
            ) : (
              <div className="space-y-1.5">
                {impact!.affected_strategies.map((st, idx) => (
                  <div key={idx} className="flex items-center justify-between rounded-lg border border-border bg-card px-3 py-2 text-xs">
                    <span className="font-medium text-text">{st.name ?? st.strategy_id ?? `Strategy #${idx + 1}`}</span>
                    <span className="font-mono text-accent-text">{st.action ?? st.impact ?? "GUARDED"}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 相似历史剧本 */}
          <div className="rounded-xl border border-border bg-surface p-4">
            <div className="mb-2 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
              相似历史操盘剧本 Top-5 (Cosine Similarity · {similarResp?.total ?? 0})
            </div>
            {(similarResp?.similar ?? []).length === 0 ? (
              <div className="text-xs text-text-3">暂无可对照的历史已完结案例，可通过「新建雷达扫描 → 历史建案」积累前科剧本。</div>
            ) : (
              <div className="space-y-1.5">
                {similarResp!.similar.map((sim) => {
                  const peak = sim.outcome?.peak_price_change_pct;
                  const drop = sim.outcome?.collapse_depth_pct;
                  return (
                    <div key={sim.id} className="rounded-lg border border-border bg-card px-3 py-2 font-mono text-xs text-text-2">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-text">{sim.symbol} · {sim.manipulation_type}</span>
                        <span className="text-accent-text">{(sim.similarity * 100).toFixed(1)}%</span>
                      </div>
                      <div className="mt-1 text-[10px] text-text-3">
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
  const { market, meta, sectors } = useMarketScope();
  const { demoMode, excludedSymbols, setExcludedSymbols } = useThesisStore();
  const [radarSector, setRadarSector] = useState<string>("all");
  const radarSectorMeta = getSectorMeta(radarSector);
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
  const { data: marketHitsResp } = useScannerHits(undefined, 20, market, radarSector);
  const snapshotQ = useQuery({
    queryKey: ["radar", "universe-snapshot", market, radarSector, demoMode],
    queryFn: () => {
      const qs = new URLSearchParams({
        market_id: market,
        sector_id: radarSector,
        allow_offline_benchmark: String(demoMode),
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
    staleTime: 5_000,
    refetchInterval: 12_000,
  });
  const runMarketSweep = useRunMarketScan();
  const promoteHitMut = usePromoteScannerHit();
  const trainMut = useTrainManipulationModel();

  const [searchParams, setSearchParams] = useSearchParams();
  const [showCreate, setShowCreate] = useState(() => searchParams.get("create") === "1");
  const [showWatchlist, setShowWatchlist] = useState(false);
  const [createSymbol, setCreateSymbol] = useState(() => searchParams.get("symbol") || meta.defaultSymbol);
  const [selectedSymbolIdx, setSelectedSymbolIdx] = useState(0);
  const [lockedMarketSymbol, setLockedMarketSymbol] = useState<string | null>(null);
  const [selectedLayerKey, setSelectedLayerKey] = useState<string>("B_orderbook");
  const [stageFilter, setStageFilter] = useState<string>("all");
  const [activeCaseId, setActiveCaseId] = useState<string | null>(null);
  const pushSignalMut = usePushManipulationSignal();

  useEffect(() => {
    setRadarSector("all");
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
      const secOk = radarSector === "all" || !h.sector_id || h.sector_id === radarSector;
      if (mktOk && secOk && !seen.has(h.symbol)) {
        seen.add(h.symbol);
        out.push(h);
      }
    }
    return out;
  }, [marketHitsResp, snapshotQ.data, market, radarSector]);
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
        sector_id: radarSector,
        quote_asset: meta.quoteAsset,
        min_24h_volume: 10_000_000,
        top_k: 12,
        cooldown_minutes: 0,
        allow_offline_benchmark: demoMode,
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
          eyebrow={`ANTI-MANIPULATION SURVEILLANCE (${meta.shortLabel.toUpperCase()})`}
          title="全景反操纵雷达控制室"
          subtitle={`全天候自动扫描「${meta.label}」全域异动：识别吸筹、拉升、诱多派发与砸盘生命周期，为风控红线与跟庄策略提供真实防骗炮情报。`}
          trailing={
            <div className="relative flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1 font-mono text-[10.5px] text-text-3">
                <span className={`size-1.5 rounded-full ${snapshotQ.isFetching ? "animate-ping bg-bull" : "bg-bull"}`} />
                {snapshotQ.dataUpdatedAt > 0
                  ? `实时同步 ${new Date(snapshotQ.dataUpdatedAt).toLocaleTimeString([], { hour12: false })}`
                  : "实时巡检"}
              </span>
              <SpecularButton
                size="sm"
                tint="#e5a93c"
                tintOpacity={0.32}
                disabled={runMarketSweep.isPending}
                onClick={handleFullMarketRadarSweep}
              >
                <RadarIcon className="size-3.5" />
                {runMarketSweep.isPending ? "扫盘中…" : "主动全市场扫盘"}
              </SpecularButton>
              <VoltButton size="sm" variant="secondary" icon={<Plus />} onClick={() => setShowCreate(true)}>
                建案精查
              </VoltButton>
              <VoltButton size="sm" variant="secondary" icon={<SlidersHorizontal />} onClick={() => setShowWatchlist(true)}>
                后台关注池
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
                    className="flex w-full items-center justify-between rounded-lg border border-border bg-surface px-2.5 py-1.5 text-left font-mono text-[11px] text-text-2 transition hover:border-accent/40 hover:text-text"
                  >
                    <span className="flex items-center gap-1.5">
                      <Cpu className="size-3.5 text-accent-text" /> 训练阶段预测模型
                    </span>
                    <span className="text-text-3">
                      {trainingStats?.total_samples ?? 0}/{trainingStats?.ml_model_status?.min_samples ?? 20}
                    </span>
                  </button>
                  <Link
                    to="/research?tab=signals"
                    onClick={() => setShowProTools(false)}
                    className="flex w-full items-center justify-between rounded-lg border border-border bg-surface px-2.5 py-1.5 font-mono text-[11px] text-accent-text transition hover:border-accent/40"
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
              ...(radarSectorMeta?.tickers ?? []),
              ...sectors.flatMap((s) => s.tickers),
              ...meta.watchSymbols,
            ])
          )}
          activeSymbol={activeTargetSymbol}
          marketLabel={radarSectorMeta ? `${meta.shortLabel}·${radarSectorMeta.shortName}` : meta.shortLabel}
          wsLive={wsLive}
          scanning={runMarketSweep.isPending}
          onSelectSymbol={(sym) => {
            setLockedMarketSymbol(sym);
            const idx = scoreList.findIndex((s) => s.symbol === sym);
            if (idx >= 0) setSelectedSymbolIdx(idx);
          }}
        />

        {/* 全市场 & 行业异动密集度观察区（纯雷达本地过滤 + 避险规则出口） */}
        {!zenMode && (
          <div className="rounded-xl border border-border bg-card p-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <Layers className="size-4 text-accent-text" />
                <span className="font-display text-[13px] font-bold text-text">
                  全市场行业异动密集度 ({meta.shortLabel})
                </span>
                {radarSector !== "all" && (
                  <button
                    type="button"
                    onClick={() => setRadarSector("all")}
                    className="rounded border border-accent/40 bg-accent-soft px-2 py-0.5 font-mono text-[10px] font-semibold text-accent-text"
                  >
                    已筛：{radarSectorMeta?.name} ×
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[10.5px] text-text-2">
                  高危预警：{highRiskBlacklist.length > 0 ? highRiskBlacklist.join(", ") : "当前市场域平稳"}
                </span>
                <VoltButton
                  size="sm"
                  variant="secondary"
                  disabled={highRiskBlacklist.length === 0}
                  onClick={() => {
                    const mergedExclusions = Array.from(new Set([...excludedSymbols, ...highRiskBlacklist]));
                    setExcludedSymbols(mergedExclusions);
                    navigate(
                      `/factory?tab=compose&market=${encodeURIComponent(market)}&sector=${encodeURIComponent(radarSector)}&exclude_symbols=${encodeURIComponent(mergedExclusions.join(","))}`
                    );
                    notify(
                      "已携高危名单前往策略避险规则",
                      `已隔离 ${mergedExclusions.length} 只高危异动标的并自动注入策略黑名单过滤`,
                      "amber",
                    );
                  }}
                >
                  <Ban className="size-3.5" /> 导出防骗炮避险规则 ({highRiskBlacklist.length})
                </VoltButton>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-6">
              {radarSectorHeatmap.slice(0, 6).map((sec) => {
                const activeSec = radarSector === sec.sector_id;
                const highBeta = sec.avg_volume_ratio >= 2.5 || Math.abs(sec.avg_change_pct) >= 5.0;
                return (
                  <button
                    key={sec.sector_id}
                    type="button"
                    onClick={() => setRadarSector(activeSec ? "all" : sec.sector_id)}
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

      {/* 5-Stage Manipulation Lifecycle Connected Pipeline FSM */}
      {!zenMode && (
        <FadeIn index={1}>
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-border bg-card p-2 font-mono text-[11px] shadow-card">
            <button
              type="button"
              onClick={() => setStageFilter("all")}
              className={cn(
                "shrink-0 rounded-lg border px-3 py-1.5 font-semibold transition",
                stageFilter === "all"
                  ? "border-accent bg-accent text-on-accent shadow-card"
                  : "border-border bg-surface text-text-2 hover:text-text"
              )}
            >
              全阶段 · {scopedCases.length}
            </button>
            <div className="hidden h-4 w-px bg-border md:block" />
            <div className="grid min-w-0 flex-1 grid-cols-2 gap-1.5 md:grid-cols-5">
              {FSM_STAGES.map((st, idx) => {
                const count = Number(byStage[st.key] ?? 0);
                const active = stageFilter === st.key;
                const stageNum = idx + 1;
                const shortTitle = st.label.replace(/^\d+\.\s*/, "");
                return (
                  <div key={st.key} className="relative flex items-center gap-1">
                    {idx > 0 && (
                      <span className="hidden h-px w-2 shrink-0 bg-border md:block" aria-hidden="true" />
                    )}
                    <button
                      type="button"
                      onClick={() => setStageFilter(active ? "all" : st.key)}
                      className={cn(
                        "flex min-w-0 flex-1 items-center justify-between gap-1.5 rounded-lg border px-2.5 py-1.5 text-left transition",
                        active
                          ? "border-accent bg-accent-soft font-bold text-accent-text"
                          : count > 0
                          ? "border-bull/35 bg-bull-soft/75 text-bull"
                          : "border-border bg-surface text-text-3 hover:border-border-hover hover:text-text"
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span
                          className={cn(
                            "grid size-4 shrink-0 place-items-center rounded-full text-[9.5px] font-bold",
                            active
                              ? "bg-accent text-on-accent"
                              : count > 0
                              ? "bg-bull text-on-bull"
                              : "bg-surface-2 text-text-3"
                          )}
                        >
                          {stageNum}
                        </span>
                        <span className="truncate">{shortTitle}</span>
                      </span>
                      <span className="tnum shrink-0 font-bold">{count}</span>
                    </button>
                  </div>
                );
              })}
            </div>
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
                  <Crosshair className="size-4 text-accent-text" />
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
                  trackColor={isDark ? "#141821" : "#f0f2f5"}
                  thumbColor={isDark ? "#e5a93c" : "#c26d0b"}
                  textColor={isDark ? "#949ba6" : "#475569"}
                  activeTextColor={isDark ? "#08090c" : "#ffffff"}
                />
              </div>

              <div className="max-h-[280px] divide-y divide-border/50 overflow-y-auto">
                {marketHits.slice(0, 8).map((h) => {
                  const dir = (h.direction ?? (Number(h.change_24h_pct ?? 0) >= 0 ? "long" : "short")).toLowerCase();
                  const hitScore = Number(
                    h.score ?? Math.min(96, Math.max(40, 52 + ((h.volume_ratio ?? 1) - 1) * 14))
                  );
                  return (
                  <button
                    key={h.id ?? h.symbol}
                    type="button"
                    onClick={() => {
                      setLockedMarketSymbol(h.symbol);
                      const idx = scoreList.findIndex((s) => s.symbol === h.symbol);
                      if (idx >= 0) setSelectedSymbolIdx(idx);
                    }}
                    className={cn(
                      "flex w-full items-center gap-2 px-4 py-2.5 text-left transition hover:bg-surface-hover",
                      activeTargetSymbol === h.symbol && "bg-accent-soft/50"
                    )}
                  >
                    <span className="font-mono text-xs font-semibold text-text">{h.symbol}</span>
                    <span
                      className={cn(
                        "rounded px-1.5 py-0.5 font-mono text-[10px]",
                        dir === "short" ? "bg-bear/15 text-bear" : "bg-bull/15 text-bull"
                      )}
                    >
                      {dir.toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1 truncate font-mono text-[10px] text-text-3">
                      {h.sector_name || (h.tags ?? []).slice(0, 1).join(" · ")}
                    </span>
                    <span className="tnum font-mono text-xs font-bold text-accent-text">{hitScore.toFixed(0)}分</span>
                  </button>
                  );
                })}

                {filteredCases.map((c) => {
                  const focused = c.symbol === activeTargetSymbol;
                  const drawerOpen = c.id === activeCaseId;
                  return (
                    <div
                      key={c.id}
                      className={cn(
                        "flex items-center gap-2 px-4 py-2.5 transition hover:bg-surface-hover",
                        (focused || drawerOpen) && "bg-accent-soft/60"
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
                        className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2 py-1 font-mono text-[10px] text-text-2 transition hover:border-accent/45 hover:text-accent-text"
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

          {/* 2. 5 层操纵指纹矩阵 (A-E) + 5 轴蛛网雷达 */}
          <FadeIn index={4}>
            <VoltCard spotlight className="p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[11px] font-semibold text-text">
                  五维操纵指纹矩阵（A–E）· {activeTargetSymbol}
                </span>
                <span className="rounded bg-accent-soft px-2 py-0.5 font-mono text-[10.5px] font-semibold text-accent-text">
                  {lead ? `${(lead.risk_level ?? "medium").toUpperCase()} · ${leadScorePct}/100` : "待扫盘评分"}
                </span>
              </div>

              {(() => {
                const entries = Object.entries(LAYER_LABELS);
                const layerValues = entries.map(([key, label]) => {
                  const layer = stageCaseDetail?.evidence_layers?.[key];
                  const rawScore = layer?.score ?? layerFallbackScores[key];
                  const scorePct = rawScore !== null && rawScore !== undefined ? Math.round(normalizePct(rawScore)) : null;
                  return { key, label, scorePct };
                });
                const cx = 64;
                const cy = 64;
                const maxR = 44;
                const pointAt = (idx: number, pct: number) => {
                  const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / 5;
                  const r = (Math.max(12, pct) / 100) * maxR;
                  return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)] as const;
                };
                const polygonPts = layerValues
                  .map((v, i) => pointAt(i, v.scorePct ?? 18).map((n) => n.toFixed(1)).join(","))
                  .join(" ");
                const rings = [33, 66, 100];
                const hasDanger = layerValues.some((v) => (v.scorePct ?? 0) >= 70);
                return (
                  <div className="grid grid-cols-1 items-center gap-3 sm:grid-cols-[128px_minmax(0,1fr)]">
                    <svg
                      viewBox="0 0 128 128"
                      className="mx-auto size-[126px] shrink-0 overflow-visible"
                      role="img"
                      aria-label={`${activeTargetSymbol} 五维操纵特征雷达图`}
                    >
                      {rings.map((ring) => {
                        const rPts = entries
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
                      {entries.map((_, i) => {
                        const [px, py] = pointAt(i, 100);
                        const [lx, ly] = pointAt(i, 118);
                        return (
                          <g key={i}>
                            <line x1={cx} y1={cy} x2={px} y2={py} stroke="var(--border)" />
                            <text
                              x={lx}
                              y={ly + 3}
                              textAnchor="middle"
                              className="fill-text-3 font-mono text-[9px] font-bold"
                            >
                              {["A", "B", "C", "D", "E"][i]}
                            </text>
                          </g>
                        );
                      })}
                      <polygon
                        points={polygonPts}
                        fill={hasDanger ? "rgba(239, 69, 90, 0.22)" : "rgba(229, 169, 60, 0.22)"}
                        stroke={hasDanger ? "var(--bear)" : "var(--accent)"}
                        strokeWidth="1.75"
                      />
                      {layerValues.map((v, i) => {
                        const [vx, vy] = pointAt(i, v.scorePct ?? 18);
                        return (
                          <circle
                            key={v.key}
                            cx={vx}
                            cy={vy}
                            r={selectedLayerKey === v.key ? 3.5 : 2.3}
                            fill={
                              (v.scorePct ?? 0) >= 70
                                ? "var(--bear)"
                                : selectedLayerKey === v.key
                                ? "var(--accent)"
                                : "var(--text-2)"
                            }
                          />
                        );
                      })}
                    </svg>

                    <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-1">
                      {layerValues.map(({ key, label, scorePct }) => {
                        const active = selectedLayerKey === key;
                        const danger = scorePct !== null && scorePct >= 70;
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setSelectedLayerKey(key)}
                            className={cn(
                              "flex flex-col justify-between gap-1 rounded-lg border px-2.5 py-1.5 text-left transition sm:flex-row sm:items-center sm:gap-2",
                              active
                                ? "border-accent bg-accent-soft"
                                : "border-border bg-surface hover:border-border-hover"
                            )}
                          >
                            <span className="truncate font-mono text-[10.5px] font-semibold text-text-2">
                              {label}
                            </span>
                            <div className="flex items-center gap-2 sm:w-28">
                              <div className="hidden h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2 sm:block">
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
                  </div>
                );
              })()}

              <div className="mt-3 rounded-lg border border-border bg-surface p-3 text-xs">
                <div className="flex items-center justify-between gap-2 font-mono text-[10.5px]">
                  <span className="font-semibold text-accent-text">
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
                        className="rounded border border-border bg-card px-2 py-0.5 font-mono text-[10px] text-text-2"
                      >
                        {f.name}: <span className="text-accent-text">{Number(f.value).toFixed(2)}</span>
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
                <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-accent-text">
                  双向反制与策略联动 · {activeTargetSymbol}
                </span>
                <span className="font-mono text-[10px] text-text-3">直连策略工坊与 Paper 模拟盘</span>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 xl:grid-cols-1 2xl:grid-cols-3">
                <GlareHover
                  width="100%"
                  height="auto"
                  borderRadius="10px"
                  background={isDark ? "#0b0e14" : "#ffffff"}
                  borderColor={isDark ? "rgba(239,69,90,0.28)" : "rgba(217,45,32,0.25)"}
                  glareColor={isDark ? "#ef455a" : "#d92d20"}
                  glareOpacity={isDark ? 0.14 : 0.12}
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
                  background={isDark ? "#0b0e14" : "#ffffff"}
                  borderColor={isDark ? "rgba(20,200,120,0.28)" : "rgba(5,150,105,0.25)"}
                  glareColor={isDark ? "#14c878" : "#059669"}
                  glareOpacity={isDark ? 0.14 : 0.12}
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
                    <span className="flex items-center gap-1.5 text-[12px] font-semibold text-bull">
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
                  background={isDark ? "#0b0e14" : "#ffffff"}
                  borderColor={isDark ? "rgba(229,169,60,0.28)" : "rgba(194,109,11,0.25)"}
                  glareColor={isDark ? "#e5a93c" : "#c26d0b"}
                  glareOpacity={isDark ? 0.14 : 0.12}
                >
                  <button
                    type="button"
                    aria-label="注入全市场历史回测验证"
                    onClick={() => navigate(`/factory?tab=backtest&universe=1&market=${market}&sector=${radarSector}`)}
                    className="flex w-full flex-col items-start gap-1 p-2.5 text-left"
                  >
                    <span className="flex items-center gap-1.5 text-[12px] font-semibold text-accent-text">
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
                    leadScorePct >= 70 ? "border-bear/35 bg-bear/10" : "border-border bg-surface"
                  )}
                >
                  <div className="font-semibold text-text">保守避险策略组</div>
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
                    leadScorePct >= 70 ? "border-warn/35 bg-warn/10" : "border-border bg-surface"
                  )}
                >
                  <div className="font-semibold text-text">激进趋势策略组</div>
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
                  <Activity className="size-4 text-accent-text" />
                  实时威胁告警流
                </span>
                <div className="flex items-center gap-2">
                  {scopedAlerts.length > 0 && <AlertTriangle className="size-3.5 text-bear" />}
                  <StatusMark status={scopedAlerts.length > 0 ? "running" : "done"} size={14} color={isDark ? "#e5a93c" : "#c26d0b"} />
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
                      className="flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left text-xs transition hover:bg-surface-hover"
                    >
                      <span className="font-mono font-semibold text-text">{a.symbol}</span>
                      <span className="min-w-0 flex-1 truncate text-text-2">
                        {a.message ?? a.manipulation_type ?? "异常波动"}
                      </span>
                      <span className="font-mono text-[11px] text-accent-text">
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
      {showWatchlist && <RadarWatchlistModal onClose={() => setShowWatchlist(false)} />}
      {activeCaseId && <CaseDetailDrawer caseId={activeCaseId} onClose={() => setActiveCaseId(null)} />}
    </div>
  );
}
