import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { DeskChart, type DeskCandle, type DeskMarker, type DeskPriceLine } from "@/components/desk/DeskChart";
import { ObsidianDrawer } from "@/components/shell/ObsidianDrawer";
import { SymbolIcon } from "@/components/shell/SymbolIcon";
import { VoltButton } from "@/components/shell/VoltButton";
import { api } from "@/lib/api";
import { formatExitReasonCn, formatPrice } from "@/lib/format";
import { useTheme } from "@/theme/ThemeProvider";
import { cn } from "@/lib/utils";

export interface BacktestTradeRecord {
  symbol?: string;
  pair?: string;
  side?: string;
  open_time?: string;
  open_date?: string;
  close_time?: string;
  close_date?: string;
  open_price?: number;
  open_rate?: number;
  close_price?: number;
  close_rate?: number;
  quantity?: number;
  profit?: number;
  profit_pct?: number;
  exit_reason?: string;
  [key: string]: unknown;
}

const VALID_CANDLE_TFS = new Set(["1m", "5m", "15m", "30m", "1h", "4h", "12h", "1d"]);

function normalizeCandleTf(tf?: string): string {
  if (!tf) return "1d";
  const lower = tf.toLowerCase();
  if (VALID_CANDLE_TFS.has(lower)) return lower;
  return "1d";
}

function toEpochSec(raw?: string): number | null {
  if (!raw) return null;
  const ms = Date.parse(String(raw));
  if (Number.isNaN(ms)) return null;
  return Math.floor(ms / 1000);
}

function snapToNearestCandle(candles: DeskCandle[], targetSec: number | null): number | null {
  if (targetSec == null || candles.length === 0) return null;
  let best = candles[0].time;
  let bestDist = Math.abs(candles[0].time - targetSec);
  for (const c of candles) {
    const dist = Math.abs(c.time - targetSec);
    if (dist < bestDist) {
      bestDist = dist;
      best = c.time;
    }
  }
  return best;
}

