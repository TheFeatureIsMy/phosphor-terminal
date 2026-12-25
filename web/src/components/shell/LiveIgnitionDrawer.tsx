import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle2, ShieldAlert, ShieldCheck } from "lucide-react";
import { ObsidianDrawer } from "@/components/shell/ObsidianDrawer";
import { VoltButton } from "@/components/shell/VoltButton";
import {
  useDisableAuto,
  useExecutionCenter,
  useLiveReadiness,
} from "@/lib/hooks";
import { useMarketScope } from "@/lib/market";
import { countPassedReadinessChecks, isReadinessCheckPassed } from "@/lib/readinessStatus";
import { useToast } from "@/lib/toast";
import { cn } from "@/lib/utils";

const CHECK_REDIRECTS: Record<string, string> = {
  strategy_unset: "/factory",
  capital_unconfigured: "/trade?tab=readiness",
  validation_failed: "/factory",
  no_backtest: "/factory",
  dryrun_insufficient: "/factory?view=runs",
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
  const { meta } = useMarketScope();
  const { data: readiness } = useLiveReadiness();
  const { data: exec } = useExecutionCenter();
  const disableAuto = useDisableAuto();
  const [confirmDisableAuto, setConfirmDisableAuto] = useState(false);

  const checks = readiness?.checks ?? [];
  const { passed, total, pct: scorePct } = countPassedReadinessChecks(checks);
  const canLive = Boolean(readiness?.can_start_live_small);
  const running = exec?.total_running ?? 0;

  return (
    <ObsidianDrawer
      open={open}
      onClose={onClose}
      eyebrow="实盘准入与运行门禁"
      title={`账户实盘准入状态 · ${passed}/${total}`}
      subtitle="实时门禁核验与运行保护；真实小资金实盘授权需在「实盘与风控 → 实盘准入」完成口令确认"
    >
      <div className="space-y-4">
        <div className="rounded-2xl border border-border bg-surface p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12.5px] font-semibold text-text">门禁通过进度</span>
            <span
              className={cn(
                "rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold",
                canLive ? "bg-bull-soft text-bull" : "bg-accent-soft text-accent-text"
              )}
            >
              {canLive ? "已满足小仓实盘条件" : "模拟沙盒阶段"} · {running} 个运行中
            </span>
          </div>
          <div className="mt-2.5 flex items-baseline justify-between">
            <span className="tnum font-display text-[26px] font-bold text-text">
              {passed} / {total}
            </span>
            <span className="tnum font-mono text-[12px] text-text-2">{scorePct}%</span>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-surface-2">
            <div
              className={cn("h-full rounded-full transition-[width] duration-500", canLive ? "bg-bull" : "bg-accent")}
              style={{ width: `${scorePct}%` }}
            />
          </div>
          <p className="mt-3 text-[12.5px] leading-relaxed text-text-2">
            当前市场域：{meta.label}。所有小资金实盘点火与资金池绑定已统一收口至「实盘与风控 → 实盘准入台」。
          </p>
          <div className="mt-3.5 flex flex-wrap items-center gap-2">
            <Link to="/trade?tab=readiness" onClick={onClose} className="flex-1">
              <VoltButton size="sm" variant="primary" className="w-full">
                <ShieldCheck className="size-3.5" />
                前往实盘准入与授权台
                <ArrowRight className="size-3.5" />
              </VoltButton>
            </Link>
            {running > 0 && !confirmDisableAuto && (
              <VoltButton
                size="sm"
                variant="danger"
                loading={disableAuto.isPending}
                onClick={() => setConfirmDisableAuto(true)}
              >
                停用自动交易
              </VoltButton>
            )}
          </div>
          {running > 0 && confirmDisableAuto && (
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-bear/30 bg-bear-soft px-3 py-2 text-[12px]">
              <span className="font-medium text-bear">确认暂停全部 {running} 个运行中的自动执行策略？</span>
              <div className="flex items-center gap-1.5">
                <VoltButton size="sm" variant="ghost" onClick={() => setConfirmDisableAuto(false)}>
                  取消
                </VoltButton>
                <VoltButton
                  size="sm"
                  variant="danger"
                  loading={disableAuto.isPending}
                  onClick={() =>
                    disableAuto.mutate(
                      { reason: "ignition_drawer_stop" },
                      {
                        onSuccess: () => {
                          setConfirmDisableAuto(false);
                          notify("已关闭自动执行", "运行中模拟/策略已暂停", "amber");
                        },
                        onError: (err) => {
                          notify(
                            "停用自动交易失败",
                            err instanceof Error ? err.message : "请重试或使用紧急熔断",
                            "bear"
                          );
                        },
                      }
                    )
                  }
                >
                  确认停用
                </VoltButton>
              </div>
            </div>
          )}
        </div>

        <div className="space-y-2">
          <div className="text-[12px] font-semibold text-text-2">
            11 项硬门禁实时状态 ({checks.length})
          </div>
          {checks.map((c) => {
            const ok = isReadinessCheckPassed(c.status);
            const linkTo = CHECK_REDIRECTS[c.key] ?? "/trade?tab=readiness";
            return (
              <div
                key={c.key}
                className={cn(
                  "flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-[12.5px]",
                  ok ? "border-border bg-card" : "border-bear/25 bg-bear-soft/60"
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
                    {c.detail && <div className="truncate text-[11.5px] text-text-2">{c.detail}</div>}
                  </div>
                </div>
                {!ok && (
                  <Link
                    to={linkTo}
                    onClick={onClose}
                    className="inline-flex shrink-0 items-center gap-1 text-[12px] font-semibold text-accent-text hover:underline"
                  >
                    去处理 <ArrowRight className="size-3" />
                  </Link>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </ObsidianDrawer>
  );
}
