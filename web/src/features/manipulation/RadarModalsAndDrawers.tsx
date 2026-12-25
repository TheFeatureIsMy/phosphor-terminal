import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ArrowRight, Cpu, Send, ShieldCheck, TrendingUp } from "lucide-react";
import { ObsidianDrawer } from "@/components/shell/ObsidianDrawer";
import { ObsidianModal } from "@/components/shell/ObsidianModal";
import { SymbolIcon } from "@/components/shell/SymbolIcon";
import { VoltButton } from "@/components/shell/VoltButton";
import {
  useHistoricalScanManipulation,
  useManipulationCaseDetail,
  useManipulationSimilarCases,
  useManipulationStrategyImpact,
  useManipulationWatchlist,
  usePushManipulationSignal,
  useScanManipulation,
  useUpdateManipulationWatchlist,
} from "@/lib/hooks";
import { inferMarketFromSymbol, useMarketScope } from "@/lib/market";
import { useToast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import {
  formatActionCn,
  formatDirectionCn,
  formatManipulationTypeCn,
  formatRiskLevelCn,
  formatStageCn,
  LAYER_LABELS,
  normalizePct,
} from "./radarHelpers";

/* ---------------- 后台 5 层关注池弹窗 ---------------- */

export function RadarWatchlistModal({ onClose }: { onClose: () => void }) {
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
          const sweptCount = Array.isArray(res.scanned) ? res.scanned.length : res.swept;
          notify(
            runNow ? "后台关注池已保存并启动巡检" : "后台关注池已更新",
            `共 ${res.symbols.length} 个标的${sweptCount != null ? ` · 已完成 ${sweptCount} 个标的 5 层扫描` : ""}`,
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
      maxWidth="max-w-[520px]"
      title="后台关注池配置"
      subtitle={`系统每隔 ${data?.interval_s ?? 120} 秒自动对关注池执行 A–E 五层雷达深扫；主动扫盘则会覆盖当前市场的活跃标的。`}
      footer={
        <>
          <VoltButton variant="secondary" onClick={onClose}>
            取消
          </VoltButton>
          <VoltButton
            variant="secondary"
            disabled={saveMut.isPending || isLoading}
            onClick={() => submit(false)}
          >
            仅保存名单
          </VoltButton>
          <VoltButton
            variant="primary"
            loading={saveMut.isPending}
            disabled={isLoading}
            onClick={() => submit(true)}
          >
            {saveMut.isPending ? "执行中…" : "保存并立即深扫"}
          </VoltButton>
        </>
      }
    >
      <div className="space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {[
            { label: "默认主流 (加密+龙头)", syms: "BTC/USDT, ETH/USDT, SOL/USDT, 600519.SH, NVDA, 00700.HK" },
            { label: "A 股人气核心", syms: "600519.SH, 300750.SZ, 002594.SZ, 601318.SH, 688981.SH" },
            { label: "美股科技 + 加密", syms: "BTC/USDT, ETH/USDT, NVDA, TSLA, AAPL, MSFT" },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => setText(preset.syms)}
              className="rounded-lg border border-border bg-surface px-2.5 py-1 text-[11px] font-medium text-text-2 transition hover:border-accent/50 hover:text-text"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <label className="block space-y-1.5">
          <span className="text-[11px] font-medium text-text-2">
            监控标的代码（逗号、空格或换行分隔，最多 30 个）
          </span>
          <textarea
            rows={4}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="BTC/USDT, ETH/USDT, 600519.SH, NVDA, 00700.HK"
            className="w-full rounded-xl border border-border bg-surface px-3 py-2 font-mono text-[12px] text-text transition focus:border-accent"
          />
        </label>

        {err && (
          <div className="rounded-xl border border-bear/35 bg-bear-soft px-3 py-2 text-[12px] text-bear">
            {err}
          </div>
        )}
      </div>
    </ObsidianModal>
  );
}

/* ---------------- 雷达创建 / 精查建案弹窗 ---------------- */

const DEPTH_PRESETS = [200, 350, 500, 750, 1000] as const;

