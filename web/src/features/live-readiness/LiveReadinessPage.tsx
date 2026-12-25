import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle2, RefreshCcw, ShieldAlert, X } from "lucide-react";
import { ObsidianModal } from "@/components/shell/ObsidianModal";
import { VoltSelect } from "@/components/shell/VoltSelect";
import { VoltButton } from "@/components/shell/VoltButton";
import { PageHeader } from "@/components/shell/PageHeader";
import { VoltCard } from "@/components/shell/VoltCard";
import { FadeIn } from "@/components/effects/FadeIn";
import {
  useDisableAuto,
  useLiveReadiness,
  useRunLiveReadinessCheck,
  useStartLiveSmall,
  useStartPaper,
} from "@/lib/hooks";
import { formatStatusCn } from "@/lib/format";
import { defaultExchangeForMarket, useMarketScope } from "@/lib/market";
import { countPassedReadinessChecks, isReadinessCheckPassed } from "@/lib/readinessStatus";
import type { ReadinessCheck } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Exact backend confirmation phrase checked by POST /api/trading/start-live-small (binance.py:CONFIRM_PHRASE) */
const LIVE_CONFIRM_PHRASE = "I confirm live trading";

const GROUP_LABELS: Record<string, string> = {
  mode: "模式",
  strategy: "策略",
  capital: "资金",
  risk: "风控",
  system: "系统",
  execution: "执行",
};

/** 阻断项 code → 人性化指引(问题 + 怎么解决 + 去哪解决) */
const BLOCKING_GUIDE: Record<string, { title: string; guide: string; to?: string; actionLabel?: string }> = {
  strategy_unset: {
    title: "未选择实盘策略",
    guide: "在上方「运行选择 · 策略」中选择要运行的策略",
  },
  capital_unconfigured: {
    title: "未配置资金池",
    guide: "在上方「运行选择 · 资金池」中选择用于实盘的资金池",
  },
  validation_failed: {
    title: "策略规则验证未通过",
    guide: "策略规则存在错误,需要前往策略工坊检查并修复",
    to: "/factory",
    actionLabel: "去策略工坊",
  },
  no_backtest: {
    title: "缺少回测记录",
    guide: "先完成一次回测,验证策略在历史行情中的表现",
    to: "/factory",
    actionLabel: "去回测",
  },
  dryrun_insufficient: {
    title: "模拟运行时长不足",
    guide: "策略需连续模拟运行满 72 小时,确认稳定后才能申请实盘",
    to: "/factory?view=runs",
    actionLabel: "查看模拟进程",
  },
  freqtrade_unavailable: {
    title: "交易引擎未连接",
    guide: "Freqtrade 服务未运行或不可达,请检查服务状态",
    to: "/settings?tab=services",
    actionLabel: "服务管理",
  },
  data_source_unavailable: {
    title: "数据源不可用",
    guide: "行情数据源连接失败,请检查数据源配置与后端状态",
    to: "/settings?tab=connections&group=market",
    actionLabel: "配置连接",
  },
};

function parseBlocking(raw: Record<string, unknown>): { title: string; guide: string; to?: string; actionLabel?: string } {
  const code = String(raw.code ?? raw.key ?? "");
  const known = BLOCKING_GUIDE[code];
  if (known) return known;
  // 未知 code:至少用 message 作为标题,不再展示原始 JSON
  const msg = typeof raw.message === "string" ? raw.message : "";
  return { title: msg || code || "未知阻断项", guide: "" };
}

function checkTone(status: string): { dot: string; text: string } {
  const k = (status || "").toLowerCase();
  if (k === "healthy" || k === "pass" || k === "passed" || k === "ok" || k === "ready") {
    return { dot: "bg-bull", text: "text-bull" };
  }
  if (k === "warning" || k === "warn") return { dot: "bg-warn", text: "text-warn" };
  return { dot: "bg-bear", text: "text-bear" };
}

function CheckRow({ check }: { check: ReadinessCheck }) {
  const tone = checkTone(check.status);
  const label = check.label || (check as unknown as { name?: string }).name || check.key;
  const val = check.value || (check as unknown as { detail?: string }).detail || formatStatusCn(check.status);
  return (
    <div className="flex items-center gap-2.5 py-2">
      <span className={cn("size-1.5 shrink-0 rounded-full", tone.dot)} />
      <span className="w-40 shrink-0 truncate text-[12.5px] text-text-2" title={label}>
        {label}
      </span>
      <span className={cn("flex-1 truncate font-mono text-[12px] font-medium", tone.text)}>
        {val}
      </span>
    </div>
  );
}

