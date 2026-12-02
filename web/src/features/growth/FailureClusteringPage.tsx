import { Grid3x3, Save } from "lucide-react";
import CountUp from "@/components/CountUp";
import GlareHover from "@/components/GlareHover";
import SpecularButton from "@/components/SpecularButton";
import { PageHeader } from "@/components/shell/PageHeader";
import { VoltCard } from "@/components/shell/VoltCard";
import { MetricTileGrid } from "@/components/shell/MetricTile";
import { FadeIn } from "@/components/effects/FadeIn";
import { useFailureClustering, useRegimeMatrix, useSaveFailureClusters } from "@/lib/hooks";
import { useToast } from "@/lib/toast";

const fmt2 = (v: number) =>
  v.toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function severityTone(s: string): string {
  const k = s.toLowerCase();
  if (k === "low") return "var(--bull)";
  if (k === "medium") return "var(--warn)";
  return "var(--bear)";
}

export default function FailureClusteringPage() {
  const { notify } = useToast();
  const { data } = useFailureClustering();
  const { data: regimeMatrix } = useRegimeMatrix();
  const saveClusters = useSaveFailureClusters();

  const regimeEntries = Object.entries((regimeMatrix?.matrix as Record<string, unknown>) ?? {});

  return (
    <div className="mx-auto w-full max-w-[1340px] space-y-4 px-7 py-6">
      <FadeIn index={0}>
        <PageHeader
          eyebrow="FAILURE CLUSTERING"
          title="失败聚类"
          subtitle="把亏损交易聚成可修复的失败模式 · 市场体制亏损归因矩阵"
          trailing={
            <SpecularButton
              size="sm"
              tint="#e5a93c"
              tintOpacity={0.28}
              disabled={saveClusters.isPending}
              onClick={() =>
                saveClusters.mutate(
                  { clusters: data?.clusters ?? [] },
                  {
                    onSuccess: () => notify("聚类快照已保存", "可用于后续策略优化与归因对比", "bull"),
                    onError: (e) => notify("保存失败", e instanceof Error ? e.message : "请重试", "bear"),
                  }
                )
              }
            >
              <Save className="size-3.5" /> 保存聚类快照
            </SpecularButton>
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
            <div className="text-[13px] text-text-2">积累足够亏损交易后,聚类引擎会识别失败模式。</div>
          </VoltCard>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            {data!.clusters.map((c) => (
              <GlareHover
                key={c.cluster_name}
                width="100%"
                height="auto"
                borderRadius="12px"
                background="#0f1218"
                borderColor="rgba(255,255,255,0.08)"
                glareColor="#ef455a"
                glareOpacity={0.14}
              >
                <div className="obsidian-hairline w-full p-5">
                  <div className="flex items-center gap-2.5">
                    <span className="font-semibold text-text">{c.label || c.cluster_name}</span>
                    <span
                      className="ml-auto rounded-md px-2 py-0.5 text-[11px] font-semibold"
                      style={{
                        color: severityTone(c.severity),
                        background: `color-mix(in srgb, ${severityTone(c.severity)} 12%, transparent)`,
                      }}
                    >
                      {c.severity}
                    </span>
                  </div>
                  <div className="mt-3 flex gap-6 font-mono text-[12px]">
                    <span className="text-text-2">{c.trade_count} 笔</span>
                    <span className="tnum text-bear">-{fmt2(Math.abs(c.total_loss))}</span>
                    <span className="tnum text-text-3">均 {fmt2(c.avg_loss_pct)}%</span>
                  </div>
                  {c.suggested_fix && (
                    <div className="mt-3 rounded-lg bg-accent-soft px-3 py-2 text-[12px] text-accent-text">
                      建议：{c.suggested_fix}
                    </div>
                  )}
                </div>
              </GlareHover>
            ))}
          </div>
        )}
      </FadeIn>

      {/* Regime Matrix */}
      <FadeIn index={3}>
        <VoltCard className="p-5">
          <div className="mb-3 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
            市场体制亏损归因矩阵 (Regime Matrix)
          </div>
          {regimeEntries.length === 0 ? (
            <div className="text-xs text-text-3">暂无体制分布数据。</div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {regimeEntries.map(([regime, val]) => (
                <div key={regime} className="rounded-lg border border-white/[0.08] bg-[#121620] p-3 font-mono text-xs">
                  <div className="text-text-3">{regime}</div>
                  <div className="mt-1 font-bold text-[#e5a93c]">{JSON.stringify(val)}</div>
                </div>
              ))}
            </div>
          )}
        </VoltCard>
      </FadeIn>
    </div>
  );
}
