import { lazy, Suspense } from "react";
import { Cpu, GitBranch, History, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { useUrlTab } from "./WorkbenchTabs";

const StrategyWorkspacePage = lazy(() =>
  import("@/features/strategy-workspace").then((m) => ({ default: m.StrategyWorkspacePage })),
);
const BacktestSimulationPage = lazy(() =>
  import("@/features/backtest").then((m) => ({ default: m.BacktestSimulationPage })),
);
const LiveReadinessPage = lazy(() =>
  import("@/features/live-readiness").then((m) => ({ default: m.LiveReadinessPage })),
);
const FailureClusteringPage = lazy(() =>
  import("@/features/growth").then((m) => ({ default: m.FailureClusteringPage })),
);
const StrategyOptimizationPage = lazy(() =>
  import("@/features/growth").then((m) => ({ default: m.StrategyOptimizationPage })),
);
const GrowthReviewPage = lazy(() =>
  import("@/features/growth").then((m) => ({ default: m.GrowthReviewPage })),
);

const TABS = ["compose", "backtest", "readiness", "evolve"] as const;

const STEPS = [
  {
    id: "compose" as const,
    step: "STEP 1",
    title: "自由搭建策略与体检",
    desc: "组合指标 + 操纵雷达/SMC/AI信号 + 突发热点/X",
    icon: Cpu,
  },
  {
    id: "backtest" as const,
    step: "STEP 2",
    title: "历史回测验证",
    desc: "验证收益曲线、回撤与 MTFGuard 回放",
    icon: History,
  },
  {
    id: "readiness" as const,
    step: "STEP 3",
    title: "72h 模拟 & 实盘准入",
    desc: "完成模拟观察门禁并解锁小资金试跑",
    icon: ShieldCheck,
  },
  {
    id: "evolve" as const,
    step: "STEP 4",
    title: "失败归因 & 补丁进化",
    desc: "聚类亏损单生成影子补丁并对比回测升级",
    icon: GitBranch,
  },
];

export default function QuantFactoryPage() {
  const [tab, setTab] = useUrlTab("compose", TABS);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* 线性 4 步向导导航栏 */}
      <div className="border-b border-border bg-bg/70 px-6 py-3">
        <div className="mx-auto grid max-w-[1440px] grid-cols-1 gap-2 sm:grid-cols-4">
          {STEPS.map((s) => {
            const Icon = s.icon;
            const active = tab === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setTab(s.id)}
                className={cn(
                  "flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-left transition-all",
                  active
                    ? "border-accent/50 bg-accent-soft text-accent-text"
                    : "border-border bg-surface/60 text-text-2 hover:border-border-strong hover:text-text",
                )}
              >
                <Icon className="mt-0.5 size-4 shrink-0" />
                <div className="min-w-0">
                  <div className="font-mono text-[10px] font-bold uppercase tracking-wider opacity-80">
                    {s.step} · {s.title}
                  </div>
                  <div className="mt-0.5 truncate text-[11px] opacity-75">{s.desc}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <Suspense fallback={<div className="p-8 font-mono text-[12px] text-text-3">LOADING…</div>}>
        {tab === "compose" && <StrategyWorkspacePage />}
        {tab === "backtest" && <BacktestSimulationPage />}
        {tab === "readiness" && <LiveReadinessPage />}
        {tab === "evolve" && (
          <div className="space-y-2 pb-10">
            <FailureClusteringPage />
            <StrategyOptimizationPage />
            <GrowthReviewPage />
          </div>
        )}
      </Suspense>
    </div>
  );
}
