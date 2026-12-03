import { useEffect } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { motion } from "motion/react";
import {
  Brain,
  Cpu,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Radar,
  Settings,
  Shield,
  type LucideIcon,
} from "lucide-react";
import ClickSpark from "@/components/reactbits/ClickSpark/ClickSpark";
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
  hint: string;
}

export const DOCK_DOMAINS: DockDomain[] = [
  {
    id: "combat",
    shortLabel: "作战终端",
    ariaLabel: "作战终端",
    hotkey: "1",
    defaultPath: "/",
    paths: ["/", "/market-structure", "/structure-matrix"],
    icon: LayoutGrid,
    hint: "盯盘、扫全市场找机会",
  },
  {
    id: "radar",
    shortLabel: "全景雷达",
    ariaLabel: "全景雷达",
    hotkey: "2",
    defaultPath: "/radar",
    paths: ["/radar", "/manipulation"],
    icon: Radar,
    hint: "全市场扫描雷达与5维操纵审计",
  },
  {
    id: "factory",
    shortLabel: "量化工厂",
    ariaLabel: "量化工厂",
    hotkey: "3",
    defaultPath: "/factory",
    paths: ["/factory", "/strategy", "/backtest", "/live-readiness", "/growth", "/failure-clustering", "/optimization"],
    icon: Cpu,
    hint: "写规则、多标的回测检验",
  },
  {
    id: "trade",
    shortLabel: "实盘风控",
    ariaLabel: "实盘与风控",
    hotkey: "4",
    defaultPath: "/trade",
    paths: ["/trade", "/execution", "/orders", "/reconciliation", "/risk", "/stop-protection", "/circuit-breakers"],
    icon: Shield,
    hint: "管持仓、回撤红线与止损",
  },
  {
    id: "research",
    shortLabel: "投研战绩",
    ariaLabel: "投研与战绩",
    hotkey: "5",
    defaultPath: "/research",
    paths: ["/research", "/signals", "/ai-research", "/agent-platform", "/sentiment"],
    icon: Brain,
    hint: "AI多席位推理与信号胜率榜",
  },
  {
    id: "settings",
    shortLabel: "连接设置",
    ariaLabel: "连接与设置",
    hotkey: "6",
    defaultPath: "/settings",
    paths: ["/settings", "/connections", "/services", "/data-sources"],
    icon: Settings,
    hint: "配券商/交易所与通知",
  },
];

export function domainByPath(pathname: string): DockDomain {
  return (
    DOCK_DOMAINS.find((d) => d.paths.includes(pathname)) ?? DOCK_DOMAINS[0]
  );
}