function formatDateTime(raw?: string): string {
  if (!raw) return "—";
  const d = new Date(String(raw));
  if (Number.isNaN(d.getTime())) return String(raw).slice(0, 16);
  return d.toLocaleString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function holdingDurationText(openRaw?: string, closeRaw?: string): string {
  const t0 = toEpochSec(openRaw);
  const t1 = toEpochSec(closeRaw);
  if (t0 == null || t1 == null || t1 < t0) return "—";
  const hours = (t1 - t0) / 3600;
  if (hours < 24) return `${Math.max(1, Math.round(hours))} 小时`;
  const days = hours / 24;
  return days >= 10 ? `${Math.round(days)} 天` : `${days.toFixed(1)} 天`;
}

export function TradeReplayDrawer({
  trades,
  activeIndex,
  timeframe,
  stopLossPct,
  onSelectIndex,
  onClose,
}: {
  trades: BacktestTradeRecord[];
  activeIndex: number | null;
  timeframe?: string;
  stopLossPct: number;
  onSelectIndex: (idx: number) => void;
  onClose: () => void;
}) {
  const { isDark, palette, isCnPolarity } = useTheme();
  const open = activeIndex != null && activeIndex >= 0 && activeIndex < trades.length;
  const trade = open ? trades[activeIndex] : null;
  const symbol = String(trade?.symbol ?? trade?.pair ?? "");
  const tf = normalizeCandleTf(timeframe);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowLeft" && activeIndex != null && activeIndex > 0) {
        e.preventDefault();
        onSelectIndex(activeIndex - 1);
      }
      if (e.key === "ArrowRight" && activeIndex != null && activeIndex < trades.length - 1) {
        e.preventDefault();
        onSelectIndex(activeIndex + 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, activeIndex, trades.length, onSelectIndex]);

  const candlesQ = useQuery({
    queryKey: ["factory", "trade-replay-candles", symbol, tf],
    queryFn: () =>
      api.get<{ candles: DeskCandle[] }>(
        `/api/v2/trace/candles?symbol=${encodeURIComponent(symbol)}&timeframe=${encodeURIComponent(tf)}`,
      ),
    enabled: open && Boolean(symbol),
    staleTime: 60_000,
    retry: false,
  });

  const openTimeRaw = trade ? String(trade.open_time ?? trade.open_date ?? "") : "";
  const closeTimeRaw = trade ? String(trade.close_time ?? trade.close_date ?? "") : "";
  const entryPrice = Number(trade?.open_price ?? trade?.open_rate ?? NaN);
  const exitPrice = Number(trade?.close_price ?? trade?.close_rate ?? NaN);
  const hasPrices = Number.isFinite(entryPrice) && entryPrice > 0;
  const stopPrice = hasPrices ? entryPrice * (1 - Math.abs(stopLossPct) / 100) : NaN;
  const profitPct = trade?.profit_pct != null ? Number(trade.profit_pct) : null;
  const profitAbs = trade?.profit != null ? Number(trade.profit) : null;
  const isWin = (profitPct ?? profitAbs ?? 0) >= 0;
  const isShort = String(trade?.side ?? "long").toLowerCase().includes("short");
  const sideLabel = isShort ? "做空" : "做多";

  const { candles, markers, priceLines, inCandleRange } = useMemo(() => {
    const list = candlesQ.data?.candles ?? [];
    const isCyber = palette === "cyber";
    const greenHex = isCyber ? "#00ff9d" : "#3df584";
    const redHex = isCyber ? "#ff3b3b" : "#ff4d6d";
    const bullHex = isCnPolarity ? redHex : greenHex;
    const bearHex = isCnPolarity ? greenHex : redHex;
    const accentHex = isCyber ? "#00ff9d" : "#d8ff3d";
    const warnHex = isCyber ? "#ffb800" : "#ffb84d";
    const exitColor = isWin ? bullHex : bearHex;

    const lines: DeskPriceLine[] = [];
    if (Number.isFinite(entryPrice) && entryPrice > 0) {
      lines.push({
        price: entryPrice,
        title: `买入 ${formatPrice(entryPrice, symbol, { withPrefix: false })}`,
        color: accentHex,
        dashed: true,
      });
    }
    if (Number.isFinite(exitPrice) && exitPrice > 0) {
      lines.push({
        price: exitPrice,
        title: `卖出 ${formatPrice(exitPrice, symbol, { withPrefix: false })}`,
        color: exitColor,
        dashed: false,
      });
    }
    if (Number.isFinite(stopPrice) && stopPrice > 0) {
      lines.push({
        price: stopPrice,
        title: `止损线 -${stopLossPct}% (${formatPrice(stopPrice, symbol, { withPrefix: false })})`,
        color: warnHex,
        dashed: true,
      });
    }

    if (list.length === 0) {
      return { candles: list, markers: [] as DeskMarker[], priceLines: lines, inCandleRange: false };
    }

    const openSec = toEpochSec(openTimeRaw);
    const closeSec = toEpochSec(closeTimeRaw);
    const minT = list[0].time;
    const maxT = list[list.length - 1].time;
    const within =
      (openSec != null && openSec >= minT - 86400 * 5 && openSec <= maxT + 86400 * 5) ||
      (closeSec != null && closeSec >= minT - 86400 * 5 && closeSec <= maxT + 86400 * 5);

    const mk: DeskMarker[] = [];
    if (within) {
      const snappedOpen = snapToNearestCandle(list, openSec);
      const snappedClose = snapToNearestCandle(list, closeSec);
      if (snappedOpen != null) {
        mk.push({
          time: snappedOpen,
          position: "belowBar",
          color: accentHex,
          shape: "arrowUp",
          text: Number.isFinite(entryPrice)
            ? `买 ${formatPrice(entryPrice, symbol, { withPrefix: false })}`
            : "买",
        });
      }
      if (snappedClose != null) {
        mk.push({
          time: snappedClose,
          position: "aboveBar",
          color: exitColor,
          shape: "arrowDown",
          text:
            profitPct != null
              ? `卖 ${profitPct >= 0 ? "+" : ""}${profitPct.toFixed(1)}%`
              : "卖",
        });
      }
    }
    mk.sort((a, b) => a.time - b.time);

    return { candles: list, markers: mk, priceLines: lines, inCandleRange: within };
  }, [
    candlesQ.data,
    openTimeRaw,
    closeTimeRaw,
    entryPrice,
    exitPrice,
    stopPrice,
    stopLossPct,
    isWin,
    profitPct,
    symbol,
    palette,
    isDark,
    isCnPolarity,
  ]);

  return (
    <ObsidianDrawer
      open={open && Boolean(trade) && activeIndex != null}
      onClose={onClose}
      maxWidth="max-w-[760px]"
      eyebrow="单笔成交 K 线复盘 · 支持 ← / → 连续切笔"
      title={
        trade && activeIndex != null ? (
          <div className="flex flex-wrap items-center gap-2">
            {symbol ? (
              <SymbolIcon symbol={symbol} size={24} />
            ) : (
              <span
                className={cn(
                  "inline-grid size-7 shrink-0 place-items-center rounded-lg",
                  isWin ? "bg-bull-soft text-bull" : "bg-bear-soft text-bear",
                )}
              >
                {isWin ? <TrendingUp className="size-3.5" /> : <TrendingDown className="size-3.5" />}
              </span>
            )}
            <span className="font-mono">{symbol || "—"}</span>
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                isShort ? "bg-bear-soft text-bear" : "bg-bull-soft text-bull",
              )}
            >
              {sideLabel}
            </span>
            <span className="tnum font-mono text-[11.5px] font-normal text-text-3">
              第 {activeIndex + 1} / {trades.length} 笔
            </span>
            <span className="ml-auto inline-flex items-center gap-1">
              <VoltButton
                size="sm"
                variant="secondary"
                iconOnly
                disabled={activeIndex <= 0}
                onClick={() => onSelectIndex(activeIndex - 1)}
                title="上一笔（← 方向键）"
                aria-label="上一笔成交"
                icon={<ChevronLeft className="size-3.5" />}
              />
              <VoltButton
                size="sm"
                variant="secondary"
                iconOnly
                disabled={activeIndex >= trades.length - 1}
                onClick={() => onSelectIndex(activeIndex + 1)}
                title="下一笔（→ 方向键）"
                aria-label="下一笔成交"
                icon={<ChevronRight className="size-3.5" />}
              />
            </span>
          </div>
        ) : (
          "单笔成交 K 线复盘"
        )
      }
      subtitle={
        trade ? `退出原因：${formatExitReasonCn(String(trade.exit_reason ?? ""))}` : undefined
      }
    >
      {trade && (
        <div className="space-y-5">
          {/* 4 Key Trade Metrics */}
          <div className="grid grid-cols-2 divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface/50 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="px-4 py-3">
              <div className="text-[11px] text-text-3">单笔收益率</div>
              <div className={cn("tnum mt-1 font-display text-[19px] font-bold", isWin ? "text-bull" : "text-bear")}>
                {profitPct != null
                  ? `${profitPct >= 0 ? "+" : ""}${profitPct.toFixed(2)}%`
                  : profitAbs != null
                    ? `${profitAbs >= 0 ? "+" : ""}${profitAbs.toFixed(2)}`
                    : "—"}
              </div>
            </div>
            <div className="px-4 py-3">
              <div className="text-[11px] text-text-3">入场价</div>
              <div className="tnum mt-1 font-mono text-[15px] font-bold text-text">
                {Number.isFinite(entryPrice) ? formatPrice(entryPrice, symbol) : "—"}
              </div>
            </div>
            <div className="px-4 py-3">
              <div className="text-[11px] text-text-3">出场价</div>
              <div className="tnum mt-1 font-mono text-[15px] font-bold text-text">
                {Number.isFinite(exitPrice) ? formatPrice(exitPrice, symbol) : "—"}
              </div>
            </div>
            <div className="px-4 py-3">
              <div className="text-[11px] text-text-3">持仓时长</div>
              <div className="tnum mt-1 font-mono text-[15px] font-bold text-text">
                {holdingDurationText(openTimeRaw, closeTimeRaw)}
              </div>
            </div>
          </div>

          {/* Real K-Line Replay Stage (inherits active 3-theme palette + isCnPolarity automatically) */}
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface/55 px-4 py-2.5">
              <div className="flex items-center gap-2 text-[12.5px] font-semibold text-text">
                <span>{symbol} 实盘 K 线复盘</span>
                <span className="rounded bg-card px-1.5 py-0.5 font-mono text-[11px] text-text-3">{tf}</span>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-text-3">
                <span className="inline-flex items-center gap-1">
                  <span className="size-2 rounded-full bg-accent" /> 买入线
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className={cn("size-2 rounded-full", isWin ? "bg-bull" : "bg-bear")} /> 卖出线
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="size-2 rounded-full bg-warn" /> 硬止损 (-{stopLossPct}%)
                </span>
              </div>
            </div>

            <div className="h-[340px] w-full p-2">
              {candlesQ.isLoading ? (
                <div role="status" className="flex h-full items-center justify-center gap-2 text-[13px] text-text-3">
                  <span className="size-2 animate-pulse rounded-full bg-accent" />
                  <span>正在加载 {symbol} 历史 K 线…</span>
                </div>
              ) : candlesQ.isError ? (
                <div role="alert" className="flex h-full flex-col items-center justify-center gap-2.5 px-6 text-center">
                  <ShieldAlert className="size-5 text-bear" />
                  <div className="text-[13px] font-semibold text-text">{symbol} 历史 K 线拉取失败</div>
                  <div className="max-w-sm text-[12px] text-text-3">
                    行情接口暂不可用或网络波动，可点击下方重试；下方仍保留了完整成交审计记录。
                  </div>
                  <VoltButton size="sm" variant="secondary" onClick={() => void candlesQ.refetch()}>
                    重新拉取
                  </VoltButton>
                </div>
              ) : candles.length >= 2 ? (
                <DeskChart candles={candles} markers={markers} priceLines={priceLines} volume />
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
                  <ShieldAlert className="size-5 text-text-3" />
                  <div className="text-[13px] font-semibold text-text">当前行情源暂未返回 {symbol} 的近期 K 线</div>
                  <div className="max-w-sm text-[12px] text-text-3">
                    可能处于离线基准回测模式或外部行情源受限；下方仍保留了完整的入场/出场价格与时间审计记录。
                  </div>
                </div>
              )}
            </div>

            {candles.length >= 2 && !inCandleRange && (
              <div className="border-t border-border bg-surface/50 px-4 py-2 text-[11.5px] text-text-3">
                提示：该笔历史回测成交时间早于近期 K 线窗口，图上已通过水平参考线标出入场价、出场价与硬止损位以便对比当前走势。
              </div>
            )}
          </div>

          {/* Trade Execution Audit Timeline */}
          <div className="quant-well rounded-xl p-4">
            <div className="mb-3 flex items-center gap-1.5 text-[12.5px] font-semibold text-text">
              <Clock className="size-3.5 text-text-3" />
              逐笔执行审计轨迹
            </div>
            <div className="grid grid-cols-1 gap-3 text-[12.5px] sm:grid-cols-2">
              <div className="rounded-lg border border-border bg-card px-3.5 py-2.5">
                <div className="text-[11px] text-text-3">开仓时间与价格</div>
                <div className="tnum mt-1 font-mono text-[12.5px] font-semibold text-text">
                  {formatDateTime(openTimeRaw)}
                </div>
                <div className="tnum mt-0.5 font-mono text-[12px] text-accent-text">
                  入场价 {Number.isFinite(entryPrice) ? formatPrice(entryPrice, symbol) : "—"}
                  {trade.quantity != null ? ` · 数量 ${Number(trade.quantity).toFixed(4)}` : ""}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-card px-3.5 py-2.5">
                <div className="text-[11px] text-text-3">平仓时间与结果</div>
                <div className="tnum mt-1 font-mono text-[12.5px] font-semibold text-text">
                  {formatDateTime(closeTimeRaw)}
                </div>
                <div className={cn("tnum mt-0.5 font-mono text-[12px] font-semibold", isWin ? "text-bull" : "text-bear")}>
                  出场价 {Number.isFinite(exitPrice) ? formatPrice(exitPrice, symbol) : "—"}
                  {profitAbs != null ? ` · 盈亏 ${profitAbs >= 0 ? "+" : ""}${profitAbs.toFixed(2)}` : ""}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </ObsidianDrawer>
  );
}
