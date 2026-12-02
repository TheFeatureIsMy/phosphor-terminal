import { useState } from "react";
import { Link } from "react-router-dom";
import { Bell, EyeOff, OctagonAlert, Search, Settings, ShieldCheck } from "lucide-react";
import CallChip from "@/components/CallChip";
import CountUp from "@/components/CountUp";
import DecryptedText from "@/components/DecryptedText";
import GlareHover from "@/components/GlareHover";
import StarBorder from "@/components/StarBorder";
import WarmTooltip from "@/components/WarmTooltip";
import { useDashboard, useGlobalStatus, useLiveReadiness } from "@/lib/hooks";
import { cn } from "@/lib/utils";
import { useZenMode } from "@/lib/zen";
import { EmergencyStopDialog } from "./EmergencyStopDialog";
import { NotificationPopover } from "./NotificationPopover";

function StatusItem({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: "ok" | "warn" | "bad";
}) {
  const dot =
    tone === "ok"
      ? "bg-[#14c878] shadow-[0_0_6px_rgba(20,200,120,0.7)]"
      : tone === "warn"
      ? "bg-amber-400"
      : "bg-[#ef455a]";
  const valColor =
    tone === "ok"
      ? "text-[#14c878]"
      : tone === "warn"
      ? "text-amber-400"
      : "text-[#ef455a]";

  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span className={cn("inline-block size-1.5 rounded-full", dot)} />
      <span className="text-[#6b7280]">{label}</span>
      <span className={cn("font-semibold", valColor)}>{value}</span>
    </span>
  );
}

