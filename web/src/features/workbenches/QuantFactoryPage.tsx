import { lazy, Suspense, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { motion } from "motion/react";
import { Cpu, Flame, GitBranch, History, ShieldCheck } from "lucide-react";
import BorderGlow from "@/components/BorderGlow";
import GlareHover from "@/components/GlareHover";
import LatticeLoader from "@/components/LatticeLoader";
import RubberSegment from "@/components/RubberSegment";
import { WorkbenchEmbedProvider } from "@/components/shell/WorkbenchSection";
import { cn } from "@/lib/utils";
import { useZenMode } from "@/lib/zen";
import { useUrlTab } from "./WorkbenchTabs";

const StrategyWorkspacePage = lazy(() =>
  import("@/features/strategy-workspace").then((m) => ({ default: m.StrategyWorkspacePage }))
);
const BacktestSimulationPage = lazy(() =>
  import("@/features/backtest").then((m) => ({ default: m.BacktestSimulationPage }))
);
const LiveReadinessPage = lazy(() =>
  import("@/features/live-readiness").then((m) => ({ default: m.LiveReadinessPage }))
);
const FailureClusteringPage = lazy(() =>
  import("@/features/growth").then((m) => ({ default: m.FailureClusteringPage }))
);
const StrategyOptimizationPage = lazy(() =>
  import("@/features/growth").then((m) => ({ default: m.StrategyOptimizationPage }))
);
const GrowthReviewPage = lazy(() =>
  import("@/features/growth").then((m) => ({ default: m.GrowthReviewPage }))
);

const TABS = ["compose", "backtest", "readiness", "evolve"] as const;

const STEPS = [
  {
    id: "compose" as const,
    step: "STEP 1",
    title: "策略与画布搭建",
    desc: "指标 + 操纵雷达/SMC + 热点/X",
    icon: Cpu,
  },
  {
    id: "backtest" as const,
    step: "STEP 2",
    title: "历史回测 & Dry-run",
    desc: "净值曲线、回撤与 MTFGuard 回放",
    icon: History,
  },
  {
    id: "readiness" as const,
    step: "STEP 3",
    title: "实盘准入门禁",
    desc: "72h 观察门禁与小资金试跑解锁",
    icon: ShieldCheck,
  },
  {
    id: "evolve" as const,
    step: "STEP 4",
    title: "归因 & 影子进化",
    desc: "聚类补丁对比回测与版本升级",
    icon: GitBranch,
  },
];

function FactoryLoader() {
  return (
    <div className="flex justify-center py-20">
      <LatticeLoader pattern="orbit" color="var(--accent)" label="LOADING FACTORY" />
    </div>
  );
}

export default function QuantFactoryPage() {
  const { zenMode } = useZenMode();
  const [tab, setTab] = useUrlTab("compose", TABS);
  const [params, setParams] = useSearchParams();
  const rawSub = params.get("sub");
  const evolveSub: "clusters" | "shadow" | "review" =
    rawSub === "shadow" || rawSub === "review" ? rawSub : "clusters";
  const setEvolveSub = (next: "clusters" | "shadow" | "review") => {
    const sp = new URLSearchParams(params);
    sp.set("sub", next);
    setParams(sp, { replace: true });
  };
  const hotspotKeyword = params.get("keyword");

  const clearKeyword = () => {
    const next = new URLSearchParams(params);
    next.delete("keyword");
    setParams(next, { replace: true });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* 紧凑 Horizon 4 步向导导航栏（专注模式下收起为极简单行步骤条） */}
      <div className={cn(
        "sticky top-0 z-20 border-b border-border bg-card/90 px-5 backdrop-blur-xl xl:px-7 2xl:px-8",
        zenMode ? "py-1.5" : "py-2"
      )}>
        {zenMode ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {STEPS.map((s) => {
              const Icon = s.icon;
              const active = tab === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setTab(s.id)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-mono text-[11px] font-semibold transition",
                    active ? "bg-accent text-on-accent" : "text-text-2 hover:bg-surface-hover hover:text-text"
                  )}
                >
                  <Icon className="size-3.5" />
                  {s.step} · {s.title}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="relative grid w-full grid-cols-2 gap-2 lg:grid-cols-4">
            {STEPS.map((s, idx) => {
              const Icon = s.icon;
              const active = tab === s.id;
              return (
                <GlareHover
                  key={s.id}
                  width="100%"
                  height="auto"
                  borderRadius="10px"
                  background={active ? "var(--accent-soft)" : "var(--card)"}
                  borderColor={active ? "var(--accent)" : "var(--border)"}
                  glareColor="#e5a93c"
                  glareOpacity={active ? 0.16 : 0.08}
                >
                  <button
                    type="button"
                    onClick={() => setTab(s.id)}
                    className={cn(
                      "relative flex w-full items-center gap-2.5 px-3 py-1.5 text-left transition-colors",
                      active ? "text-accent-text" : "text-text-2 hover:text-text"
                    )}
                  >
                    {active && (
                      <motion.span
                        layoutId="factory-step-bar"
                        transition={{ type: "spring", stiffness: 460, damping: 36 }}
                        className="absolute inset-x-3 bottom-0 h-[2px] rounded-full bg-accent"
                      />
                    )}
                    <span
                      className={cn(
                        "grid size-5 shrink-0 place-items-center rounded-md font-mono text-[10px] font-bold",
                        active ? "bg-accent text-on-accent" : "bg-surface text-text-3"
                      )}
                    >
                      {idx + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 truncate font-mono text-[11px] font-bold">
                        <Icon className="size-3.5 shrink-0" />
                        <span className="truncate">{s.title}</span>
                      </div>
                      <div className="hidden truncate text-[10px] opacity-75 xl:block">
                        {s.desc}
                      </div>
                    </div>
                  </button>
                </GlareHover>
              );
            })}
          </div>
        )}
      </div>

      {hotspotKeyword && !zenMode && (
        <div className="mt-3 w-full px-5 xl:px-7 2xl:px-8">
          <BorderGlow
            borderRadius={12}
            glowColor="40 85 58"
            colors={["#e5a93c", "#f5c96e", "#14c878"]}
            glowIntensity={0.35}
            backgroundColor="var(--card)"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 font-mono text-xs">
              <div className="flex items-center gap-2 text-text">
                <Flame className="size-4 text-accent-text" />
                <span>已携带突发热点标的线索：</span>
                <span className="rounded bg-accent-soft px-2 py-0.5 font-bold text-accent-text">
                  ${hotspotKeyword}
                </span>
                <span className="text-text-2">新建策略或打开画布后可直接 1 键注入“突发热点/趋势”筛选节点。</span>
              </div>
              <button type="button" onClick={clearKeyword} className="text-text-2 hover:text-text">
                清除线索
              </button>
            </div>
          </BorderGlow>
        </div>
      )}

      <WorkbenchEmbedProvider>
        <Suspense fallback={<FactoryLoader />}>
          {tab === "compose" && <StrategyWorkspacePage />}
          {tab === "backtest" && <BacktestSimulationPage />}
          {tab === "readiness" && <LiveReadinessPage />}
          {tab === "evolve" && (
            <div className="w-full space-y-3 py-3">
              <div className="mx-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-2.5 shadow-card xl:mx-7 2xl:mx-8">
                <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-text-2">
                  EVOLUTION PIPELINE · 策略自适应进化流
                </div>
                <RubberSegment
                  items={[
                    { value: "clusters", label: "4.1 失败聚类 & 补丁" },
                    { value: "shadow", label: "4.2 影子对比 & 升级" },
                    { value: "review", label: "4.3 成长复盘报告" },
                  ]}
                  value={evolveSub}
                  onChange={(v) => setEvolveSub(v as "clusters" | "shadow" | "review")}
                  size="sm"
                  trackColor="var(--surface)"
                  thumbColor="var(--accent)"
                  textColor="var(--text-2)"
                  activeTextColor="var(--on-accent)"
                />
              </div>
              {evolveSub === "clusters" && <FailureClusteringPage />}
              {evolveSub === "shadow" && <StrategyOptimizationPage />}
              {evolveSub === "review" && <GrowthReviewPage />}
            </div>
          )}
        </Suspense>
      </WorkbenchEmbedProvider>
    </div>
  );
}
