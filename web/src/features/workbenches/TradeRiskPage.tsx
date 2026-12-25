import { lazy, Suspense, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Lock, Shield, ShieldAlert, Unlock } from "lucide-react";
import { SpringPillTabs } from "@/components/clarity/MotionPrimitives";
import { VoltButton } from "@/components/shell/VoltButton";
import { WorkbenchEmbedProvider } from "@/components/shell/WorkbenchSection";
import {
  useBlockNewEntries,
  useCircuitBreakers,
  useDashboard,
  useEmergencyResume,
  useLiveReadiness,
  useOrdersPositions,
  usePaperSignalPositions,
  useRiskOverview,
  useUnblockNewEntries,
} from "@/lib/hooks";
import { countPassedReadinessChecks } from "@/lib/readinessStatus";
import { useToast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { TradeTopBar, type TradeTabId } from "./TradeTopBar";
import { useUrlTab } from "./WorkbenchTabs";

const LiveReadinessPage = lazy(() =>
  import("@/features/live-readiness").then((m) => ({ default: m.LiveReadinessPage }))
);
const ExecutionCenterPage = lazy(() =>
  import("@/features/execution").then((m) => ({ default: m.ExecutionCenterPage }))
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

const TABS = ["execution", "risk", "readiness", "reconcile"] as const;

function TradeLoader() {
  return (
    <div className="flex flex-1 items-center justify-center py-20">
      <div className="flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-[12.5px] font-medium text-text-2 shadow-card">
        <span className="size-2 animate-pulse rounded-full bg-accent" />
        <span>加载实盘与风控…</span>
      </div>
    </div>
  );
}

function RiskCockpitRibbon({
  riskSection,
  onChangeSection,
  unresolvedBreakers,
}: {
  riskSection: "firewall" | "stops" | "breakers";
  onChangeSection: (next: "firewall" | "stops" | "breakers") => void;
  unresolvedBreakers: number;
}) {
  const { notify } = useToast();
  const { data } = useRiskOverview();
  const { data: dash } = useDashboard();
  const blockEntries = useBlockNewEntries();
  const unblockEntries = useUnblockNewEntries();
  const emergencyResume = useEmergencyResume();

  const normal = data?.state?.toLowerCase() === "normal";
  const blocked = Boolean(
    data?.emergency_locked ||
      (data?.account_state &&
        data.account_state.toLowerCase() !== "allow" &&
        data.account_state.toLowerCase() !== "normal") ||
      (data?.reason_codes ?? []).some((c) => c.includes("block") || c.includes("kill_switch")) ||
      (data?.active_locks ?? []).length > 0
  );

  const exposure =
    Math.max(
      0,
      ...(data?.guards ?? []).map((g) => (g.limit_value > 0 ? g.current_value / g.limit_value : 0))
    ) * 100;
  const exposureTone = exposure >= 85 ? "text-bear" : exposure >= 50 ? "text-warn" : "text-bull";

  return (
    <div className="w-full px-5 pt-4 xl:px-7 2xl:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3 shadow-card">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Shield className="size-4 text-accent-text" />
            <span className="text-[13px] font-semibold text-text">风控驾驶舱</span>
          </div>

          <span className="hidden h-4 w-px bg-border sm:block" aria-hidden="true" />

          <SpringPillTabs
            size="sm"
            items={[
              { id: "firewall", label: "防线与限额" },
              { id: "stops", label: "四级止损" },
              {
                id: "breakers",
                label: "熔断历史",
                badge: unresolvedBreakers > 0 ? unresolvedBreakers : undefined,
              },
            ]}
            value={riskSection}
            onChange={(id) => onChangeSection(id as "firewall" | "stops" | "breakers")}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {riskSection !== "firewall" && (
            <div className="hidden items-center gap-3 rounded-full border border-border bg-surface px-3 py-1 font-mono text-[11px] md:inline-flex">
              <span className="text-text-3">
                风险水位 <strong className={cn("tnum", exposureTone)}>{Math.round(exposure)}%</strong>
              </span>
              <span className="h-3 w-px bg-border" />
              <span className="text-text-3">
                日损余量{" "}
                <strong className="tnum text-text">
                  {(dash?.risk.daily_loss_remaining_pct ?? 100).toFixed(1)}%
                </strong>
              </span>
              <span className="h-3 w-px bg-border" />
              <span className="text-text-3">
                活跃拦截{" "}
                <strong className={cn("tnum", (data?.active_locks.length ?? 0) > 0 ? "text-bear" : "text-bull")}>
                  {data?.active_locks.length ?? 0}
                </strong>
              </span>
            </div>
          )}

          {blocked ? (
            <div className="flex items-center gap-2">
              <VoltButton
                size="sm"
                variant="secondary"
                icon={<Unlock />}
                disabled={unblockEntries.isPending}
                onClick={() =>
                  unblockEntries.mutate(undefined, {
                    onSuccess: () => notify("已解除开仓封锁", "风控防火墙恢复正常", "bull"),
                    onError: (e) => notify("解除失败", e instanceof Error ? e.message : "请重试", "bear"),
                  })
                }
              >
                解除禁止开仓
              </VoltButton>
              {data?.emergency_locked && (
                <VoltButton
                  size="sm"
                  variant="primary"
                  icon={<ShieldAlert />}
                  disabled={emergencyResume.isPending}
                  onClick={() =>
                    emergencyResume.mutate("risk_ribbon_resume", {
                      onSuccess: () => notify("紧急锁定已恢复", "系统已退出紧急锁定状态", "bull"),
                      onError: (e) => notify("恢复失败", e instanceof Error ? e.message : "请重试", "bear"),
                    })
                  }
                >
                  恢复紧急锁定
                </VoltButton>
              )}
            </div>
          ) : (
            <VoltButton
              size="sm"
              variant="danger"
              icon={<Lock />}
              disabled={blockEntries.isPending}
              onClick={() =>
                blockEntries.mutate(undefined, {
                  onSuccess: () => notify("已激活开仓防火墙", "所有新开仓指令将被拦截", "bear"),
                  onError: (e) => notify("操作失败", e instanceof Error ? e.message : "请重试", "bear"),
                })
              }
            >
              {normal ? "禁止新开仓" : "锁定开仓"}
            </VoltButton>
          )}
        </div>
      </div>
    </div>
  );
}

export default function TradeRiskPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, setTab] = useUrlTab("execution", TABS);
  const rawSub = searchParams.get("sub");
  const [riskSection, setRiskSection] = useState<"firewall" | "stops" | "breakers">(
    rawSub === "stops" || rawSub === "breakers" ? rawSub : "firewall"
  );

  const { data: ordersData } = useOrdersPositions();
  const { data: paperData } = usePaperSignalPositions();
  const { data: riskOverview } = useRiskOverview();
  const { data: breakersData } = useCircuitBreakers();
  const { data: readinessData } = useLiveReadiness({});

  useEffect(() => {
    const s = searchParams.get("sub");
    if (s === "firewall" || s === "stops" || s === "breakers") {
      setRiskSection(s);
    }
  }, [searchParams]);

  const changeRiskSection = (next: "firewall" | "stops" | "breakers") => {
    setRiskSection(next);
    const p = new URLSearchParams(searchParams);
    p.set("tab", "risk");
    p.set("sub", next);
    setSearchParams(p, { replace: true });
  };

  const openPositionsCount =
    (ordersData?.positions.length ?? 0) +
    (paperData?.positions ?? []).filter((p) => p.status === "open").length;
  const unresolvedBreakers = (breakersData?.records ?? []).filter((r) => !r.resolved).length;
  const riskAlertCount = (riskOverview?.active_locks.length ?? 0) + unresolvedBreakers;
  const { passed: readinessPassed, total: readinessTotal } = countPassedReadinessChecks(
    readinessData?.checks ?? []
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <TradeTopBar
        activeTab={tab as TradeTabId}
        onChangeTab={(next) => setTab(next)}
        openPositionsCount={openPositionsCount}
        riskAlertCount={riskAlertCount}
        readinessPassed={readinessPassed}
        readinessTotal={readinessTotal}
        emergencyLocked={Boolean(riskOverview?.emergency_locked)}
        firewallState={riskOverview?.state ?? "normal"}
      />

      <WorkbenchEmbedProvider>
        <Suspense fallback={<TradeLoader />}>
          {tab === "execution" && (
            <div className="pb-6">
              <ExecutionCenterPage onJumpTab={(target) => setTab(target)} />
            </div>
          )}

          {tab === "risk" && (
            <div className="pb-6">
              <RiskCockpitRibbon
                riskSection={riskSection}
                onChangeSection={changeRiskSection}
                unresolvedBreakers={unresolvedBreakers}
              />
              {riskSection === "firewall" && <RiskCenterPage />}
              {riskSection === "stops" && <StopProtectionPage />}
              {riskSection === "breakers" && <CircuitBreakersPage />}
            </div>
          )}

          {tab === "readiness" && (
            <div className="pb-6">
              <LiveReadinessPage />
            </div>
          )}

          {tab === "reconcile" && (
            <div className="pb-6">
              <ReconciliationBusPage />
            </div>
          )}
        </Suspense>
      </WorkbenchEmbedProvider>
    </div>
  );
}
