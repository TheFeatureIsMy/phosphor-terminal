import { Link, useLocation } from "react-router-dom";
import { motion } from "motion/react";
import { ALL_ROUTES } from "@/lib/nav";
import { domainByPath } from "./CommandDock";
import { cn } from "@/lib/utils";

/**
 * 域内真实子页面切换条：保证通过 CommandDock 收敛一级入口后，
 * 原有 23 个真实页面路由均可 1-click 切换且保留完整 React Router <Link> 语义。
 */
export function DomainSubNav() {
  const { pathname } = useLocation();
  const domain = domainByPath(pathname);
  const subRoutes = domain.paths
    .map((p) => ALL_ROUTES.find((r) => r.path === p))
    .filter((r): r is NonNullable<typeof r> => Boolean(r));

  if (subRoutes.length <= 1) return null;

  return (
    <div className="border-b border-white/[0.06] bg-[#0a0d13]/75 px-5 py-2 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-1.5">
        <span className="mr-1 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6b7280]">
          {domain.shortLabel}
        </span>
        {subRoutes.map((route) => {
          const active = route.path === pathname;
          const Icon = route.icon;
          return (
            <Link
              key={route.id}
              to={route.path}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[12px] font-medium transition-colors",
                active
                  ? "text-[#08090c]"
                  : "text-[#949ba6] hover:bg-white/[0.05] hover:text-[#eef0f3]"
              )}
            >
              {active && (
                <motion.span
                  layoutId={`domain-subnav-${domain.id}`}
                  transition={{ type: "spring", stiffness: 460, damping: 36 }}
                  className="absolute inset-0 rounded-lg bg-[#e5a93c] shadow-[0_2px_10px_rgba(229,169,60,0.28)]"
                />
              )}
              <Icon className="relative z-10 size-3.5 shrink-0" />
              <span className="relative z-10 whitespace-nowrap font-semibold">{route.label}</span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
