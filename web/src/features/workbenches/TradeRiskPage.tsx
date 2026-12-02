import { lazy, Suspense, useState } from "react";
import { Activity, GitCompareArrows, Shield } from "lucide-react";
import LatticeLoader from "@/components/LatticeLoader";
import RubberSegment from "@/components/RubberSegment";
import { WorkbenchEmbedProvider } from "@/components/shell/WorkbenchSection";
import { useUrlTab, WorkbenchTabBar } from "./WorkbenchTabs";

const ExecutionCenterPage = lazy(() =>
  import("@/features/execution").then((m) => ({ default: m.ExecutionCenterPage }))
);
const OrdersPositionsPage = lazy(() =>
  import("@/features/execution").then((m) => ({ default: m.OrdersPositionsPage }))
);
const ReconciliationBusPage = lazy(() =>
  import("@/features/execution").then((m) => ({ default: m.ReconciliationBusPage }))
);
const RiskCenterPage = lazy(() =>
  import("@/features/risk").then((m) => ({ default: m.RiskCenterPage }))
);
const StopProtectionPage = lazy(() =>
  import("@/features/risk").then((m) => ({ default: m.StopProtectionPage }))
);
const CircuitBreakersPage = lazy(() =>
  import("@/features/risk").then((m) => ({ default: m.CircuitBreakersPage }))
);

const TABS = ["execution", "risk", "reconcile"] as const;

function TradeLoader() {
  return (
    <div className="flex justify-center py-20">
      <LatticeLoader pattern="orbit" color="#e5a93c" label="LOADING TRADE & RISK" />
    </div>
  );
}

export default function TradeRiskPage() {
  const [tab, setTab] = useUrlTab("execution", TABS);
  const [riskSection, setRiskSection] = useState<"firewall" | "stops" | "breakers">("firewall");

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <WorkbenchTabBar
        eyebrow="TRADE & RISK"
        title="实盘与风控"
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "execution", label: "执行调度 & 订单持仓", icon: Activity },
          { id: "risk", label: "风控红线 / 止损保护 / 熔断", icon: Shield },
          { id: "reconcile", label: "对账总线 (StateLease)", icon: GitCompareArrows },
        ]}
        trailing={
          tab === "risk" ? (
            <RubberSegment
              items={[
                { value: "firewall", label: "防线与限额" },
                { value: "stops", label: "四级止损" },
                { value: "breakers", label: "熔断历史" },
              ]}
              value={riskSection}
              onChange={(v) => setRiskSection(v as "firewall" | "stops" | "breakers")}
              size="sm"
              trackColor="#141821"
              thumbColor="#e5a93c"
              textColor="#949ba6"
              activeTextColor="#08090c"
            />
          ) : undefined
        }
      />
      <WorkbenchEmbedProvider>
        <Suspense fallback={<TradeLoader />}>
          {tab === "execution" && (
            <div className="space-y-1 pb-6">
              <ExecutionCenterPage />
              <OrdersPositionsPage />
            </div>
          )}
          {tab === "risk" && (
            <div className="pb-6">
              {riskSection === "firewall" && <RiskCenterPage />}
              {riskSection === "stops" && <StopProtectionPage />}
              {riskSection === "breakers" && <CircuitBreakersPage />}
            </div>
          )}
          {tab === "reconcile" && <ReconciliationBusPage />}
        </Suspense>
      </WorkbenchEmbedProvider>
    </div>
  );
}
