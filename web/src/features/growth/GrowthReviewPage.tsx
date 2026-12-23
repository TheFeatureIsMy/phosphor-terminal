import { useState } from "react";
import { BarChart3, Sparkles, TrendingUp, Wand2 } from "lucide-react";
import BorderGlow from "@/components/BorderGlow";
import CountUp from "@/components/CountUp";
import SpecularButton from "@/components/SpecularButton";
import { PageHeader } from "@/components/shell/PageHeader";
import { VoltButton } from "@/components/shell/VoltButton";
import { VoltCard } from "@/components/shell/VoltCard";
import { FadeIn } from "@/components/effects/FadeIn";
import {
  useCreateDailyReview,
  useGenerateCandidateFromReport,
  useGrowthReports,
  useShapFeatures,
  useSignalValidity,
} from "@/lib/hooks";
import { useToast } from "@/lib/toast";
import { cn } from "@/lib/utils";

const fmt2 = (v: number) =>
  v.toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function GrowthReviewPage() {
  const { notify } = useToast();
  const { data: reports } = useGrowthReports();
  const { data: shap } = useShapFeatures();
  const { data: validity } = useSignalValidity();
  const createReview = useCreateDailyReview();
  const generateCand = useGenerateCandidateFromReport();
  const [msg, setMsg] = useState("");

  const handleGenerate = () => {
    setMsg("");
    createReview.mutate(7, {
      onSuccess: () => {
        setMsg("每日复盘已生成");
        notify("成长复盘已生成", "近 7 日交易归因分析已写入列表", "bull");
      },
      onError: (e) => setMsg(e instanceof Error ? e.message : "生成失败"),
    });
  };

  const shapList = Array.isArray(shap?.features) ? (shap.features as Array<Record<string, unknown>>) : [];

  return (
    <div className="w-full space-y-3.5 px-5 py-3.5 xl:px-7 2xl:px-8">
      <FadeIn index={0}>
        <PageHeader
          eyebrow="GROWTH REVIEW"
          title="成长复盘"
          subtitle="每日复盘与运行复盘报告 · SHAP 归因与信号有效性追踪"
          trailing={
            <SpecularButton size="sm" tint="#e5a93c" tintOpacity={0.3} onClick={handleGenerate} disabled={createReview.isPending}>
              <Sparkles className="size-3.5" />
              {createReview.isPending ? "生成中…" : "生成每日复盘"}
            </SpecularButton>
          }
        />
      </FadeIn>

      {msg && (
        <FadeIn index={1}>
          <div className="rounded-lg bg-accent-soft px-3 py-2 text-[12px] font-medium text-accent-text">
            {msg}
          </div>
        </FadeIn>
      )}

      {/* SHAP + 信号有效性洞察 */}
      <FadeIn index={2}>
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          <VoltCard spotlight className="p-5">
            <div className="mb-3 flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
              <BarChart3 className="size-4 text-accent-text" />
              SHAP 特征贡献归因
            </div>
            {shapList.length === 0 ? (
              <div className="text-xs text-text-3">积累交易并运行归因后，特征贡献权重将显示在这里。</div>
            ) : (
              <div className="space-y-2">
                {shapList.slice(0, 5).map((f, i) => (
                  <div key={i} className="flex items-center justify-between font-mono text-xs">
                    <span className="text-text-2">{String(f.feature ?? f.name ?? `feature_${i}`)}</span>
                    <span className="text-accent-text">{Number(f.importance ?? f.value ?? 0).toFixed(3)}</span>
                  </div>
                ))}
              </div>
            )}
          </VoltCard>

          <VoltCard spotlight className="p-5">
            <div className="mb-3 flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
              <TrendingUp className="size-4 text-bull" />
              信号来源有效性统计
            </div>
            <div className="grid grid-cols-3 gap-3 text-xs">
              {(() => {
                const sources = Array.isArray((validity as Record<string, unknown> | undefined)?.sources)
                  ? ((validity as Record<string, unknown>).sources as Array<{ name?: string; accuracy?: number; total?: number }>)
                  : [];
                const totalSample = sources.reduce((acc, s) => acc + Number(s.total ?? 0), 0);
                const weightedHits = sources.reduce((acc, s) => acc + Number(s.accuracy ?? 0) * Number(s.total ?? 0), 0);
                const avgAcc = totalSample > 0 ? weightedHits / totalSample : null;
                return (
                  <>
                    <div>
                      <div className="font-mono text-[11px] text-text-3">总样本</div>
                      <div className="tnum mt-1 font-display text-[18px] font-bold text-text">
                        {totalSample || Number(validity?.total_signals ?? validity?.total ?? 0)}
                      </div>
                    </div>
                    <div>
                      <div className="font-mono text-[11px] text-text-3">综合命中率</div>
                      <div className="tnum mt-1 font-display text-[18px] font-bold text-bull">
                        {avgAcc != null
                          ? `${(avgAcc * 100).toFixed(1)}%`
                          : validity?.hit_rate != null
                            ? `${(Number(validity.hit_rate) * 100).toFixed(1)}%`
                            : "—"}
                      </div>
                    </div>
                    <div>
                      <div className="font-mono text-[11px] text-text-3">信号源数</div>
                      <div className="tnum mt-1 font-display text-[18px] font-bold text-accent-text">
                        {sources.length > 0 ? sources.length : "—"}
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>
          </VoltCard>
        </div>
      </FadeIn>

      <FadeIn index={3}>
        {(reports ?? []).length === 0 ? (
          <VoltCard className="flex flex-col items-center gap-3 py-16">
            <TrendingUp className="size-8 text-accent-text" />
            <div className="text-[15px] font-semibold text-text">暂无复盘报告</div>
            <div className="text-[13px] text-text-2">完成交易运行后,复盘引擎会在这里生成报告。也可以手动生成一份近 7 日的复盘。</div>
            <VoltButton size="sm" onClick={handleGenerate} disabled={createReview.isPending}>
              <Sparkles className="size-3.5" />
              {createReview.isPending ? "生成中…" : "生成每日复盘"}
            </VoltButton>
          </VoltCard>
        ) : (
          <div className="space-y-3.5">
            {reports!.map((r, idx) => {
              const m = r.metrics;
              const pnl = m.total_pnl ?? 0;
              const cardBody = (
                <div className="obsidian-hairline p-[22px]">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="rounded-md bg-accent-soft px-2 py-0.5 font-mono text-[11px] font-semibold text-accent-text">
                      {r.report_type}
                    </span>
                    <span className="font-mono text-[11px] text-text-3">
                      {r.period_start ? new Date(r.period_start).toLocaleDateString("zh-CN") : "—"}
                      {" → "}
                      {r.period_end ? new Date(r.period_end).toLocaleDateString("zh-CN") : "—"}
                    </span>
                    <span className={cn(
                      "tnum ml-auto font-display text-[20px] font-bold",
                      pnl >= 0 ? "text-bull" : "text-bear"
                    )}>
                      {pnl >= 0 ? "+" : ""}<CountUp to={pnl} from={0} decimals={2} />
                    </span>
                    <VoltButton
                      size="sm"
                      variant="secondary"
                      icon={<Wand2 />}
                      disabled={generateCand.isPending}
                      onClick={() =>
                        generateCand.mutate(r.id, {
                          onSuccess: () => notify("优化候选已生成", "请前往「策略优化」查看候选 DSL", "bull"),
                          onError: (e) => notify("生成候选失败", e instanceof Error ? e.message : "请确认报告状态", "bear"),
                        })
                      }
                    >
                      生成优化候选
                    </VoltButton>
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-6">
                    {[
                      { k: "总交易", v: `${m.total_trades ?? 0}` },
                      { k: "胜率", v: `${fmt2((m.win_rate ?? 0) * 100)}%` },
                      { k: "盈亏比", v: fmt2(m.profit_factor ?? 0) },
                      { k: "最大回撤", v: `${fmt2(m.max_drawdown_pct ?? 0)}%` },
                      { k: "最佳单笔", v: `${fmt2(m.best_trade_pct ?? 0)}%` },
                      { k: "最差单笔", v: `${fmt2(m.worst_trade_pct ?? 0)}%` },
                    ].map((it) => (
                      <div key={it.k}>
                        <div className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-text-3">{it.k}</div>
                        <div className="tnum mt-0.5 font-display text-[16px] font-bold text-text">{it.v}</div>
                      </div>
                    ))}
                  </div>
                </div>
              );

              return idx === 0 ? (
                <BorderGlow key={r.id} glowColor={pnl >= 0 ? "152 80 43" : "353 84 60"} backgroundColor="#0f1218" borderRadius={12}>
                  {cardBody}
                </BorderGlow>
              ) : (
                <VoltCard key={r.id} spotlight>{cardBody}</VoltCard>
              );
            })}
          </div>
        )}
      </FadeIn>
    </div>
  );
}
