import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, GitBranch, RefreshCcw, ShieldCheck } from "lucide-react";
import { ObsidianDrawer } from "@/components/shell/ObsidianDrawer";
import { VoltButton } from "@/components/shell/VoltButton";
import { formatStatusCn } from "@/lib/format";
import { useLiveReadiness } from "@/lib/hooks";
import { countPassedReadinessChecks, isReadinessCheckPassed } from "@/lib/readinessStatus";
import { cn } from "@/lib/utils";

const GROUP_LABELS: Record<string, string> = {
  mode: "运行模式",
  strategy: "策略门禁",
  capital: "资金池",
  risk: "风控防线",
  system: "系统状态",
  execution: "执行通道",
};

const CHECK_REDIRECTS: Record<string, string> = {
  strategy_unset: "/factory",
  capital_unconfigured: "/trade?tab=readiness",
  validation_failed: "/factory",
  no_backtest: "/factory",
  dryrun_insufficient: "/factory?view=runs",
  freqtrade_unavailable: "/settings?tab=services",
  exchange_unreachable: "/settings?tab=connections",
};

function statusDot(status: string): { dot: string; text: string } {
  if (isReadinessCheckPassed(status)) return { dot: "bg-bull", text: "text-bull" };
  if (status.toLowerCase() === "warning") return { dot: "bg-warn", text: "text-warn" };
  return { dot: "bg-bear", text: "text-bear" };
}

export function ReadinessDrawer({
  open,
  strategyId,
  strategyName,
  onClose,
}: {
  open: boolean;
  strategyId: string | null;
  strategyName?: string;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const { data, isFetching, refetch } = useLiveReadiness({
    mode: "live_small",
    strategy_id: strategyId ?? "",
  });

  const checks = data?.checks ?? [];
  const groups = [...new Set(checks.map((c) => c.group))];
  const { passed, total } = countPassedReadinessChecks(checks);
  const ready = data?.state === "READY";

  return (
    <ObsidianDrawer
      open={open}
      onClose={onClose}
      maxWidth="max-w-[480px]"
      eyebrow="策略体检与上线门禁"
      title={
        <div className="flex items-center gap-2">
          <ShieldCheck className={cn("size-4 shrink-0", ready ? "text-bull" : "text-accent-text")} />
          <span className="truncate">体检与实盘准入</span>
          <span className="ml-auto">
            <VoltButton
              size="sm"
              variant="ghost"
              iconOnly
              onClick={() => void refetch()}
              aria-label="刷新门禁状态"
              title="刷新门禁状态"
              icon={<RefreshCcw className={cn("size-3.5", isFetching && "animate-spin")} />}
            />
          </span>
        </div>
      }
      subtitle={strategyName ? `当前策略：${strategyName}` : "11 项硬风控准入门禁实时核验"}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <VoltButton
            size="sm"
            variant="secondary"
            icon={<GitBranch className="size-3.5 text-accent-text" />}
            onClick={() => {
              onClose();
              navigate("/factory?view=evolve");
            }}
          >
            失败聚类与补丁
          </VoltButton>
          <VoltButton
            size="sm"
            variant="primary"
            onClick={() => {
              onClose();
              navigate("/trade?tab=readiness");
            }}
          >
            前往实盘授权台
            <ArrowRight className="size-3.5" />
          </VoltButton>
        </div>
      }
    >
      <div className="space-y-5">
        {/* Score Header */}
        <div className="flex items-center justify-between rounded-xl border border-border bg-surface/60 px-4 py-3.5">
          <div>
            <div className="text-[11.5px] text-text-3">门禁通过率</div>
            <div className="tnum mt-1 font-display text-[22px] font-bold text-text">
              {passed} / {total}
            </div>
          </div>
          <span
            className={cn(
              "rounded-full px-3 py-1 text-[11.5px] font-semibold",
              ready ? "bg-bull-soft text-bull" : "bg-bear-soft text-bear",
            )}
          >
            {ready ? "满足实盘准入" : formatStatusCn(data?.grand_status || "未就绪")}
          </span>
        </div>

        {/* Grouped Gate List */}
        <div className="space-y-4">
          {groups.map((g) => (
            <div key={g} className="space-y-1.5">
              <div className="text-[11px] font-semibold text-text-3">
                {GROUP_LABELS[g] ?? g}
              </div>
              <div className="divide-y divide-border/50 rounded-xl border border-border bg-surface/40 px-3.5">
                {checks
                  .filter((c) => c.group === g)
                  .map((c) => {
                    const passedCheck = isReadinessCheckPassed(c.status);
                    const tone = statusDot(c.status);
                    const linkTo = CHECK_REDIRECTS[c.key] ?? "/trade?tab=readiness";
                    return (
                      <div key={c.key} className="flex items-center justify-between gap-3 py-2.5">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className={cn("size-1.5 shrink-0 rounded-full", tone.dot)} />
                          <span className="truncate text-[12.5px] text-text-2">{c.label}</span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className={cn("tnum font-mono text-[11.5px] font-semibold", tone.text)}>
                            {c.value || formatStatusCn(c.status)}
                          </span>
                          {!passedCheck && (
                            <Link
                              to={linkTo}
                              onClick={onClose}
                              className="inline-flex items-center gap-0.5 text-[11.5px] font-semibold text-accent-text hover:underline"
                            >
                              去处理 <ArrowRight className="size-3" />
                            </Link>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </ObsidianDrawer>
  );
}
