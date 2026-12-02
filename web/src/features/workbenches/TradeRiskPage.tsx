import { lazy, Suspense } from "react";
import { WorkbenchTabBar, useUrlTab } from "./WorkbenchTabs";

const ExecutionCenterPage = lazy(() =>
  import("@/features/execution").then((m) => ({ default: m.ExecutionCenterPage })),
);
const OrdersPositionsPage = lazy(() =>
  import("@/features/execution").then((m) => ({ default: m.OrdersPositionsPage })),
);
const ReconciliationBusPage = lazy(() =>
  import("@/features/execution").then((m) => ({ default: m.ReconciliationBusPage })),
);
const RiskCenterPage = lazy(() =>
  import("@/features/risk").then((m) => ({ default: m.RiskCenterPage })),
);
const StopProtectionPage = lazy(() =>
  import("@/features/risk").then((m) => ({ default: m.StopProtectionPage })),
);
const CircuitBreakersPage = lazy(() =>
  import("@/features/risk").then((m) => ({ default: m.CircuitBreakersPage })),
);

const TABS = ["execution", "risk", "reconcile"] as const;

export default function TradeRiskPage() {
  const [tab, setTab] = useUrlTab("execution", TABS);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <WorkbenchTabBar
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "execution", label: "执行调度 & 订单持仓" },
          { id: "risk", label: "风控红线 / 止损保护 / 熔断" },
          { id: "reconcile", label: "对账总线 (StateLease)" },
        ]}
      />
      <Suspense fallback={<div className="p-8 font-mono text-[12px] text-text-3">LOADING…</div>}>
        {tab === "execution" && (
          <div className="space-y-2 pb-10">
            <ExecutionCenterPage />
            <OrdersPositionsPage />
          </div>
        )}
        {tab === "risk" && (
          <div className="space-y-2 pb-10">
            <RiskCenterPage />
            <StopProtectionPage />
            <CircuitBreakersPage />
          </div>
        )}
        {tab === "reconcile" && <ReconciliationBusPage />}
      </Suspense>
    </div>
  );
}
