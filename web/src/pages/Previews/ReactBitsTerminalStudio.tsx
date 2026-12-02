import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import AnimatedContent from "@/components/AnimatedContent";
import CountUp from "@/components/CountUp";
import DecryptedText from "@/components/DecryptedText";
import GlareHover from "@/components/GlareHover";
import GlideSelect from "@/components/GlideSelect";
import GradualBlur from "@/components/GradualBlur";
import HoldButton from "@/components/HoldButton";
import LightRays from "@/components/LightRays";
import Noise from "@/components/Noise";
import SquishSwitch from "@/components/SquishSwitch";
import StarBorder from "@/components/StarBorder";
import SwipeToast from "@/components/SwipeToast";
import { CommandDock, type DockVariant } from "./components/CommandDock";
import { LiveIgnitionDrawer } from "./components/LiveIgnitionDrawer";
import { READINESS_GROUPS, SYMBOL_DATA, type WorkspaceId } from "./studioData";
import { AiSystemWorkspace } from "./workspaces/AiSystemWorkspace";
import { ExecWorkspace } from "./workspaces/ExecWorkspace";
import { RadarWorkspace } from "./workspaces/RadarWorkspace";
import { RiskWorkspace } from "./workspaces/RiskWorkspace";
import { StrategyWorkspace } from "./workspaces/StrategyWorkspace";

const WORKSPACE_KEYS: Record<string, WorkspaceId> = {
  "1": "exec",
  "2": "strategy",
  "3": "radar",
  "4": "risk",
  "5": "ai",
};

