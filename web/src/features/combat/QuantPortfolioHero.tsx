import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { AnimatedNumber } from "@/components/clarity/MotionPrimitives";
import {
  BreadthTugBar,
  InteractiveEquityCurve,
  RingGauge,
  SegmentedSlotMeter,
} from "@/components/clarity/FinancialPrimitives";
import {
  ACCOUNT_BASE_CURRENCY,
  ACCOUNT_BASE_CURRENCY_CODE,
  formatSignedCurrency,
  formatVolume,
} from "@/lib/format";
import type { MarketScopeId } from "@/lib/market";
import type {
  EquityPoint,
  ExecutionCenterResponse,
  MarketBreadthSummary,
  PaperSignalPosition,
  RiskOverviewResponse,
  SectorHeatmapEntry,
} from "@/lib/types";
import { cn } from "@/lib/utils";

const STARTER_IDEAS = [
  "放量突破 20 日均线分批买，回撤 5% 止损",
  "周线超跌 RSI 低吸反弹，盈利 12% 分批止盈",
  "多周期顺势突破，自动避开高操纵风险标的",
];

export interface QuantPortfolioHeroProps {
  market: MarketScopeId;
  scopeLabel: string;
  marketCcy: string;
  equity: number;
  equityCurve: EquityPoint[];
  totalPnl: number;
  sharpe: number;
  maxDrawdownPct: number;
  openLivePositionsCount: number;
  openPapers: PaperSignalPosition[];
  avgPaperWin: number;
  execution?: ExecutionCenterResponse;
  riskOverview?: RiskOverviewResponse;
  breadth?: MarketBreadthSummary;
  sectorHeatmap: SectorHeatmapEntry[];
  localSector: string;
  onSelectSector: (sectorId: string) => void;
  onSelectSymbol: (sym: string) => void;
  onJumpAI: (target: string) => void;
  onLaunchIdea: (idea: string) => void;
}

