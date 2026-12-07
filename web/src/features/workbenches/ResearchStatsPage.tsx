import { lazy, Suspense, useState } from "react";
import { Award, Brain, Cpu, Flame, Radio } from "lucide-react";
import BorderGlow from "@/components/BorderGlow";
import CountUp from "@/components/CountUp";
import FuseButton from "@/components/FuseButton";
import GlareHover from "@/components/GlareHover";
import LatticeLoader from "@/components/LatticeLoader";
import RubberSegment from "@/components/RubberSegment";
import SpecularButton from "@/components/SpecularButton";
import StatusMark from "@/components/StatusMark";
import { VoltCard } from "@/components/shell/VoltCard";
import { WorkbenchEmbedProvider } from "@/components/shell/WorkbenchSection";
import {
  useClosePaperSignal,
  useManipulationTrainingStats,
  usePaperSignalPositions,
  useRefreshPaperPositions,
  useSignalSourceStats,
  useTrainManipulationModel,
} from "@/lib/hooks";
import { useToast } from "@/lib/toast";
import { useZenMode } from "@/lib/zen";
import { useTheme } from "@/theme/ThemeProvider";
import { useUrlTab, WorkbenchTabBar } from "./WorkbenchTabs";

const SignalCenterPage = lazy(() =>
  import("@/features/signal-center").then((m) => ({ default: m.SignalCenterPage }))
);
const AIResearchRoomPage = lazy(() =>
  import("@/features/ai-studio").then((m) => ({ default: m.AIResearchRoomPage }))
);
const AgentPlatformPage = lazy(() =>
  import("@/features/agent-platform").then((m) => ({ default: m.AgentPlatformPage }))
);
const MarketSentimentPage = lazy(() =>
  import("@/features/sentiment").then((m) => ({ default: m.MarketSentimentPage }))
);

const TABS = ["signals", "ai", "sentiment"] as const;

function ResearchLoader() {
  return (
    <div className="flex justify-center py-20">
      <LatticeLoader pattern="orbit" color="#e5a93c" label="LOADING RESEARCH" />
    </div>
  );
}

