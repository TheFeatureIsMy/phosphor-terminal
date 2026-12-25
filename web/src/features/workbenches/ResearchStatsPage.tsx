import { lazy, Suspense, useMemo, useState } from "react";
import { Award, Cpu } from "lucide-react";
import CountUp from "@/components/CountUp";
import { SymbolIcon } from "@/components/shell/SymbolIcon";
import { VoltButton } from "@/components/shell/VoltButton";
import { VoltCard } from "@/components/shell/VoltCard";
import { WorkbenchEmbedProvider } from "@/components/shell/WorkbenchSection";
import { formatExitReasonCn, formatPrice } from "@/lib/format";
import {
  useAdminProviders,
  useClosePaperSignal,
  useManipulationTrainingStats,
  usePaperSignalPositions,
  useRefreshPaperPositions,
  useSignalSourceStats,
  useTrainManipulationModel,
} from "@/lib/hooks";
import { useToast } from "@/lib/toast";
import { useZenMode } from "@/lib/zen";
import { cn } from "@/lib/utils";
import { ResearchTopBar, type ResearchTabId } from "./ResearchTopBar";
import { useUrlTab } from "./WorkbenchTabs";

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

const TABS: readonly ResearchTabId[] = ["signals", "ai", "agents", "sentiment"] as const;

const SOURCE_LABELS: Record<string, string> = {
  manipulation_radar: "反操纵雷达",
  manipulation: "反操纵雷达",
  ai_research: "AI 多智体投研",
  research: "AI 多智体投研",
  ai_studio: "AI 投研室",
  trading_agents: "AI 投研代理",
  tradingagents: "AI 投研代理",
  scanner: "全市场扫描器",
  market_scanner: "全市场扫描器",
  strategy_paper: "策略模拟盘",
  strategy: "策略信号",
  manual_combat: "作战终端自选",
  combat_terminal: "作战终端",
  signal_center: "信号中心",
  manual: "手动建仓",
  canvas: "可视化画布",
};

function formatSourceCn(src?: string | null): string {
  if (!src) return "未知来源";
  return SOURCE_LABELS[src.toLowerCase()] ?? src;
}

function ResearchLoader() {
  return (
    <div className="flex flex-1 items-center justify-center py-20">
      <div className="flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-[12.5px] font-medium text-text-2 shadow-card">
        <span className="size-2 animate-pulse rounded-full bg-accent" />
        <span>加载投研工作区…</span>
      </div>
    </div>
  );
}

