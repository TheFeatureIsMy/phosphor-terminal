import { CheckCircle2, ShieldAlert, Zap } from "lucide-react";
import { EmptyState } from "@/components/shell/EmptyState";
import { VoltButton } from "@/components/shell/VoltButton";
import { VoltCard } from "@/components/shell/VoltCard";
import { FadeIn } from "@/components/effects/FadeIn";
import { useCircuitBreakers, useEmergencyResume, useResolveCircuitBreaker } from "@/lib/hooks";
import { useToast } from "@/lib/toast";
import { cn } from "@/lib/utils";

const TYPE_LABELS: Record<string, string> = {
  emergency_stop: "紧急停止",
  kill_switch: "Kill Switch",
  daily_loss_lock: "日损锁定",
  weekly_loss_lock: "周损锁定",
  manual_force_close: "手动强平",
  system_safe_mode: "系统安全模式",
};

export default function CircuitBreakersPage() {
  const { notify } = useToast();
  const { data } = useCircuitBreakers();
  const resolve = useResolveCircuitBreaker();
  const emergencyResume = useEmergencyResume();
  const records = data?.records ?? [];

  return (
    <div className="w-full space-y-4 px-5 py-4 xl:px-7 2xl:px-8">
      <FadeIn index={0}>
        <VoltCard className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-border bg-surface/40 px-5 py-3">
            <span className="text-[13px] font-semibold text-text">熔断历史与恢复</span>
            <span className="font-mono text-[11.5px] text-text-3">
              共 {data?.total_count ?? records.length} 条记录
            </span>
          </div>
          {records.length === 0 ? (
            <EmptyState compact icon={<Zap />} title="无熔断事件" description="风控体系运行平稳，未触发任何熔断。" />
          ) : (
            <div className="overflow-x-auto [scroll-padding-top:44px]">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="border-b border-border bg-surface/50 text-left text-[11px] font-medium text-text-3">
                    <th className="px-5 py-2.5">类型</th>
                    <th className="px-3 py-2.5">策略</th>
                    <th className="px-3 py-2.5">原因码</th>
                    <th className="px-3 py-2.5">状态</th>
                    <th className="px-3 py-2.5">时间</th>
                    <th className="px-5 py-2.5 text-right">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {records.map((r) => {
                    const isEmergencyType = r.type === "kill_switch" || r.type === "emergency_stop";
                    return (
                      <tr key={r.id} className="border-b border-border/50 transition-colors last:border-0 hover:bg-surface/60">
                        <td className="px-5 py-3">
                          <span className="rounded-full bg-bear-soft px-2.5 py-0.5 text-[11px] font-semibold text-bear">
                            {TYPE_LABELS[r.type] ?? r.type}
                          </span>
                        </td>
                        <td className="px-3 py-3 font-mono text-text-2">{r.strategy_id || "全局"}</td>
                        <td className="px-3 py-3 font-mono text-[11.5px] text-text-3">
                          {r.reason_codes.join(", ") || "—"}
                        </td>
                        <td className="px-3 py-3">
                          <span
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                              r.resolved ? "bg-bull-soft text-bull" : "bg-warn/12 text-warn",
                            )}
                          >
                            {r.resolved ? <CheckCircle2 className="size-3" /> : <ShieldAlert className="size-3" />}
                            {r.resolved ? "已解除" : "生效中"}
                          </span>
                        </td>
                        <td className="tnum px-3 py-3 font-mono text-[11.5px] text-text-3">
                          {r.created_at ? new Date(r.created_at).toLocaleString("zh-CN", { hour12: false }) : "—"}
                        </td>
                        <td className="px-5 py-3 text-right">
                          {!r.resolved &&
                            (isEmergencyType ? (
                              <VoltButton
                                size="sm"
                                variant="secondary"
                                disabled={emergencyResume.isPending}
                                onClick={() =>
                                  emergencyResume.mutate("circuit_breaker_resume", {
                                    onSuccess: () => notify("紧急锁定已恢复", `已恢复 ${TYPE_LABELS[r.type] ?? r.type}`, "bull"),
                                    onError: (e) => notify("恢复失败", e instanceof Error ? e.message : "请重试", "bear"),
                                  })
                                }
                              >
                                恢复紧急锁定
                              </VoltButton>
                            ) : (
                              <VoltButton
                                size="sm"
                                variant="secondary"
                                disabled={resolve.isPending}
                                onClick={() =>
                                  resolve.mutate(r.id, {
                                    onSuccess: () => notify("熔断已解除", `事件 #${r.id.slice(0, 8)} 已恢复`, "bull"),
                                    onError: (e) => notify("解除失败", e instanceof Error ? e.message : "请重试", "bear"),
                                  })
                                }
                              >
                                解除熔断
                              </VoltButton>
                            ))}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </VoltCard>
      </FadeIn>
    </div>
  );
}