export default function LiveReadinessPage() {
  const [mode, setMode] = useState("");
  const [strategy, setStrategy] = useState("");
  const [pool, setPool] = useState("");
  const [exchange, setExchange] = useState("");
  const { market, meta } = useMarketScope();
  const [confirmAction, setConfirmAction] = useState<string | null>(null);
  const [confirmPhrase, setConfirmPhrase] = useState("");
  const [resultMsg, setResultMsg] = useState("");

  const { data, refetch, isFetching, isLoading } = useLiveReadiness({
    mode: mode || undefined,
    strategy_id: strategy || undefined,
    capital_pool_id: pool || undefined,
    exchange: exchange || undefined,
  });
  const startPaper = useStartPaper();
  const startLiveSmall = useStartLiveSmall();
  const disableAuto = useDisableAuto();
  const runCheck = useRunLiveReadinessCheck();
  const checks = data?.checks ?? [];
  const groups = [...new Set(checks.map((c) => c.group || "general"))];
  const { passed: passedCount, total: totalCount } = countPassedReadinessChecks(checks);
  const ready = data?.state === "READY" || (checks.length > 0 && checks.every((c) => isReadinessCheckPassed(c.status)));

  const selectedStrategyObj = (data?.available_strategies ?? []).find(
    (s) => s.id === (strategy || data?.selected_strategy_id || ""),
  ) as { id: string; latest_version_id?: string | null } | undefined;
  const selectedStrategyVersionId = selectedStrategyObj?.latest_version_id || strategy || data?.selected_strategy_id || "";
  const selectedPoolId = pool || data?.selected_capital_pool_id || "";
  const selectedExchange = exchange || data?.selected_exchange || defaultExchangeForMarket(market);

  const handleStartPaper = () => {
    if (!selectedStrategyVersionId) return;
    setResultMsg("");
    const symbols = meta.watchSymbols.length > 0 ? meta.watchSymbols.slice(0, 5) : [meta.defaultSymbol];
    const isEquity = market === "a_share" || market === "us_stock" || market === "hk_stock";
    const wallet = isEquity ? 100000 : 10000;
    const slots = Math.min(5, Math.max(2, symbols.length));
    startPaper.mutate(
      {
        strategy_version_id: selectedStrategyVersionId,
        symbols,
        stake_amount: Math.round((wallet * 0.99) / slots),
        initial_wallet: wallet,
        max_open_trades: slots,
        exchange: selectedExchange,
      },
      {
        onSuccess: (res) => setResultMsg(res.message || `模拟交易已启动 (${symbols.slice(0, 3).join(", ")})`),
        onError: (e) => setResultMsg(e instanceof Error ? e.message : "启动失败"),
      }
    );
  };

  const handleStartLiveSmall = () => {
    if (!selectedStrategyVersionId || !selectedPoolId) return;
    setResultMsg("");
    startLiveSmall.mutate(
      {
        strategy_version_id: selectedStrategyVersionId,
        capital_pool_id: selectedPoolId,
        exchange_name: selectedExchange,
        human_confirmed: true,
        confirmed_by: confirmPhrase.trim(),
      },
      {
        onSuccess: (res) => {
          if (res.state === "approved_enqueued") setResultMsg("小仓实盘已批准,正在启动");
          else if (res.state === "waiting_confirmation") setResultMsg("等待人工确认");
          else if (res.state === "not_enabled") setResultMsg("小仓实盘执行未启用(LIVE_SMALL_ENABLED=false)");
          else setResultMsg(`被阻止: ${res.reason_codes.join(", ")}`);
        },
        onError: (e) => setResultMsg(e instanceof Error ? e.message : "启动失败"),
      }
    );
  };

  const handleDisableAuto = () => {
    setResultMsg("");
    disableAuto.mutate(
      { reason: "manual_disable" },
      {
        onSuccess: (res) => setResultMsg(`已停用自动交易,停止 ${res.stopped_dryruns} 个运行`),
        onError: (e) => setResultMsg(e instanceof Error ? e.message : "停用失败"),
      }
    );
  };

  return (
    <div className="w-full space-y-4 px-5 py-4 xl:px-7 2xl:px-8">
      <FadeIn index={0}>
        <PageHeader
          eyebrow="LIVE READINESS"
          title="实盘准入"
          subtitle="一屏可判断 · 11 项门禁实时核验与小仓实盘点火授权"
          trailing={
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  "rounded-full px-3 py-1 text-[12px] font-semibold",
                  ready ? "bg-bull-soft text-bull" : "bg-bear-soft text-bear"
                )}
              >
                {ready ? "可实盘" : `待达标 (${passedCount}/${totalCount})`}
              </span>
              <VoltButton
                size="sm"
                variant="secondary"
                disabled={isFetching || runCheck.isPending}
                onClick={() => {
                  runCheck.mutate(undefined, { onSettled: () => void refetch() });
                }}
              >
                <RefreshCcw className={cn("size-3.5", (isFetching || runCheck.isPending) && "animate-spin")} />
                重新检查
              </VoltButton>
            </div>
          }
        />
      </FadeIn>

      {/* 运行选择 */}
      <FadeIn index={1}>
        <VoltCard className="p-5">
          <div className="text-[12px] font-semibold text-text-2">运行选择</div>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <VoltSelect
              label="运行模式"
              value={mode || data?.selected_mode || ""}
              onChange={setMode}
              options={[
                { value: "paper", label: "模拟" },
                { value: "live_small", label: "小仓实盘" },
                { value: "live_full", label: "全仓实盘" },
              ]}
            />
            <VoltSelect
              label="策略"
              value={strategy || data?.selected_strategy_id || ""}
              onChange={setStrategy}
              options={(data?.available_strategies ?? []).map((s, i) => ({
                value: String((s as Record<string, unknown>).id ?? i),
                label: String((s as Record<string, unknown>).name ?? `策略 ${i + 1}`),
              }))}
            />
            <VoltSelect
              label="资金池"
              value={pool || data?.selected_capital_pool_id || ""}
              onChange={setPool}
              options={(data?.available_capital_pools ?? []).map((s, i) => ({
                value: String((s as Record<string, unknown>).id ?? i),
                label: String((s as Record<string, unknown>).name ?? `资金池 ${i + 1}`),
              }))}
            />
            <VoltSelect
              label="交易所"
              value={exchange || data?.selected_exchange || ""}
              onChange={setExchange}
              options={(data?.available_exchanges ?? []).map((s, i) => ({
                value: String((s as Record<string, unknown>).id ?? (s as Record<string, unknown>).name ?? i),
                label: String((s as Record<string, unknown>).name ?? `交易所 ${i + 1}`),
              }))}
            />
          </div>
        </VoltCard>
      </FadeIn>

      {/* 11 项门禁 */}
      <FadeIn index={2}>
        <VoltCard className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
            <div className="flex items-center gap-4">
              <div className="flex flex-col">
                <span className="text-[11.5px] font-medium text-text-3">准入综合评分</span>
                <div className="tnum mt-0.5 flex items-baseline gap-1.5">
                  <span className={cn("font-display text-[32px] font-bold leading-none", ready ? "text-bull" : "text-text")}>
                    {Math.round(data?.score ?? (passedCount / Math.max(1, totalCount)) * 100)}
                  </span>
                  <span className="text-[13px] text-text-3">/ 100</span>
                </div>
              </div>
              <div className="h-10 w-px bg-border" />
              <div>
                <div className="text-[13.5px] font-semibold text-text">
                  {passedCount} / {totalCount} 项硬门禁通过
                </div>
                <div className="mt-0.5 text-[12px] text-text-3">
                  总状态：{data?.grand_status ? formatStatusCn(data.grand_status) : ready ? "可实盘" : "待达标"} · 全部达标后才可启动小仓实盘
                </div>
              </div>
            </div>
            <div className="w-full max-w-[240px]">
              <div className="h-2 overflow-hidden rounded-full bg-surface">
                <div
                  className="h-full rounded-full transition-[width] duration-500"
                  style={{
                    width: `${Math.min(100, Math.round(data?.score ?? (passedCount / Math.max(1, totalCount)) * 100))}%`,
                    background: ready ? "var(--bull)" : "var(--accent)",
                  }}
                />
              </div>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-x-10 md:grid-cols-2">
            {groups.map((g) => (
              <div key={g}>
                <div className="mt-2 font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-text-3">
                  {GROUP_LABELS[g] ?? (g === "general" ? "硬门禁核验" : g)}
                </div>
                <div className="divide-y divide-border/50">
                  {checks.filter((c) => (c.group || "general") === g).map((c) => (
                    <CheckRow key={c.key} check={c} />
                  ))}
                </div>
              </div>
            ))}
            {checks.length === 0 && isLoading && (
              <div className="col-span-2 space-y-2.5 py-2">
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <div key={i} className="h-6 animate-pulse rounded-lg bg-surface" style={{ opacity: 1 - i * 0.12 }} />
                ))}
              </div>
            )}
            {checks.length === 0 && !isLoading && (
              <div className="col-span-2 py-8 text-center text-[13px] text-text-2">暂无门禁数据</div>
            )}
          </div>
        </VoltCard>
      </FadeIn>

      {/* 启动授权 */}
      <FadeIn index={3}>
        <VoltCard className="p-5">
          <div className="text-[12px] font-semibold text-text-2">启动授权</div>
          {(data?.blocking_reasons ?? []).length > 0 && (
            <div className="mt-4 rounded-xl border border-bear/25 bg-bear-soft/70">
              <div className="border-b border-bear/15 px-4 py-2.5 text-[12px] font-semibold text-bear">
                完成以下 {data!.blocking_reasons.length} 项后,才能解锁实盘启动
              </div>
              <div className="divide-y divide-bear/10">
                {data!.blocking_reasons.map((raw, i) => {
                  const b = parseBlocking(raw as Record<string, unknown>);
                  return (
                    <div key={i} className="flex items-center gap-3 px-4 py-3">
                      <span className="mt-0.5 size-1.5 shrink-0 rounded-full bg-bear" />
                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] font-semibold text-text">{b.title}</div>
                        {b.guide && <div className="mt-0.5 text-[12px] text-text-2">{b.guide}</div>}
                      </div>
                      {b.to && (
                        <Link
                          to={b.to}
                          className="flex shrink-0 items-center gap-1 rounded-full border border-bear/25 bg-card px-3 py-1 text-[11.5px] font-semibold text-bear transition-colors hover:bg-bear-soft"
                        >
                          {b.actionLabel}
                          <ArrowRight className="size-3" />
                        </Link>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {data?.can_start_paper ? (
              <button
                type="button"
                onClick={handleStartPaper}
                disabled={startPaper.isPending}
                className="flex w-full items-center justify-center gap-2 rounded-full bg-ink-cta py-2.5 text-[13px] font-semibold text-on-ink-cta shadow-card transition-colors hover:bg-ink-cta-hover disabled:opacity-50"
              >
                {startPaper.isPending ? "启动中…" : "启动模拟"}
              </button>
            ) : (
              <button disabled className="flex cursor-not-allowed items-center justify-center gap-2 rounded-full border border-border bg-surface py-2.5 text-[13px] font-semibold text-text-3">
                启动模拟
              </button>
            )}
            {data?.can_start_live_small ? (
              <button
                type="button"
                onClick={() => {
                  setConfirmPhrase("");
                  setConfirmAction("live_small");
                }}
                disabled={startLiveSmall.isPending}
                className="flex w-full items-center justify-center gap-2 rounded-full bg-accent py-2.5 text-[13px] font-semibold text-on-accent shadow-card transition-colors hover:opacity-90 disabled:opacity-50"
              >
                {startLiveSmall.isPending ? "启动中…" : "启动小仓实盘"}
              </button>
            ) : (
              <button disabled className="flex cursor-not-allowed items-center justify-center gap-2 rounded-full border border-border bg-surface py-2.5 text-[13px] font-semibold text-text-3">
                启动小仓实盘
              </button>
            )}
            <button
              disabled={!data?.can_start_full_live}
              className={cn(
                "flex items-center justify-center gap-2 rounded-full border py-2.5 text-[13px] font-semibold",
                data?.can_start_full_live
                  ? "border-accent bg-accent-soft text-accent-text hover:bg-accent/15"
                  : "cursor-not-allowed border-border bg-surface text-text-3",
              )}
            >
              启动全仓实盘
            </button>
          </div>
          {resultMsg && (
            <div className="mt-3 rounded-xl bg-accent-soft px-3.5 py-2.5 text-[12.5px] font-medium text-accent-text">
              {resultMsg}
            </div>
          )}
          <div className="mt-3 text-right">
            <button
              type="button"
              onClick={() => setConfirmAction("disable_auto")}
              disabled={disableAuto.isPending}
              className="text-[12px] font-semibold text-bear hover:underline disabled:opacity-50"
            >
              {disableAuto.isPending ? "停用中…" : "停用自动交易"}
            </button>
          </div>
        </VoltCard>
      </FadeIn>

      {/* 小仓实盘口令确认弹窗（口令严格对齐后端 CONFIRM_PHRASE = "I confirm live trading"） */}
      {confirmAction === "live_small" && (
        <ObsidianModal
          open
          onClose={() => setConfirmAction(null)}
          tone="amber"
          maxWidth="max-w-[460px]"
          eyebrow="LIVE IGNITION · LIVE_SMALL"
          title={
            <span className="flex items-center gap-2">
              <ShieldAlert className="size-5 text-warn" />
              确认启动小仓实盘
            </span>
          }
          subtitle="将使用真实资金执行委托，请再次核验运行边界并输入确认口令。"
          footer={
            <>
              <VoltButton variant="secondary" onClick={() => setConfirmAction(null)}>取消</VoltButton>
              <VoltButton
                variant="primary"
                disabled={startLiveSmall.isPending || confirmPhrase.trim() !== LIVE_CONFIRM_PHRASE}
                onClick={() => {
                  setConfirmAction(null);
                  handleStartLiveSmall();
                }}
              >
                <CheckCircle2 className="size-4" />
                确认激活小仓实盘
              </VoltButton>
            </>
          }
        >
          <div className="rounded-xl border border-border bg-surface p-4 text-[12.5px] leading-relaxed text-text-2">
            策略版本：<span className="font-mono font-semibold text-text">{selectedStrategyVersionId.slice(0, 8)}…</span>
            <br />
            资金池：<span className="font-mono font-semibold text-text">{selectedPoolId.slice(0, 8)}…</span>
            <br />
            交易所：<span className="font-mono font-semibold text-text">{selectedExchange}</span>
          </div>
          <div className="mt-3 space-y-1.5">
            <label className="block text-[12px] text-text-2">
              请输入确认口令 <code className="rounded bg-accent-soft px-1.5 py-0.5 font-mono font-bold text-accent-text">{LIVE_CONFIRM_PHRASE}</code> 解锁按钮
            </label>
            <input
              value={confirmPhrase}
              onChange={(e) => setConfirmPhrase(e.target.value)}
              placeholder={LIVE_CONFIRM_PHRASE}
              autoFocus
              className="w-full rounded-xl border border-border bg-surface px-3 py-2 font-mono text-[12.5px] text-text focus:border-accent focus:bg-card"
            />
          </div>
          <div className="mt-3 rounded-xl border border-warn/25 bg-warn/10 px-3 py-2 text-[12px] text-warn">
            小仓实盘会使用真实资金。启动前请确认已完成回测验证和 72 小时以上模拟运行。
          </div>
        </ObsidianModal>
      )}

      {confirmAction === "disable_auto" && (
        <ObsidianModal
          open
          onClose={() => setConfirmAction(null)}
          tone="danger"
          maxWidth="max-w-[420px]"
          eyebrow="TRADING SAFETY GATE"
          title={
            <span className="flex items-center gap-2">
              <X className="size-5 text-bear" />
              停用自动交易
            </span>
          }
          subtitle="将停止所有运行中的模拟并阻止新开仓"
          footer={
            <>
              <VoltButton variant="secondary" onClick={() => setConfirmAction(null)}>取消</VoltButton>
              <VoltButton
                variant="danger"
                disabled={disableAuto.isPending}
                onClick={() => {
                  setConfirmAction(null);
                  handleDisableAuto();
                }}
              >
                {disableAuto.isPending ? "停用中…" : "确认停用自动交易"}
              </VoltButton>
            </>
          }
        >
          <p className="text-[13px] text-text-2">
            该操作将暂停自动策略执行并激活开仓防火墙，之后可于风控中心人工恢复。
          </p>
        </ObsidianModal>
      )}
    </div>
  );
}
