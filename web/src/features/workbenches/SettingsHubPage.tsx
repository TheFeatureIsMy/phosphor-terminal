import { lazy, Suspense } from "react";
import { WorkbenchTabBar, useUrlTab } from "./WorkbenchTabs";

const ConnectionsPage = lazy(() =>
  import("@/features/settings").then((m) => ({ default: m.ConnectionsPage })),
);
const SystemSettingsPage = lazy(() =>
  import("@/features/settings").then((m) => ({ default: m.SystemSettingsPage })),
);
const ServiceManagementPage = lazy(() =>
  import("@/features/system").then((m) => ({ default: m.ServiceManagementPage })),
);

const TABS = ["connections", "workstation", "services"] as const;

export default function SettingsHubPage() {
  const [tab, setTab] = useUrlTab("connections", TABS);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <WorkbenchTabBar
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "connections", label: "数据源 / X / 交易所连接" },
          { id: "workstation", label: "工作站偏好 & 告警规则" },
          { id: "services", label: "服务健康状态" },
        ]}
      />
      <Suspense fallback={<div className="p-8 font-mono text-[12px] text-text-3">LOADING…</div>}>
        {tab === "connections" && <ConnectionsPage />}
        {tab === "workstation" && <SystemSettingsPage />}
        {tab === "services" && <ServiceManagementPage />}
      </Suspense>
    </div>
  );
}