const DOCK_SPRING = {
  type: "spring" as const,
  stiffness: 420,
  damping: 29,
  mass: 0.72,
};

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

  // Hotkeys 1-5 and Z (when not focused inside an editable element)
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
      if (e.key.toLowerCase() === "z") {
        e.preventDefault();
        toggleZen();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [navigate, toggleZen]);

  const openPositions = status?.open_positions ?? 0;
  const riskWarn =
    status?.risk_state && status.risk_state.toLowerCase() !== "normal";

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-3.5 z-40 flex justify-center px-4">
      <WarmTooltipGroup delay={140} warmWindow={1200} travel={6}>
        <ClickSpark sparkColor="#e5a93c" sparkSize={9} sparkRadius={22} sparkCount={8} duration={360}>
          <motion.div
            initial={{ y: 12, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={DOCK_SPRING}
            className="pointer-events-auto relative flex h-12 items-center gap-1 rounded-full border border-white/[0.14] bg-[#0b0e15]/92 px-2 shadow-[0_18px_46px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.14)] backdrop-blur-2xl"
          >
            <nav aria-label="主工作台切换" className="relative flex items-center gap-1">
              {DOCK_DOMAINS.map((domain, idx) => {
                const Icon = domain.icon;
                const active = idx === activeIdx;
                const showPosDot = domain.id === "trade" && openPositions > 0 && !riskWarn;
                const showRiskDot = domain.id === "trade" && riskWarn;

                return (
                  <WarmTooltip
                    key={domain.id}
                    content={`${domain.ariaLabel} · ${domain.hint}`}
                    shortcut={domain.hotkey}
                    side="top"
                    gap={12}
                    surfaceColor="#161b26"
                    inkColor="#eef0f3"
                    size="sm"
                    disabled={active}
                  >
                    <motion.div
                      whileHover={{ y: active ? 0 : -2, scale: active ? 1 : 1.07 }}
                      whileTap={{ scale: 0.9 }}
                      transition={DOCK_SPRING}
                    >
                      <Link
                        to={domain.defaultPath}
                        aria-label={domain.ariaLabel}
                        aria-current={active ? "page" : undefined}
                        className={`relative flex h-9 items-center justify-center overflow-hidden rounded-full transition-colors duration-200 ${
                          active
                            ? "px-3.5 text-[#f7f8fa]"
                            : "w-9 text-[#8b94a4] hover:bg-white/[0.07] hover:text-white"
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="dockActivePill"
                            transition={DOCK_SPRING}
                            className="absolute inset-0 rounded-full border border-[#e5a93c]/55 bg-gradient-to-b from-[#232939] to-[#131722] shadow-[0_0_20px_rgba(229,169,60,0.22),inset_0_1px_0_rgba(255,255,255,0.18)]"
                          />
                        )}
                        <Icon
                          className={`relative z-10 size-4 shrink-0 transition-transform duration-200 ${
                            active ? "text-[#e5a93c] scale-105" : ""
                          }`}
                          strokeWidth={active ? 2.2 : 1.75}
                        />
                        {active && (
                          <motion.span
                            initial={{ opacity: 0, width: 0 }}
                            animate={{ opacity: 1, width: "auto" }}
                            exit={{ opacity: 0, width: 0 }}
                            transition={{ duration: 0.18 }}
                            className="relative z-10 ml-1.5 whitespace-nowrap font-display text-[12px] font-bold tracking-tight text-[#eef0f3]"
                          >
                            {domain.shortLabel}
                          </motion.span>
                        )}
                        {!active && (showPosDot || showRiskDot) && (
                          <span
                            className={`absolute right-1.5 top-1.5 size-1.5 rounded-full ${
                              showRiskDot ? "bg-[#ef455a]" : "bg-[#14c878]"
                            }`}
                          />
                        )}
                      </Link>
                    </motion.div>
                  </WarmTooltip>
                );
              })}
            </nav>

            <div className="mx-1 h-4 w-px bg-white/[0.12]" aria-hidden="true" />

            <WarmTooltip
              content={zenMode ? "恢复完整视图" : "折叠次要指标，放大看盘空间"}
              shortcut="Z"
              side="top"
              gap={12}
              surfaceColor="#161b26"
              inkColor="#eef0f3"
              size="sm"
            >
              <motion.button
                type="button"
                onClick={toggleZen}
                whileHover={{ y: -2, scale: 1.05 }}
                whileTap={{ scale: 0.9 }}
                transition={DOCK_SPRING}
                aria-label={zenMode ? "退出专注盯盘" : "开启专注盯盘"}
                className={`flex h-9 items-center gap-1.5 rounded-full border px-3 text-[11.5px] font-semibold transition-colors duration-200 ${
                  zenMode
                    ? "border-[#e5a93c]/55 bg-[#e5a93c]/18 text-[#e5a93c] shadow-[0_0_14px_rgba(229,169,60,0.2)]"
                    : "border-transparent text-[#8b94a4] hover:border-white/[0.1] hover:bg-white/[0.07] hover:text-white"
                }`}
              >
                {zenMode ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
                <span className="hidden sm:inline">{zenMode ? "还原" : "专注"}</span>
              </motion.button>
            </WarmTooltip>
          </motion.div>
        </ClickSpark>
      </WarmTooltipGroup>
    </div>
  );
}
