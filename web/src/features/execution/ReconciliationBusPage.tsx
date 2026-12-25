import { RefreshCcw, RotateCw, TerminalSquare, Unlock } from "lucide-react";
import { EmptyState } from "@/components/shell/EmptyState";
import { PageHeader } from "@/components/shell/PageHeader";
import { VoltButton } from "@/components/shell/VoltButton";
import { VoltCard } from "@/components/shell/VoltCard";
import { FadeIn } from "@/components/effects/FadeIn";
import { formatStatusCn } from "@/lib/format";
import {
  useReconciliationBus,
  useRefreshExchangeState,
  useReleaseStateLease,
  useRetryReconciliation,
  useStateLeases,
} from "@/lib/hooks";
import { useToast } from "@/lib/toast";
import { cn } from "@/lib/utils";

function statusChip(s: string) {
  const k = s.toLowerCase();
  if (k === "completed" || k === "success" || k === "done") return "bg-bull-soft text-bull";
  if (k === "failed" || k === "error") return "bg-bear-soft text-bear";
  if (k === "running" || k === "pending") return "bg-warn/12 text-warn";
  return "bg-surface text-text-2";
}

export default function ReconciliationBusPage() {
  const { notify } = useToast();
  const { data } = useReconciliationBus();
  const { data: stateLeases = [] } = useStateLeases();
  const releaseLease = useReleaseStateLease();
  const retry = useRetryReconciliation();
  const refresh = useRefreshExchangeState();

  return (
    <div className="w-full space-y-4 px-5 py-4 xl:px-7 2xl:px-8">
      <FadeIn index={0}>
        <PageHeader
          eyebrow="RECONCILIATION"
          title="对账总线"
          subtitle="命令总线事件流 · 对账运行记录 · 实时 StateLease 活跃租约"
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
              <VoltButton
                size="sm"
                variant="primary"
                icon={<RotateCw />}
                disabled={retry.isPending}
                onClick={() =>
                  retry.mutate(undefined, {
                    onSuccess: () => notify("已触发对账重跑", "正在比对本地账本与交易所状态", "amber"),
                    onError: (e) => notify("对账重试失败", e instanceof Error ? e.message : "请重试", "bear"),
                  })
                }
              >
                重试对账
              </VoltButton>
            </div>
          }
        />
      </FadeIn>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* 命令事件流 */}
        <FadeIn index={1}>
          <VoltCard className="overflow-hidden">
            <div className="border-b border-border bg-surface/50 px-5 py-3 text-[12px] font-semibold text-text">
              最近命令 ({(data?.recent_commands ?? []).length})
            </div>
            {(data?.recent_commands ?? []).length === 0 ? (
              <EmptyState compact icon={<TerminalSquare />} title="暂无命令事件" description="回测、部署、同步等命令进入总线后会形成事件流。" />
            ) : (
              <div className="divide-y divide-border/60">
                {data!.recent_commands.map((c) => (
                  <div key={c.id} className="flex items-center gap-3 px-5 py-3">
                    <span className="flex-1 truncate font-mono text-[12.5px] font-medium text-text">
                      {c.command_type}
                    </span>
                    <span className={cn("rounded-full px-2.5 py-0.5 text-[11px] font-semibold", statusChip(c.status))}>
                      {formatStatusCn(c.status)}
                    </span>
                    <span className="tnum font-mono text-[11px] text-text-3">
                      {c.created_at ? new Date(c.created_at).toLocaleTimeString("zh-CN", { hour12: false }) : "—"}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </VoltCard>
        </FadeIn>

        {/* 对账运行 */}
        <FadeIn index={2}>
          <VoltCard className="overflow-hidden">
            <div className="border-b border-border bg-surface/50 px-5 py-3 text-[12px] font-semibold text-text">
              对账运行 ({(data?.reconciliation_runs ?? []).length})
            </div>
            {(data?.reconciliation_runs ?? []).length === 0 ? (
              <EmptyState compact icon={<RefreshCcw />} title="暂无对账运行记录" description="点击右上角「重试对账」可立即触发一次账本比对。" />
            ) : (
              <div className="divide-y divide-border/60">
                {data!.reconciliation_runs.map((r) => (
                  <div key={r.id} className="flex items-center gap-3 px-5 py-3">
                    <span className="flex-1 truncate font-mono text-[12.5px] font-medium text-text">
                      #{r.id.slice(0, 8)}
                    </span>
                    <span
                      className={cn(
                        "tnum font-mono text-[12px] font-semibold",
                        r.discrepancies > 0 ? "text-bear" : "text-bull",
                      )}
                    >
                      {r.discrepancies} 差异
                    </span>
                    <span className={cn("rounded-full px-2.5 py-0.5 text-[11px] font-semibold", statusChip(r.status))}>
                      {formatStatusCn(r.status)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </VoltCard>
        </FadeIn>
      </div>

      {/* 活跃租约（直接对接真实 GET /api/state-leases + POST /api/state-leases/{id}/release） */}
      <FadeIn index={3}>
        <VoltCard className="overflow-hidden">
          <div className="border-b border-border bg-surface/50 px-5 py-3 text-[12px] font-semibold text-text">
            活跃 StateLease 租约 ({stateLeases.length})
          </div>
          {stateLeases.length === 0 ? (
            <EmptyState compact icon={<RefreshCcw />} title="当前无活跃租约" description="运行中的对账或执行任务持有分布式状态锁后会显示在这里。" />
          ) : (
            <div className="overflow-x-auto [scroll-padding-top:44px]">
              <table className="w-full text-left text-[12.5px]">
                <thead>
                  <tr className="border-b border-border text-[11px] font-medium text-text-3">
                    <th className="px-5 py-2.5">资源键</th>
                    <th className="px-3 py-2.5">持有者</th>
                    <th className="px-3 py-2.5">用途</th>
                    <th className="px-3 py-2.5">到期时间</th>
                    <th className="px-5 py-2.5 text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60 font-mono">
                  {stateLeases.map((lease) => (
                    <tr key={lease.id} className="hover:bg-surface/60">
                      <td className="px-5 py-2.5 font-semibold text-text">{lease.resource_key}</td>
                      <td className="px-3 py-2.5 text-text-2">{lease.owner}</td>
                      <td className="px-3 py-2.5 text-text-2">{lease.purpose}</td>
                      <td className="tnum px-3 py-2.5 text-[11.5px] text-text-3">
                        {lease.expires_at ? new Date(lease.expires_at).toLocaleString("zh-CN", { hour12: false }) : "—"}
                      </td>
                      <td className="px-5 py-2.5 text-right">
                        <VoltButton
                          size="sm"
                          variant="secondary"
                          icon={<Unlock />}
                          disabled={releaseLease.isPending}
                          onClick={() =>
                            releaseLease.mutate(lease.id, {
                              onSuccess: () => notify("租约已释放", lease.resource_key, "bull"),
                              onError: (e) => notify("释放失败", e instanceof Error ? e.message : "请重试", "bear"),
                            })
                          }
                        >
                          释放租约
                        </VoltButton>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </VoltCard>
      </FadeIn>
    </div>
  );
}
