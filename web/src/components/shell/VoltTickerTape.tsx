import { useEffect, useMemo, useState } from "react";
import { ACCOUNT_BASE_CURRENCY, ACCOUNT_BASE_CURRENCY_CODE } from "@/lib/format";
import { useDashboard, useGlobalStatus, useLiveReadiness } from "@/lib/hooks";
import { MARKET_LIST, useMarketScope } from "@/lib/market";
import { countPassedReadinessChecks } from "@/lib/readinessStatus";
import { useZenMode } from "@/lib/zen";
import { useTheme } from "@/theme/ThemeProvider";
import { cn } from "@/lib/utils";

interface TapeSegment {
  id: string;
  label: string;
  value: string;
  tone?: "up" | "down" | "volt" | "warn" | "muted";
}

/**
 * Authentic VOLT Electric Scrolling Telemetry & Market Ribbon.
 * Streams real live BFF status, readiness gate, risk budget, and portfolio state
 * without fabricating mock prices when exchange feeds are offline.
 */
export function VoltTickerTape() {
  const { zenMode } = useZenMode();
  const { isCyber } = useTheme();
  const { market } = useMarketScope();
  const activeMarket = MARKET_LIST.find((m) => m.id === market) ?? MARKET_LIST[0];
  const { data: dashboard } = useDashboard();
  const { data: status } = useGlobalStatus();
  const { data: readiness } = useLiveReadiness();
  const [clock, setClock] = useState(() => {
    const d = new Date();
    return {
      hh: String(d.getHours()).padStart(2, "0"),
      mm: String(d.getMinutes()).padStart(2, "0"),
      ss: String(d.getSeconds()).padStart(2, "0"),
    };
  });

  useEffect(() => {
    if (!isCyber) return;
    const id = window.setInterval(() => {
      const d = new Date();
      setClock({
        hh: String(d.getHours()).padStart(2, "0"),
        mm: String(d.getMinutes()).padStart(2, "0"),
        ss: String(d.getSeconds()).padStart(2, "0"),
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [isCyber]);

  const segments = useMemo<TapeSegment[]>(() => {
    const { passed, total } = countPassedReadinessChecks(readiness?.checks);
    const liveReady = Boolean(readiness?.can_start_live_small);
    const eq = dashboard?.account?.equity;
    const todayPnl = dashboard?.account?.today_pnl_pct;
    const riskState = (status?.risk_state ?? dashboard?.risk?.global_state ?? "NORMAL").toUpperCase();
    const exchangeOk = (status?.exchange_state ?? dashboard?.system?.exchange_state ?? "").toLowerCase() === "ok";
    const fastTrackMs = dashboard?.system?.fast_track_latency_ms;
    const redisMs = dashboard?.system?.redis_rtt_ms;
    const dailyLeft = dashboard?.risk?.daily_loss_remaining_pct;
    const running = dashboard?.runtime?.running_strategies ?? 0;
    const openPos = dashboard?.runtime?.open_positions ?? 0;

    const riskLabel =
      riskState === "NORMAL" ? "防线正常" : riskState === "RESTRICTED" ? "已限流" : "已拦截";

    const list: TapeSegment[] = [
      {
        id: "scope",
        label: "市场",
        value: activeMarket.shortLabel,
        tone: "volt",
      },
      {
        id: "gate",
        label: "准入",
        value: liveReady ? `可小仓实盘 · ${passed}/${total}` : `模拟观察 · ${passed}/${total}`,
        tone: liveReady ? "up" : "volt",
      },
      {
        id: "exchange",
        label: "行情",
        value: exchangeOk ? "已连通" : "待机/仿真",
        tone: exchangeOk ? "up" : "warn",
      },
      {
        id: "risk",
        label: "风控",
        value: riskLabel,
        tone: riskState === "NORMAL" ? "up" : riskState === "RESTRICTED" ? "warn" : "down",
      },
      {
        id: "equity",
        label: `净值(${ACCOUNT_BASE_CURRENCY_CODE})`,
        value:
          eq != null && eq > 0
            ? `${ACCOUNT_BASE_CURRENCY}${eq.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
            : "模拟盘",
        tone: "muted",
      },
      {
        id: "pnl",
        label: "今日",
        value:
          todayPnl != null && Number.isFinite(todayPnl)
            ? `${todayPnl >= 0 ? "+" : ""}${todayPnl.toFixed(2)}%`
            : "0.00%",
        tone: todayPnl != null && todayPnl > 0 ? "up" : todayPnl != null && todayPnl < 0 ? "down" : "muted",
      },
      {
        id: "runtime",
        label: "引擎",
        value: `${running} 运行 · ${openPos} 持仓`,
        tone: running > 0 ? "volt" : "muted",
      },
      {
        id: "budget",
        label: "日损余量",
        value: dailyLeft != null ? `${Math.round(dailyLeft)}%` : "100%",
        tone: dailyLeft != null && dailyLeft < 30 ? "warn" : "up",
      },
      {
        id: "latency",
        label: "快车道",
        value: fastTrackMs != null && fastTrackMs > 0 ? `${Math.round(fastTrackMs)}ms` : "就绪",
        tone: "volt",
      },
      {
        id: "redis",
        label: "缓存",
        value: redisMs != null && redisMs > 0 ? `${Math.round(redisMs)}ms` : "本地",
        tone: "muted",
      },
    ];
    return list;
  }, [market, activeMarket.shortLabel, readiness, dashboard, status]);

  if (zenMode) return null;

  const toneCls = (tone?: TapeSegment["tone"]) =>
    tone === "up"
      ? "text-bull"
      : tone === "down"
      ? "text-bear"
      : tone === "volt"
      ? "text-accent-text"
      : tone === "warn"
      ? "text-warn"
      : "text-text";

  const renderPass = (prefix: string) =>
    segments.map((seg) => (
      <span key={`${prefix}-${seg.id}`} className="inline-flex items-center gap-1.5">
        <span className="text-[11px] tracking-[0.04em] text-text-3">{seg.label}</span>
        <strong className={cn("tnum text-[11px] font-semibold", toneCls(seg.tone))}>{seg.value}</strong>
        <span className="ml-2 text-border-hover">·</span>
      </span>
    ));

  return (
    <div
      className="volt-tape relative shrink-0 select-none"
      style={{
        maskImage: "linear-gradient(to right, transparent, black 20px, black calc(100% - 20px), transparent)",
        WebkitMaskImage: "linear-gradient(to right, transparent, black 20px, black calc(100% - 20px), transparent)",
      }}
      aria-hidden="true"
    >
      <div className="volt-tape-track">
        {renderPass("a")}
        {renderPass("b")}
      </div>
      {isCyber && (
        <div className="absolute right-0 top-0 bottom-0 flex items-center gap-2 border-l border-border bg-[#0c0c0e]/95 px-3 font-mono text-[11px] text-accent-text/85 backdrop-blur-md">
          <span className="volt-led" />
          <span className="tnum tracking-[0.08em]">
            {clock.hh}
            <span className="cyber-blink">:</span>
            {clock.mm}
            <span className="cyber-blink">:</span>
            {clock.ss}
          </span>
        </div>
      )}
    </div>
  );
}
