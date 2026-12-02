import { useEffect, useLayoutEffect, useRef } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  Activity,
  Brain,
  Cpu,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Radar as RadarIcon,
  Settings,
  Shield,
  type LucideIcon,
} from "lucide-react";
import WarmTooltip, { WarmTooltipGroup } from "@/components/WarmTooltip";
import { useGlobalStatus } from "@/lib/hooks";
import { useZenMode } from "@/lib/zen";

export interface DockDomain {
  id: string;
  shortLabel: string;
  ariaLabel: string;
  hotkey: string;
  defaultPath: string;
  paths: string[];
  icon: LucideIcon;
}

export const DOCK_DOMAINS: DockDomain[] = [
  {
    id: "overview",
    shortLabel: "概览",
    ariaLabel: "总览控制台",
    hotkey: "1",
    defaultPath: "/",
    paths: ["/", "/live-readiness"],
    icon: LayoutGrid,
  },
  {
    id: "strategy",
    shortLabel: "策略",
    ariaLabel: "策略工作台",
    hotkey: "2",
    defaultPath: "/strategy",
    paths: ["/strategy", "/backtest", "/growth", "/failure-clustering", "/optimization"],
    icon: Cpu,
  },
  {
    id: "structure",
    shortLabel: "结构",
    ariaLabel: "市场结构与雷达",
    hotkey: "3",
    defaultPath: "/market-structure",
    paths: ["/market-structure", "/structure-matrix", "/manipulation"],
    icon: RadarIcon,
  },
  {
    id: "execution",
    shortLabel: "执行",
    ariaLabel: "执行中心",
    hotkey: "4",
    defaultPath: "/execution",
    paths: ["/execution", "/orders", "/reconciliation"],
    icon: Activity,
  },
  {
    id: "risk",
    shortLabel: "风控",
    ariaLabel: "风控中心",
    hotkey: "5",
    defaultPath: "/risk",
    paths: ["/risk", "/stop-protection", "/circuit-breakers"],
    icon: Shield,
  },
  {
    id: "ai",
    shortLabel: "AI 投研",
    ariaLabel: "AI 投研室",
    hotkey: "6",
    defaultPath: "/ai-research",
    paths: ["/ai-research", "/agent-platform", "/signals", "/sentiment"],
    icon: Brain,
  },
  {
    id: "system",
    shortLabel: "系统",
    ariaLabel: "系统管理",
    hotkey: "7",
    defaultPath: "/connections",
    paths: ["/connections", "/services", "/settings", "/data-sources"],
    icon: Settings,
  },
];

export function domainByPath(pathname: string): DockDomain {
  return (
    DOCK_DOMAINS.find((d) => d.paths.includes(pathname)) ?? DOCK_DOMAINS[0]
  );
}

const EASE_OUT_CUBIC = (t: number) => 1 - Math.pow(1 - t, 3);

