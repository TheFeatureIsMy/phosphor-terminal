import { lazy, Suspense } from "react";
import { Activity, Plug, SlidersHorizontal } from "lucide-react";
import LatticeLoader from "@/components/LatticeLoader";
import { WorkbenchEmbedProvider } from "@/components/shell/WorkbenchSection";
import { useUrlTab, WorkbenchTabBar } from "./WorkbenchTabs";

const ConnectionsPage = lazy(() =>
  import("@/features/settings").then((m) => ({ default: m.ConnectionsPage }))
);
const SystemSettingsPage = lazy(() =>
  import("@/features/settings").then((m) => ({ default: m.SystemSettingsPage }))
);
const ServiceManagementPage = lazy(() =>
  import("@/features/system").then((m) => ({ default: m.ServiceManagementPage }))
);

const TABS = ["connections", "workstation", "services"] as const;

function SettingsLoader() {
  return (
    <div className="flex justify-center py-20">
      <LatticeLoader pattern="orbit" color="#e5a93c" label="LOADING SETTINGS" />
    </div>
  );
}

export default function SettingsHubPage() {
  const [tab, setTab] = useUrlTab("connections", TABS);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <WorkbenchTabBar
        eyebrow="SYSTEM HUB"
        title="连接与设置"
        active={tab}
        onChange={setTab}
        tabs={[
          { id: "connections", label: "数据源 / X / 交易所连接", icon: Plug },
          { id: "workstation", label: "工作站偏好 & 告警规则", icon: SlidersHorizontal },
          { id: "services", label: "服务健康状态", icon: Activity },
        ]}
      />
      <WorkbenchEmbedProvider>
        <Suspense fallback={<SettingsLoader />}>
          {tab === "connections" && <ConnectionsPage />}
          {tab === "workstation" && <SystemSettingsPage />}
          {tab === "services" && <ServiceManagementPage />}
        </Suspense>
      </WorkbenchEmbedProvider>
    </div>
  );
}
