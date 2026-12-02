import { useEffect, useLayoutEffect, useRef } from "react";
import {
  Activity,
  Brain,
  Cpu,
  Maximize2,
  Minimize2,
  Radar as RadarIcon,
  Shield,
} from "lucide-react";
import GlassIcons, { type GlassIconsItem } from "@/components/GlassIcons";
import GooeyNav from "@/components/GooeyNav";
import PillNav from "@/components/PillNav";
import WarmTooltip, { WarmTooltipGroup } from "@/components/WarmTooltip";
import type { WorkspaceId } from "../studioData";

export type DockVariant = "kinetic" | "pillnav" | "gooey" | "glassicons";

export interface CommandDockProps {
  variant: DockVariant;
  activeWorkspace: WorkspaceId;
  onSelectWorkspace: (ws: WorkspaceId) => void;
  zenMode: boolean;
  onToggleZen: () => void;
  manipScore: number;
  openPositions: number;
}

const NAV_ITEMS: {
  id: WorkspaceId;
  label: string;
  hotkey: string;
  icon: typeof Activity;
}[] = [
  { id: "exec", label: "作战执行", hotkey: "1", icon: Activity },
  { id: "strategy", label: "策略进化", hotkey: "2", icon: Cpu },
  { id: "radar", label: "结构雷达", hotkey: "3", icon: RadarIcon },
  { id: "risk", label: "风控止损", hotkey: "4", icon: Shield },
  { id: "ai", label: "AI 与系统", hotkey: "5", icon: Brain },
];

const EASE_OUT_CUBIC = (t: number) => 1 - Math.pow(1 - t, 3);