export function QuantPortfolioHero({
  market,
  scopeLabel,
  marketCcy,
  equity,
  equityCurve,
  totalPnl,
  sharpe,
  maxDrawdownPct,
  openLivePositionsCount,
  openPapers,
  avgPaperWin,
  execution,
  riskOverview,
  breadth,
  sectorHeatmap,
  localSector,
  onSelectSector,
  onSelectSymbol,
  onJumpAI,
  onLaunchIdea,
}: QuantPortfolioHeroProps) {
  const [ideaDraft, setIdeaDraft] = useState("");
  const [showAllSectors, setShowAllSectors] = useState(false);

  const submitIdea = (override?: string) => {
    const text = (override ?? ideaDraft).trim();
    onLaunchIdea(text);
    if (!override) setIdeaDraft("");
  };

  const runningSessions = execution?.sessions ?? [];
  const totalSlots = 6;
  const usedSlots = Math.min(totalSlots, openLivePositionsCount + openPapers.length);
  const riskLocked = Boolean(riskOverview?.emergency_locked);
  const riskState = (riskOverview?.state ?? "normal").toLowerCase();
  const riskHealthy = !riskLocked && (riskState === "normal" || riskState === "ok" || riskState === "healthy");

  const hasLiveAccount = equity > 0 || openLivePositionsCount > 0 || equityCurve.length >= 2;
  const paperAvgPnl =
    openPapers.length > 0
      ? openPapers.reduce((acc, p) => acc + (p.pnl_pct ?? 0), 0) / openPapers.length
      : 0;

  const advRatio = breadth?.adv_ratio_pct ?? 50;
  const avgChg = breadth?.avg_change_pct ?? 0;
  const tempLabel =
    breadth == null
      ? "等待市场数据"
      : advRatio >= 62
      ? "偏多强势"
      : advRatio <= 38
      ? "偏空走弱"
      : "震荡分化";

  return (
    <section className="grid shrink-0 grid-cols-1 gap-4 px-5 pt-5 pb-1 lg:px-6 xl:grid-cols-[minmax(0,1.28fr)_minmax(0,1fr)]">
      {/* LEFT HERO CARD: Live Equity OR Paper Summary OR Clean Quant Idea Launchpad (Zero $0.00 Cold-Start Clutter!) */}
      <div className="quant-card flex flex-col justify-between gap-4 rounded-2xl px-6 py-5 font-sans">
        {hasLiveAccount ? (
          <>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2.5 text-[12px] text-text-3">
                  <span className="font-medium text-text-2">量化组合净值</span>
                  <span className="rounded bg-surface px-1.5 py-0.5 font-mono text-[11px] text-text-3">
                    {ACCOUNT_BASE_CURRENCY_CODE} 基准
                  </span>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 text-[11.5px] font-medium",
                      riskHealthy ? "text-bull" : riskLocked ? "text-bear" : "text-warn"
                    )}
                  >
                    {riskHealthy ? <ShieldCheck className="size-3.5" /> : <ShieldAlert className="size-3.5" />}
                    {riskLocked ? "风控已锁定" : riskHealthy ? "风控正常" : "风控预警"}
                  </span>
                </div>

                <div className="flex flex-wrap items-baseline gap-3">
                  <AnimatedNumber
                    value={equity}
                    prefix={ACCOUNT_BASE_CURRENCY}
                    decimals={2}
                    formatLocale
                    className="font-display text-[36px] font-bold leading-none tracking-[-0.04em] text-text"
                  />
                  <span
                    className={cn(
                      "tnum font-mono text-[13px] font-semibold",
                      totalPnl >= 0 ? "text-bull" : "text-bear"
                    )}
                  >
                    {formatSignedCurrency(totalPnl, ACCOUNT_BASE_CURRENCY, 2)} 盈亏
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-6 pt-1">
                <div>
                  <div className="text-[11px] text-text-3">夏普比率</div>
                  <div className="tnum mt-0.5 font-mono text-[15px] font-semibold text-text">
                    {sharpe.toFixed(2)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-text-3">最大回撤</div>
                  <div className="tnum mt-0.5 font-mono text-[15px] font-semibold text-bear">
                    {maxDrawdownPct > 0 ? `-${Math.abs(maxDrawdownPct).toFixed(1)}%` : "0.0%"}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-text-3">模拟胜率</div>
                  <div className={cn("tnum mt-0.5 font-mono text-[15px] font-semibold", avgPaperWin >= 50 ? "text-bull" : "text-text")}>
                    {avgPaperWin.toFixed(0)}%
                  </div>
                </div>
              </div>
            </div>

            {equityCurve.length >= 2 && (
              <InteractiveEquityCurve points={equityCurve} height={48} currencyPrefix={ACCOUNT_BASE_CURRENCY} />
            )}
          </>
        ) : openPapers.length > 0 ? (
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2.5 text-[12px] text-text-3">
                <span className="font-medium text-text-2">模拟跟踪组合（免真钱验证中）</span>
                <Link to="/settings?tab=connections" className="text-accent-text hover:underline">
                  绑定实盘账户 →
                </Link>
              </div>
              <div className="flex flex-wrap items-baseline gap-3">
                <span
                  className={cn(
                    "tnum font-display text-[36px] font-bold leading-none tracking-[-0.04em]",
                    paperAvgPnl >= 0 ? "text-bull" : "text-bear"
                  )}
                >
                  {paperAvgPnl >= 0 ? "+" : ""}
                  {paperAvgPnl.toFixed(2)}%
                </span>
                <span className="text-[12.5px] text-text-3">
                  当前 <strong className="tnum font-mono text-text">{openPapers.length}</strong> 只模拟持仓均盈亏
                </span>
              </div>
            </div>

            <div className="flex items-center gap-6 pt-1">
              <div>
                <div className="text-[11px] text-text-3">模拟胜率</div>
                <div className={cn("tnum mt-0.5 font-mono text-[15px] font-semibold", avgPaperWin >= 50 ? "text-bull" : "text-text")}>
                  {avgPaperWin.toFixed(0)}%
                </div>
              </div>
              <div>
                <div className="text-[11px] text-text-3">风控保护</div>
                <div className={cn("mt-0.5 text-[13px] font-semibold", riskHealthy ? "text-bull" : "text-warn")}>
                  {riskHealthy ? "正常守护" : "需关注"}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-[12px]">
              <span className="inline-flex items-center gap-1.5 font-medium text-text-2">
                <ShieldCheck className="size-3.5 text-bull" />
                免真钱模拟环境就绪 · 自动盯盘与反操纵风控守护中
              </span>
              <Link to="/settings?tab=connections" className="text-[12px] font-medium text-accent-text hover:underline">
                连接交易所 / 券商 →
              </Link>
            </div>
            <h2 className="font-display text-[22px] font-bold tracking-[-0.025em] text-text">
              输入你的交易想法，一键生成可回测的量化策略
            </h2>
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              {STARTER_IDEAS.map((idea) => (
                <button
                  key={idea}
                  type="button"
                  onClick={() => submitIdea(idea)}
                  className="quant-well rounded-full px-3 py-1 text-[11.5px] text-text-2 transition hover:bg-surface-hover hover:text-text"
                >
                  {idea}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Bottom Interactive Strip: Running Sessions OR Borderless Idea Input */}
        {runningSessions.length > 0 ? (
          <div className="quant-well flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-text">
                <span className="size-2 rounded-full bg-bull" />
                运行中 <span className="tnum font-mono">{runningSessions.length}</span>
              </span>
              <div className="flex flex-wrap gap-1.5">
                {runningSessions.slice(0, 3).map((s, idx) => (
                  <Link
                    key={s.run_id || `${s.strategy_name || s.symbol}-${idx}`}
                    to="/trade?tab=execution"
                    className="inline-flex items-center gap-1.5 rounded-full bg-card px-2.5 py-0.5 text-[11.5px] text-text-2 transition hover:text-text"
                  >
                    <span className="font-medium text-text">{s.strategy_name || s.symbol}</span>
                    <span className="text-accent-text">{s.mode === "live" ? "实盘" : "模拟"}</span>
                  </Link>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2">
                <span className="tnum font-mono text-[11px] text-text-3">
                  {usedSlots}/{totalSlots}
                </span>
                <SegmentedSlotMeter filled={usedSlots} total={totalSlots} tone="accent" className="w-16" />
              </div>
              <Link
                to="/trade"
                className="inline-flex items-center gap-0.5 text-[12px] font-medium text-text-2 hover:text-text"
              >
                实盘 <ArrowUpRight className="size-3.5" />
              </Link>
              <button
                type="button"
                onClick={() => submitIdea("")}
                className="inline-flex h-7 items-center gap-1 rounded-full bg-accent-soft px-3 text-[11.5px] font-semibold text-accent-text transition hover:bg-accent hover:text-on-accent"
              >
                <Sparkles className="size-3" /> AI 写策略
              </button>
            </div>
          </div>
        ) : (
          <div className="quant-well flex flex-wrap items-center gap-2 rounded-full p-1.5 pl-4 focus-within:ring-2 focus-within:ring-accent/45">
            <Sparkles className="size-3.5 shrink-0 text-accent-text" aria-hidden="true" />
            <input
              value={ideaDraft}
              onChange={(e) => setIdeaDraft(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && submitIdea()}
              aria-label="输入交易逻辑让 AI 生成策略"
              placeholder="描述你的交易逻辑，回车直接让 AI 生成策略与回测…"
              className="min-w-[180px] flex-1 bg-transparent py-1 text-[12.5px] text-text placeholder:text-text-3 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => submitIdea()}
              className="quant-btn-primary inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-4 text-[12px] font-semibold"
            >
              <span>生成策略</span>
              <ArrowRight className="size-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* RIGHT HERO CARD: Serene Market Temperature & Borderless Sector Rotation Tiles */}
      <div className="quant-card flex flex-col justify-between gap-4 rounded-2xl px-6 py-5 font-sans">
        <div className="flex items-center gap-4">
          <RingGauge
            value={advRatio}
            size={48}
            strokeWidth={4}
            tone={advRatio >= 50 ? "bull" : "bear"}
            label={`${Math.round(advRatio)}%`}
          />
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-display text-[13.5px] font-semibold text-text">
                  市场温度 · {scopeLabel}
                </span>
                <span
                  className={cn(
                    "text-[11.5px] font-semibold",
                    advRatio >= 62 ? "text-bull" : advRatio <= 38 ? "text-bear" : "text-text-3"
                  )}
                >
                  {tempLabel}
                </span>
              </div>
              <span className={cn("tnum font-mono text-[12.5px] font-semibold", avgChg >= 0 ? "text-bull" : "text-bear")}>
                {avgChg >= 0 ? "+" : ""}
                {avgChg.toFixed(2)}%
              </span>
            </div>
            <BreadthTugBar advRatioPct={advRatio} height={4} />
            <div className="tnum flex items-center justify-between text-[11.5px] text-text-3">
              <span>
                <span className="font-mono font-medium text-bull">{breadth?.advancers ?? 0}</span> 涨 ·{" "}
                <span className="font-mono font-medium text-bear">{breadth?.decliners ?? 0}</span> 跌
              </span>
              <span>
                24h 成交{" "}
                <span className="font-mono text-text-2">
                  {formatVolume(breadth?.total_volume_24h ?? 0, marketCcy)}
                </span>
              </span>
            </div>
          </div>
        </div>

        {/* Borderless Soft-Tinted Sector Rotation Tiles */}
        {sectorHeatmap.length > 0 ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11.5px]">
              <span className="text-text-3">资金轮动（点击筛选）</span>
              <div className="flex items-center gap-3">
                {localSector !== "all" && (
                  <>
                    <button
                      type="button"
                      onClick={() => onJumpAI(`SECTOR:${localSector}`)}
                      className="font-medium text-accent-text hover:underline"
                    >
                      AI 分析板块 →
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectSector("all")}
                      className="text-text-3 hover:text-text"
                    >
                      重置
                    </button>
                  </>
                )}
                {sectorHeatmap.length > 6 && (
                  <button
                    type="button"
                    onClick={() => setShowAllSectors((v) => !v)}
                    className="font-medium text-text-2 hover:text-text"
                  >
                    {showAllSectors ? "收起" : `全部 ${sectorHeatmap.length}`}
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {(showAllSectors ? sectorHeatmap : sectorHeatmap.slice(0, 6)).map((sec) => {
                const active = localSector === sec.sector_id;
                const bull = sec.avg_change_pct >= 0;
                const heatPct = Math.round(Math.min(14, Math.max(4, Math.abs(sec.avg_change_pct) * 2.2)));
                const lead = sec.leaders?.[0];
                const mktTag =
                  sec.market_id === "a_share"
                    ? "A"
                    : sec.market_id === "us_stock"
                    ? "美"
                    : sec.market_id === "hk_stock"
                    ? "港"
                    : "币";

                return (
                  <div
                    key={sec.sector_id}
                    style={{
                      background: active
                        ? undefined
                        : bull
                        ? `color-mix(in srgb, var(--bull) ${heatPct}%, transparent)`
                        : `color-mix(in srgb, var(--bear) ${heatPct}%, transparent)`,
                    }}
                    className={cn(
                      "flex flex-col justify-between rounded-xl px-3 py-2 text-left transition-colors",
                      active
                        ? "bg-accent-soft ring-1 ring-accent/50"
                        : "hover:ring-1 hover:ring-border-hover"
                    )}
                  >
                    <button
                      type="button"
                      aria-pressed={active}
                      onClick={() => onSelectSector(active ? "all" : sec.sector_id)}
                      className="flex w-full items-center justify-between gap-1 text-left"
                    >
                      <span className="truncate text-[12px] font-medium text-text">
                        {market === "all" && (
                          <span className="mr-1 text-[11px] text-text-3">{mktTag}</span>
                        )}
                        {sec.sector_name}
                      </span>
                      <span className={cn("tnum shrink-0 font-mono text-[11.5px] font-semibold", bull ? "text-bull" : "text-bear")}>
                        {bull ? "+" : ""}
                        {sec.avg_change_pct.toFixed(1)}%
                      </span>
                    </button>
                    {(sec.advancers != null || sec.decliners != null || lead) && (
                      <div className="mt-1 flex items-center justify-between font-mono text-[11px] text-text-3">
                        <span>
                          {sec.advancers != null || sec.decliners != null
                            ? `${sec.advancers ?? 0}↑ ${sec.decliners ?? 0}↓`
                            : `${sec.count ?? 0} 只`}
                        </span>
                        {lead && (
                          <button
                            type="button"
                            onClick={() => onSelectSymbol(lead.symbol)}
                            className="truncate text-text-2 hover:text-accent-text hover:underline"
                            title={`点击查看 ${lead.symbol} K 线与结构`}
                          >
                            {lead.symbol.replace("/USDT", "")}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="quant-well flex items-center justify-between rounded-xl px-4 py-3 text-[12px] text-text-3">
            <span>正在同步全市场资金轮动…</span>
          </div>
        )}
      </div>
    </section>
  );
}
