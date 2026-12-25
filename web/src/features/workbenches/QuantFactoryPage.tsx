import { lazy, Suspense } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { WorkbenchEmbedProvider } from "@/components/shell/WorkbenchSection";

const StrategyWorkspacePage = lazy(() =>
  import("@/features/strategy-workspace").then((m) => ({ default: m.StrategyWorkspacePage }))
);

function FactoryLoader() {
  return (
    <div className="flex flex-1 items-center justify-center py-20">
      <div className="flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-[12.5px] font-medium text-text-2 shadow-card">
        <span className="size-2 animate-pulse rounded-full bg-accent" />
        <span>加载策略工坊…</span>
      </div>
    </div>
  );
}

/**
 * 策略工坊统一入口：
 * 彻底移除冗余的顶栏 4-Tab，改为满屏三栏无缝工作台（由 StrategyWorkspacePage 承载左侧目录树与右侧主舞台）。
 * 实盘准入总控 (/factory?tab=readiness) 统一平滑重定向至 /trade?tab=readiness。
 */
export default function QuantFactoryPage() {
  const [params] = useSearchParams();
  if (params.get("tab") === "readiness") {
    return <Navigate to="/trade?tab=readiness" replace />;
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <WorkbenchEmbedProvider>
        <Suspense fallback={<FactoryLoader />}>
          <StrategyWorkspacePage />
        </Suspense>
      </WorkbenchEmbedProvider>
    </div>
  );
}