export function GlobalStatusBar({
  onOpenPalette,
  onOpenIgnition,
}: {
  onOpenPalette: () => void;
  onOpenIgnition: () => void;
}) {
  const { data: status } = useGlobalStatus();
  const { data: readiness } = useLiveReadiness();
  const { data: dashboard } = useDashboard();
  const { zenMode, toggleZen } = useZenMode();
  const [showEmergency, setShowEmergency] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);

  const exchangeOk = status?.exchange_state?.toLowerCase() === "ok";
  const engineOk = status?.freqtrade_state?.toLowerCase() !== "unavailable";
  const riskNormal = status?.risk_state?.toLowerCase() === "normal";

  const checks = readiness?.checks ?? [];
  const passedCount = checks.filter((c) => c.status === "healthy" || c.status === "passed").length;
  const liveReady = Boolean(readiness?.can_start_live_small);
  const modeLabel = liveReady ? "LIVE READY" : "PAPER";

  const equity = dashboard?.account?.equity;
  const unreadAlerts = dashboard?.alerts?.length ?? 0;

  return (
    <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#0b0e14]/88 px-5 py-2 backdrop-blur-2xl">
      <div className="mx-auto flex max-w-[1520px] flex-wrap items-center justify-between gap-3">
        {/* Left: Obsidian Brand + Ignition Drawer Trigger + Live Telemetry */}
        <div className="flex flex-wrap items-center gap-2.5">
          <Link to="/" className="flex items-center gap-2 no-underline">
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
          </Link>

          <WarmTooltip content="点击打开实盘准入检查与点火抽屉">
            <button
              type="button"
              onClick={onOpenIgnition}
              className="cursor-pointer bg-transparent p-0"
              aria-label="打开实盘准入抽屉"
            >
              <StarBorder
                as="span"
                color={liveReady ? "#14c878" : "#e5a93c"}
                trailColor="#14c878"
                duration={5.2}
                radius={8}
                thickness={1.2}
                backgroundColor={
                  liveReady
                    ? "rgba(20, 200, 120, 0.12)"
                    : "rgba(229, 169, 60, 0.1)"
                }
                textColor={liveReady ? "#14c878" : "#e5a93c"}
                className="!px-2.5 !py-1 font-mono text-[11px] !font-bold transition hover:brightness-110"
              >
                <ShieldCheck className="size-3.5" />
                <span>
                  {checks.length > 0
                    ? `${modeLabel} · 准入 ${passedCount}/${checks.length}`
                    : `${modeLabel} · 实盘准入`}
                </span>
              </StarBorder>
            </button>
          </WarmTooltip>

          <div className="hidden items-center gap-3.5 rounded-lg border border-white/[0.08] bg-[#12151c] px-3 py-1 font-mono text-[11px] xl:flex">
            <StatusItem
              label="交易所"
              value={status ? (exchangeOk ? "OK" : "ERR") : "—"}
              tone={exchangeOk ? "ok" : status ? "bad" : "warn"}
            />
            <StatusItem
              label="引擎"
              value={status ? (engineOk ? "OK" : "DOWN") : "—"}
              tone={engineOk ? "ok" : status ? "bad" : "warn"}
            />
            <StatusItem
              label="Fast"
              value={
                status?.fast_track_latency_ms != null && status.fast_track_latency_ms >= 0
                  ? `${status.fast_track_latency_ms}ms`
                  : "IDLE"
              }
              tone="ok"
            />
            <StatusItem
              label="Redis"
              value={
                status?.redis_rtt_ms != null && status.redis_rtt_ms >= 0
                  ? `${status.redis_rtt_ms}ms`
                  : "LOCAL"
              }
              tone="ok"
            />
            <StatusItem
              label="风险"
              value={status?.risk_state?.toUpperCase() ?? "—"}
              tone={riskNormal ? "ok" : "warn"}
            />
            <span className="text-[#949ba6]">
              持仓 <strong className="text-white">{status?.open_positions ?? 0}</strong>
            </span>
          </div>

          <div className="hidden 2xl:block">
            <CallChip
              icon="terminal"
              name="PULSE"
              argument={exchangeOk ? "STREAM OK" : "STANDBY"}
              status={exchangeOk ? "done" : "idle"}
              size={11}
              color="#949ba6"
              doneColor="#14c878"
              surfaceColor="#12151c"
            />
          </div>
        </div>

        {/* Right: Zen badge + Equity Pill + CommandPalette + Settings + Notifications + E-STOP */}
        <div className="flex items-center gap-2">
          {zenMode && (
            <button
              type="button"
              onClick={toggleZen}
              className="inline-flex items-center gap-1 rounded-md border border-[#e5a93c]/40 bg-[#e5a93c]/12 px-2 py-1 font-mono text-[10.5px] font-semibold text-[#e5a93c] hover:bg-[#e5a93c]/20"
            >
              <EyeOff className="size-3" />
              ZEN · Z
            </button>
          )}

          {typeof equity === "number" && (
            <div className="hidden items-center gap-2 rounded-lg border border-white/[0.08] bg-[#12151c] px-2.5 py-1 text-xs md:flex">
              <span className="text-[#949ba6]">权益</span>
              <CountUp
                to={equity}
                from={equity}
                prefix="$"
                decimals={2}
                className="font-mono font-bold text-[#14c878]"
              />
            </div>
          )}

          <button
            type="button"
            onClick={onOpenPalette}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#12151c] px-2.5 py-1.5 font-mono text-[11px] text-[#949ba6] transition hover:border-[#e5a93c]/40 hover:text-white"
            title="全局命令与快速跳转 (⌘K)"
          >
            <Search className="size-3.5" />
            <span className="hidden sm:inline">⌘K</span>
          </button>

          <Link
            to="/settings"
            aria-label="打开工作站设置"
            title="连接、工作站与成员设置"
            className="rounded-lg border border-white/[0.08] bg-[#12151c] p-1.5 text-[#949ba6] transition hover:border-white/20 hover:text-white"
          >
            <Settings className="size-4" />
          </Link>

          <button
            type="button"
            onClick={() => setShowNotifications((v) => !v)}
            className="relative rounded-lg border border-white/[0.08] bg-[#12151c] p-1.5 text-[#949ba6] transition hover:border-white/20 hover:text-white"
            title="通知中心"
          >
            <Bell className="size-4" />
            {unreadAlerts > 0 && (
              <span className="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-[#e5a93c] shadow-[0_0_6px_#e5a93c]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowEmergency(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#ef455a]/45 bg-[#261217] px-3 py-1.5 text-xs font-semibold text-[#fda4af] transition hover:border-[#ef455a] hover:bg-[#ef455a]/25 hover:text-white"
          >
            <OctagonAlert className="size-3.5" />
            <span>紧急停止</span>
          </button>
        </div>
      </div>

      {showEmergency && <EmergencyStopDialog onClose={() => setShowEmergency(false)} />}
      {showNotifications && <NotificationPopover onClose={() => setShowNotifications(false)} />}
    </header>
  );
}
