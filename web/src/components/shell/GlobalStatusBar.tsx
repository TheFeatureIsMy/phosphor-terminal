import { useState } from "react";
import { Link } from "react-router-dom";
import { Bell, EyeOff, Globe, Layers, OctagonAlert, Search, Settings, ShieldCheck } from "lucide-react";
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
import { useTheme } from "@/theme/ThemeProvider";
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
  const { isDark } = useTheme();
  const { market, setMarket, sector, sectors, setSector } = useMarketScope();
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
    <header
      className={cn(
        "sticky top-0 z-30 border-b border-border bg-card/92 px-5 backdrop-blur-2xl xl:px-7 2xl:px-8",
        zenMode ? "py-1.5" : "py-2"
      )}
    >
      <div className="flex w-full flex-wrap items-center justify-between gap-2.5">
        {/* Left: Looping Illuminated AlphaLoop Brand Logo (hidden in Focus Mode) + Multi-Asset Market Switcher */}
        <div className="flex flex-wrap items-center gap-2.5">
          {!zenMode && (
            <Link to="/" className="no-underline">
              <StarBorder
                as="div"
                color="#e5a93c"
                trailColor="#14c878"
                duration={4.6}
                radius={10}
                thickness={1.3}
                backgroundColor={isDark ? "rgba(16, 20, 29, 0.96)" : "rgba(255, 255, 255, 0.96)"}
                textColor={isDark ? "#eef0f3" : "#0f172a"}
                className="!px-2.5 !py-1 transition hover:brightness-105"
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
                  <span className="inline-block min-w-[74px]">
                    <DecryptedText
                      text="AlphaLoop"
                      animateOn="view"
                      speed={35}
                      className="font-display text-[13px] font-bold tracking-tight text-text"
                    />
                  </span>
                </div>
              </StarBorder>
            </Link>
          )}

          {/* Multi-Asset Global Market Selector: All / Crypto / A-Share / US / HK */}
          <div
            className="hidden items-center gap-0.5 rounded-lg border border-border bg-surface p-0.5 font-mono text-[10.5px] sm:flex"
            role="group"
            aria-label="全球市场域切换"
          >
            <Globe className="mx-1.5 size-3 text-text-3" />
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
                      ? "bg-accent font-bold text-on-accent shadow-[0_0_10px_rgba(229,169,60,0.28)]"
                      : "text-text-2 hover:bg-surface-hover hover:text-text"
                  )}
                >
                  {m.shortLabel}
                </button>
              );
            })}
          </div>

          {/* Global Sector / Industry Selector */}
          <div
            className="hidden items-center gap-1 rounded-lg border border-border bg-surface px-2 py-0.5 font-mono text-[10.5px] md:flex"
            title="按行业 / 赛道切换全市场研究与组合篮子作用域"
          >
            <Layers className="size-3 text-accent-text" />
            <select
              aria-label="全球行业赛道筛选"
              value={sector}
              onChange={(e) => setSector(e.target.value)}
              className="max-w-[148px] cursor-pointer bg-transparent py-0.5 text-[11px] font-semibold text-text outline-none"
            >
              <option value="all" className="bg-card text-text">
                全部行业 ({sectors.length})
              </option>
              {sectors.map((s) => (
                <option key={s.id} value={s.id} className="bg-card text-text">
                  {market === "all" ? `[${s.marketId === "a_share" ? "A股" : s.marketId === "us_stock" ? "美股" : s.marketId === "hk_stock" ? "港股" : "币"}] ${s.name}` : s.name}
                </option>
              ))}
            </select>
          </div>

          {!zenMode && (
            <>
              {/* Live System Telemetry Strip */}
              <div className="hidden items-center gap-3 rounded-lg border border-border bg-surface px-2.5 py-1 font-mono text-[10.5px] xl:flex">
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
            </>
          )}
        </div>

        {/* Right: Restrained Ignition Status Pill + Equity + ⌘K + Settings + Notifications + E-STOP */}
        <div className="flex items-center gap-2">
          {zenMode && (
            <button
              type="button"
              onClick={toggleZen}
              className="inline-flex items-center gap-1.5 rounded-lg border border-accent/45 bg-accent-soft px-2.5 py-1 font-mono text-[11px] font-semibold text-accent-text hover:brightness-110"
            >
              <EyeOff className="size-3" />
              专注中 · Z / Esc 退出
            </button>
          )}

          {!zenMode && (
            <WarmTooltip content="点击打开实盘准入门禁检查与切换模拟/实盘模式">
              <button
                type="button"
                onClick={onOpenIgnition}
                aria-label="打开实盘准入抽屉"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[11px] font-semibold transition",
                  liveReady
                    ? "border-[#14c878]/35 bg-[#14c878]/10 text-[#14c878] hover:border-[#14c878]/60"
                    : "border-border bg-surface text-text-2 hover:border-accent/45 hover:text-text"
                )}
              >
                <ShieldCheck className={cn("size-3.5", liveReady ? "text-[#14c878]" : "text-[#e5a93c]")} />
                <span>
                  {checks.length > 0 ? `${modeLabel} · ${passedCount}/${checks.length}` : modeLabel}
                </span>
              </button>
            </WarmTooltip>
          )}

          {typeof equity === "number" && (
            <div className="hidden items-center gap-2 rounded-lg border border-border bg-surface px-2.5 py-1 text-xs md:flex">
              <span className="text-text-2">权益</span>
              <CountUp
                to={equity}
                from={equity}
                prefix="$"
                decimals={2}
                className="font-mono font-bold text-bull"
              />
            </div>
          )}

          {!zenMode && (
            <>
              <button
                type="button"
                onClick={onOpenPalette}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 font-mono text-[11px] text-text-2 transition hover:border-accent/40 hover:text-text"
                title="全局命令与快速跳转 (⌘K)"
              >
                <Search className="size-3.5" />
                <span className="hidden sm:inline">⌘K</span>
              </button>

              <Link
                to="/settings"
                aria-label="打开工作站设置"
                title="连接、工作站与成员设置"
                className="rounded-lg border border-border bg-surface p-1.5 text-text-2 transition hover:border-border-hover hover:text-text"
              >
                <Settings className="size-4" />
              </Link>

              <button
                type="button"
                onClick={() => setShowNotifications((v) => !v)}
                className="relative rounded-lg border border-border bg-surface p-1.5 text-text-2 transition hover:border-border-hover hover:text-text"
                title="通知中心"
              >
                <Bell className="size-4" />
                {unreadAlerts > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-[#e5a93c] shadow-[0_0_6px_#e5a93c]" />
                )}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setShowEmergency(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-bear/45 bg-bear/12 px-3 py-1.5 text-xs font-semibold text-bear transition hover:border-bear hover:bg-bear hover:text-on-bear"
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
