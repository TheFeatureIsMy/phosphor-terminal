import { RefreshCcw, RotateCw, TerminalSquare } from "lucide-react";
import SpecularButton from "@/components/SpecularButton";
import StatusMark from "@/components/StatusMark";
import { EmptyState } from "@/components/shell/EmptyState";
import { PageHeader } from "@/components/shell/PageHeader";
import { VoltButton } from "@/components/shell/VoltButton";
import { VoltCard } from "@/components/shell/VoltCard";
import { FadeIn } from "@/components/effects/FadeIn";
import { useReconciliationBus, useRefreshExchangeState, useRetryReconciliation } from "@/lib/hooks";
import { useToast } from "@/lib/toast";
import { cn } from "@/lib/utils";

function statusChip(s: string) {
  const k = s.toLowerCase();
  if (k === "completed" || k === "success" || k === "done") return "bg-bull/12 text-bull";
  if (k === "failed" || k === "error") return "bg-bear/12 text-bear";
  if (k === "running" || k === "pending") return "bg-warn/12 text-warn";
  return "bg-surface text-text-2";
}

export default function ReconciliationBusPage() {
  const { notify } = useToast();
  const { data } = useReconciliationBus();
  const retry = useRetryReconciliation();
  const refresh = useRefreshExchangeState();

  return (
    <div className="mx-auto w-full max-w-[1520px] space-y-3.5 px-5 py-3.5">
      <FadeIn index={0}>
        <PageHeader
          eyebrow="RECONCILIATION"
          title="对账总线"
          subtitle="命令总线事件流 · 对账运行记录 · 活跃租约"
          trailing={
            <div className="flex items-center gap-2">
              <VoltButton
                size="sm"
                variant="secondary"
                icon={<RefreshCcw />}
                disabled={refresh.isPending}
                onClick={() =>
                  refresh.mutate(undefined, {
                    onSuccess: () => notify("交易所状态已刷新", "最新委托与持仓快照同步完成", "bull"),
                    onError: (e) => notify("刷新失败", e instanceof Error ? e.message : "请重试", "bear"),
                  })
                }
              >
                刷新交易所状态
              </VoltButton>
              <SpecularButton
                size="sm"
                tint="#e5a93c"
                tintOpacity={0.28}
                disabled={retry.isPending}
                onClick={() =>
                  retry.mutate(undefined, {
                    onSuccess: () => notify("已触发对账重跑", "正在比对本地账本与交易所状态", "amber"),
                    onError: (e) => notify("对账重试失败", e instanceof Error ? e.message : "请重试", "bear"),
                  })
                }
              >
                <RotateCw className="size-3.5" /> 重试对账
              </SpecularButton>
            </div>
          }
        />
      </FadeIn>

      <div className="grid grid-cols-2 gap-3.5">
        {/* 命令事件流 */}
        <FadeIn index={1}>
          <VoltCard spotlight className="overflow-hidden">
            <div className="border-b border-border px-5 py-3.5 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
              最近命令
            </div>
            {(data?.recent_commands ?? []).length === 0 ? (
              <EmptyState compact icon={<TerminalSquare />} title="暂无命令事件" description="回测、部署、同步等命令进入总线后会形成事件流。" />
            ) : (
              <div className="divide-y divide-border/50">
                {data!.recent_commands.map((c) => {
                  const sk = c.status.toLowerCase();
                  const markState =
                    sk === "completed" || sk === "success" || sk === "done"
                      ? "done"
                      : sk === "failed" || sk === "error"
                      ? "failed"
                      : "running";
                  return (
                    <div key={c.id} className="flex items-center gap-3 px-5 py-3">
                      <span className="flex-1 truncate font-mono text-[12.5px] text-text">
                        <StatusMark status={markState} strike={false} label={c.command_type} />
                      </span>
                      <span className={cn("rounded-md px-2 py-0.5 text-[11px] font-semibold", statusChip(c.status))}>
                        {c.status}
                      </span>
                      <span className="font-mono text-[11px] text-text-3">
                        {c.created_at ? new Date(c.created_at).toLocaleTimeString("zh-CN", { hour12: false }) : "—"}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </VoltCard>
        </FadeIn>

        {/* 对账运行 */}
        <FadeIn index={2}>
          <VoltCard spotlight className="overflow-hidden">
            <div className="border-b border-border px-5 py-3.5 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
              对账运行
            </div>
            {(data?.reconciliation_runs ?? []).length === 0 ? (
              <div className="flex flex-col items-center gap-3 py-12">
                <RefreshCcw className="size-7 text-accent-text" />
                <div className="text-[13px] text-text-2">暂无对账运行记录</div>
              </div>
            ) : (
              <div className="divide-y divide-border/50">
                {data!.reconciliation_runs.map((r) => (
                  <div key={r.id} className="flex items-center gap-3 px-5 py-3">
                    <span className="flex-1 truncate font-mono text-[12.5px] text-text">
                      #{r.id.slice(0, 8)}
                    </span>
                    <span className={cn(
                      "tnum font-mono text-[12px] font-semibold",
                      r.discrepancies > 0 ? "text-bear" : "text-bull"
                    )}>
                      {r.discrepancies} 差异
                    </span>
                    <span className={cn("rounded-md px-2 py-0.5 text-[11px] font-semibold", statusChip(r.status))}>
                      {r.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </VoltCard>
        </FadeIn>
      </div>

      {/* 活跃租约 */}
      <FadeIn index={3}>
        <VoltCard spotlight className="overflow-hidden">
          <div className="border-b border-border px-5 py-3.5 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
            活跃租约
          </div>
          {(data?.active_leases ?? []).length === 0 ? (
            <EmptyState compact icon={<RefreshCcw />} title="当前无活跃租约" description="运行中的任务持有租约后会显示在这里。" />
          ) : (
            <div className="divide-y divide-border/50">
              {data!.active_leases.map((l, i) => {
                const lease = l as Record<string, unknown>;
                const holder = String(lease.holder ?? lease.task ?? lease.name ?? `租约 ${i + 1}`);
                const resource = String(lease.resource ?? lease.type ?? "");
                const ttl = lease.ttl_seconds != null ? `${lease.ttl_seconds}s` : lease.expires_at ? String(lease.expires_at) : "—";
                return (
                  <div key={i} className="flex items-center justify-between px-5 py-3">
                    <span className="font-mono text-[12.5px] font-semibold text-text">{holder}</span>
                    <span className="font-mono text-[11px] text-text-3">{resource} · {ttl}</span>
                  </div>
                );
              })}
            </div>
          )}
        </VoltCard>
      </FadeIn>
    </div>
  );
}
