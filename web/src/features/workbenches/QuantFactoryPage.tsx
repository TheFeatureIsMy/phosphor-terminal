import { lazy, Suspense } from "react";
import { useSearchParams } from "react-router-dom";
import { motion } from "motion/react";
import { Cpu, Flame, GitBranch, History, ShieldCheck } from "lucide-react";
import BorderGlow from "@/components/BorderGlow";
import GlareHover from "@/components/GlareHover";
import LatticeLoader from "@/components/LatticeLoader";
import { cn } from "@/lib/utils";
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

function FactoryLoader() {
  return (
    <div className="flex justify-center py-20">
      <LatticeLoader pattern="orbit" color="#e5a93c" label="LOADING FACTORY" />
    </div>
  );
}

export default function QuantFactoryPage() {
  const [tab, setTab] = useUrlTab("compose", TABS);
  const [params, setParams] = useSearchParams();
  const hotspotKeyword = params.get("keyword");

  const clearKeyword = () => {
    const next = new URLSearchParams(params);
    next.delete("keyword");
    setParams(next, { replace: true });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* 线性 4 步向导导航栏 */}
      <div className="border-b border-white/[0.06] bg-[#0a0d13]/85 px-6 py-3 backdrop-blur-md">
        <div className="mx-auto grid max-w-[1480px] grid-cols-1 gap-2.5 sm:grid-cols-4">
          {STEPS.map((s) => {
            const Icon = s.icon;
            const active = tab === s.id;
            return (
              <GlareHover
                key={s.id}
                width="100%"
                height="auto"
                borderRadius="12px"
                background={active ? "rgba(229,169,60,0.12)" : "#0f1218"}
                borderColor={active ? "rgba(229,169,60,0.5)" : "rgba(255,255,255,0.08)"}
                glareColor="#e5a93c"
                glareOpacity={active ? 0.16 : 0.08}
              >
                <button
                  type="button"
                  onClick={() => setTab(s.id)}
                  className={cn(
                    "relative flex w-full items-start gap-2.5 px-3.5 py-2.5 text-left transition-colors",
                    active ? "text-[#e5a93c]" : "text-text-2 hover:text-text"
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="factory-step-bar"
                      transition={{ type: "spring", stiffness: 460, damping: 36 }}
                      className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-[#e5a93c]"
                    />
                  )}
                  <Icon className="mt-0.5 size-4 shrink-0" />
                  <div className="min-w-0">
                    <div className="font-mono text-[10px] font-bold uppercase tracking-wider opacity-90">
                      {s.step} · {s.title}
                    </div>
                    <div className="mt-0.5 truncate text-[11px] opacity-75">{s.desc}</div>
                  </div>
                </button>
              </GlareHover>
            );
          })}
        </div>
      </div>

      {hotspotKeyword && (
        <div className="mx-auto mt-3 w-full max-w-[1340px] px-7">
          <BorderGlow
            borderRadius={12}
            glowColor="40 85 58"
            colors={["#e5a93c", "#f5c96e", "#14c878"]}
            glowIntensity={0.35}
            backgroundColor="#0f1218"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 font-mono text-xs">
              <div className="flex items-center gap-2 text-[#eef0f3]">
                <Flame className="size-4 text-[#e5a93c]" />
                <span>已携带突发热点标的线索：</span>
                <span className="rounded bg-[#e5a93c]/15 px-2 py-0.5 font-bold text-[#e5a93c]">
                  ${hotspotKeyword}
                </span>
                <span className="text-[#949ba6]">可在下方画布「突发热点 &amp; X」分组拖入“突发热点/趋势”或“X/新闻情绪”积木并过滤该关键词。</span>
              </div>
              <button type="button" onClick={clearKeyword} className="text-[#949ba6] hover:text-white">
                清除线索
              </button>
            </div>
          </BorderGlow>
        </div>
      )}

      <Suspense fallback={<FactoryLoader />}>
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
