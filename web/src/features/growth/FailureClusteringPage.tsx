import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Grid3x3, Save, Wand2 } from "lucide-react";
import CountUp from "@/components/CountUp";
import { PageHeader } from "@/components/shell/PageHeader";
import { VoltButton } from "@/components/shell/VoltButton";
import { VoltCard } from "@/components/shell/VoltCard";
import { MetricTileGrid } from "@/components/shell/MetricTile";
import { FadeIn } from "@/components/effects/FadeIn";
import {
  useFailureClustering,
  useGenerateShadowFromCluster,
  useRegimeMatrix,
  useSaveFailureClusters,
} from "@/lib/hooks";
import { useToast } from "@/lib/toast";
import { cn } from "@/lib/utils";

const fmt2 = (v: number) =>
  v.toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function severityTone(s: string): string {
  const k = s.toLowerCase();
  if (k === "low") return "bg-bull-soft text-bull";
  if (k === "medium") return "bg-warn/12 text-warn";
  return "bg-bear-soft text-bear";
}

export default function FailureClusteringPage() {
  const { notify } = useToast();
  const navigate = useNavigate();
  const { data } = useFailureClustering();
  const { data: regimeMatrix } = useRegimeMatrix();
  const saveClusters = useSaveFailureClusters();
  const generateShadow = useGenerateShadowFromCluster();
  const [draftMsg, setDraftMsg] = useState("");
  const [errMsg, setErrMsg] = useState("");

  const regimeRows = Array.isArray((regimeMatrix as Record<string, unknown> | undefined)?.regime_matrix)
    ? ((regimeMatrix as Record<string, unknown>).regime_matrix as Array<Record<string, unknown>>)
    : [];
  const regimeEntries =
    regimeRows.length > 0
      ? regimeRows.map(
          (row, idx) =>
            [
              `${String(row.regime ?? "UNKNOWN")} · ${String(row.failure_type ?? `#${idx}`)}`,
              `${Number(row.count ?? 0)} 笔 · ${Number(row.total_loss ?? 0).toFixed(2)}`,
            ] as [string, string]
        )
      : Object.entries((regimeMatrix?.matrix as Record<string, unknown>) ?? {}).map(
          ([k, v]) => [k, typeof v === "object" ? JSON.stringify(v) : String(v)] as [string, string]
        );

  return (
    <div className="w-full space-y-4 px-5 py-4 xl:px-7 2xl:px-8">
      <FadeIn index={0}>
        <PageHeader
          eyebrow="FAILURE CLUSTERING"
          title="失败聚类"
          subtitle="把亏损交易聚成可修复的失败模式 · 一键生成影子策略补丁 · 市场体制归因矩阵"
          trailing={
            <VoltButton
              size="sm"
              variant="primary"
              disabled={saveClusters.isPending}
              onClick={() =>
                saveClusters.mutate(
                  { clusters: data?.clusters ?? [] },
                  {
                    onSuccess: (res) => {
                      const r = (res ?? {}) as Record<string, unknown>;
                      if (r.status === "no_trades" || r.status === "no_failures" || Number(r.clusters_saved ?? 0) === 0) {
                        notify("无可保存聚类", "当前缺少带标签的已结算亏损交易，完成更多复盘交易后可持久化聚类", "amber");
                      } else {
                        notify("聚类快照已保存", `已写入 ${String(r.clusters_saved)} 个聚类`, "bull");
                      }
                    },
                    onError: (e) => notify("保存失败", e instanceof Error ? e.message : "请重试", "bear"),
                  }
                )
              }
            >
              <Save className="size-3.5" /> 保存聚类快照
            </VoltButton>
          }
        />
      </FadeIn>

      <FadeIn index={1}>
        <MetricTileGrid
          columns={3}
          tiles={[
            { label: "亏损交易", value: <CountUp to={data?.total_loss_trades ?? 0} from={0} />, color: "var(--bear)", icon: <Grid3x3 /> },
            { label: "亏损总额", value: fmt2(data?.total_loss_amount ?? 0), color: "var(--bear)" },
            { label: "失败模式", value: <CountUp to={data?.clusters.length ?? 0} from={0} />, color: "var(--accent-text)" },
          ]}
        />
      </FadeIn>

      <FadeIn index={2}>
        {(data?.clusters ?? []).length === 0 ? (
          <VoltCard className="flex flex-col items-center gap-3 py-16">
            <Grid3x3 className="size-8 text-accent-text" />
            <div className="text-[15px] font-semibold text-text">暂无失败聚类</div>
            <div className="text-[13px] text-text-2">积累足够亏损交易后，聚类引擎会自动识别可修复的失败模式。</div>
          </VoltCard>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            {data!.clusters.map((c) => (
              <VoltCard key={c.cluster_name} className="p-5">
                <div className="flex items-center gap-2.5">
                  <span className="font-semibold text-text">{c.label || c.cluster_name}</span>
                  <span className={cn("ml-auto rounded-full px-2.5 py-0.5 text-[11px] font-semibold", severityTone(c.severity))}>
                    {c.severity}
                  </span>
                </div>
                <div className="mt-3 flex gap-6 font-mono text-[12px]">
                  <span className="text-text-2">{c.trade_count} 笔</span>
                  <span className="tnum text-bear">-{fmt2(Math.abs(c.total_loss))}</span>
                  <span className="tnum text-text-3">均 {fmt2(c.avg_loss_pct)}%</span>
                </div>
                {c.suggested_fix && (
                  <div className="mt-3 rounded-xl bg-accent-soft px-3.5 py-2 text-[12px] text-accent-text">
                    建议：{c.suggested_fix}
                  </div>
                )}
                <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                  {c.cluster_id ? (
                    <VoltButton
                      size="sm"
                      variant="primary"
                      disabled={generateShadow.isPending}
                      onClick={() => {
                        setErrMsg("");
                        setDraftMsg("");
                        generateShadow.mutate(c.cluster_id!, {
                          onSuccess: (draft) => {
                            const text = `已由聚类「${c.label || c.cluster_name}」生成影子补丁草案 (${draft.id.slice(0, 8)}…)`;
                            setDraftMsg(text);
                            notify("影子补丁草案已生成", text, "bull");
                          },
                          onError: (e) => {
                            const err = (e as Error).message;
                            setErrMsg(err);
                            notify("生成失败", err, "bear");
                          },
                        });
                      }}
                    >
                      <Wand2 className="size-3.5" />
                      生成影子补丁草案
                    </VoltButton>
                  ) : (
                    <span className="text-[11px] text-text-3">仅持久化聚类可生成补丁</span>
                  )}
                  <VoltButton
                    size="sm"
                    variant="ghost"
                    onClick={() => navigate("/factory?view=evolve&sub=shadow")}
                  >
                    策略优化
                    <ArrowRight className="size-3.5" />
                  </VoltButton>
                </div>
              </VoltCard>
            ))}
          </div>
        )}
        {(draftMsg || errMsg) && (
          <div
            className={cn(
              "mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-[12px]",
              errMsg
                ? "border-bear/35 bg-bear-soft text-bear"
                : "border-bull/35 bg-bull-soft text-bull"
            )}
          >
            <span>{errMsg || draftMsg}</span>
            {draftMsg && (
              <VoltButton size="sm" variant="ghost" onClick={() => navigate("/factory?view=evolve&sub=shadow")}>
                去校验并回测
                <ArrowRight className="size-3.5" />
              </VoltButton>
            )}
          </div>
        )}
      </FadeIn>

      <FadeIn index={3}>
        <VoltCard className="p-5">
          <div className="mb-3 font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-text-2">
            市场体制亏损归因矩阵 (Regime Matrix)
          </div>
          {regimeEntries.length === 0 ? (
            <div className="text-xs text-text-3">暂无体制分布数据。</div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {regimeEntries.map(([regime, val]) => (
                <div key={regime} className="rounded-xl border border-border bg-surface p-3 font-mono text-xs">
                  <div className="text-text-3">{regime}</div>
                  <div className="tnum mt-1 font-bold text-accent-text">{val}</div>
                </div>
              ))}
            </div>
          )}
        </VoltCard>
      </FadeIn>
    </div>
  );
}