export function CommandDock() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { data: status } = useGlobalStatus();
  const { zenMode, toggleZen } = useZenMode();

  const activeDomain = domainByPath(pathname);
  const activeIdx = Math.max(
    0,
    DOCK_DOMAINS.findIndex((d) => d.id === activeDomain.id)
  );

  const navRef = useRef<HTMLElement>(null);
  const linkRefs = useRef<(HTMLAnchorElement | null)[]>([]);
  const pillRef = useRef<HTMLSpanElement>(null);
  const pillBoxRef = useRef<{ x: number; w: number } | null>(null);
  const rafRef = useRef<number>(0);

  // Hotkeys 1-7 and Z (when not focused inside an editable element)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey
      ) {
        return;
      }
      const idx = Number(e.key) - 1;
      if (idx >= 0 && idx < DOCK_DOMAINS.length) {
        e.preventDefault();
        navigate(DOCK_DOMAINS[idx].defaultPath);
        return;
      }
      if (e.key === "z" || e.key === "Z") {
        e.preventDefault();
        toggleZen();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [navigate, toggleZen]);

  // Smooth rAF interpolation of floating platinum capsule using getBoundingClientRect relative to navRef
  useLayoutEffect(() => {
    const pill = pillRef.current;
    const nav = navRef.current;
    const activeLink = linkRefs.current[activeIdx];
    if (!pill || !nav || !activeLink) return;

    const targetNow = () => {
      const navRect = nav.getBoundingClientRect();
      const linkRect = activeLink.getBoundingClientRect();
      return {
        x: linkRect.left - navRect.left,
        w: linkRect.width,
      };
    };

    if (!pillBoxRef.current) {
      const init = targetNow();
      pillBoxRef.current = init;
      pill.style.transform = `translate3d(${init.x}px, 0, 0)`;
      pill.style.width = `${init.w}px`;
      pill.style.opacity = "1";
      return;
    }

    cancelAnimationFrame(rafRef.current);
    const from = { ...pillBoxRef.current };
    const duration = 260;
    const start = performance.now();

    const step = (now: number) => {
      const raw = Math.min(1, (now - start) / duration);
      const t = EASE_OUT_CUBIC(raw);
      const tgt = targetNow();
      const x = from.x + (tgt.x - from.x) * t;
      const w = from.w + (tgt.w - from.w) * t;
      pillBoxRef.current = { x, w };
      pill.style.transform = `translate3d(${x.toFixed(2)}px, 0, 0)`;
      pill.style.width = `${w.toFixed(2)}px`;
      if (raw < 1) {
        rafRef.current = requestAnimationFrame(step);
      }
    };

    rafRef.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafRef.current);
  }, [activeIdx]);

  const openPositions = status?.open_positions ?? 0;
  const riskWarn =
    status?.risk_state && status.risk_state.toLowerCase() !== "normal";

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-3.5 z-40 flex justify-center px-4">
      <WarmTooltipGroup delay={160} warmWindow={1200} travel={6}>
        <div className="pointer-events-auto relative flex h-11 items-center gap-1 rounded-full border border-white/[0.13] bg-[#0c0f15]/92 px-1.5 shadow-[0_16px_44px_rgba(0,0,0,0.82),inset_0_1px_0_rgba(255,255,255,0.14)] backdrop-blur-2xl">
          <nav ref={navRef} aria-label="主工作台切换" className="relative flex items-center gap-1">
            <span
              ref={pillRef}
              aria-hidden="true"
              className="pointer-events-none absolute left-0 top-0 h-8 rounded-full bg-gradient-to-b from-[#f8fafc] to-[#dce2ec] opacity-0 shadow-[0_2px_12px_rgba(255,255,255,0.2)] will-change-transform"
            />

            {DOCK_DOMAINS.map((domain, idx) => {
              const Icon = domain.icon;
              const active = idx === activeIdx;
              const showPosDot = domain.id === "execution" && openPositions > 0;
              const showRiskDot = domain.id === "risk" && riskWarn;

              return (
                <WarmTooltip
                  key={domain.id}
                  content={domain.ariaLabel}
                  shortcut={domain.hotkey}
                  side="top"
                  gap={10}
                  surfaceColor="#161b26"
                  inkColor="#eef0f3"
                  size="sm"
                  disabled={active}
                >
                  <Link
                    ref={(el) => {
                      linkRefs.current[idx] = el;
                    }}
                    to={domain.defaultPath}
                    aria-label={domain.ariaLabel}
                    aria-current={active ? "page" : undefined}
                    style={{ width: active ? 96 : 36 }}
                    className={`relative z-10 flex h-8 items-center justify-start overflow-hidden rounded-full pl-2.5 transition-[width,color,background-color] duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      active
                        ? "text-[#090b10]"
                        : "text-[#7c8596] hover:bg-white/[0.06] hover:text-slate-100"
                    }`}
                  >
                    <Icon
                      className="size-4 shrink-0"
                      strokeWidth={active ? 2.15 : 1.75}
                    />

                    <span
                      className={`ml-1.5 whitespace-nowrap text-xs font-bold tracking-tight transition-[opacity,transform] duration-[200ms] ease-out ${
                        active
                          ? "translate-x-0 opacity-100 delay-[40ms]"
                          : "-translate-x-1 pointer-events-none opacity-0"
                      }`}
                    >
                      {domain.shortLabel}
                    </span>

                    {!active && (showPosDot || showRiskDot) && (
                      <span
                        className={`absolute right-1.5 top-1.5 size-1.5 rounded-full ${
                          showRiskDot ? "bg-[#ef455a]" : "bg-[#14c878]"
                        }`}
                      />
                    )}
                  </Link>
                </WarmTooltip>
              );
            })}
          </nav>

          <div className="mx-0.5 h-4 w-px bg-white/[0.12]" aria-hidden="true" />

          <WarmTooltip
            content={zenMode ? "恢复完整视图" : "折叠次要指标，放大画布"}
            shortcut="Z"
            side="top"
            gap={10}
            surfaceColor="#161b26"
            inkColor="#eef0f3"
            size="sm"
          >
            <button
              type="button"
              onClick={toggleZen}
              aria-label={zenMode ? "退出专注盯盘" : "开启专注盯盘"}
              className={`flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-medium transition-colors duration-200 ${
                zenMode
                  ? "bg-[#e5a93c]/20 text-[#e5a93c]"
                  : "text-[#7c8596] hover:bg-white/[0.06] hover:text-slate-100"
              }`}
            >
              {zenMode ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
              <span className="hidden sm:inline">{zenMode ? "还原" : "专注"}</span>
            </button>
          </WarmTooltip>
        </div>
      </WarmTooltipGroup>
    </div>
  );
}