export function ReactBitsTerminalStudio() {
  const [ws, setWs] = useState<WorkspaceId>("exec");
  const [symbol, setSymbol] = useState("BTC/USDT");
  const [allowEntries, setAllowEntries] = useState(true);
  const [runMode, setRunMode] = useState<"PAPER" | "LIVE" | "HALTED">("PAPER");
  const [ignitionOpen, setIgnitionOpen] = useState(false);
  const [dockVariant, setDockVariant] = useState<DockVariant>("kinetic");
  const [zenMode, setZenMode] = useState(false);

  const [gates, setGates] = useState<Record<string, boolean>>(() => {
    const map: Record<string, boolean> = {};
    READINESS_GROUPS.forEach((g) => g.items.forEach((it) => (map[it.id] = it.done)));
    return map;
  });

  const [toastOpen, setToastOpen] = useState(false);
  const [toastTitle, setToastTitle] = useState("");
  const [toastDesc, setToastDesc] = useState("");

  const notify = (title: string, desc: string) => {
    setToastTitle(title);
    setToastDesc(desc);
    setToastOpen(true);
  };

  const symInfo = SYMBOL_DATA[symbol] ?? SYMBOL_DATA["BTC/USDT"];
  const allGateItems = READINESS_GROUPS.flatMap((g) => g.items);
  const completedGates = Object.values(gates).filter(Boolean).length;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || e.metaKey || e.ctrlKey || e.altKey) return;
      const mapped = WORKSPACE_KEYS[e.key];
      if (mapped) setWs(mapped);
      if (e.key === "z" || e.key === "Z") setZenMode((z) => !z);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div className="relative flex h-screen w-full flex-col overflow-hidden bg-[#07090d] text-[#eef0f3]">
      {/* Atmospheric Institutional Obsidian Backdrop */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
        <LightRays
          raysOrigin="top-center"
          raysColor="#cbd5e1"
          opacity={0.075}
          rayLength={1.25}
          lightSpread={1.15}
          fadeDistance={1.1}
          followMouse
          mouseInfluence={0.07}
        />
        <Noise opacity={0.022} fps={10} blendMode="overlay" />
      </div>

      {/* High-Contrast Institutional Top Header */}
      <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-[#0b0e14]/82 px-5 py-2 backdrop-blur-2xl">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2.5">
            <GlareHover
              width="28px"
              height="28px"
              borderRadius="7px"
              background="#141822"
              borderColor="rgba(229, 169, 60, 0.45)"
              glareColor="#e5a93c"
              glareOpacity={0.35}
              mode="hover"
            >
              <div className="grid size-full place-items-center text-xs font-black text-[#e5a93c]">
                A
              </div>
            </GlareHover>
            <DecryptedText
              text="AlphaLoop"
              animateOn="view"
              speed={35}
              className="text-sm font-bold tracking-tight text-white"
            />
          </div>

          <StarBorder
            as="button"
            onClick={() => setIgnitionOpen(true)}
            color={runMode === "HALTED" ? "#ef455a" : runMode === "LIVE" ? "#14c878" : "#e5a93c"}
            trailColor={runMode === "HALTED" ? "#fda4af" : "#14c878"}
            duration={5.2}
            radius={8}
            thickness={1.2}
            backgroundColor={
              runMode === "HALTED"
                ? "rgba(239, 69, 90, 0.14)"
                : runMode === "LIVE"
                ? "rgba(20, 200, 120, 0.12)"
                : "rgba(229, 169, 60, 0.1)"
            }
            textColor={
              runMode === "HALTED" ? "#fda4af" : runMode === "LIVE" ? "#14c878" : "#e5a93c"
            }
            className="!px-2.5 !py-1 font-mono text-[11px] !font-bold transition hover:brightness-110"
          >
            <ShieldCheck className="size-3.5" />
            <span>{runMode} · 准入 {completedGates}/{allGateItems.length}</span>
          </StarBorder>

          <GlideSelect
            value={symbol}
            onChange={(val) => {
              setSymbol(val);
              notify("标的已切换", `全站 K 线、盘口、8 维操纵雷达与 HTF 裁决庭已同步至 ${val}`);
            }}
            size="sm"
            accentColor="#e5a93c"
            surfaceColor="#14171f"
            highlightColor="#1e2330"
            textColor="#eef0f3"
            options={[
              { value: "BTC/USDT", label: "BTC/USDT", tag: "+2.14%" },
              { value: "ETH/USDT", label: "ETH/USDT", tag: "+1.42%" },
              { value: "SOL/USDT", label: "SOL/USDT", tag: "M4 警戒" },
            ]}
          />

          <GlideSelect
            value={dockVariant}
            onChange={(val) => setDockVariant(val as DockVariant)}
            size="sm"
            accentColor="#94a3b8"
            surfaceColor="#14171f"
            highlightColor="#1e2330"
            textColor="#cbd5e1"
            options={[
              { value: "kinetic", label: "Dock · 灵动收缩", tag: "默认" },
              { value: "pillnav", label: "Dock · PillNav", tag: "流体" },
              { value: "gooey", label: "Dock · GooeyNav", tag: "水滴" },
              { value: "glassicons", label: "Dock · 光学棱镜", tag: "玻璃" },
            ]}
          />

          <div className="hidden items-center gap-4 rounded-md border border-white/[0.08] bg-[#12151c] px-3 py-1 font-mono text-[11px] text-[#949ba6] xl:flex">
            <span>标记价 <strong className="text-[#eef0f3]">{symInfo.mark.toLocaleString()}</strong></span>
            <span>费率 <strong className="text-[#e5a93c]">{symInfo.funding} · 01:02:18</strong></span>
            <span>Fast <strong className="text-[#14c878]">21ms</strong></span>
            <span>AI Slow <strong className="text-sky-400">4h Cache</strong></span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="hidden items-center gap-2 rounded-md border border-white/[0.08] bg-[#12151c] px-2.5 py-1 text-xs md:flex">
            <span className="text-[#949ba6]">{zenMode ? "组合净值" : "可用保证金"}</span>
            <CountUp
              to={zenMode ? 134820.4 : 98420.0}
              from={zenMode ? 134820.4 : 98420.0}
              prefix="$"
              decimals={2}
              className={`font-mono font-bold ${zenMode ? "text-[#14c878]" : "text-slate-100"}`}
            />
          </div>

          <div className="flex items-center gap-2 rounded-md border border-white/[0.08] bg-[#12151c] px-2.5 py-1">
            <SquishSwitch
              checked={allowEntries}
              onChange={(next) => {
                setAllowEntries(next);
                notify(
                  next ? "允许新开仓" : "禁止新开仓（已持久化）",
                  next ? "风控防火墙已恢复放行" : "重启进程后仍保持锁定，直到人工解除"
                );
              }}
              trackColor="#ef455a"
              trackOnColor="#14c878"
              width={40}
              height={20}
              ariaLabel="允许新开仓开关"
            />
            <span className="text-xs font-medium text-slate-200">
              {allowEntries ? "允许新开仓" : "已禁开新仓"}
            </span>
          </div>

          <HoldButton
            size="sm"
            holdTime={1200}
            backgroundColor="#261217"
            fillColor="#ef455a"
            textColor="#fda4af"
            fillTextColor="#ffffff"
            doneLabel="已全平锁定"
            onHold={() => {
              setAllowEntries(false);
              setRunMode("HALTED");
              notify("E-STOP 已执行", "已撤销全部委托、模拟全平并锁定新开仓");
            }}
          >
            长按 E-STOP 全平
          </HoldButton>
        </div>
      </header>

      {/* Full-Width Main Workspace (Dock-first, zero LineSidebar) */}
      <main className="relative z-10 flex-1 overflow-y-auto px-5 pb-24 pt-4">
        <AnimatedContent key={ws} trigger="mount" distance={8} duration={0.22} blur={0}>
          {ws === "exec" && <ExecWorkspace key={symbol} symbol={symbol} symInfo={symInfo} zenMode={zenMode} onNotify={notify} />}
          {ws === "strategy" && <StrategyWorkspace onNotify={notify} />}
          {ws === "radar" && <RadarWorkspace symbol={symbol} symInfo={symInfo} />}
          {ws === "risk" && <RiskWorkspace symbol={symbol} symInfo={symInfo} onNotify={notify} />}
          {ws === "ai" && <AiSystemWorkspace symbol={symbol} symInfo={symInfo} onNotify={notify} />}
        </AnimatedContent>
      </main>

      {/* Bottom Edge Gradual Blur Veil above CommandDock */}
      <GradualBlur
        position="bottom"
        target="parent"
        height="76px"
        strength={2.0}
        opacity={0.95}
        tint="rgba(7, 9, 13, 0.88)"
        zIndex={30}
      />

      {/* Redesigned Flagship Dock (4 Live-Switchable React Bits Architectures) */}
      <CommandDock
        variant={dockVariant}
        activeWorkspace={ws}
        onSelectWorkspace={(next) => setWs(next)}
        zenMode={zenMode}
        onToggleZen={() => {
          setZenMode((z) => {
            const next = !z;
            notify(next ? "已开启专注盯盘" : "已恢复全貌视图", next ? "折叠顶栏指标以放大图表操作区" : "已展开顶栏组合 KPI 卡片");
            return next;
          });
        }}
        openPositions={2}
        manipScore={symInfo.manip}
      />

      {/* Pre-Flight Live Ignition Drawer (from Topbar) */}
      <LiveIgnitionDrawer
        open={ignitionOpen}
        onClose={() => setIgnitionOpen(false)}
        gates={gates}
        onToggleGate={(id, chk) => setGates((p) => ({ ...p, [id]: chk }))}
        onIgnite={() => {
          setRunMode("LIVE");
          setIgnitionOpen(false);
          notify("Live Small 已开启", "小额实盘通道已点火，L4 保护止损自动武装");
        }}
      />

      {/* Live SwipeToast Feedback */}
      <div className="fixed bottom-24 right-5 z-50">
        <SwipeToast
          open={toastOpen}
          onClose={() => setToastOpen(false)}
          title={toastTitle}
          description={toastDesc}
          background="#141821"
          color="#eef0f3"
          fuseColor="#e5a93c"
          duration={3200}
        />
      </div>
    </div>
  );
}
