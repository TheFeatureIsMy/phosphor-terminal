import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Brain,
  Check,
  Layers,
  Radar,
  Search,
  ShieldAlert,
  X,
} from "lucide-react";
import { SpringPillTabs } from "@/components/clarity/MotionPrimitives";
import { SymbolIcon } from "@/components/shell/SymbolIcon";
import WarmTooltip from "@/components/WarmTooltip";
import { formatPrice, formatVolume } from "@/lib/format";
import { currencyPrefixForSymbol } from "@/lib/market";
import { cn } from "@/lib/utils";

export interface OpportunityRow {
  id?: string;
  symbol: string;
  market_id: string;
  sector_id?: string | null;
  sector_name?: string | null;
  price: number;
  change_24h_pct: number;
  quote_volume_24h: number;
  volume_ratio: number;
  score: number;
  tags?: string[];
}

const RAW_TAG_CN: Record<string, string> = {
  volume_surge: "资金放量",
  rs_leader: "强势领涨",
  rs_leaders: "强势领涨",
  funding_squeeze: "费率挤压",
  oversold: "超跌反弹",
  oversold_reversal: "超跌反弹",
  high_liquidity: "流动性佳",
  breakout: "突破动能",
  momentum: "动量延续",
};

function derivePlainReason(row: OpportunityRow, preset: string): string {
  const firstTag = row.tags?.find(Boolean);
  if (firstTag) {
    const mapped = RAW_TAG_CN[firstTag.toLowerCase()];
    if (mapped) return mapped;
  }
  if (row.volume_ratio >= 2.2) return `放量 ${row.volume_ratio.toFixed(1)}x`;
  if (preset === "oversold_reversal" && row.change_24h_pct <= -3) return "急跌超卖";
  if (row.change_24h_pct >= 5) return "强势领涨";
  if (row.change_24h_pct <= -5) return "深度回调";
  if (row.volume_ratio >= 1.4) return "温和放量";
  return "流动性佳";
}

type SortKey = "score" | "change_24h_pct" | "volume_ratio" | "quote_volume_24h" | "price";

const PRESET_PLAIN_LABELS: Record<string, string> = {
  volume_surge: "资金放量",
  rs_leaders: "强者恒强",
  funding_squeeze: "空头挤压",
  oversold_reversal: "超跌反弹",
  composite: "综合机会",
};

const PRESET_DEFAULT_SORT: Record<string, { key: SortKey; dir: "desc" | "asc" }> = {
  volume_surge: { key: "volume_ratio", dir: "desc" },
  rs_leaders: { key: "change_24h_pct", dir: "desc" },
  funding_squeeze: { key: "score", dir: "desc" },
  oversold_reversal: { key: "change_24h_pct", dir: "asc" },
  composite: { key: "score", dir: "desc" },
};

function LivePriceCell({ price, symbol }: { price: number; symbol: string }) {
  const prevRef = useRef<number>(price);
  const [flash, setFlash] = useState<"up" | "down" | null>(null);

  useEffect(() => {
    const prev = prevRef.current;
    if (prev !== price && prev > 0 && price > 0) {
      setFlash(price > prev ? "up" : "down");
      const timer = window.setTimeout(() => setFlash(null), 420);
      prevRef.current = price;
      return () => window.clearTimeout(timer);
    }
    prevRef.current = price;
  }, [price]);

  return (
    <span
      className={cn(
        "tnum inline-block rounded px-1 py-0.5 font-mono text-[13px] font-medium transition-colors duration-300",
        flash === "up"
          ? "bg-bull-soft text-bull"
          : flash === "down"
          ? "bg-bear-soft text-bear"
          : "text-text"
      )}
    >
      {formatPrice(price, symbol)}
    </span>
  );
}