export function CommandDock({
  variant,
  activeWorkspace,
  onSelectWorkspace,
  zenMode,
  onToggleZen,
  manipScore,
  openPositions,
}: CommandDockProps) {
  const activeIdx = Math.max(
    0,
    NAV_ITEMS.findIndex((it) => it.id === activeWorkspace)
  );

  const navRef = useRef<HTMLElement>(null);
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const pillRef = useRef<HTMLSpanElement>(null);
  const pillBoxRef = useRef<{ x: number; w: number } | null>(null);
  const rafRef = useRef<number>(0);

  // Sync floating platinum pill smoothly across constant-sum expanding/collapsing buttons
  useLayoutEffect(() => {
    if (variant !== "kinetic") return;
    const pill = pillRef.current;
    const nav = navRef.current;
    const activeBtn = btnRefs.current[activeIdx];
    if (!pill || !nav || !activeBtn) return;

    const targetNow = () => {
      const navRect = nav.getBoundingClientRect();
      const btnRect = activeBtn.getBoundingClientRect();
      return {
        x: btnRect.left - navRect.left,
        w: btnRect.width,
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
  }, [activeIdx, variant]);

  useEffect(() => {
    if (variant !== "kinetic") {
      pillBoxRef.current = null;
    }
    return () => cancelAnimationFrame(rafRef.current);
  }, [variant]);

  if (variant === "pillnav") {
    return (
      <div className="pointer-events-none fixed inset-x-0 bottom-3.5 z-40 flex items-center justify-center gap-2.5 px-4">
        <div className="pointer-events-auto flex items-center gap-2">
          <PillNav
            theme="dark"
            size="sm"
            surface="glass"
            itemStyle="pill"
            hoverEffect="fill"
            indicator="pill"
            highlightColor="#f1f5f9"
            highlightTextColor="#090b10"
            barColor="rgba(12, 15, 22, 0.88)"
            textColor="#94a3b8"
            bounce={0.28}
            stretch={1.08}
            intro={false}
            collapse="never"
            activeHref={`#${activeWorkspace}`}
            items={NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return {
                label: item.label,
                href: `#${item.id}`,
                icon: <Icon className="size-3.5" />,
              };
            })}
            onItemClick={(item, _idx, e) => {
              e.preventDefault();
              const target = NAV_ITEMS.find((n) => `#${n.id}` === item.href);
              if (target) onSelectWorkspace(target.id);
            }}
          />
          <button
            type="button"
            onClick={onToggleZen}
            title={zenMode ? "退出专注盯盘" : "专注盯盘（放大主图）"}
            aria-label="专注盯盘切换"
            className={`grid size-9 place-items-center rounded-full border backdrop-blur-xl transition ${
              zenMode
                ? "border-[#e5a93c]/60 bg-[#e5a93c]/15 text-[#e5a93c]"
                : "border-white/12 bg-[#0c0f16]/88 text-[#94a3b8] hover:border-white/25 hover:text-white"
            }`}
          >
            {zenMode ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
          </button>
        </div>
      </div>
    );
  }

  if (variant === "gooey") {
    return (
      <div className="pointer-events-none fixed inset-x-0 bottom-3.5 z-40 flex justify-center px-4">
        <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-white/[0.1] bg-[#0b0e14]/90 p-1 shadow-[0_14px_40px_rgba(0,0,0,0.72)] backdrop-blur-2xl">
          <GooeyNav
            theme="dark"
            size="sm"
            frame={false}
            color="#f1f5f9"
            activeTextColor="#080a0e"
            gooeyness={1.1}
            particleCount={12}
            activeIndex={activeIdx}
            onChange={(idx) => {
              const next = NAV_ITEMS[idx];
              if (next) onSelectWorkspace(next.id);
            }}
            items={NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return {
                label: item.label,
                icon: <Icon className="size-3.5" />,
              };
            })}
          />
        </div>
      </div>
    );
  }

  if (variant === "glassicons") {
    const glassTints = ["#334155", "#475569", "#92400e", "#3f3f46", "#1e3a5f"];
    const items: GlassIconsItem[] = NAV_ITEMS.map((item, idx) => {
      const Icon = item.icon;
      const active = activeWorkspace === item.id;
      return {
        id: item.id,
        label: item.label,
        color: active ? "#e5a93c" : glassTints[idx],
        icon: <Icon className={`size-4 ${active ? "text-white" : "text-slate-200"}`} strokeWidth={1.9} />,
        onClick: () => onSelectWorkspace(item.id),
      };
    });

    return (
      <div className="pointer-events-none fixed inset-x-0 bottom-3.5 z-40 flex justify-center px-4">
        <div className="pointer-events-auto rounded-2xl border border-white/[0.08] bg-[#0b0e14]/78 px-4 pb-6 pt-2.5 shadow-[0_16px_44px_rgba(0,0,0,0.72)] backdrop-blur-2xl">
          <GlassIcons
            items={items}
            size={42}
            gap={18}
            columns={5}
            roundness={12}
            bevel={0.75}
            dispersion={0.55}
            frost={0.35}
            plate="tilt"
            hover="lift"
            labels="always"
            intro={false}
            theme="dark"
          />
        </div>
      </div>
    );
  }

  // Default: "kinetic" — Constant-Sum Smooth Width + Interpolated Track Pill (Zero Layout Distortion)
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-3.5 z-40 flex justify-center px-4">
      <WarmTooltipGroup delay={180} warmWindow={1200} travel={6}>
        <div className="pointer-events-auto relative flex h-11 items-center gap-1 rounded-full border border-white/[0.13] bg-[#0c0f15]/92 px-1.5 shadow-[0_16px_44px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.14)] backdrop-blur-2xl">
          <nav ref={navRef} aria-label="主工作台切换" className="relative flex items-center gap-1">
            {/* Single rAF-interpolated floating platinum pill behind buttons */}
            <span
              ref={pillRef}
              aria-hidden="true"
              className="pointer-events-none absolute left-0 top-0 h-8 rounded-full bg-gradient-to-b from-[#f8fafc] to-[#dce2ec] opacity-0 shadow-[0_2px_12px_rgba(255,255,255,0.2)] will-change-transform"
            />

            {NAV_ITEMS.map((item, idx) => {
              const Icon = item.icon;
              const active = activeWorkspace === item.id;
              const hasAlert = item.id === "radar" && manipScore >= 70;
              const hasPositions = item.id === "exec" && openPositions > 0;

              return (
                <WarmTooltip
                  key={item.id}
                  content={item.label}
                  shortcut={item.hotkey}
                  side="top"
                  gap={10}
                  surfaceColor="#161b26"
                  inkColor="#eef0f3"
                  size="sm"
                  disabled={active}
                >
                  <button
                    ref={(el) => {
                      btnRefs.current[idx] = el;
                    }}
                    type="button"
                    aria-label={item.label}
                    aria-current={active ? "page" : undefined}
                    onClick={() => onSelectWorkspace(item.id)}
                    style={{ width: active ? 108 : 36 }}
                    className={`relative z-10 flex h-8 items-center justify-start overflow-hidden rounded-full pl-2.5 transition-[width,color,background-color] duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      active
                        ? "text-[#090b10]"
                        : "text-[#7c8596] hover:bg-white/[0.06] hover:text-slate-100"
                    }`}
                  >
                    <Icon
                      className="size-4 shrink-0 transition-transform duration-200"
                      strokeWidth={active ? 2.15 : 1.75}
                    />

                    <span
                      className={`ml-1.5 whitespace-nowrap text-xs font-bold tracking-tight transition-[opacity,transform] duration-[200ms] ease-out ${
                        active
                          ? "translate-x-0 opacity-100 delay-[50ms]"
                          : "-translate-x-1 pointer-events-none opacity-0"
                      }`}
                    >
                      {item.label}
                    </span>

                    {!active && (hasPositions || hasAlert) && (
                      <span
                        className={`absolute right-1.5 top-1.5 size-1.5 rounded-full ${
                          hasAlert ? "bg-amber-400" : "bg-[#14c878]"
                        }`}
                      />
                    )}
                  </button>
                </WarmTooltip>
              );
            })}
          </nav>

          <div className="mx-0.5 h-4 w-px bg-white/[0.12]" aria-hidden="true" />

          <WarmTooltip
            content={zenMode ? "恢复完整视图" : "折叠指标卡，放大图表"}
            shortcut="Z"
            side="top"
            gap={10}
            surfaceColor="#161b26"
            inkColor="#eef0f3"
            size="sm"
          >
            <button
              type="button"
              onClick={onToggleZen}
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
