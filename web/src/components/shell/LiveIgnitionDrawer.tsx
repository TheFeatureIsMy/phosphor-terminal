import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle2, Flame, ShieldAlert, ShieldCheck } from "lucide-react";
import CometDial from "@/components/CometDial";
import HoldButton from "@/components/HoldButton";
import SlideCommit from "@/components/SlideCommit";
import SpecularButton from "@/components/SpecularButton";
import StatusMark from "@/components/StatusMark";
import { ObsidianDrawer } from "@/components/shell/ObsidianDrawer";
import { VoltButton } from "@/components/shell/VoltButton";
import {
  useDisableAuto,
  useExecutionCenter,
  useLiveReadiness,
  useStartLiveSmall,
  useStartPaper,
} from "@/lib/hooks";
import { defaultExchangeForMarket, useMarketScope } from "@/lib/market";
import { useThesisStore } from "@/lib/thesisStore";
import { useTheme } from "@/theme/ThemeProvider";
import { useToast } from "@/lib/toast";
import { cn } from "@/lib/utils";

const CHECK_REDIRECTS: Record<string, string> = {
  strategy_unset: "/factory?tab=compose",
  capital_unconfigured: "/factory?tab=readiness",
  validation_failed: "/factory?tab=compose",
  no_backtest: "/factory?tab=backtest",
  dryrun_insufficient: "/factory?tab=backtest",
  freqtrade_unavailable: "/settings?tab=services",
  exchange_unreachable: "/settings?tab=connections",
};