export function RadarCreateModal({
  onClose,
  initialSymbol = "BTC/USDT",
  initialMode = "realtime",
}: {
  onClose: () => void;
  initialSymbol?: string;
  initialMode?: "realtime" | "historical";
}) {
  const { notify } = useToast();
  const { market, meta } = useMarketScope();
  const scanRealtime = useScanManipulation();
  const scanHistorical = useHistoricalScanManipulation();
  const [mode, setMode] = useState<"realtime" | "historical">(initialMode);
  const [symbol, setSymbol] = useState(initialSymbol || meta.defaultSymbol);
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
        { symbol: cleanSym, timeframe: "1h" },
        {
          onSuccess: (res) => {
            notify(
              "实时 5 层体检完成",
              `${res.symbol} 当前风险 ${normalizePct(res.manipulation_score).toFixed(0)} · ${formatRiskLevelCn(res.risk_level)}`,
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

    const clampedLimit = Math.min(1000, Math.max(100, Math.round(candleLimit / 50) * 50));
    scanHistorical.mutate(
      {
        symbol: cleanSym,
        market: market === "all" ? inferMarketFromSymbol(cleanSym) : market,
        limit: clampedLimit,
      },
      {
        onSuccess: (res) => {
          notify(
            "历史扫描建案完成",
            `${res.symbol} 扫描 ${res.scanned_candles} 根 K 线 · 检出 ${res.events_detected} 事件 · 确认 ${res.confirmed_cases} 案例`,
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
      maxWidth="max-w-[520px]"
      title="标的实时体检 / 历史回溯建案"
      subtitle="对指定标的发起 A–E 五层实时雷达扫描，或批量回溯历史 K 线生成生命周期追踪案例。"
      footer={
        <>
          <VoltButton variant="secondary" onClick={onClose}>
            取消
          </VoltButton>
          <VoltButton
            variant="primary"
            loading={busy}
            disabled={!symbol.trim()}
            onClick={submit}
          >
            {busy ? "扫描执行中…" : mode === "realtime" ? "发起实时 5 层扫描" : "执行历史 K 线建案"}
          </VoltButton>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <div className="mb-1.5 text-[11px] font-medium text-text-2">扫描模式</div>
          <div className="inline-flex items-center gap-0.5 rounded-full border border-border bg-surface p-0.5">
            {[
              { value: "realtime" as const, label: "实时 5 层评分" },
              { value: "historical" as const, label: "历史 K 线建案" },
            ].map((item) => (
              <button
                key={item.value}
                type="button"
                aria-pressed={mode === item.value}
                onClick={() => {
                  setMode(item.value);
                  setErrorMsg("");
                  setProviderMissing(false);
                }}
                className={cn(
                  "rounded-full px-3.5 py-1 text-[12px] font-medium transition",
                  mode === item.value
                    ? "bg-card font-semibold text-text shadow-card"
                    : "text-text-2 hover:text-text"
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label htmlFor="radar-create-symbol" className="mb-1.5 block text-[11px] font-medium text-text-2">
            目标标的
          </label>
          <input
            id="radar-create-symbol"
            value={symbol}
            onChange={(e) => setSymbol(e.target.value)}
            placeholder={meta.defaultSymbol}
            className="w-full rounded-xl border border-border bg-surface px-3 py-2 font-mono text-[13px] text-text transition focus:border-accent"
          />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {meta.watchSymbols.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSymbol(s)}
                className={cn(
                  "rounded-lg border px-2 py-0.5 font-mono text-[11px] transition",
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
          <div className="rounded-xl border border-border bg-surface/60 px-3.5 py-2.5 text-[12px] leading-relaxed text-text-2">
            系统将综合实时量价、盘口挂撤、筹码与资金费率，自动评估 <span className="font-mono font-semibold text-text">{symbol || meta.defaultSymbol}</span> 当前是否存在异常操纵风险（无需手动选周期）。
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] font-medium text-text-2">
              <label htmlFor="radar-candle-limit">回溯 K 线深度 (1H)</label>
              <span className="tnum font-mono font-semibold text-accent-text">{candleLimit} 根</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {DEPTH_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  aria-pressed={candleLimit === preset}
                  onClick={() => setCandleLimit(preset)}
                  className={cn(
                    "rounded-full border px-3 py-1 font-mono text-[11px] font-medium transition",
                    candleLimit === preset
                      ? "border-accent bg-accent-soft font-semibold text-accent-text"
                      : "border-border bg-surface text-text-2 hover:text-text"
                  )}
                >
                  {preset} 根
                </button>
              ))}
              <input
                id="radar-candle-limit"
                type="number"
                min={100}
                max={1000}
                step={50}
                value={candleLimit}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val)) setCandleLimit(val);
                }}
                onBlur={() => setCandleLimit((v) => Math.min(1000, Math.max(100, Math.round(v / 50) * 50)))}
                className="tnum ml-auto w-24 rounded-lg border border-border bg-surface px-2.5 py-1 text-right font-mono text-[12px] text-text focus:border-accent"
              />
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="space-y-2 rounded-xl border border-warn/35 bg-warn/10 p-3 text-[12px] text-text">
            <div className="flex items-center gap-2 font-semibold text-warn">
              <AlertTriangle className="size-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
            {providerMissing && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-text-2">
                <span>实时扫描需要已配置的行情数据源；也可切换至「历史 K 线建案」生成追踪案例。</span>
                <Link
                  to="/settings?tab=connections"
                  className="inline-flex items-center gap-1 font-semibold text-accent-text hover:underline"
                >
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

export function RadarCaseDrawer({ caseId, onClose }: { caseId: string; onClose: () => void }) {
  const { notify } = useToast();
  const { data: detail, isLoading } = useManipulationCaseDetail(caseId);
  const { data: impact } = useManipulationStrategyImpact(caseId);
  const { data: similarResp } = useManipulationSimilarCases(caseId);
  const pushMut = usePushManipulationSignal();
  const [confirmAggressive, setConfirmAggressive] = useState(false);

  const completenessPct = Math.round((detail?.completeness ?? 0) * 100);
  const layers = detail?.evidence_layers ?? {};

  const handlePushSignal = (profile: "aggressive" | "conservative") => {
    pushMut.mutate(
      { caseId, profile, timeframe: "1h" },
      {
        onSuccess: (res) => {
          setConfirmAggressive(false);
          notify(
            "已推送至信号中枢",
            `${res.profile === "aggressive" ? "激进跟庄" : "保守避险"} · ${formatActionCn(res.action)} · ${formatDirectionCn(res.direction)}`,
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
      title={detail ? `${detail.symbol} · ${formatManipulationTypeCn(detail.manipulation_type)}` : "加载案例详情…"}
      subtitle={
        detail
          ? `生命周期：${formatStageCn(detail.lifecycle_stage)} · 风险评级：${formatRiskLevelCn(detail.risk_level)}`
          : undefined
      }
    >
      {isLoading || !detail ? (
        <div role="status" className="flex flex-col items-center justify-center gap-3 py-20 text-text-2">
          <span className="size-3 animate-pulse rounded-full bg-accent" />
          <span className="text-[12px]">正在调取 A–E 五层取证卷宗…</span>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-xl border border-border bg-surface p-3">
              <div className="text-[11px] text-text-2">判定置信度</div>
              <div className="tnum mt-1 font-display text-[22px] font-bold text-accent-text">
                {normalizePct(detail.confidence).toFixed(0)}%
              </div>
            </div>
            <div className="rounded-xl border border-border bg-surface p-3">
              <div className="text-[11px] text-text-2">五层完整度</div>
              <div className="tnum mt-1 font-display text-[22px] font-bold text-bull">
                {completenessPct}%
              </div>
            </div>
            <div className="rounded-xl border border-border bg-surface p-3">
              <div className="text-[11px] text-text-2">受保护策略</div>
              <div className="tnum mt-1 font-display text-[22px] font-bold text-text">
                {impact?.total_protected ?? 0} / {impact?.total_affected ?? 0}
              </div>
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-border bg-surface p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-semibold text-text">双向交易信号裁决</span>
              <Link
                to="/research?tab=signals"
                className="text-[11px] font-medium text-accent-text hover:underline"
              >
                前往信号中枢 →
              </Link>
            </div>

            <div className="grid grid-cols-1 gap-2.5">
              {detail.trading_signal?.aggressive && (
                <div className="rounded-xl border border-border bg-card p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                    <span className="font-medium text-text">激进跟庄 (顺风搭车 / 反手)</span>
                    <span className="font-mono text-[11px] font-semibold text-accent-text">
                      {formatActionCn(detail.trading_signal.aggressive.action)} ·{" "}
                      {formatDirectionCn(detail.trading_signal.aggressive.direction)}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[12px] leading-relaxed text-text-2">
                    {detail.trading_signal.aggressive.rationale}
                  </p>
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-text-3">
                      建议仓位 {detail.trading_signal.aggressive.sizing} · 止损{" "}
                      {detail.trading_signal.aggressive.stop_loss}
                    </span>
                    {confirmAggressive ? (
                      <div className="flex items-center gap-1.5">
                        <VoltButton
                          size="sm"
                          variant="secondary"
                          onClick={() => setConfirmAggressive(false)}
                        >
                          取消
                        </VoltButton>
                        <VoltButton
                          size="sm"
                          variant="primary"
                          loading={pushMut.isPending}
                          onClick={() => handlePushSignal("aggressive")}
                        >
                          确认推送跟庄信号
                        </VoltButton>
                      </div>
                    ) : (
                      <VoltButton
                        size="sm"
                        variant="primary"
                        disabled={pushMut.isPending}
                        onClick={() => setConfirmAggressive(true)}
                      >
                        <TrendingUp className="size-3.5" /> 推送跟庄信号
                      </VoltButton>
                    )}
                  </div>
                </div>
              )}

              {detail.trading_signal?.conservative && (
                <div className="rounded-xl border border-border bg-card p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                    <span className="font-medium text-text">保守避险 (防骗炮 / 清仓警戒)</span>
                    <span className="font-mono text-[11px] font-semibold text-warn">
                      {formatActionCn(detail.trading_signal.conservative.action)}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[12px] leading-relaxed text-text-2">
                    {detail.trading_signal.conservative.rationale}
                  </p>
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-text-3">
                      风险评级：{formatRiskLevelCn(detail.trading_signal.conservative.risk_level)}
                    </span>
                    <VoltButton
                      size="sm"
                      variant="secondary"
                      loading={pushMut.isPending}
                      onClick={() => handlePushSignal("conservative")}
                    >
                      <Send className="size-3.5" /> 推送避险警戒
                    </VoltButton>
                  </div>
                </div>
              )}
            </div>
          </div>

          {detail.ml_prediction && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-accent/25 bg-accent-soft/60 px-4 py-3 text-[12px]">
              <Cpu className="size-4 shrink-0 text-accent-text" />
              <span className="text-text-2">
                阶段推理（{detail.ml_prediction.is_trained ? detail.ml_prediction.model_type : "规则兜底"}）：
              </span>
              <span className="font-semibold text-text">
                {detail.ml_prediction.manipulation_type}（{(detail.ml_prediction.confidence * 100).toFixed(0)}%）
              </span>
              {detail.ml_prediction.stage_prediction && (
                <span className="font-medium text-accent-text">
                  下一阶段倾向 → {formatStageCn(detail.ml_prediction.stage_prediction)}（
                  {(detail.ml_prediction.stage_confidence * 100).toFixed(0)}%）
                </span>
              )}
            </div>
          )}

          <div className="rounded-xl border border-border bg-surface p-4">
            <div className="mb-3 text-[12px] font-semibold text-text">五层证据链贡献 (A–E)</div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {Object.entries(LAYER_LABELS).map(([k, label]) => {
                const layer = layers[k];
                const avail = Boolean(layer?.available);
                const val = layer?.score != null ? normalizePct(layer.score).toFixed(0) : "—";
                return (
                  <div key={k} className="rounded-lg border border-border bg-card px-3 py-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-text-2">{label}</span>
                      <span className={avail ? "font-medium text-bull" : "text-text-3"}>
                        {avail ? "在线" : "缺口"}
                      </span>
                    </div>
                    <div className="tnum mt-1 font-mono text-[15px] font-bold text-text">{val}</div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-border bg-surface p-4">
            <div className="mb-2.5 text-[12px] font-semibold text-text">
              策略受影响评估 ({impact?.affected_strategies.length ?? 0})
            </div>
            {(impact?.affected_strategies ?? []).length === 0 ? (
              <div className="text-[12px] text-text-3">当前运行策略未直接暴露在该风险敞口下。</div>
            ) : (
              <div className="space-y-1.5">
                {impact!.affected_strategies.map((st, idx) => {
                  const mf = st.manipulation_filter;
                  const statusLabel = mf?.would_block
                    ? "已自动拦截"
                    : mf?.enabled
                    ? "防操纵护盾在线"
                    : st.action ?? st.impact ?? "未开启过滤（存在敞口）";
                  const isSafe = Boolean(mf?.would_block || mf?.enabled);
                  return (
                    <div
                      key={idx}
                      className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2 text-[12px]"
                    >
                      <span className="flex items-center gap-1.5 font-medium text-text">
                        {isSafe && <ShieldCheck className="size-3.5 text-bull" />}
                        {st.name ?? st.strategy_id ?? `策略 #${idx + 1}`}
                      </span>
                      <span className={cn("font-mono text-[11px] font-semibold", isSafe ? "text-bull" : "text-warn")}>
                        {statusLabel}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-border bg-surface p-4">
            <div className="mb-2.5 text-[12px] font-semibold text-text">
              相似历史操盘剧本 Top-5（余弦相似度 · {similarResp?.total ?? 0}）
            </div>
            {(similarResp?.similar ?? []).length === 0 ? (
              <div className="text-[12px] text-text-3">
                暂无可对照的历史已完结案例，可通过「建案精查 → 历史 K 线建案」积累前科剧本。
              </div>
            ) : (
              <div className="space-y-1.5">
                {similarResp!.similar.map((sim) => {
                  const peak = sim.outcome?.peak_price_change_pct;
                  const drop = sim.outcome?.collapse_depth_pct;
                  return (
                    <div
                      key={sim.id}
                      className="rounded-lg border border-border bg-card px-3 py-2 font-mono text-[12px] text-text-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex min-w-0 items-center gap-2 font-semibold text-text">
                          <SymbolIcon symbol={sim.symbol} size={18} />
                          <span className="truncate">
                            {sim.symbol} · {formatManipulationTypeCn(sim.manipulation_type)}
                          </span>
                        </span>
                        <span className="tnum shrink-0 text-accent-text">{(sim.similarity * 100).toFixed(1)}%</span>
                      </div>
                      <div className="mt-1 text-[11px] text-text-3">
                        历史峰值：{peak != null ? `+${String(peak)}%` : "—"} / 后续回撤：
                        {drop != null ? `${String(drop)}%` : "—"}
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
