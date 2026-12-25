import { useState } from "react";
import { Activity, Link2, Plus, Shield, Trash2, Wallet } from "lucide-react";
import {
  useCapitalPools,
  useCreateStrategyBinding,
  useDeleteStrategyBinding,
  useRiskPolicyVersions,
} from "@/lib/hooks";
import { useToast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { SmoothCollapse } from "@/components/clarity/MotionPrimitives";
import { VoltButton } from "@/components/shell/VoltButton";

export interface WorkspaceBindingItem {
  id: string;
  strategy_version_id: string;
  version_no: number;
  risk_policy: {
    id: string;
    name: string;
    version_no: number;
  };
  capital_pool: {
    id: string;
    name: string;
    pool_type: string;
    total_budget: number;
    currency: string;
  };
  mode: string;
  created_at?: string | null;
}

export interface WorkspaceActivityItem {
  id: string;
  kind: string;
  occurred_at: string;
  actor?: string | null;
  summary: string;
}

const MODE_LABELS: Record<string, string> = {
  dry_run: "模拟运行",
  shadow: "影子对照",
  live_small: "小仓实盘",
  backtest: "回测",
};

/**
 * 资金池与风控策略绑定面板（直接对齐后端 /api/v2/strategies/{id}/bindings、/api/risk-policy-versions、/api/capital-pools）
 */
export function StrategyBindingsPanel({
  strategyId,
  latestVersionId,
  bindings,
}: {
  strategyId: string;
  latestVersionId: string;
  bindings: WorkspaceBindingItem[];
}) {
  const { notify } = useToast();
  const { data: policies = [] } = useRiskPolicyVersions();
  const { data: pools = [] } = useCapitalPools();
  const createBinding = useCreateStrategyBinding(strategyId);
  const deleteBinding = useDeleteStrategyBinding(strategyId);

  const [openAdd, setOpenAdd] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [policyId, setPolicyId] = useState("");
  const [poolId, setPoolId] = useState("");
  const [mode, setMode] = useState<"dry_run" | "shadow" | "live_small">("dry_run");

  const resolvedPolicyId = policyId || policies[0]?.id || "";
  const resolvedPoolId = poolId || pools[0]?.id || "";

  const handleBind = async () => {
    if (!latestVersionId || !resolvedPolicyId || !resolvedPoolId) {
      notify("请先配置风控策略与资金池", "系统设置中需存在有效的风控策略和资金池", "amber");
      return;
    }
    try {
      await createBinding.mutateAsync({
        strategy_version_id: latestVersionId,
        risk_policy_version_id: resolvedPolicyId,
        capital_pool_id: resolvedPoolId,
        mode,
      });
      notify("绑定成功", `已绑定至 ${MODE_LABELS[mode] ?? mode} 资金池与风控策略`, "bull");
      setOpenAdd(false);
    } catch (err) {
      notify("绑定失败", err instanceof Error ? err.message : "请检查资金池类型是否匹配", "bear");
    }
  };

  return (
    <div className="rounded-xl border border-border bg-card p-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[12px] font-semibold text-text">
          <Link2 className="size-3.5 text-accent-text" />
          <span>资金池与风控绑定 ({bindings.length})</span>
        </div>
        <button
          type="button"
          onClick={() => setOpenAdd((v) => !v)}
          className="inline-flex items-center gap-1 rounded-full bg-surface px-2.5 py-0.5 text-[11px] font-semibold text-accent-text hover:bg-accent-soft"
        >
          <Plus className="size-3" />
          {openAdd ? "收起" : "新增绑定"}
        </button>
      </div>

      {bindings.length === 0 ? (
        <div className="mt-2 rounded-lg bg-surface/65 px-3 py-2 text-[11.5px] leading-relaxed text-text-3">
          尚未绑定风控策略与资金池；完成绑定后可解锁模拟/实盘准入门禁。
        </div>
      ) : (
        <div className="mt-2.5 space-y-1.5">
          {bindings.map((b) => (
            <div
              key={b.id}
              className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface/55 px-2.5 py-2 text-[11.5px]"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="rounded bg-accent-soft px-1.5 py-0.5 text-[11px] font-semibold text-accent-text">
                    {MODE_LABELS[b.mode] ?? b.mode}
                  </span>
                  <span className="truncate font-semibold text-text">{b.capital_pool.name || "资金池"}</span>
                  <span className="font-mono text-[11px] text-text-3">v{b.version_no}</span>
                </div>
                <div className="mt-1 flex items-center gap-2 text-[11px] text-text-3">
                  <span className="inline-flex items-center gap-1 truncate">
                    <Shield className="size-3" />
                    {b.risk_policy.name || "默认风控"} v{b.risk_policy.version_no}
                  </span>
                  <span className="tnum inline-flex items-center gap-1 font-mono">
                    <Wallet className="size-3" />
                    {b.capital_pool.total_budget.toLocaleString()} {b.capital_pool.currency}
                  </span>
                </div>
              </div>
              {confirmDeleteId === b.id ? (
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="rounded-md px-1.5 py-0.5 text-[11px] font-medium text-text-3 hover:text-text"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    disabled={deleteBinding.isPending}
                    onClick={() =>
                      deleteBinding.mutate(b.id, {
                        onSuccess: () => {
                          setConfirmDeleteId(null);
                          notify("已解除绑定", b.capital_pool.name, "amber");
                        },
                        onError: (e) => notify("解绑失败", e instanceof Error ? e.message : "可能存在运行中进程", "bear"),
                      })
                    }
                    className="rounded-md bg-bear px-2 py-0.5 text-[11px] font-semibold text-on-bear hover:opacity-90 disabled:opacity-50"
                  >
                    确认解绑
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={deleteBinding.isPending}
                  onClick={() => setConfirmDeleteId(b.id)}
                  title="解除绑定"
                  aria-label={`解除绑定 ${b.capital_pool.name || "资金池"}`}
                  className="grid size-7 shrink-0 place-items-center rounded-md text-text-3 hover:bg-bear-soft hover:text-bear"
                >
                  <Trash2 className="size-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      <SmoothCollapse open={openAdd}>
        <div className="mt-3 space-y-2.5 border-t border-border pt-3 text-[12px]">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-text-3">运行模式</label>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  { id: "dry_run", label: "模拟运行" },
                  { id: "shadow", label: "影子对照" },
                  { id: "live_small", label: "小仓实盘" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMode(m.id)}
                  className={cn(
                    "rounded-lg border py-1 text-[11.5px] font-semibold transition-colors",
                    mode === m.id
                      ? "border-accent bg-accent-soft text-accent-text"
                      : "border-border bg-surface text-text-2 hover:text-text",
                  )}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-text-3">风控策略版本</label>
            <select
              value={resolvedPolicyId}
              onChange={(e) => setPolicyId(e.target.value)}
              className="h-8 w-full rounded-lg border border-border bg-surface px-2.5 text-[12px] text-text focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              {policies.length === 0 ? (
                <option value="">暂无可用风控策略</option>
              ) : (
                policies.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.policy_name} (v{p.version_no})
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-text-3">资金池</label>
            <select
              value={resolvedPoolId}
              onChange={(e) => setPoolId(e.target.value)}
              className="h-8 w-full rounded-lg border border-border bg-surface px-2.5 text-[12px] text-text focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              {pools.length === 0 ? (
                <option value="">暂无可用资金池</option>
              ) : (
                pools.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.pool_type} · {p.total_budget.toLocaleString()} {p.currency})
                  </option>
                ))
              )}
            </select>
          </div>

          <VoltButton
            size="sm"
            variant="primary"
            className="w-full"
            disabled={!resolvedPolicyId || !resolvedPoolId || !latestVersionId || createBinding.isPending}
            onClick={() => void handleBind()}
          >
            {createBinding.isPending ? "绑定中…" : "确认绑定"}
          </VoltButton>
        </div>
      </SmoothCollapse>
    </div>
  );
}

/**
 * 策略审计活动流（消费后端 WorkspaceSnapshotResponse.activity，过去被完全丢弃！）
 */
export function StrategyActivityFeed({ activities }: { activities: WorkspaceActivityItem[] }) {
  if (activities.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-surface/40 p-5 text-center text-[12px] text-text-3">
        暂无策略操作审计记录（保存版本、克隆、绑定资金池与归档操作都会自动记入）。
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex items-center gap-1.5 border-b border-border bg-surface/55 px-4 py-2.5 text-[12px] font-semibold text-text">
        <Activity className="size-3.5 text-accent-text" />
        <span>操作审计日志 ({activities.length})</span>
      </div>
      <div className="max-h-[340px] divide-y divide-border overflow-y-auto">
        {activities.map((a) => (
          <div key={a.id} className="px-4 py-2.5 text-[12px]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-text">{a.summary}</span>
              <span className="shrink-0 rounded bg-surface px-1.5 py-0.5 font-mono text-[11px] text-text-3">
                {a.kind}
              </span>
            </div>
            <div className="mt-1 font-mono text-[11px] text-text-3">
              {a.occurred_at ? new Date(a.occurred_at).toLocaleString("zh-CN", { hour12: false }) : "—"}
              {a.actor ? ` · ${a.actor}` : ""}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
