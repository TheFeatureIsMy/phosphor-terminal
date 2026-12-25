import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Brain,
  CandlestickChart,
  Check,
  ChevronLeft,
  ChevronRight,
  Play,
  Plus,
  Radar,
  ShieldAlert,
  Sparkles,
  Table2,
  Waves,
} from "lucide-react";
import { DeskChart, type DeskCandle, type DeskMarker, type DeskPriceLine } from "@/components/desk/DeskChart";
import { SpringPillTabs } from "@/components/clarity/MotionPrimitives";
import { InlineMeterBar, RingGauge, SegmentedSlotMeter } from "@/components/clarity/FinancialPrimitives";
import { ObsidianDrawer } from "@/components/shell/ObsidianDrawer";
import { SymbolIcon } from "@/components/shell/SymbolIcon";
import { VoltButton } from "@/components/shell/VoltButton";
import WarmTooltip from "@/components/WarmTooltip";
import { useShadowWindows, useStructureMatrix } from "@/lib/hooks";
import { formatPrice, formatStatusCn } from "@/lib/format";
import { useTheme } from "@/theme/ThemeProvider";
import type { MarketStructureResponse, MatrixCell, PaperSignalPosition } from "@/lib/types";
import type { OpportunityRow } from "./OpportunityMatrixPanel";
import { cn } from "@/lib/utils";

const TIMEFRAMES = ["5m", "15m", "1h", "4h"] as const;

export type DrawerTab = "chart" | "mtf";

const STRUCTURE_TERM_CN: Record<string, { label: string; tip: string }> = {
  ob: { label: "机构订单块", tip: "大资金集中挂单成交的强支撑或强阻力带" },
  order_block: { label: "机构订单块", tip: "大资金集中挂单成交的强支撑或强阻力带" },
  fvg: { label: "价格缺口", tip: "急涨急跌留下的成交真空带，价格常回踩补缺" },
  fair_value_gap: { label: "价格缺口", tip: "急涨急跌留下的成交真空带，价格常回踩补缺" },
  breaker: { label: "反转支撑带", tip: "被跌破后的原阻力/支撑发生角色互换" },
  mitigation: { label: "回测消化带", tip: "资金回补成本的温和支撑阻力区" },
  bos: { label: "顺势突破", tip: "价格突破前高或前低，确认原趋势延续" },
  choch: { label: "趋势转折", tip: "价格打破原有高低点结构，可能出现方向反转" },
  mss: { label: "结构切换", tip: "短期多空主导权发生切换的早期信号" },
  eqh: { label: "等高止损区", tip: "多个相近高点上方聚集大量空单止损，易遭扫盘" },
  eql: { label: "等低止损区", tip: "多个相近低点下方聚集大量多单止损，易遭插针洗盘" },
  sweep: { label: "流动性扫盘", tip: "快速插针打掉止损后收回，常见主力洗盘动作" },
  liquidity: { label: "止损密集区", tip: "市场上大量止损与挂单聚集的关键价位" },
};

function explainStructureTerm(raw: string): { label: string; tip: string } {
  const key = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
  return (
    STRUCTURE_TERM_CN[key] ?? {
      label: raw,
      tip: "系统识别的价格结构关键区域",
    }
  );
}

function matrixCellTone(status: string): { bg: string; text: string; label: string } {
  const k = status.toLowerCase();
  if (k === "active") return { bg: "bg-bull-soft", text: "text-bull", label: "生效中" };
  if (k === "warning") return { bg: "bg-warn/15", text: "text-warn", label: "临近触发" };
  if (k === "violated") return { bg: "bg-bear-soft", text: "text-bear", label: "已失效" };
  return { bg: "bg-surface", text: "text-text-3", label: status };
}

function MatrixCellBadge({ cell }: { cell?: MatrixCell }) {
  if (!cell) {
    return (
      <td className="border-l border-border/50 px-2.5 py-2 text-center font-mono text-[11px] text-text-3">
        —
      </td>
    );
  }
  const tone = matrixCellTone(cell.status);
  return (
    <td className="border-l border-border/50 px-2.5 py-2 text-center">
      <WarmTooltip
        content={`状态: ${tone.label} · 强度 ${(cell.current_strength * 100).toFixed(0)}%${
          cell.temporary_violation ? "（小周期临时扎针，等待大周期收盘确认）" : ""
        }`}
      >
        <span
          className={cn(
            "tnum inline-flex items-center gap-1 rounded-lg px-2 py-0.5 font-mono text-[11px] font-semibold",
            tone.bg,
            tone.text
          )}
        >
          {(cell.current_strength * 100).toFixed(0)}%
          {cell.temporary_violation && <span className="text-bear">⚠</span>}
        </span>
      </WarmTooltip>
    </td>
  );
}

