import { lazy, Suspense } from "react";
import { Award, Cpu } from "lucide-react";
import { VoltButton } from "@/components/shell/VoltButton";
import { VoltCard } from "@/components/shell/VoltCard";
import {
  useClosePaperSignal,
  useManipulationTrainingStats,
  usePaperSignalPositions,
  useSignalSourceStats,
  useTrainManipulationModel,
} from "@/lib/hooks";
import { WorkbenchTabBar, useUrlTab } from "./WorkbenchTabs";

const SignalCenterPage = lazy(() =>
  import("@/features/signal-center").then((m) => ({ default: m.SignalCenterPage })),
);
const AIResearchRoomPage = lazy(() =>
  import("@/features/ai-studio").then((m) => ({ default: m.AIResearchRoomPage })),
);
const AgentPlatformPage = lazy(() =>
  import("@/features/agent-platform").then((m) => ({ default: m.AgentPlatformPage })),
);
const MarketSentimentPage = lazy(() =>
  import("@/features/sentiment").then((m) => ({ default: m.MarketSentimentPage })),
);

const TABS = ["signals", "ai", "sentiment"] as const;

export default function ResearchStatsPage() {
  const [tab, setTab] = useUrlTab("signals", TABS);
  const { data: stats } = useSignalSourceStats();
  const { data: paperResp } = usePaperSignalPositions(undefined, false);
  const { data: mlStats } = useManipulationTrainingStats();
  const closePaper = useClosePaperSignal();
  const trainMl = useTrainManipulationModel();

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <WorkbenchTabBar
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "signals", label: "信号中心 & Paper 战绩榜", badge: stats?.total_positions ?? 0 },
          { id: "ai", label: "AI 投研室 & 定时猎手" },
          { id: "sentiment", label: "市场情绪 & ML 模型训练" },
        ]}
      />
      <Suspense fallback={<div className="p-8 font-mono text-[12px] text-text-3">LOADING…</div>}>
        {tab === "signals" && (
          <div className="space-y-4 pb-10">
            <div className="mx-auto w-full max-w-[1340px] space-y-4 px-7 pt-6">
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <VoltCard className="p-5">
                  <div className="mb-3 flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-text-2">
                    <Award className="size-3.5 text-accent-text" />
                    信号源 Paper 真实胜率榜
                  </div>
                  {(stats?.sources ?? []).length === 0 ? (
                    <p className="text-[12px] text-text-3">暂无模拟观察记录，点击任意信号「Paper 观察」开始累计真实胜率与盈亏。</p>
                  ) : (
                    <div className="divide-y divide-border/50 font-mono text-[12px]">
                      {stats!.sources.map((s) => (
                        <div key={s.source_type} className="flex items-center justify-between py-2">
                          <div>
                            <div className="font-semibold text-text">{s.source_type}</div>
                            <div className="text-[10.5px] text-text-3">
                              总 {s.total} 笔 · 在跑 {s.open} · 已平 {s.closed}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-accent-text">胜率 {s.win_rate_pct.toFixed(1)}%</div>
                            <div className={s.total_pnl_usdt >= 0 ? "text-bull" : "text-bear"}>
                              {s.total_pnl_usdt >= 0 ? "+" : ""}${s.total_pnl_usdt.toFixed(2)}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </VoltCard>

                <VoltCard className="p-5">
                  <div className="mb-3 font-mono text-[11px] font-semibold uppercase tracking-wider text-text-2">
                    信号 Paper 模拟持仓明细 ({paperResp?.positions.length ?? 0})
                  </div>
                  {(paperResp?.positions ?? []).length === 0 ? (
                    <p className="text-[12px] text-text-3">尚无模拟建仓，可在作战终端或下方信号列表中开启跟踪。</p>
                  ) : (
                    <div className="max-h-[220px] divide-y divide-border/50 overflow-y-auto font-mono text-[11.5px]">
                      {paperResp!.positions.slice(0, 12).map((p) => (
                        <div key={p.id} className="flex items-center justify-between gap-2 py-2">
                          <div>
                            <span className="font-semibold text-text">{p.symbol}</span>
                            <span className="ml-2 text-text-3">{p.side.toUpperCase()} @ {p.entry_price}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className={p.pnl_pct >= 0 ? "text-bull" : "text-bear"}>
                              {p.pnl_pct >= 0 ? "+" : ""}{p.pnl_pct.toFixed(2)}%
                            </span>
                            {p.status === "open" ? (
                              <VoltButton
                                size="sm"
                                variant="secondary"
                                disabled={closePaper.isPending}
                                onClick={() => closePaper.mutate({ signalId: p.signal_id })}
                              >
                                平仓
                              </VoltButton>
                            ) : (
                              <span className="text-[10px] text-text-3">{p.exit_reason ?? "已平仓"}</span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </VoltCard>
              </div>
            </div>
            <SignalCenterPage />
          </div>
        )}

        {tab === "ai" && (
          <div className="space-y-2 pb-10">
            <AIResearchRoomPage />
            <AgentPlatformPage />
          </div>
        )}

        {tab === "sentiment" && (
          <div className="space-y-4 pb-10">
            <MarketSentimentPage />
            <div className="mx-auto w-full max-w-[1340px] px-7">
              <VoltCard className="flex flex-wrap items-center justify-between gap-3 p-5">
                <div>
                  <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-text-2">
                    <Cpu className="size-3.5 text-accent-text" />
                    操纵阶段预测 ML 模型 (LightGBM / GBDT)
                  </div>
                  <div className="mt-1 font-mono text-[12px] text-text-3">
                    当前持久化样本: {mlStats?.total_samples ?? 0} / {mlStats?.ml_model_status?.min_samples ?? 20} ·
                    状态: {mlStats?.ml_model_status?.is_trained ? `${mlStats.ml_model_status.model_type} 已训练` : "规则推理兜底"}
                  </div>
                </div>
                <VoltButton
                  size="sm"
                  disabled={trainMl.isPending}
                  onClick={() => trainMl.mutate()}
                >
                  {trainMl.isPending ? "训练中…" : "训练阶段预测模型"}
                </VoltButton>
              </VoltCard>
            </div>
          </div>
        )}
      </Suspense>
    </div>
  );
}
