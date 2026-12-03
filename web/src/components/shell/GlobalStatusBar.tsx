import { useState } from "react";
import { Link } from "react-router-dom";
import { Bell, EyeOff, Globe, OctagonAlert, Search, Settings, ShieldCheck } from "lucide-react";
import CallChip from "@/components/CallChip";
import CountUp from "@/components/CountUp";
import DecryptedText from "@/components/DecryptedText";
import GlareHover from "@/components/GlareHover";
import StarBorder from "@/components/StarBorder";
import WarmTooltip from "@/components/WarmTooltip";
import { useDashboard, useGlobalStatus, useLiveReadiness } from "@/lib/hooks";
import { MARKET_LIST, useMarketScope } from "@/lib/market";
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
  const { market, setMarket } = useMarketScope();
  const [showEmergency, setShowEmergency] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);

  const exchangeOk = status?.exchange_state?.toLowerCase() === "ok";
  const engineOk = status?.freqtrade_state?.toLowerCase() !== "unavailable";
  const riskNormal = status?.risk_state?.toLowerCase() === "normal";

  const checks = readiness?.checks ?? [];
  const passedCount = checks.filter((c) => c.status === "healthy" || c.status === "passed").length;
  const liveReady = Boolean(readiness?.can_start_live_small);
  const modeLabel = liveReady ? "LIVE READY" : "模拟测试";

  const equity = dashboard?.account?.equity;
  const unreadAlerts = dashboard?.alerts?.length ?? 0;

  return (
    <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#0b0e14]/90 px-5 py-2 backdrop-blur-2xl">
      <div className="mx-auto flex max-w-[1520px] flex-wrap items-center justify-between gap-2.5">
        {/* Left: Looping Illuminated AlphaLoop Brand Logo + Multi-Asset Market Switcher */}
        <div className="flex flex-wrap items-center gap-2.5">
          <Link to="/" className="no-underline">
            <StarBorder
              as="div"
              color="#e5a93c"
              trailColor="#14c878"
              duration={4.6}
              radius={10}
              thickness={1.3}
              backgroundColor="rgba(16, 20, 29, 0.96)"
              textColor="#eef0f3"
              className="!px-2.5 !py-1 transition hover:brightness-110"
            >
              <div className="flex items-center gap-2">
                <GlareHover
                  width="22px"
                  height="22px"
                  borderRadius="6px"
                  background="#181d29"
                  borderColor="rgba(229, 169, 60, 0.45)"
                  glareColor="#e5a93c"
                  glareOpacity={0.45}
                  mode="hover"
                >
                  <div className="grid size-full place-items-center text-[11px] font-black text-[#e5a93c]">
                    A
                  </div>
                </GlareHover>
                <DecryptedText
                  text="AlphaLoop"
                  animateOn="view"
                  speed={35}
                  className="font-display text-[13px] font-bold tracking-tight text-white"
                />
              </div>
            </StarBorder>
          </Link>

          {/* Multi-Asset Global Market Selector: All / Crypto / A-Share / US / HK */}
          <div
            className="hidden items-center gap-0.5 rounded-lg border border-white/[0.08] bg-[#12151c] p-0.5 font-mono text-[10.5px] sm:flex"
            role="group"
            aria-label="全球市场域切换"
          >
            <Globe className="mx-1.5 size-3 text-[#6b7280]" />
            {MARKET_LIST.map((m) => {
              const active = market === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMarket(m.id)}
                  title={m.description}
                  className={cn(
                    "rounded-md px-2 py-0.5 transition-all duration-150",
                    active
                      ? "bg-[#e5a93c] font-bold text-[#08090c] shadow-[0_0_10px_rgba(229,169,60,0.28)]"
                      : "text-[#949ba6] hover:bg-white/[0.05] hover:text-white"
                  )}
                >
                  {m.shortLabel}
                </button>
              );
            })}
          </div>

          {/* Live System Telemetry Strip */}
          <div className="hidden items-center gap-3 rounded-lg border border-white/[0.08] bg-[#12151c] px-2.5 py-1 font-mono text-[10.5px] xl:flex">
            <StatusItem
              label="行情源"
              value={status ? (exchangeOk ? "OK" : "离线") : "—"}
              tone={exchangeOk ? "ok" : status ? "warn" : "warn"}
            />
            <StatusItem
              label="执行"
              value={status ? (engineOk ? "OK" : "待机") : "—"}
              tone={engineOk ? "ok" : "warn"}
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
              label="风控"
              value={status?.risk_state?.toUpperCase() ?? "—"}
              tone={riskNormal ? "ok" : "warn"}
            />
          </div>

          <div className="hidden 2xl:block">
            <CallChip
              icon="terminal"
              name="SCANNER"
              argument={exchangeOk ? "LIVE" : "STANDBY"}
              status={exchangeOk ? "done" : "idle"}
              size={11}
              color="#949ba6"
              doneColor="#14c878"
              surfaceColor="#12151c"
            />
          </div>
        </div>

        {/* Right: Restrained Ignition Status Pill + Equity + ⌘K + Settings + Notifications + E-STOP */}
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

          <WarmTooltip content="点击打开实盘准入门禁检查与切换模拟/实盘模式">
            <button
              type="button"
              onClick={onOpenIgnition}
              aria-label="打开实盘准入抽屉"
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[11px] font-semibold transition",
                liveReady
                  ? "border-[#14c878]/35 bg-[#14c878]/10 text-[#14c878] hover:border-[#14c878]/60"
                  : "border-white/[0.1] bg-[#12151c] text-[#cbd5e1] hover:border-[#e5a93c]/45 hover:text-white"
              )}
            >
              <ShieldCheck className={cn("size-3.5", liveReady ? "text-[#14c878]" : "text-[#e5a93c]")} />
              <span>
                {checks.length > 0 ? `${modeLabel} · ${passedCount}/${checks.length}` : modeLabel}
              </span>
            </button>
          </WarmTooltip>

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
