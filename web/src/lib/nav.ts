import {
  Brain,
  Cpu,
  LayoutGrid,
  Radar,
  Settings,
  Shield,
  type LucideIcon,
} from "lucide-react";

export interface AppRoute {
  id: string;
  path: string;
  label: string;
  icon: LucideIcon;
  shortcut?: number;
  implemented?: boolean;
}

export interface NavGroup {
  label: string;
  routes: AppRoute[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: "核心工作区",
    routes: [
      { id: "dashboard", path: "/", label: "作战终端", icon: LayoutGrid, shortcut: 1, implemented: true },
      { id: "radar", path: "/radar", label: "全景雷达", icon: Radar, shortcut: 2, implemented: true },
      { id: "quantFactory", path: "/factory", label: "策略工坊", icon: Cpu, shortcut: 3, implemented: true },
      { id: "tradeRisk", path: "/trade", label: "实盘与风控", icon: Shield, shortcut: 4, implemented: true },
      { id: "researchStats", path: "/research", label: "投研与战绩", icon: Brain, shortcut: 5, implemented: true },
    ],
  },
  {
    label: "系统",
    routes: [
      { id: "settingsHub", path: "/settings", label: "连接与设置", icon: Settings, shortcut: 6, implemented: true },
    ],
  },
];

export const ALL_ROUTES: AppRoute[] = NAV_GROUPS.flatMap((g) => g.routes);

export function routeByPath(pathname: string): AppRoute {
  return (
    ALL_ROUTES.find((r) => r.path === pathname) ??
    ALL_ROUTES.find((r) => r.id === "dashboard")!
  );
}