export default function ResearchStatsPage() {
  const { notify } = useToast();
  const { zenMode } = useZenMode();
  const [tab, setTab] = useUrlTab<ResearchTabId>("signals", TABS);
  const [confirmCloseId, setConfirmCloseId] = useState<string | null>(null);
  const { data: stats } = useSignalSourceStats();
  const { data: paperResp } = usePaperSignalPositions(undefined, false);
  const { data: mlStats } = useManipulationTrainingStats();
  const { data: providers } = useAdminProviders();
  const closePaper = useClosePaperSignal();
  const refreshPaper = useRefreshPaperPositions();
  const trainMl = useTrainManipulationModel();

  const sampleCount = Number(mlStats?.total_samples ?? 0);
  const minSamples = Number(mlStats?.ml_model_status?.min_samples ?? 20);
  const mlProgressPct = Math.min(100, Math.round((sampleCount / Math.max(1, minSamples)) * 100));

  const openPositionsCount = useMemo(
    () => (paperResp?.positions ?? []).filter((p) => p.status === "open").length,
    [paperResp]
  );

  const activeLlmLabel = useMemo(() => {
    const llms = (providers ?? []).filter((p) => String(p.category) === "llm");
    const primary = llms.find((p) => p.enabled !== false && String(p.status) === "active") ?? llms[0];
    return primary ? String(primary.provider_name ?? primary.name ?? "") : null;
  }, [providers]);

  const handleRefreshPaper = () => {
    refreshPaper.mutate(undefined, {
      onSuccess: (r) =>
        notify("模拟盯盘已刷新", `在跑 ${r.open} · 更新 ${r.updated} · 自动平仓 ${r.closed}`, "bull"),
      onError: (e) => notify("刷新失败", e instanceof Error ? e.message : "请重试", "bear"),
    });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ResearchTopBar
        activeTab={tab}
        onChangeTab={setTab}
        totalPositions={stats?.total_positions ?? 0}
        openPositions={openPositionsCount}
        refreshingPaper={refreshPaper.isPending}
        onRefreshPaper={handleRefreshPaper}
        activeLlmLabel={activeLlmLabel}
        mlTrained={Boolean(mlStats?.ml_model_status?.is_trained)}
        mlSampleCount={sampleCount}
        mlMinSamples={minSamples}
      />

      <WorkbenchEmbedProvider>
        <Suspense fallback={<ResearchLoader />}>
          {tab === "signals" && (
            <div className="pb-6">
              {!zenMode && (
                <div className="w-full px-4 pt-4 lg:px-6">
                  <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
                    {/* Left: Signal Source Real Paper Scoreboard */}
                    <VoltCard className="p-4">
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-text-2">
                          <Award className="size-4 text-accent-text" />
                          <span>信号源 Paper 真实胜率榜</span>
                        </div>
                        <span className="tnum font-mono text-[11px] text-text-3">
                          总跟踪 <CountUp to={stats?.total_positions ?? 0} from={0} /> 笔
                        </span>
                      </div>
                      {(stats?.sources ?? []).length === 0 ? (
                        <div className="rounded-xl border border-dashed border-border bg-surface/60 px-4 py-6 text-center text-[12.5px] text-text-2">
                          暂无模拟观察记录，点击下方任意信号开启「模拟观察」即可累计各信号源真实胜率与盈亏归因。
                        </div>
                      ) : (
                        <div className="divide-y divide-border/70">
                          {stats!.sources.map((s) => {
                            const winPct = Math.min(100, Math.max(0, s.win_rate_pct));
                            return (
                              <div key={s.source_type} className="flex items-center justify-between gap-4 py-2.5">
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="truncate text-[13px] font-semibold text-text">
                                      {formatSourceCn(s.source_type)}
                                    </span>
                                    <span className="tnum shrink-0 font-mono text-[11px] text-text-3">
                                      总 {s.total} · 在跑 {s.open} · 已平 {s.closed}
                                    </span>
                                  </div>
                                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                                    <div
                                      className="h-full rounded-full bg-accent transition-all duration-300"
                                      style={{ width: `${Math.max(4, winPct)}%` }}
                                    />
                                  </div>
                                </div>
                                <div className="tnum shrink-0 text-right font-mono text-[12px]">
                                  <div className="font-semibold text-accent-text">
                                    胜率 {s.win_rate_pct.toFixed(1)}%
                                  </div>
                                  <div className={s.total_pnl_usdt >= 0 ? "text-bull" : "text-bear"}>
                                    {s.total_pnl_usdt >= 0 ? "+" : "-"}${Math.abs(s.total_pnl_usdt).toFixed(2)}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </VoltCard>

                    {/* Right: Live Paper Positions Watch */}
                    <VoltCard className="p-4">
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-text-2">
                          信号模拟持仓明细 ({paperResp?.positions.length ?? 0})
                        </span>
                        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-text-3">
                          <span
                            className={cn(
                              "size-2 rounded-full",
                              openPositionsCount > 0 ? "bg-bull" : "bg-text-3"
                            )}
                          />
                          <span>在跑 {openPositionsCount} 笔</span>
                        </span>
                      </div>
                      {(paperResp?.positions ?? []).length === 0 ? (
                        <div className="rounded-xl border border-dashed border-border bg-surface/60 px-4 py-6 text-center text-[12.5px] text-text-2">
                          尚无模拟建仓，可在作战终端或下方信号中枢中开启 72h 零资金模拟观察。
                        </div>
                      ) : (
                        <div className="max-h-[220px] divide-y divide-border/70 overflow-y-auto font-mono text-[12px]">
                          {paperResp!.positions.slice(0, 12).map((p) => (
                            <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                              <div className="flex min-w-0 items-center">
                                <SymbolIcon symbol={p.symbol} size="sm" className="mr-2" />
                                <span className="font-semibold text-text">{p.symbol}</span>
                                <span
                                  className={cn(
                                    "ml-2 rounded px-1.5 py-0.5 text-[11px] font-semibold",
                                    p.side.toLowerCase() === "short"
                                      ? "bg-bear-soft text-bear"
                                      : "bg-bull-soft text-bull"
                                  )}
                                >
                                  {p.side.toLowerCase() === "short" ? "做空" : "做多"}
                                </span>
                                <span className="tnum ml-2 text-[11.5px] text-text-3">
                                  @ {formatPrice(p.entry_price, p.symbol)}
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className={cn("tnum font-semibold", p.pnl_pct >= 0 ? "text-bull" : "text-bear")}>
                                  {p.pnl_pct >= 0 ? "+" : ""}
                                  {p.pnl_pct.toFixed(2)}%
                                </span>
                                {p.status === "open" ? (
                                  confirmCloseId === p.id ? (
                                    <div className="flex items-center gap-1">
                                      <VoltButton size="sm" variant="ghost" onClick={() => setConfirmCloseId(null)}>
                                        取消
                                      </VoltButton>
                                      <VoltButton
                                        size="sm"
                                        variant="danger"
                                        disabled={closePaper.isPending}
                                        onClick={() =>
                                          closePaper.mutate(
                                            { signalId: p.signal_id },
                                            {
                                              onSuccess: () => {
                                                setConfirmCloseId(null);
                                                notify("模拟持仓已结算", `${p.symbol} 胜率统计已同步更新`, "bull");
                                              },
                                              onError: (e) =>
                                                notify("平仓失败", e instanceof Error ? e.message : "请重试", "bear"),
                                            }
                                          )
                                        }
                                      >
                                        确认平仓
                                      </VoltButton>
                                    </div>
                                  ) : (
                                    <VoltButton size="sm" variant="secondary" onClick={() => setConfirmCloseId(p.id)}>
                                      平仓
                                    </VoltButton>
                                  )
                                ) : (
                                  <span className="rounded-full border border-border bg-surface px-2.5 py-0.5 text-[11px] text-text-2">
                                    {p.exit_reason ? formatExitReasonCn(p.exit_reason) : "已平仓"}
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
              <AIResearchRoomPage />
            </div>
          )}

          {tab === "agents" && (
            <div className="pb-6">
              <AgentPlatformPage />
            </div>
          )}

          {tab === "sentiment" && (
            <div className="space-y-4 pb-6">
              <MarketSentimentPage />
              <div className="w-full px-4 lg:px-6">
                <VoltCard className="flex flex-wrap items-center justify-between gap-4 p-5">
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-text-2">
                      <Cpu className="size-4 text-accent-text" />
                      <span>操纵阶段预测 ML 模型 (LightGBM / GBDT)</span>
                    </div>
                    <div className="font-mono text-[12px] text-text-2">
                      当前持久化样本：
                      <span className="tnum font-semibold text-accent-text">{sampleCount}</span> / {minSamples} ·
                      推理状态：{" "}
                      <span className={mlStats?.ml_model_status?.is_trained ? "font-semibold text-bull" : "text-text"}>
                        {mlStats?.ml_model_status?.is_trained
                          ? `${mlStats.ml_model_status.model_type} 已训练上线`
                          : "规则引擎兜底"}
                      </span>
                    </div>
                    <div className="h-2 w-full max-w-md overflow-hidden rounded-full bg-surface-2">
                      <div
                        className="h-full rounded-full bg-accent transition-[width] duration-500"
                        style={{ width: `${mlProgressPct}%` }}
                      />
                    </div>
                  </div>
                  <VoltButton
                    size="sm"
                    variant="primary"
                    loading={trainMl.isPending}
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
                    <span>{trainMl.isPending ? "训练中…" : "训练阶段预测模型"}</span>
                  </VoltButton>
                </VoltCard>
              </div>
            </div>
          )}
        </Suspense>
      </WorkbenchEmbedProvider>
    </div>
  );
}