export interface SymbolChartDrawerProps {
  open: boolean;
  initialTab?: DrawerTab;
  symbol: string;
  row?: OpportunityRow;
  manipulationScore?: number;
  activePaper?: PaperSignalPosition;
  onClose: () => void;
  onStepSymbol?: (delta: -1 | 1) => void;
  timeframe: string;
  onTimeframeChange: (tf: string) => void;
  candles: DeskCandle[];
  candlesLoading: boolean;
  candlesError?: boolean;
  onRetryCandles?: () => void;
  priceLines: DeskPriceLine[];
  markers: DeskMarker[];
  showStructure: boolean;
  onToggleStructure: () => void;
  showManipMarkers: boolean;
  onToggleManipMarkers: () => void;
  structure?: MarketStructureResponse;
  inBasket: boolean;
  isBlacklisted: boolean;
  onToggleBasket: (sym: string) => void;
  onStartPaper: (sym: string) => void;
  startingPaper: boolean;
  onJumpRadar: (sym: string) => void;
  onJumpAI: (sym: string) => void;
  onCreateStrategy?: (idea: string) => void;
}

export function SymbolChartDrawer({
  open,
  initialTab = "chart",
  symbol,
  row,
  manipulationScore,
  activePaper,
  onClose,
  onStepSymbol,
  timeframe,
  onTimeframeChange,
  candles,
  candlesLoading,
  candlesError = false,
  onRetryCandles,
  priceLines,
  markers,
  showStructure,
  onToggleStructure,
  showManipMarkers,
  onToggleManipMarkers,
  structure,
  inBasket,
  isBlacklisted,
  onToggleBasket,
  onStartPaper,
  startingPaper,
  onJumpRadar,
  onJumpAI,
  onCreateStrategy,
}: SymbolChartDrawerProps) {
  const [activeTab, setActiveTab] = useState<DrawerTab>(initialTab);

  useEffect(() => {
    if (open) setActiveTab(initialTab);
  }, [open, initialTab]);

  // Fetch multi-timeframe structure matrix & 12-Bar shadow windows for ANY currently inspected symbol
  const { data: matrix, isLoading: matrixLoading } = useStructureMatrix(open && activeTab === "mtf" ? symbol : "");
  const { data: shadowWindows } = useShadowWindows(open && activeTab === "mtf" ? symbol : "");

  const lastBar = candles.length > 0 ? candles[candles.length - 1] : null;
  const firstBar = candles.length > 0 ? candles[0] : null;
  const rangePct =
    lastBar && firstBar && firstBar.open > 0
      ? ((lastBar.close - firstBar.open) / firstBar.open) * 100
      : row?.change_24h_pct ?? null;

  const { isCnPolarity } = useTheme();
  const activeZones = (structure?.zones ?? []).filter((z) => z.status === "active");
  const score = Math.min(100, Math.max(0, Math.round(structure?.structure_score ?? 0)));

  const regimeKey = (structure?.market_regime ?? "").toLowerCase();
  const regimeCn =
    regimeKey === "trending" ? "趋势行情" : regimeKey === "ranging" ? "箱体震荡" : "结构识别中";

  const pdKey = (structure?.premium_discount ?? "").toLowerCase();
  const pdCn =
    pdKey === "premium"
      ? "偏高溢价区（谨防追高）"
      : pdKey === "discount"
      ? "低估折价区（留意低吸）"
      : "均衡中轴区";

  const verdict = useMemo(() => {
    const parts: string[] = [];
    const chg = row?.change_24h_pct;
    const vol = row?.volume_ratio;

    if (chg != null && vol != null) {
      const dirWord =
        chg > 0.5
          ? `上涨 +${chg.toFixed(2)}%`
          : chg < -0.5
          ? `回调 ${chg.toFixed(2)}%`
          : `平盘波动 ${chg.toFixed(2)}%`;
      const volWord =
        vol >= 2.2
          ? `成交量放大至均量 ${vol.toFixed(1)} 倍（活跃资金明显介入）`
          : vol >= 1.3
          ? `量能温和放大（${vol.toFixed(1)}x）`
          : `量能平稳（${vol.toFixed(1)}x）`;
      parts.push(`近 24h ${dirWord}，${volWord}。`);
    }

    const curr = lastBar?.close ?? row?.price ?? 0;
    const bullZones = activeZones.filter((z) => z.direction === "bullish");
    const bearZones = activeZones.filter((z) => z.direction === "bearish");
    const nearestSupport = bullZones
      .filter((z) => curr <= 0 || z.price_top <= curr * 1.02)
      .sort((a, b) => b.price_top - a.price_top)[0];
    const nearestResist = bearZones
      .filter((z) => curr <= 0 || z.price_bottom >= curr * 0.98)
      .sort((a, b) => a.price_bottom - b.price_bottom)[0];

    const fmt = (v: number) => formatPrice(v, symbol);
    if (nearestSupport || nearestResist) {
      const sTxt = nearestSupport ? `下方 ${fmt(nearestSupport.price_top)} 附近有买方支撑` : "";
      const rTxt = nearestResist ? `上方 ${fmt(nearestResist.price_bottom)} 附近存在卖方压力` : "";
      parts.push(`当前处于${regimeCn}的${pdCn}，${[sTxt, rTxt].filter(Boolean).join("，")}。`);
    } else if (structure) {
      parts.push(`当前处于${regimeCn}的${pdCn}。`);
    }

    const highManip = isBlacklisted || (manipulationScore != null && manipulationScore >= 65);
    if (highManip) {
      parts.push(
        `⚠ 雷达监测到较高操纵风险${manipulationScore != null ? `（${Math.round(manipulationScore)} 分）` : ""}，建议先去雷达排雷再决定是否参与。`
      );
    } else if (markers.length > 0) {
      parts.push(`历史上存在 ${markers.length} 处主力异动标注，建议结合止损线分批验证。`);
    } else {
      parts.push("暂未监测到高危庄家派发信号，可先开启模拟跟踪验证，或加入篮子送策略工坊回测。");
    }

    return {
      text: parts.join(" "),
      tone: highManip ? ("warn" as const) : ("calm" as const),
    };
  }, [row, lastBar, activeZones, symbol, regimeCn, pdCn, structure, isBlacklisted, manipulationScore, markers.length]);

  const livePrice = lastBar?.close ?? row?.price;
  const matrixRows = matrix?.rows ?? [];
  const zoneTypes = [...new Set(matrixRows.flatMap((r) => Object.keys(r.cells)))];

  return (
    <ObsidianDrawer
      open={open}
      onClose={onClose}
      maxWidth="max-w-[640px]"
      eyebrow="任意标的核验抽屉 · 支持 Alt+↑ / ↓ 或 [ / ] 连续切票"
      title={
        <div className="flex flex-wrap items-center gap-2">
          <SymbolIcon symbol={symbol} size="md" />
          <span>{symbol}</span>
          {livePrice != null && livePrice > 0 && (
            <span className="tnum font-mono text-[15px] font-semibold text-text">
              {formatPrice(livePrice, symbol)}
            </span>
          )}
          {rangePct != null && (
            <span
              className={cn(
                "tnum rounded-full px-2 py-0.5 font-mono text-[11px] font-bold",
                rangePct >= 0 ? "bg-bull-soft text-bull" : "bg-bear-soft text-bear"
              )}
            >
              {rangePct >= 0 ? "+" : ""}
              {rangePct.toFixed(2)}%
            </span>
          )}
          {isBlacklisted && (
            <span className="inline-flex items-center gap-1 rounded-full bg-bear-soft px-2 py-0.5 font-mono text-[11px] font-semibold text-bear">
              <ShieldAlert className="size-3" /> 已排雷拉黑
            </span>
          )}
          {onStepSymbol && (
            <span className="ml-auto inline-flex items-center gap-1">
              <VoltButton
                size="sm"
                variant="secondary"
                iconOnly
                onClick={() => onStepSymbol(-1)}
                title="上一只标的 (Alt+↑ 或 [)"
                aria-label="上一只标的"
                icon={<ChevronLeft className="size-3.5" />}
              />
              <VoltButton
                size="sm"
                variant="secondary"
                iconOnly
                onClick={() => onStepSymbol(1)}
                title="下一只标的 (Alt+↓ 或 ])"
                aria-label="下一只标的"
                icon={<ChevronRight className="size-3.5" />}
              />
            </span>
          )}
        </div>
      }
      subtitle={
        isCnPolarity
          ? "红虚线 = 买方支撑 · 绿虚线 = 卖方压力 · 蓝实线 = 模拟入场 · 箭头 = 异动阶段"
          : "绿虚线 = 买方支撑 · 红虚线 = 卖方压力 · 蓝实线 = 模拟入场 · 箭头 = 异动阶段"
      }
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {activePaper ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-bull/35 bg-bull-soft px-3 py-1 font-mono text-[11.5px] font-semibold text-bull">
                <Check className="size-3.5" />
                模拟跟踪中 ({activePaper.pnl_pct >= 0 ? "+" : ""}
                {activePaper.pnl_pct.toFixed(2)}%)
              </span>
            ) : (
              <VoltButton
                size="sm"
                variant="primary"
                loading={startingPaper}
                icon={<Play className="size-3.5" />}
                onClick={() => onStartPaper(symbol)}
              >
                {startingPaper ? "开启中…" : "+ 模拟跟踪 (免真钱)"}
              </VoltButton>
            )}

            <VoltButton size="sm" variant="secondary" aria-pressed={inBasket} onClick={() => onToggleBasket(symbol)}>
              {inBasket ? <Check className="size-3.5 text-bull" /> : <Plus className="size-3.5" />}
              {inBasket ? "已在篮中" : "加入篮子"}
            </VoltButton>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {onCreateStrategy && (
              <VoltButton
                size="sm"
                variant="ghost"
                onClick={() => {
                  const curr = livePrice ?? 0;
                  const support = activeZones
                    .filter((z) => z.direction === "bullish" && (curr <= 0 || z.price_top <= curr * 1.02))
                    .sort((a, b) => b.price_top - a.price_top)[0];
                  const resist = activeZones
                    .filter((z) => z.direction === "bearish" && (curr <= 0 || z.price_bottom >= curr * 0.98))
                    .sort((a, b) => a.price_bottom - b.price_bottom)[0];
                  const hint = [
                    `围绕 ${symbol}（当前${regimeCn}，${pdCn}）设计一个带防插针止损的量化交易策略`,
                    support ? `，参考下方支撑位 ${formatPrice(support.price_top, symbol)} 分批介入或设止损` : "",
                    resist ? `，参考上方压力位 ${formatPrice(resist.price_bottom, symbol)} 分批止盈` : "",
                  ].join("");
                  onCreateStrategy(hint);
                }}
              >
                <Sparkles className="size-3.5 text-accent-text" /> AI 写策略
              </VoltButton>
            )}
            <VoltButton size="sm" variant="ghost" onClick={() => onJumpRadar(symbol)}>
              <Radar className="size-3.5 text-warn" /> 排雷
            </VoltButton>
            <VoltButton size="sm" variant="ghost" onClick={() => onJumpAI(symbol)}>
              <Brain className="size-3.5 text-accent-text" /> AI 研判
            </VoltButton>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Drawer Mode Switch: K-Line & Verdict | Multi-Timeframe Structure & Anti-Fakeout */}
        <SpringPillTabs
          size="sm"
          value={activeTab}
          onChange={setActiveTab}
          className="w-full justify-between"
          items={[
            {
              id: "chart",
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <CandlestickChart className="size-3.5" />
                  <span>K 线与大白话解读</span>
                </span>
              ),
            },
            {
              id: "mtf",
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <Table2 className="size-3.5" />
                  <span>多周期支撑与防假突破</span>
                </span>
              ),
            },
          ]}
        />

        {activeTab === "chart" ? (
          <>
            {/* Plain-Language Comprehensive Verdict Card */}
            <div
              className={cn(
                "rounded-2xl border px-4 py-3 text-[12.5px] leading-relaxed",
                verdict.tone === "warn"
                  ? "border-warn/40 bg-warn/10 text-text"
                  : "border-accent/25 bg-accent-soft/40 text-text"
              )}
            >
              <div className="mb-1 flex items-center gap-1.5 text-[11.5px] font-bold text-accent-text">
                <Sparkles className="size-3.5" />
                <span>大白话综合解读</span>
                {row && (
                  <span className="ml-auto font-mono text-[11px] font-semibold text-text-2">
                    机会分 {row.score.toFixed(0)} · 量比 {row.volume_ratio.toFixed(1)}x
                  </span>
                )}
              </div>
              <p className="text-text-2">{verdict.text}</p>
            </div>

            {/* Controls Row: Timeframe + Overlay Toggles */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SpringPillTabs
                size="sm"
                value={timeframe}
                onChange={onTimeframeChange}
                items={TIMEFRAMES.map((tf) => ({
                  id: tf,
                  label: <span className="font-mono text-[11px]">{tf}</span>,
                }))}
              />

              <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                <button
                  type="button"
                  aria-pressed={showStructure}
                  onClick={onToggleStructure}
                  className={cn(
                    "rounded-full border px-2.5 py-1 transition",
                    showStructure
                      ? "border-bull/40 bg-bull-soft font-semibold text-bull"
                      : "border-border bg-surface text-text-3 hover:text-text"
                  )}
                >
                  支撑/压力区 ({activeZones.length})
                </button>
                <button
                  type="button"
                  aria-pressed={showManipMarkers}
                  onClick={onToggleManipMarkers}
                  className={cn(
                    "rounded-full border px-2.5 py-1 transition",
                    showManipMarkers
                      ? "border-accent/40 bg-accent-soft font-semibold text-accent-text"
                      : "border-border bg-surface text-text-3 hover:text-text"
                  )}
                >
                  庄家异动点 ({markers.length})
                </button>
              </div>
            </div>

            {/* Generous 360px K-Line Stage */}
            <div className="relative h-[360px] w-full overflow-hidden rounded-2xl border border-border bg-surface/50">
              {candles.length > 0 ? (
                <>
                  <DeskChart candles={candles} priceLines={priceLines} markers={markers} volume />
                  {lastBar && (
                    <div className="pointer-events-none absolute left-3 top-2.5 z-10 flex flex-wrap items-center gap-2.5 rounded-lg border border-border bg-card/90 px-2.5 py-1 font-mono text-[11px] text-text-2 shadow-card backdrop-blur-md">
                      <span>
                        开 <strong className="tnum text-text">{formatPrice(lastBar.open, symbol, { withPrefix: false })}</strong>
                      </span>
                      <span>
                        高 <strong className="tnum text-bull">{formatPrice(lastBar.high, symbol, { withPrefix: false })}</strong>
                      </span>
                      <span>
                        低 <strong className="tnum text-bear">{formatPrice(lastBar.low, symbol, { withPrefix: false })}</strong>
                      </span>
                      <span>
                        收 <strong className="tnum text-accent-text">{formatPrice(lastBar.close, symbol, { withPrefix: false })}</strong>
                      </span>
                    </div>
                  )}
                </>
              ) : candlesLoading ? (
                <div className="flex h-full items-center justify-center gap-2 text-[12.5px] text-text-2">
                  <span className="size-2 animate-pulse rounded-full bg-accent" />
                  <span>正在拉取 {symbol} 实时 K 线…</span>
                </div>
              ) : (
                <div className="flex h-full flex-col items-center justify-center px-6 text-center">
                  <div className="rounded-2xl border border-border bg-card px-5 py-4 shadow-card">
                    <div className="font-display text-[14px] font-bold text-text">
                      {candlesError ? `${symbol} K 线拉取失败` : `${symbol} 公开 K 线暂不可用`}
                    </div>
                    <p className="mt-1 text-[12px] text-text-2">
                      {candlesError
                        ? "行情接口请求异常，可点击重试或检查数据源连接状态。"
                        : "配置交易所或行情源密钥后，即可查看该标的实时 K 线与支撑压力区。"}
                    </p>
                    <div className="mt-2.5 flex items-center justify-center gap-3">
                      {onRetryCandles && (
                        <VoltButton size="sm" variant="secondary" onClick={onRetryCandles}>
                          重新拉取
                        </VoltButton>
                      )}
                      <Link
                        to="/settings?tab=connections&group=market"
                        className="font-mono text-[11.5px] font-semibold text-accent-text hover:underline"
                      >
                        连接行情源 →
                      </Link>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Active Support / Resistance Zones */}
            <div className="space-y-2">
              <div className="text-[11.5px] font-semibold text-text-2">关键支撑与压力参考区间</div>
              {activeZones.length === 0 ? (
                <div className="flex items-center gap-2 rounded-xl border border-dashed border-border p-3.5 text-[12px] text-text-3">
                  <Waves className="size-4 shrink-0" />
                  <span>当前周期暂未识别出明显支撑/压力区，可切换 1h / 4h 查看大级别结构。</span>
                </div>
              ) : (
                <div className="space-y-1.5">
                  {activeZones.slice(0, 5).map((z) => {
                    const bull = z.direction === "bullish";
                    const term = explainStructureTerm(z.zone_type);
                    return (
                      <div
                        key={z.zone_id}
                        className="flex items-center justify-between gap-2.5 rounded-xl border border-border bg-surface/65 px-3 py-2 font-mono text-[11.5px]"
                      >
                        <WarmTooltip content={term.tip}>
                          <span
                            className={cn(
                              "rounded-md px-2 py-0.5 font-sans text-[11px] font-semibold",
                              bull ? "bg-bull-soft text-bull" : "bg-bear-soft text-bear"
                            )}
                          >
                            {bull ? "支撑 · " : "压力 · "}
                            {term.label}
                          </span>
                        </WarmTooltip>
                        <span className="tnum flex-1 truncate text-text">
                          {formatPrice(z.price_bottom, symbol)} — {formatPrice(z.price_top, symbol)}
                        </span>
                        <InlineMeterBar
                          pct={z.current_strength * 100}
                          tone={bull ? "bull" : "bear"}
                          width={44}
                        />
                        <span className="tnum w-8 text-right text-[11px] font-semibold text-text-2">
                          {(z.current_strength * 100).toFixed(0)}%
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        ) : (
          /* TAB 2: Multi-Timeframe Structure Confluence & 12-Bar Anti-Fakeout Shield (for ANY symbol) */
          <div className="space-y-4">
            {/* Health & Plain-Language Explanation */}
            <div className="quant-well flex items-center gap-3.5 rounded-2xl p-4">
              <RingGauge
                value={score}
                size={54}
                strokeWidth={5}
                tone={score >= 60 ? "bull" : score >= 35 ? "warn" : "accent"}
                label={`${score}`}
                sublabel="结构分"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[13.5px] font-bold text-text">{regimeCn}</span>
                  <span className="rounded-full border border-border bg-card px-2 py-0.5 text-[11px] text-text-2">
                    {pdCn}
                  </span>
                </div>
                <p className="text-[11.5px] leading-relaxed text-text-3">
                  小周期扎针破位不算数，系统会等大周期收盘确认，帮策略过滤假跌破洗盘并计算防插针止损位。
                </p>
              </div>
            </div>

            {/* Multi-Timeframe Strength Confluence Matrix */}
            <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-card">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5">
                <span className="text-[12px] font-semibold text-text">
                  多周期支撑压力共鸣矩阵（基准 {matrix?.base_timeframe ?? "5m"}）
                </span>
                <div className="flex items-center gap-2.5 font-mono text-[11px] text-text-3">
                  <span className="inline-flex items-center gap-1">
                    <span className="size-2 rounded-sm bg-bull" /> 生效中
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="size-2 rounded-sm bg-warn" /> 临近
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="size-2 rounded-sm bg-bear" /> 已失效
                  </span>
                </div>
              </div>
              {matrixLoading ? (
                <div role="status" className="flex items-center justify-center gap-2 px-4 py-6 text-[12px] text-text-3">
                  <span className="size-2 animate-pulse rounded-full bg-accent" />
                  <span>正在计算 {symbol} 多周期支撑压力共鸣…</span>
                </div>
              ) : matrixRows.length === 0 ? (
                <div className="px-4 py-6 text-center text-[12px] text-text-3">
                  {symbol} 暂无多周期共鸣数据（连接实时行情或切换主流标的即可自动计算）。
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-[12px]">
                    <thead>
                      <tr className="border-b border-border text-left font-mono text-[11px] text-text-3">
                        <th className="px-3.5 py-2 font-medium">周期</th>
                        {zoneTypes.map((z) => {
                          const term = explainStructureTerm(z);
                          return (
                            <th key={z} className="border-l border-border/50 px-2.5 py-2 text-center font-sans font-medium">
                              <WarmTooltip content={term.tip}>
                                <span className="cursor-help border-b border-dotted border-border-hover">
                                  {term.label}
                                </span>
                              </WarmTooltip>
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody>
                      {matrixRows.map((r) => (
                        <tr key={r.timeframe} className="border-b border-border/50 last:border-0 hover:bg-surface-hover">
                          <td className="px-3.5 py-2 font-mono font-bold text-text">{r.timeframe}</td>
                          {zoneTypes.map((z) => (
                            <MatrixCellBadge key={z} cell={r.cells[z]} />
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* 12-Bar Cross-Timeframe Anti-Fakeout Shadow Windows */}
            <div className="quant-well space-y-2 rounded-2xl p-4">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-semibold text-text">
                  12 根 K 线大周期防假突破观察窗 ({(shadowWindows ?? []).length})
                </span>
                <span className="font-mono text-[11px] text-text-3">等待大周期收盘确认</span>
              </div>
              {(shadowWindows ?? []).length === 0 ? (
                <p className="text-[11.5px] text-text-3">
                  当前标的处于平稳结构内，暂未触发小周期临时破位观察窗。
                </p>
              ) : (
                <div className="space-y-2">
                  {shadowWindows!.slice(0, 4).map((w, idx) => {
                    const elapsed = Number(w.bars_elapsed ?? 0);
                    const req = Number(w.bars_required ?? 12);
                    return (
                      <div key={idx} className="space-y-1.5 rounded-xl border border-border bg-card p-3">
                        <div className="flex items-center justify-between font-mono text-[11px]">
                          <span className="font-bold text-text">
                            {String(w.timeframe ?? "4H")} · {formatStatusCn(String(w.state ?? w.status ?? "观察中"))}
                          </span>
                          <span className="tnum font-semibold text-accent-text">
                            {elapsed} / {req} 根 K 线
                          </span>
                        </div>
                        <SegmentedSlotMeter filled={elapsed} total={Math.max(1, req)} tone="bull" />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Liquidity Pools & Recent Structure Events */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="quant-well space-y-1.5 rounded-2xl p-3.5">
                <div className="text-[11.5px] font-semibold text-text">
                  资金止损聚集位 ({structure?.liquidity_pools.length ?? 0})
                </div>
                {(structure?.liquidity_pools ?? []).length === 0 ? (
                  <p className="text-[11.5px] text-text-3">暂无明显等高/等低止损聚集区。</p>
                ) : (
                  structure!.liquidity_pools.slice(0, 4).map((p) => {
                    const term = explainStructureTerm(p.pool_type);
                    return (
                      <div
                        key={p.pool_id}
                        className="flex items-center justify-between rounded-lg bg-card px-2.5 py-1.5 font-mono text-[11px]"
                      >
                        <WarmTooltip content={term.tip}>
                          <span className={cn("font-sans", p.side === "buy_side" ? "text-bull" : "text-bear")}>
                            {p.side === "buy_side" ? "上方" : "下方"} · {term.label}
                          </span>
                        </WarmTooltip>
                        <span className="tnum font-semibold text-text">
                          {formatPrice(p.price_level, symbol)}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="quant-well space-y-1.5 rounded-2xl p-3.5">
                <div className="text-[11.5px] font-semibold text-text">
                  近期结构突破事件 ({structure?.events.length ?? 0})
                </div>
                {(structure?.events ?? []).length === 0 ? (
                  <p className="text-[11.5px] text-text-3">暂无趋势延续或反转突破事件。</p>
                ) : (
                  structure!.events.slice(0, 4).map((ev) => {
                    const term = explainStructureTerm(ev.event_type);
                    return (
                      <div
                        key={ev.event_id}
                        className="flex items-center justify-between rounded-lg bg-card px-2.5 py-1.5 font-mono text-[11px]"
                      >
                        <WarmTooltip content={term.tip}>
                          <span className="rounded bg-accent-soft px-1.5 py-0.5 font-sans text-[11px] font-semibold text-accent-text">
                            {term.label}
                          </span>
                        </WarmTooltip>
                        <span className="tnum font-semibold text-text">
                          {formatPrice(ev.price, symbol)}
                        </span>
                        <span className="text-[11px] text-text-3">{ev.timeframe}</span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </ObsidianDrawer>
  );
}
