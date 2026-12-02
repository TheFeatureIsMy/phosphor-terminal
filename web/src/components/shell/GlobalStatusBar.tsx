import { useState } from "react";
import { Link } from "react-router-dom";
import { Bell, OctagonAlert, Search, Settings, ShieldCheck } from "lucide-react";
import CountUp from "@/components/CountUp";
import DecryptedText from "@/components/DecryptedText";
import GlareHover from "@/components/GlareHover";
import StarBorder from "@/components/StarBorder";
import { useDashboard, useGlobalStatus, useLiveReadiness } from "@/lib/hooks";
import { cn } from "@/lib/utils";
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
}: {
  onOpenPalette: () => void;
}) {
  const { data: status } = useGlobalStatus();
  const { data: readiness } = useLiveReadiness();
  const { data: dashboard } = useDashboard();
  const [showEmergency, setShowEmergency] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);

  const exchangeOk = status?.exchange_state?.toLowerCase() === "ok";
  const engineOk = status?.freqtrade_state?.toLowerCase() !== "unavailable";
  const riskNormal = status?.risk_state?.toLowerCase() === "normal";

  const checks = readiness?.checks ?? [];
  const passedCount = checks.filter((c) => c.status === "healthy").length;
  const liveReady = Boolean(readiness?.can_start_live_small);
  const modeLabel = liveReady ? "LIVE READY" : "PAPER";

  const equity = dashboard?.account?.equity;

  return (
    <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#0b0e14]/86 px-5 py-2 backdrop-blur-2xl">
      <div className="mx-auto flex max-w-[1520px] flex-wrap items-center justify-between gap-3">
        {/* Left: Obsidian Brand + StarBorder Ignition Link + Single-Line Live Telemetry */}
        <div className="flex flex-wrap items-center gap-3">
          <Link to="/" className="flex items-center gap-2.5 no-underline">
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

          <Link to="/live-readiness" className="no-underline">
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
          </Link>

          <div className="hidden items-center gap-4 rounded-md border border-white/[0.08] bg-[#12151c] px-3 py-1 font-mono text-[11px] xl:flex">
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
              value={`${status?.fast_track_latency_ms ?? 0}ms`}
              tone="ok"
            />
            <StatusItem
              label="Redis"
              value={`${status?.redis_rtt_ms ?? 0}ms`}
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
        </div>

        {/* Right: Equity Pill + Settings Link + CommandPalette + Notifications + E-STOP */}
        <div className="flex items-center gap-2">
          {typeof equity === "number" && (
            <div className="hidden items-center gap-2 rounded-md border border-white/[0.08] bg-[#12151c] px-2.5 py-1 text-xs md:flex">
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
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#12151c] px-2.5 py-1.5 font-mono text-[11px] text-[#949ba6] transition hover:border-white/20 hover:text-white"
            title="全局命令面板 (⌘K)"
          >
            <Search className="size-3.5" />
            <span className="hidden sm:inline">⌘K</span>
          </button>

          <Link
            to="/settings"
            aria-label="系统设置"
            title="系统设置 · 租户与成员"
            className="rounded-lg border border-white/[0.08] bg-[#12151c] p-1.5 text-[#949ba6] transition hover:border-white/20 hover:text-white"
          >
            <Settings className="size-4" />
          </Link>

          <button
            type="button"
            onClick={() => setShowNotifications((v) => !v)}
            className="rounded-lg border border-white/[0.08] bg-[#12151c] p-1.5 text-[#949ba6] transition hover:border-white/20 hover:text-white"
            title="通知中心"
          >
            <Bell className="size-4" />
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