export function LiveIgnitionDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { notify } = useToast();
  const { isDark } = useTheme();
  const { market, meta } = useMarketScope();
  const { excludedSymbols } = useThesisStore();
  const cleanWatch = meta.watchSymbols.filter((s) => !excludedSymbols.includes(s));
  const watchSymbols = cleanWatch.length > 0 ? cleanWatch : meta.watchSymbols;
  const { data: readiness } = useLiveReadiness();
  const { data: exec } = useExecutionCenter();
  const startPaper = useStartPaper();
  const startLiveSmall = useStartLiveSmall();
  const disableAuto = useDisableAuto();

  const checks = readiness?.checks ?? [];
  const passed = checks.filter((c) => c.status === "healthy" || c.status === "passed").length;
  const scorePct = checks.length > 0 ? Math.round((passed / checks.length) * 100) : 0;
  const canLive = Boolean(readiness?.can_start_live_small);
  const running = exec?.total_running ?? 0;

  const strategyId = readiness?.selected_strategy_id || "";
  const poolId = readiness?.selected_capital_pool_id || "default";
  const exchange = readiness?.selected_exchange || defaultExchangeForMarket(market);

  return (
    <ObsidianDrawer
      open={open}
      onClose={onClose}
      eyebrow="LIVE IGNITION · 实盘准入与点火台"
      title={`准入门禁 · ${passed}/${checks.length || 11} 通过`}
      subtitle="随时检查实盘前 11 项硬门禁，安全切换 Paper 模拟或解锁小资金试跑"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[140px_1fr]">
          <div className="flex flex-col items-center justify-center rounded-xl border border-border bg-surface p-3">
            <CometDial
              value={scorePct}
              min={0}
              max={100}
              unit="%"
              label="准入评分"
              accent={canLive ? (isDark ? "#14c878" : "#059669") : (isDark ? "#e5a93c" : "#c26d0b")}
              ink={isDark ? "#eef0f3" : "#0f172a"}
              trackColor={isDark ? "#1e2433" : "#e2e8f0"}
              size={104}
              disabled
            />
          </div>
          <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-border bg-surface p-4">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-text-2">
                当前执行态
              </span>
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold",
                  canLive ? "bg-bull/15 text-bull" : "bg-accent-soft text-accent-text"
                )}
              >
                <StatusMark
                  status={running > 0 ? "running" : "done"}
                  size={11}
                  color={canLive ? (isDark ? "#14c878" : "#059669") : (isDark ? "#e5a93c" : "#c26d0b")}
                />
                {canLive ? "LIVE READY" : "PAPER ONLY"} · {running} 策略在跑
              </span>
            </div>
            <p className="text-xs leading-relaxed text-text-2">
              {canLive
                ? `全部硬门禁已通过，当前市场域：${meta.label}（${watchSymbols.slice(0, 3).join(", ")} 等）。`
                : `模拟沙盒作用域：${meta.label}（${watchSymbols.slice(0, 4).join(", ")}${watchSymbols.length > 4 ? ` 等 ${watchSymbols.length} 只` : ""}），严格隔离实盘资金。`}
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <SpecularButton
                size="sm"
                tint="#e5a93c"
                tintOpacity={0.28}
                disabled={startPaper.isPending || !strategyId}
                onClick={() =>
                  startPaper.mutate(
                    {
                      strategy_version_id: strategyId,
                      symbols: watchSymbols.length > 0 ? watchSymbols.slice(0, 5) : [meta.defaultSymbol],
                      stake_amount: 100,
                      initial_wallet: 1000,
                      max_open_trades: Math.min(5, Math.max(2, watchSymbols.length)),
                      exchange,
                    },
                    {
                      onSuccess: () =>
                        notify(
                          "已启动组合 Paper 模拟",
                          `标的组 (${watchSymbols.slice(0, 3).join(", ")} 等) 将按模拟净值追踪执行`,
                          "bull",
                        ),
                      onError: (e) => notify("启动失败", e instanceof Error ? e.message : "请检查准入项", "bear"),
                    }
                  )
                }
              >
                <Flame className="size-3.5" /> {strategyId ? `启动组合 Paper (${Math.min(5, watchSymbols.length)}标的)` : "需先选策略"}
              </SpecularButton>
              {running > 0 && (
                <HoldButton
                  size="sm"
                  holdTime={800}
                  backgroundColor="#241318"
                  textColor="#fda4af"
                  fillColor={isDark ? "#ef455a" : "#d92d20"}
                  fillTextColor="#ffffff"
                  doneLabel="已停机"
                  disabled={disableAuto.isPending}
                  onHold={() =>
                    disableAuto.mutate(
                      { reason: "ignition_drawer_stop" },
                      {
                        onSuccess: () => notify("已关闭自动执行", "运行中干跑/策略已暂停", "amber"),
                      }
                    )
                  }
                >
                  长按停自动
                </HoldButton>
              )}
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-surface p-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text">
              <ShieldCheck className="size-4 text-accent-text" />
              Live Small 小资金实盘点火
            </span>
            <span className="font-mono text-[10.5px] text-text-2">
              {canLive ? "门禁通过" : "门禁锁定"}
            </span>
          </div>
          {canLive && strategyId ? (
            <SlideCommit
              label="右滑激活小资金实盘 (LIVE SMALL)"
              doneLabel="实盘试跑已激活"
              disabled={startLiveSmall.isPending}
              successColor={isDark ? "#14c878" : "#059669"}
              trackColor={isDark ? "#181c26" : "#e8ecf1"}
              handleColor={isDark ? "#e5a93c" : "#c26d0b"}
              width={320}
              onConfirm={async () => {
                await startLiveSmall.mutateAsync({
                  strategy_version_id: strategyId,
                  capital_pool_id: poolId,
                  exchange_name: exchange,
                  human_confirmed: true,
                  confirmed_by: "workstation_ignition_drawer",
                });
                notify("实盘试跑已激活", "系统已切换至 LIVE SMALL 小仓位托管", "bull");
              }}
            />
          ) : (
            <div className="rounded-lg border border-border bg-card px-3 py-2.5 font-mono text-[11px] text-text-2">
              需先选定策略并完成下方失败 / 待办检查项后才可右滑点火。
            </div>
          )}
        </div>

        <div className="space-y-2">
          <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
            准入检查明细 ({checks.length})
          </div>
          {checks.map((c) => {
            const ok = c.status === "healthy" || c.status === "passed";
            const linkTo = CHECK_REDIRECTS[c.key] ?? "/factory?tab=readiness";
            return (
              <div
                key={c.key}
                className={cn(
                  "flex items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-xs",
                  ok
                    ? "border-border bg-surface"
                    : "border-bear/30 bg-bear/[0.06]"
                )}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  {ok ? (
                    <CheckCircle2 className="size-4 shrink-0 text-bull" />
                  ) : (
                    <ShieldAlert className="size-4 shrink-0 text-bear" />
                  )}
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-text">{c.label || c.key}</div>
                    {c.detail && <div className="truncate text-[11px] text-text-2">{c.detail}</div>}
                  </div>
                </div>
                {!ok && (
                  <Link
                    to={linkTo}
                    onClick={onClose}
                    className="inline-flex shrink-0 items-center gap-1 font-mono text-[11px] font-semibold text-accent-text hover:underline"
                  >
                    修复 <ArrowRight className="size-3" />
                  </Link>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex justify-end pt-1">
          <Link to="/factory?tab=readiness" onClick={onClose}>
            <VoltButton size="sm" variant="secondary">
              前往完整实盘准入台 <ArrowRight className="size-3.5" />
            </VoltButton>
          </Link>
        </div>
      </div>
    </ObsidianDrawer>
  );
}