export default function ResearchStatsPage() {
  const { notify } = useToast();
  const { zenMode } = useZenMode();
  const { isDark } = useTheme();
  const [tab, setTab] = useUrlTab("signals", TABS);
  const [aiMode, setAiMode] = useState<"studio" | "agents">("studio");
  const { data: stats } = useSignalSourceStats();
  const { data: paperResp } = usePaperSignalPositions(undefined, true);
  const { data: mlStats } = useManipulationTrainingStats();
  const closePaper = useClosePaperSignal();
  const refreshPaper = useRefreshPaperPositions();
  const trainMl = useTrainManipulationModel();

  const sampleCount = Number(mlStats?.total_samples ?? 0);
  const minSamples = Number(mlStats?.ml_model_status?.min_samples ?? 20);
  const mlProgressPct = Math.min(100, Math.round((sampleCount / Math.max(1, minSamples)) * 100));

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <WorkbenchTabBar
        eyebrow="RESEARCH"
        title="投研与战绩"
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "signals", label: "信号中心 & Paper 战绩榜", badge: stats?.total_positions ?? 0, icon: Radio },
          { id: "ai", label: "AI 投研室 & 定时猎手", icon: Brain },
          { id: "sentiment", label: "市场情绪 & ML 模型训练", icon: Flame },
        ]}
        trailing={
          tab === "ai" ? (
            <RubberSegment
              items={[
                { value: "studio", label: "投研辩论 / 因子 / RAG" },
                { value: "agents", label: "定时猎手 Agents" },
              ]}
              value={aiMode}
              onChange={(v) => setAiMode(v as "studio" | "agents")}
              size="sm"
              trackColor={isDark ? "#141821" : "#f0f2f5"}
              thumbColor={isDark ? "#e5a93c" : "#c26d0b"}
              textColor={isDark ? "#949ba6" : "#475569"}
              activeTextColor={isDark ? "#08090c" : "#ffffff"}
            />
          ) : undefined
        }
      />

      <WorkbenchEmbedProvider>
        <Suspense fallback={<ResearchLoader />}>
          {tab === "signals" && (
            <div className="pb-6">
              {!zenMode && (
                <div className="w-full px-5 pt-4 xl:px-7 2xl:px-8">
                  <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
                    <BorderGlow
                      borderRadius={14}
                      glowColor="40 85 58"
                      colors={["#e5a93c", "#14c878", "#f5c96e"]}
                      glowIntensity={0.38}
                      backgroundColor="var(--card)"
                    >
                      <div className="p-4">
                        <div className="mb-2.5 flex items-center justify-between">
                          <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-text-2">
                            <Award className="size-3.5 text-accent-text" />
                            信号源 Paper 真实胜率榜
                          </div>
                          <span className="font-mono text-[11px] text-text-3">
                            总跟踪 <CountUp to={stats?.total_positions ?? 0} from={0} /> 笔
                          </span>
                        </div>
                        {(stats?.sources ?? []).length === 0 ? (
                          <p className="text-[12px] text-text-3">
                            暂无模拟观察记录，点击下方信号列表「Paper 观察」即可累计真实胜率与盈亏归因。
                          </p>
                        ) : (
                          <div className="divide-y divide-border font-mono text-[12px]">
                            {stats!.sources.map((s) => (
                              <div key={s.source_type} className="flex items-center justify-between py-2">
                                <div>
                                  <div className="font-semibold text-text">{s.source_type}</div>
                                  <div className="text-[10.5px] text-text-3">
                                    总 {s.total} · 在跑 {s.open} · 已平 {s.closed}
                                  </div>
                                </div>
                                <div className="text-right">
                                  <div className="font-semibold text-accent-text">胜率 {s.win_rate_pct.toFixed(1)}%</div>
                                  <div className={s.total_pnl_usdt >= 0 ? "text-bull" : "text-bear"}>
                                    {s.total_pnl_usdt >= 0 ? "+" : ""}${s.total_pnl_usdt.toFixed(2)}
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </BorderGlow>

                    <VoltCard spotlight className="p-4">
                      <div className="mb-2.5 flex items-center justify-between">
                        <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-text-2">
                          信号 Paper 模拟持仓明细 ({paperResp?.positions.length ?? 0})
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={refreshPaper.isPending}
                            onClick={() =>
                              refreshPaper.mutate(undefined, {
                                onSuccess: (r) =>
                                  notify("Paper 盯盘已刷新", `更新 ${r.updated} · 自动平仓 ${r.closed}`, "bull"),
                              })
                            }
                            className="rounded border border-border bg-surface px-2 py-0.5 font-mono text-[10px] text-text-2 transition hover:border-accent/45 hover:text-text"
                          >
                            {refreshPaper.isPending ? "盯盘中…" : "实时刷新"}
                          </button>
                          <StatusMark
                            status={(paperResp?.positions ?? []).some((p) => p.status === "open") ? "running" : "done"}
                            size={12}
                            color="var(--accent)"
                          />
                        </div>
                      </div>
                      {(paperResp?.positions ?? []).length === 0 ? (
                        <p className="text-[12px] text-text-3">
                          尚无模拟建仓，可在作战终端右侧行动轨或下方信号列表中开启跟踪。
                        </p>
                      ) : (
                        <div className="max-h-[210px] divide-y divide-border overflow-y-auto font-mono text-[11.5px]">
                          {paperResp!.positions.slice(0, 12).map((p) => (
                            <div key={p.id} className="flex items-center justify-between gap-2 py-2">
                              <div>
                                <span className="font-semibold text-text">{p.symbol}</span>
                                <span className="ml-2 text-text-3">
                                  {p.side.toUpperCase()} @ {p.entry_price}
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className={p.pnl_pct >= 0 ? "text-bull" : "text-bear"}>
                                  {p.pnl_pct >= 0 ? "+" : ""}
                                  {p.pnl_pct.toFixed(2)}%
                                </span>
                                {p.status === "open" ? (
                                  <FuseButton
                                    size="sm"
                                    label="平仓"
                                    undoLabel="撤回"
                                    doneLabel="已平"
                                    color="var(--accent-text)"
                                    background="var(--card)"
                                    fuseColor="var(--accent)"
                                    undoWindow={1800}
                                    commitOn="fuseEnd"
                                    disabled={closePaper.isPending}
                                    onCommit={() =>
                                      closePaper.mutate(
                                        { signalId: p.signal_id },
                                        {
                                          onSuccess: () => notify("模拟持仓已结算", `${p.symbol} 胜率统计已同步更新`, "bull"),
                                          onError: (e) => notify("平仓失败", e instanceof Error ? e.message : "请重试", "bear"),
                                        }
                                      )
                                    }
                                  />
                                ) : (
                                  <span className="rounded border border-border bg-surface px-1.5 py-0.5 text-[10px] text-text-3">
                                    {p.exit_reason ?? "已平仓"}
                                  </span>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </VoltCard>
                  </div>
                </div>
              )}
              <SignalCenterPage />
            </div>
          )}

          {tab === "ai" && (
            <div className="pb-6">
              {aiMode === "studio" ? <AIResearchRoomPage /> : <AgentPlatformPage />}
            </div>
          )}

          {tab === "sentiment" && (
            <div className="space-y-3 pb-6">
              <MarketSentimentPage />
              <div className="w-full px-5 xl:px-7 2xl:px-8">
                <GlareHover
                  width="100%"
                  height="auto"
                  borderRadius="14px"
                  background="var(--card)"
                  borderColor="var(--border)"
                  glareColor="var(--accent)"
                  glareOpacity={0.14}
                >
                  <div className="flex flex-wrap items-center justify-between gap-4 p-5">
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-text-2">
                        <Cpu className="size-3.5 text-accent-text" />
                        操纵阶段预测 ML 模型 (LightGBM / GBDT)
                      </div>
                      <div className="font-mono text-[12px] text-text-3">
                        当前持久化样本: <span className="font-semibold text-accent-text">{sampleCount}</span> / {minSamples} ·
                        状态:{" "}
                        <span className={mlStats?.ml_model_status?.is_trained ? "text-bull" : "text-text-2"}>
                          {mlStats?.ml_model_status?.is_trained
                            ? `${mlStats.ml_model_status.model_type} 已训练`
                            : "规则推理兜底"}
                        </span>
                      </div>
                      <div className="h-1.5 w-full max-w-md overflow-hidden rounded-full bg-surface-2">
                        <div
                          className="h-full rounded-full bg-accent transition-[width] duration-500"
                          style={{ width: `${mlProgressPct}%` }}
                        />
                      </div>
                    </div>
                    <SpecularButton
                      size="sm"
                      tint="#e5a93c"
                      tintOpacity={0.3}
                      disabled={trainMl.isPending}
                      onClick={() =>
                        trainMl.mutate(undefined, {
                          onSuccess: (r) =>
                            notify(
                              r.trained ? "ML 模型训练完成" : "样本未达训练门槛",
                              r.trained
                                ? `${r.model_type} (${r.sample_count} 样本) 已启用`
                                : `当前 ${r.sample_count}/${r.min_samples} 条有效样本，继续使用规则推理兜底`,
                              r.trained ? "bull" : "amber"
                            ),
                          onError: (e) => notify("训练失败", e instanceof Error ? e.message : "请求异常", "bear"),
                        })
                      }
                    >
                      <Cpu className="size-3.5" />
                      {trainMl.isPending ? "训练中…" : "训练阶段预测模型"}
                    </SpecularButton>
                  </div>
                </GlareHover>
              </div>
            </div>
          )}
        </Suspense>
      </WorkbenchEmbedProvider>
    </div>
  );
}