export interface OpportunityMatrixPanelProps {
  scopeTitle: string;
  localSector: string;
  onClearSector: () => void;
  presets: Array<{ id: string; name: string }>;
  scanPreset: string;
  onSelectPreset: (id: string) => void;
  rows: OpportunityRow[];
  activeSymbol: string;
  onInspectSymbol: (sym: string) => void;
  customPair: string;
  onCustomPairChange: (val: string) => void;
  onApplyCustomPair: () => void;
  basketSymbols: string[];
  excludedSymbols: string[];
  riskScoreBySymbol?: Record<string, number>;
  trackedPaperSymbols?: Set<string>;
  onToggleBasket: (sym: string) => void;
  onSetBasket: (syms: string[]) => void;
  onQuickTrackSymbol: (row: OpportunityRow) => void;
  trackingSymbol?: string | null;
  onJumpRadar: (sym?: string) => void;
  onJumpAI: (target: string) => void;
  onLaunchBacktest: () => void;
  scanning?: boolean;
  isDeepScored?: boolean;
  onRescanFactor?: () => void;
  loading?: boolean;
  loadError?: string | null;
  onRetryLoad?: () => void;
}

export function OpportunityMatrixPanel({
  scopeTitle,
  localSector,
  onClearSector,
  presets,
  scanPreset,
  onSelectPreset,
  rows,
  activeSymbol,
  onInspectSymbol,
  customPair,
  onCustomPairChange,
  onApplyCustomPair,
  basketSymbols,
  excludedSymbols,
  riskScoreBySymbol = {},
  trackedPaperSymbols,
  onToggleBasket,
  onSetBasket,
  onQuickTrackSymbol,
  trackingSymbol,
  onJumpRadar,
  onJumpAI,
  onLaunchBacktest,
  scanning = false,
  isDeepScored = false,
  onRescanFactor,
  loading = false,
  loadError = null,
  onRetryLoad,
}: OpportunityMatrixPanelProps) {
  const [expandAllRows, setExpandAllRows] = useState(false);
  const [hideHighRisk, setHideHighRisk] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>("volume_ratio");
  const [sortDir, setSortDir] = useState<"desc" | "asc">("desc");

  useEffect(() => {
    const def = PRESET_DEFAULT_SORT[scanPreset] ?? { key: "score" as const, dir: "desc" as const };
    setSortKey(def.key);
    setSortDir(def.dir);
  }, [scanPreset]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    } else {
      setSortKey(key);
      setSortDir("desc");
    }
  };

  const hiddenRiskCount = useMemo(() => {
    return rows.filter((r) => {
      const s = riskScoreBySymbol[r.symbol];
      return excludedSymbols.includes(r.symbol) || (s != null && s >= 65);
    }).length;
  }, [rows, excludedSymbols, riskScoreBySymbol]);

  const sortedRows = useMemo(() => {
    const filtered = hideHighRisk
      ? rows.filter((r) => {
          const s = riskScoreBySymbol[r.symbol];
          return !excludedSymbols.includes(r.symbol) && !(s != null && s >= 65);
        })
      : rows;
    const copy = [...filtered];
    copy.sort((a, b) => {
      const av = Number(a[sortKey] ?? 0);
      const bv = Number(b[sortKey] ?? 0);
      return sortDir === "desc" ? bv - av : av - bv;
    });
    return copy;
  }, [rows, hideHighRisk, excludedSymbols, riskScoreBySymbol, sortKey, sortDir]);

  const visibleRows = expandAllRows ? sortedRows : sortedRows.slice(0, 24);
  const cleanBasketCount = useMemo(
    () => basketSymbols.filter((s) => !excludedSymbols.includes(s)).length,
    [basketSymbols, excludedSymbols]
  );

  const SortIcon = ({ col }: { col: SortKey }) => {
    if (sortKey !== col) return <ArrowUpDown className="size-3 opacity-30" />;
    return sortDir === "desc" ? (
      <ArrowDown className="size-3 text-accent-text" />
    ) : (
      <ArrowUp className="size-3 text-accent-text" />
    );
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col font-sans">
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 lg:px-6">
        <div className="quant-card flex flex-col overflow-hidden rounded-2xl">
          {/* Ultra-Clean Single-Row Toolbar (No stacked subtitle clutter) */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-[14.5px] font-semibold tracking-tight text-text">
                  {scopeTitle}
                </h2>
                {isDeepScored && (
                  <span
                    className="inline-flex items-center gap-1 rounded-full bg-bull-soft px-2 py-0.5 text-[11px] font-semibold text-bull"
                    title="因子引擎已完成本轮实算评分"
                  >
                    <span className="size-1.5 rounded-full bg-bull" aria-hidden="true" />
                    已实算
                  </span>
                )}
              </div>

              {localSector !== "all" && (
                <button
                  type="button"
                  onClick={onClearSector}
                  className="inline-flex h-6 items-center gap-1 rounded-full bg-accent-soft px-2.5 text-[11px] font-medium text-accent-text hover:bg-accent hover:text-on-accent"
                >
                  清除板块 <X className="size-3" />
                </button>
              )}

              <div className="overflow-x-auto">
                <SpringPillTabs
                  size="sm"
                  value={scanPreset}
                  onChange={onSelectPreset}
                  items={presets.map((p) => ({
                    id: p.id,
                    label: PRESET_PLAIN_LABELS[p.id] ?? p.name.replace("雷达", ""),
                  }))}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                aria-pressed={hideHighRisk}
                onClick={() => setHideHighRisk((v) => !v)}
                title="隐藏高操纵风险（≥65 分）或已拉黑标的"
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-[12px] font-medium transition",
                  hideHighRisk
                    ? "border-bull/35 bg-bull-soft text-bull"
                    : "border-border bg-surface/60 text-text-2 hover:border-border-hover hover:text-text"
                )}
              >
                <ShieldAlert className="size-3.5" />
                <span>{hideHighRisk ? `已排雷 ${hiddenRiskCount}` : "过滤高危"}</span>
              </button>

              {onRescanFactor && (
                <button
                  type="button"
                  disabled={scanning}
                  onClick={onRescanFactor}
                  title="穿透缓存，按当前因子重新计算打分"
                  className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-surface/60 px-3 text-[12px] font-medium text-text-2 transition hover:border-border-hover hover:text-text disabled:opacity-50"
                >
                  <Radar className={cn("size-3.5", scanning && "animate-spin text-accent-text")} />
                  <span>{scanning ? "计算中…" : "重算"}</span>
                </button>
              )}

              {sortedRows.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const top8 = sortedRows
                      .map((r) => r.symbol)
                      .filter((s) => !excludedSymbols.includes(s))
                      .slice(0, 8);
                    onSetBasket(top8);
                  }}
                  className="inline-flex h-8 items-center whitespace-nowrap rounded-full border border-accent/30 bg-accent-soft/60 px-3 text-[12px] font-semibold text-accent-text transition hover:bg-accent-soft"
                >
                  选前 8 入篮
                </button>
              )}

              <div className="relative ml-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-text-3" />
                <input
                  value={customPair}
                  onChange={(e) => onCustomPairChange(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && onApplyCustomPair()}
                  aria-label="搜索标的代码查 K 线"
                  placeholder="搜代码查 K 线"
                  className="quant-well h-8 w-40 rounded-full pl-8.5 pr-3 text-[12px] text-text transition placeholder:text-text-3 focus-visible:ring-2 focus-visible:ring-accent"
                />
              </div>
            </div>
          </div>

          {/* Quiet Institutional Table — Zero cell progress bars, zero sticker pills, hover-reveal actions */}
          <div
            role="region"
            tabIndex={0}
            aria-label="全市场因子机会矩阵"
            className="matrix-scroll overflow-x-auto"
          >
            <table className="matrix-table w-full text-left font-sans text-[13px]">
              <thead>
                <tr className="border-y border-border/60 text-[11.5px] text-text-3">
                  <th className="w-10 px-4 py-2.5 text-center font-medium">选</th>
                  <th className="sticky-col px-2 py-2.5 font-medium">标的</th>
                  <th className="px-3 py-2.5 font-medium">板块</th>
                  <th
                    aria-sort={sortKey === "price" ? (sortDir === "asc" ? "ascending" : "descending") : "none"}
                    className="px-3 py-2.5 text-right font-medium"
                  >
                    <button type="button" onClick={() => toggleSort("price")} className="inline-flex items-center gap-1 whitespace-nowrap hover:text-text">
                      最新价 <SortIcon col="price" />
                    </button>
                  </th>
                  <th
                    aria-sort={sortKey === "change_24h_pct" ? (sortDir === "asc" ? "ascending" : "descending") : "none"}
                    className="px-3 py-2.5 text-right font-medium"
                  >
                    <button type="button" onClick={() => toggleSort("change_24h_pct")} className="inline-flex items-center gap-1 whitespace-nowrap hover:text-text">
                      24h 涨跌 <SortIcon col="change_24h_pct" />
                    </button>
                  </th>
                  <th
                    aria-sort={sortKey === "volume_ratio" ? (sortDir === "asc" ? "ascending" : "descending") : "none"}
                    className="col-optional px-3 py-2.5 text-right font-medium"
                  >
                    <button type="button" onClick={() => toggleSort("volume_ratio")} className="inline-flex items-center gap-1 whitespace-nowrap hover:text-text">
                      量比 <SortIcon col="volume_ratio" />
                    </button>
                  </th>
                  <th
                    aria-sort={sortKey === "quote_volume_24h" ? (sortDir === "asc" ? "ascending" : "descending") : "none"}
                    className="col-optional px-3 py-2.5 text-right font-medium"
                  >
                    <button type="button" onClick={() => toggleSort("quote_volume_24h")} className="inline-flex items-center gap-1 whitespace-nowrap hover:text-text">
                      成交额 <SortIcon col="quote_volume_24h" />
                    </button>
                  </th>
                  <th
                    aria-sort={sortKey === "score" ? (sortDir === "asc" ? "ascending" : "descending") : "none"}
                    className="px-3 py-2.5 text-right font-medium"
                  >
                    <WarmTooltip content="综合机会分（0–100）：结合当前因子量能、相对强弱与流动性打分；≥76 为高机会，操纵风险 ≥65 将标橙预警。">
                      <button type="button" onClick={() => toggleSort("score")} className="inline-flex items-center gap-1 whitespace-nowrap hover:text-text">
                        机会分 <SortIcon col="score" />
                      </button>
                    </WarmTooltip>
                  </th>
                  <th className="w-[152px] px-4 py-2.5 text-right font-medium">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/35">
                {loading && visibleRows.length === 0 ? (
                  Array.from({ length: 6 }).map((_, idx) => (
                    <tr key={`sk-${idx}`} aria-busy="true">
                      <td colSpan={9} className="px-4 py-3">
                        <div className="h-5 w-full animate-pulse rounded-lg bg-surface" />
                      </td>
                    </tr>
                  ))
                ) : loadError && visibleRows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-6 py-14 text-center">
                      <div role="alert" className="mx-auto inline-flex flex-col items-center gap-2.5">
                        <div className="text-[13px] font-semibold text-bear">行情快照加载失败</div>
                        <div className="max-w-md text-[12px] text-text-3">{loadError}</div>
                        {onRetryLoad && (
                          <button
                            type="button"
                            onClick={onRetryLoad}
                            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-card px-3.5 text-[12px] font-semibold text-text hover:border-border-hover hover:bg-surface"
                          >
                            重新拉取行情
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : visibleRows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-6 py-16 text-center text-[13px] text-text-3">
                      当前筛选条件下暂无标的，可点击「重算」或切换市场查看。
                    </td>
                  </tr>
                ) : (
                  visibleRows.map((item) => {
                    const isSelected = activeSymbol === item.symbol;
                    const inBasket = basketSymbols.includes(item.symbol);
                    const isBlacklisted = excludedSymbols.includes(item.symbol);
                    const bull = item.change_24h_pct >= 0;
                    const pfx = currencyPrefixForSymbol(item.symbol);
                    const scoreVal = Number(item.score ?? 0);
                    const manipRisk = riskScoreBySymbol[item.symbol];
                    const highRisk = manipRisk != null && manipRisk >= 65;
                    const alreadyTracked = trackedPaperSymbols?.has(item.symbol) ?? false;

                    return (
                      <tr
                        key={`${item.market_id}:${item.symbol}`}
                        data-selected={isSelected ? "true" : "false"}
                        tabIndex={0}
                        onClick={() => onInspectSymbol(item.symbol)}
                        onKeyDown={(e) => {
                          if (e.target !== e.currentTarget) return;
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            onInspectSymbol(item.symbol);
                          }
                        }}
                        className={cn(
                          "group cursor-pointer transition-colors",
                          isSelected
                            ? "bg-accent-soft/45"
                            : isBlacklisted
                            ? "opacity-55 hover:bg-bear-soft/20"
                            : "hover:bg-surface-hover/70"
                        )}
                      >
                        <td
                          className="px-2.5 py-2 text-center"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            aria-pressed={inBasket}
                            aria-label={`${inBasket ? "移出" : "加入"}策略篮子 ${item.symbol}`}
                            onClick={() => onToggleBasket(item.symbol)}
                            className="inline-flex size-7 items-center justify-center rounded-lg hover:bg-surface"
                          >
                            <span
                              className={cn(
                                "inline-flex size-4 items-center justify-center rounded border transition",
                                inBasket
                                  ? "border-accent bg-accent text-on-accent"
                                  : "border-border-hover/70 bg-transparent hover:border-accent"
                              )}
                            >
                              {inBasket && <Check className="size-3 stroke-[2.6]" />}
                            </span>
                          </button>
                        </td>

                        <td className="sticky-col px-2 py-3">
                          <div className="flex items-center gap-2">
                            <SymbolIcon symbol={item.symbol} size="sm" />
                            <span
                              className={cn(
                                "font-mono text-[13px] font-semibold tracking-tight text-text",
                                isBlacklisted && "line-through opacity-70"
                              )}
                            >
                              {item.symbol}
                            </span>
                            {isBlacklisted ? (
                              <span className="text-[11px] font-medium text-bear">已排雷</span>
                            ) : highRisk ? (
                              <span
                                title={`操纵雷达风险 ${Math.round(manipRisk)} 分`}
                                className="text-[11px] font-medium text-warn"
                              >
                                ⚠ {Math.round(manipRisk)}
                              </span>
                            ) : null}
                          </div>
                        </td>

                        <td className="whitespace-nowrap px-3 py-3 text-[12px] text-text-3">
                          {item.sector_name ||
                            (item.market_id === "a_share"
                              ? "A股"
                              : item.market_id === "hk_stock"
                              ? "港股"
                              : item.market_id === "us_stock"
                              ? "美股"
                              : item.market_id === "crypto"
                              ? "加密"
                              : item.market_id)}
                        </td>

                        <td className="px-3 py-3 text-right">
                          <LivePriceCell price={item.price} symbol={item.symbol} />
                        </td>

                        <td className="tnum px-3 py-3 text-right font-mono text-[13px] font-semibold">
                          <span className={bull ? "text-bull" : "text-bear"}>
                            {bull ? "+" : ""}
                            {item.change_24h_pct.toFixed(2)}%
                          </span>
                        </td>

                        <td className="col-optional tnum px-3 py-3 text-right font-mono text-[12.5px]">
                          <span
                            className={cn(
                              item.volume_ratio >= 2
                                ? "font-semibold text-accent-text"
                                : "text-text-2"
                            )}
                          >
                            {item.volume_ratio.toFixed(1)}x
                          </span>
                        </td>

                        <td className="col-optional tnum px-3 py-3 text-right font-mono text-[12.5px] text-text-3">
                          {formatVolume(item.quote_volume_24h, pfx)}
                        </td>

                        <td className="tnum whitespace-nowrap px-3 py-3 text-right">
                          <div className="inline-flex items-baseline justify-end gap-2 whitespace-nowrap">
                            <span className="hidden text-[11px] text-text-3 2xl:inline">
                              {derivePlainReason(item, scanPreset)}
                            </span>
                            <span
                              className={cn(
                                "font-mono text-[13px] font-semibold",
                                scoreVal >= 76
                                  ? "text-bull"
                                  : scoreVal >= 64
                                  ? "text-accent-text"
                                  : "text-text-2"
                              )}
                            >
                              {scoreVal.toFixed(0)}
                            </span>
                          </div>
                        </td>

                        {/* Always-Visible Primary Action (+模拟 / 跟踪中) for touch, keyboard & instant scanning */}
                        <td className="whitespace-nowrap px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="inline-flex flex-nowrap items-center justify-end gap-1.5 text-[11.5px]">
                            {alreadyTracked ? (
                              <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-bull-soft/70 px-2.5 py-1 text-[11.5px] font-semibold text-bull">
                                跟踪中
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={trackingSymbol === item.symbol}
                                onClick={() => onQuickTrackSymbol(item)}
                                className="shrink-0 whitespace-nowrap rounded-full bg-bull-soft px-2.5 py-1 font-semibold text-bull transition hover:bg-bull hover:text-on-bull disabled:opacity-50"
                              >
                                {trackingSymbol === item.symbol ? "…" : "+模拟"}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onInspectSymbol(item.symbol)}
                              className="shrink-0 whitespace-nowrap rounded-full px-2 py-1 font-medium text-text-2 transition hover:bg-surface hover:text-text"
                            >
                              核验
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {sortedRows.length > 24 && (
            <div className="flex justify-center border-t border-border/50 py-3">
              <button
                type="button"
                onClick={() => setExpandAllRows((v) => !v)}
                className="rounded-full px-4 py-1 text-[12px] font-medium text-text-2 transition hover:bg-surface hover:text-text"
              >
                {expandAllRows ? "收起至前 24 只" : `展开全部 ${sortedRows.length} 只入围标的`}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Pinned Closed-Loop Campaign Handoff Bar */}
      <AnimatePresence>
        {basketSymbols.length > 0 && (
          <motion.div
            initial={{ y: 24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 24, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="quant-topbar flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border px-6 py-2.5 shadow-elevated"
          >
            <div className="flex flex-wrap items-center gap-2 text-[12px]">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-2.5 py-0.5 text-[11.5px] font-semibold text-accent-text">
                已选篮子 <span className="tnum font-mono">{cleanBasketCount}</span> 只
              </span>
              <div className="hidden flex-wrap gap-1 md:flex">
                {basketSymbols.slice(0, 6).map((s) => (
                  <span
                    key={s}
                    className={cn(
                      "quant-well inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[11px]",
                      excludedSymbols.includes(s) ? "text-bear line-through" : "text-text-2"
                    )}
                  >
                    {s.replace("/USDT", "")}
                    <button
                      type="button"
                      onClick={() => onToggleBasket(s)}
                      className="opacity-60 hover:opacity-100"
                      aria-label={`移出 ${s}`}
                    >
                      <X className="size-2.5" />
                    </button>
                  </span>
                ))}
                {basketSymbols.length > 6 && (
                  <span className="font-mono text-[11px] text-text-3">+{basketSymbols.length - 6}</span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onSetBasket([])}
                className="px-2 py-1 text-[12px] text-text-3 hover:text-text"
              >
                清空
              </button>
              <button
                type="button"
                onClick={() => onJumpRadar()}
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-[12px] font-medium text-text-2 hover:border-border-hover hover:text-text"
              >
                <Radar className="size-3.5 text-warn" /> 雷达排雷
              </button>
              <button
                type="button"
                onClick={() =>
                  onJumpAI(localSector !== "all" ? `SECTOR:${localSector}` : basketSymbols[0] ?? activeSymbol)
                }
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-[12px] font-medium text-text-2 hover:border-border-hover hover:text-text"
              >
                <Brain className="size-3.5 text-accent-text" /> AI 研判
              </button>
              <button
                type="button"
                onClick={onLaunchBacktest}
                className="quant-btn-primary inline-flex h-8 items-center gap-1.5 rounded-full px-4 text-[12px] font-semibold"
              >
                <Layers className="size-3.5" /> 送去策略工坊回测 →
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
