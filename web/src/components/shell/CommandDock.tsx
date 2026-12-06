import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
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
import GlassIcons, { type GlassIconsItem } from "@/components/GlassIcons";
import WarmTooltip, { WarmTooltipGroup } from "@/components/WarmTooltip";
import { useGlobalStatus } from "@/lib/hooks";
import { useZenMode } from "@/lib/zen";
import { useTheme } from "@/theme/ThemeProvider";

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
    shortLabel: "策略工坊",
    ariaLabel: "策略工坊",
    hotkey: "3",
    defaultPath: "/factory",
    paths: ["/factory", "/strategy", "/backtest", "/live-readiness", "/growth", "/failure-clustering", "/optimization"],
    icon: Cpu,
    hint: "AI生成策略规则、画布编排与多标的回测",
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

const GLASS_TINTS_DARK = [
  "#273449",
  "#1b385c",
  "#354154",
  "#353844",
  "#2d2b6f",
  "#2c3748",
];

const GLASS_TINTS_LIGHT = [
  "#2b3a4f",
  "#1d3b5c",
  "#354155",
  "#383f4d",
  "#312e70",
  "#2f3b4c",
];

export function CommandDock() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { data: status } = useGlobalStatus();
  const { zenMode, toggleZen } = useZenMode();
  const { theme, isDark } = useTheme();
  const [isCompact, setIsCompact] = useState(
    () => typeof window !== "undefined" && window.innerWidth < 640
  );

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)");
    const sync = () => setIsCompact(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const activeDomain = domainByPath(pathname);

  // Hotkeys 1-6 and Z (only when no modal dialog is open and not typing)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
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
    Boolean(status?.risk_state && status.risk_state.toLowerCase() !== "normal");

  const renderDomainIcon = (domain: DockDomain, active: boolean) => {
    const Icon = domain.icon;
    const showPosDot = domain.id === "trade" && openPositions > 0 && !riskWarn;
    const showRiskDot = domain.id === "trade" && riskWarn;
    const iconTone = active
      ? "text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]"
      : isDark
      ? "text-slate-100/95"
      : "text-white/95 drop-shadow-[0_1px_1px_rgba(15,23,42,0.35)]";
    return (
      <span className="relative inline-flex items-center justify-center">
        <Icon
          className={`size-4 ${iconTone}`}
          strokeWidth={active ? 2.1 : 1.85}
        />
        {(showPosDot || showRiskDot) && (
          <span
            className={`absolute -right-1 -top-1 size-1.5 rounded-full ring-1 ring-[#0b0e15] ${
              showRiskDot ? "bg-[#ef455a]" : "bg-[#14c878]"
            }`}
          />
        )}
      </span>
    );
  };

  if (zenMode) {
    return (
      <div className="pointer-events-none fixed bottom-3.5 right-5 z-40 flex items-center gap-2">
        <button
          type="button"
          onClick={toggleZen}
          aria-label="退出专注模式"
          className={`pointer-events-auto flex h-9 items-center gap-1.5 rounded-full border px-3.5 font-mono text-[11.5px] font-semibold backdrop-blur-2xl transition ${
            isDark
              ? "border-[#e5a93c]/55 bg-[#0b0e14]/90 text-[#e5a93c] shadow-[0_8px_24px_rgba(0,0,0,0.65)] hover:bg-[#e5a93c]/20"
              : "border-accent/45 bg-white/95 text-accent-text shadow-[0_8px_24px_rgba(15,23,42,0.14)] hover:bg-amber-50"
          }`}
        >
          <Minimize2 className="size-3.5" />
          <span>还原完整视图 · Esc</span>
        </button>
      </div>
    );
  }

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-3 z-40 flex items-end justify-center px-4">
      <WarmTooltipGroup delay={140} warmWindow={1200} travel={6}>
        <ClickSpark sparkColor="#e5a93c" sparkSize={9} sparkRadius={22} sparkCount={8} duration={360}>
          <motion.div
            initial={{ y: 10, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={DOCK_SPRING}
            className="pointer-events-auto flex items-center gap-2.5"
          >
            <nav
              aria-label="主工作台切换"
              className={`rounded-2xl border backdrop-blur-2xl ${
                isCompact ? "px-3 py-2" : "px-4 pb-5 pt-2"
              } ${
                isDark
                  ? "border-white/[0.11] bg-[#0b0e14]/86 shadow-[0_18px_44px_rgba(0,0,0,0.82),inset_0_1px_0_rgba(255,255,255,0.12)]"
                  : "border-slate-900/12 bg-white/94 shadow-[0_14px_34px_rgba(15,23,42,0.13),inset_0_1px_0_rgba(255,255,255,0.95)]"
              }`}
            >
              <GlassIcons
                items={DOCK_DOMAINS.map((domain, idx): GlassIconsItem => {
                  const active = activeDomain.id === domain.id;
                  const tints = isDark ? GLASS_TINTS_DARK : GLASS_TINTS_LIGHT;
                  return {
                    id: domain.id,
                    label: domain.shortLabel,
                    ariaLabel:
                      domain.id === "factory"
                        ? `${domain.shortLabel} 量化工厂`
                        : domain.ariaLabel,
                    href: domain.defaultPath,
                    color: active ? (isDark ? "#e5a93c" : "#c26d0b") : tints[idx % tints.length],
                    icon: renderDomainIcon(domain, active),
                    onClick: (e) => {
                      e.preventDefault();
                      navigate(domain.defaultPath);
                    },
                  };
                })}
                size={isCompact ? 30 : 36}
                gap={isCompact ? 12 : 26}
                columns={6}
                roundness={10}
                bevel={0.84}
                dispersion={0.48}
                frost={0.22}
                plate="tilt"
                hover="lift"
                labels={isCompact ? "hover" : "always"}
                intro={false}
                theme={theme}
              />
            </nav>

            <WarmTooltip
              content={zenMode ? "恢复完整视图" : "隐藏辅助面板与次要栏位，聚焦核心工作区"}
              shortcut="Z"
              side="top"
              gap={12}
              surfaceColor={isDark ? "#161b26" : "#ffffff"}
              inkColor={isDark ? "#eef0f3" : "#0f172a"}
              size="sm"
            >
              <button
                type="button"
                onClick={toggleZen}
                aria-label={zenMode ? "退出专注模式" : "开启专注模式"}
                className={`flex h-10 items-center gap-1.5 rounded-full border px-3.5 text-[12px] font-semibold backdrop-blur-2xl transition ${
                  zenMode
                    ? "border-[#e5a93c]/60 bg-[#e5a93c]/18 text-[#e5a93c] shadow-[0_0_18px_rgba(229,169,60,0.22)]"
                    : isDark
                    ? "border-white/[0.12] bg-[#0b0e14]/88 text-[#cbd5e1] shadow-[0_14px_38px_rgba(0,0,0,0.75)] hover:border-white/25 hover:text-white"
                    : "border-slate-900/12 bg-white/92 text-slate-700 shadow-[0_10px_28px_rgba(15,23,42,0.12)] hover:border-slate-900/25 hover:text-slate-950"
                }`}
              >
                {zenMode ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
                <span className="hidden sm:inline">{zenMode ? "还原" : "专注"}</span>
              </button>
            </WarmTooltip>
          </motion.div>
        </ClickSpark>
      </WarmTooltipGroup>
    </div>
  );
}
