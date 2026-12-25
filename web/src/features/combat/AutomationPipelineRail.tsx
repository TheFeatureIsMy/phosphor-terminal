import { useState } from "react";
import { Link } from "react-router-dom";
import { CandlestickChart, Flame, Play, Sparkles } from "lucide-react";
import { SpringPillTabs } from "@/components/clarity/MotionPrimitives";
import { InlineMeterBar } from "@/components/clarity/FinancialPrimitives";
import { SymbolIcon } from "@/components/shell/SymbolIcon";
import { VoltButton } from "@/components/shell/VoltButton";
import { formatHotspotSourceCn, formatPrice } from "@/lib/format";
import type { HotspotItem, PaperSignalPosition, SignalSummary } from "@/lib/types";
import { cn } from "@/lib/utils";

const SOURCE_TYPE_CN: Record<string, string> = {
  scanner: "自动巡检",
  market_scanner: "自动巡检",
  ai_research: "AI 研报",
  research: "AI 研报",
  manipulation: "反操纵雷达",
  manipulation_radar: "反操纵雷达",
  manual_combat: "自选跟踪",
  combat_terminal: "作战终端",
  agent: "AI 代理",
  trading_agents: "AI 代理",
  strategy: "策略信号",
};

function sentimentCn(raw?: string): string {
  const k = (raw ?? "").toLowerCase();
  if (k.includes("bull") || k.includes("pos") || k === "多" || k === "偏多") return "偏多";
  if (k.includes("bear") || k.includes("neg") || k === "空" || k === "偏空") return "偏空";
  return "中性";
}

function fmtPrice(v: number | null | undefined, symbol: string): string {
  return formatPrice(v, symbol);
}

function formatHoldAge(iso?: string | null): string {
  if (!iso) return "";
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "";
  const mins = Math.max(1, Math.floor((Date.now() - ts) / 60_000));
  if (mins < 60) return `${mins} 分钟`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} 小时`;
  return `${Math.floor(hrs / 24)} 天`;
}

function riskBadgeCn(level?: string): { label: string; cls: string } {
  const k = (level ?? "").toLowerCase();
  if (k === "extreme" || k === "high") return { label: "高风险", cls: "bg-bear-soft text-bear" };
  if (k === "low") return { label: "低风险", cls: "bg-bull-soft text-bull" };
  return { label: "中风险", cls: "bg-warn/15 text-warn" };
}

export interface AutomationPipelineRailProps {
  openLivePositionsCount: number;
  openPapers: PaperSignalPosition[];
  actionableSignals: SignalSummary[];
  hotspots: HotspotItem[];
  onInspectSymbol: (sym: string) => void;
  onQuickPaper: (sigId: string, status: string) => void;
  quickPaperPending: boolean;
  onClosePaper: (signalId: string, symbolName: string) => void;
  closePaperPending: boolean;
  onJumpAI: (sym: string) => void;
  onJumpFactory: (query?: string) => void;
  normalizeTicker: (tk: string) => string;
}

export function AutomationPipelineRail({
  openLivePositionsCount,
  openPapers,
  actionableSignals,
  hotspots,
  onInspectSymbol,
  onQuickPaper,
  quickPaperPending,
  onClosePaper,
  closePaperPending,
  onJumpAI,
  onJumpFactory,
  normalizeTicker,
}: AutomationPipelineRailProps) {
  const [tab, setTab] = useState<"pipeline" | "hotspots">("pipeline");
  const [confirmCloseId, setConfirmCloseId] = useState<string | null>(null);

  return (
    <aside className="flex min-h-0 flex-col px-5 pb-5 pt-4 font-sans lg:pr-6 xl:pl-0">
      <div className="quant-card flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl">
        <div className="flex shrink-0 items-center justify-between gap-2 px-4 py-3">
          <SpringPillTabs
            size="sm"
            value={tab}
            onChange={setTab}
            className="w-full justify-between"
            items={[
              {
                id: "pipeline",
                label: `模拟与信号 (${openPapers.length + actionableSignals.length})`,
              },
              {
                id: "hotspots",
                label: `催化与快讯 (${hotspots.length})`,
              },
            ]}
          />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
          {tab === "pipeline" && (
            <div className="space-y-5">
              {/* Active Paper Tracking Section */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-display font-semibold text-text">
                    模拟跟踪 <span className="tnum font-mono text-text-3">({openPapers.length})</span>
                  </span>
                  <span className="text-[11.5px] text-text-3">
                    实盘 <span className="tnum font-mono text-text-2">{openLivePositionsCount}</span> ·{" "}
                    <Link to="/research?tab=signals" className="font-medium text-accent-text hover:underline">
                      战绩榜 →
                    </Link>
                  </span>
                </div>

                {openPapers.length === 0 ? (
                  <div className="quant-well rounded-xl px-4 py-4 text-[12px] leading-relaxed text-text-3">
                    点击左侧任意标的行的 <strong className="font-semibold text-bull">+模拟</strong>，即可免真钱自动跟踪盈亏与止盈止损。
                  </div>
                ) : (
                openPapers.map((p) => {
                  const hasBounds =
                    p.stop_loss != null && p.take_profit != null && p.take_profit !== p.stop_loss;
                  const minBound = hasBounds ? Math.min(p.stop_loss!, p.take_profit!) : p.entry_price * 0.96;
                  const maxBound = hasBounds ? Math.max(p.stop_loss!, p.take_profit!) : p.entry_price * 1.08;
                  const span = Math.max(1e-9, maxBound - minBound);
                  const currPrice =
                    Number.isFinite(p.current_price) && p.current_price > 0
                      ? p.current_price
                      : p.entry_price * (1 + (p.side === "short" ? -1 : 1) * (p.pnl_pct / 100));
                  const entryPos = Math.min(94, Math.max(6, ((p.entry_price - minBound) / span) * 100));
                  const currPos = Math.min(96, Math.max(4, ((currPrice - minBound) / span) * 100));
                  const confirming = confirmCloseId === p.id;

                  return (
                    <div
                      key={p.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => onInspectSymbol(p.symbol)}
                      onKeyDown={(e) => {
                        if (e.target !== e.currentTarget) return;
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onInspectSymbol(p.symbol);
                        }
                      }}
                      className="quant-well group cursor-pointer rounded-xl p-3.5 font-sans text-[12px] transition hover:bg-surface-hover"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex flex-wrap items-center gap-1.5 font-semibold text-text">
                          <SymbolIcon symbol={p.symbol} size="sm" />
                          <span className="font-mono text-[13px] font-bold">{p.symbol}</span>
                          <span
                            className={cn(
                              "rounded-md px-1.5 py-0.5 text-[11px] font-semibold",
                              p.side === "short" ? "bg-bear-soft text-bear" : "bg-bull-soft text-bull"
                            )}
                          >
                            {p.side === "short" ? "做空" : "做多"}
                          </span>
                          <span className="rounded-md bg-card px-1.5 py-0.5 text-[11px] font-medium text-text-3">
                            {SOURCE_TYPE_CN[p.source_type] ?? p.source_type}
                            {p.opened_at ? ` · ${formatHoldAge(p.opened_at)}` : ""}
                          </span>
                          <CandlestickChart className="size-3.5 text-accent-text opacity-0 transition group-hover:opacity-100" />
                        </span>
                        <span className={cn("tnum font-mono text-[13px] font-bold", p.pnl_pct >= 0 ? "text-bull" : "text-bear")}>
                          {p.pnl_pct >= 0 ? "+" : ""}
                          {p.pnl_pct.toFixed(2)}%
                        </span>
                      </div>

                      <div className="mt-2.5 space-y-1">
                        <div className="relative h-2 w-full rounded-full bg-card ring-1 ring-border">
                          <span
                            className="absolute inset-y-0 rounded-full opacity-35"
                            style={{
                              left: `${Math.min(entryPos, currPos)}%`,
                              width: `${Math.max(2, Math.abs(currPos - entryPos))}%`,
                              background: p.pnl_pct >= 0 ? "var(--bull)" : "var(--bear)",
                            }}
                          />
                          <span
                            className="absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-border bg-text-2"
                            style={{ left: `${entryPos}%` }}
                            title={`入场价 ${p.entry_price}`}
                          />
                          <span
                            className={cn(
                              "absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-card",
                              p.pnl_pct >= 0 ? "bg-bull" : "bg-bear"
                            )}
                            style={{ left: `${currPos}%` }}
                            title={`当前价 ${currPrice.toFixed(4)}`}
                          />
                        </div>
                        <div className="tnum flex items-center justify-between text-[11px] text-text-3">
                          <span>止损 <span className="font-mono">{fmtPrice(p.stop_loss, p.symbol)}</span></span>
                          <span>入场 <span className="font-mono text-text-2">{fmtPrice(p.entry_price, p.symbol)}</span></span>
                          <span>止盈 <span className="font-mono">{fmtPrice(p.take_profit, p.symbol)}</span></span>
                        </div>
                      </div>

                      <div
                        className="mt-2.5 flex items-center justify-between gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            const idea = `把 ${p.symbol} 的${p.side === "short" ? "做空" : "做多"}模拟单（入场 ${fmtPrice(
                              p.entry_price,
                              p.symbol
                            )}${p.stop_loss ? `、止损 ${fmtPrice(p.stop_loss, p.symbol)}` : ""}${
                              p.take_profit ? `、止盈 ${fmtPrice(p.take_profit, p.symbol)}` : ""
                            }）固化成可回测的自动化量化策略`;
                            onJumpFactory(`ai=1&idea=${encodeURIComponent(idea)}`);
                          }}
                          className="inline-flex items-center gap-1 font-sans text-[11px] font-semibold text-accent-text hover:underline"
                        >
                          <Sparkles className="size-3" /> 固化成策略
                        </button>

                        <div className="flex items-center gap-1.5">
                          {confirming ? (
                            <>
                              <VoltButton size="sm" variant="ghost" onClick={() => setConfirmCloseId(null)}>
                                取消
                              </VoltButton>
                              <VoltButton
                                size="sm"
                                variant="danger"
                                disabled={closePaperPending}
                                onClick={() => {
                                  onClosePaper(p.signal_id, p.symbol);
                                  setConfirmCloseId(null);
                                }}
                              >
                                确认市价平仓
                              </VoltButton>
                            </>
                          ) : (
                            <VoltButton size="sm" variant="secondary" onClick={() => setConfirmCloseId(p.id)}>
                              市价平仓结算
                            </VoltButton>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Actionable Signals Queue */}
            <div className="space-y-2 border-t border-border pt-3.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-text">
                  系统待审机会信号 ({actionableSignals.length})
                </span>
                <Link to="/research?tab=signals" className="font-mono text-[11px] text-accent-text hover:underline">
                  信号中心 →
                </Link>
              </div>

              {actionableSignals.length === 0 ? (
                <div className="quant-well rounded-xl px-4 py-4 text-[12px] leading-relaxed text-text-3">
                  暂无待审信号。开启 24/7 自动巡检或在 AI 投研室发布研报后会自动推送。
                </div>
              ) : (
                actionableSignals.map((sig) => {
                  const confPct = Math.min(
                    100,
                    Math.max(0, Math.round(sig.confidence <= 1 ? sig.confidence * 100 : sig.confidence))
                  );
                  const risk = riskBadgeCn(sig.risk_level);
                  const srcName = SOURCE_TYPE_CN[sig.source_type] ?? sig.source_type;
                  const age = formatHoldAge(sig.created_at);

                  return (
                    <div
                      key={sig.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => onInspectSymbol(sig.symbol)}
                      onKeyDown={(e) => {
                        if (e.target !== e.currentTarget) return;
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onInspectSymbol(sig.symbol);
                        }
                      }}
                      className="quant-well cursor-pointer space-y-2.5 rounded-xl p-3.5 font-sans transition hover:bg-surface-hover"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                        <span className="inline-flex shrink-0 items-center gap-1.5 font-bold text-text">
                          <SymbolIcon symbol={sig.symbol} size="sm" />
                          <span className="font-mono text-[13px]">{sig.symbol}</span>
                          <span
                            className={cn(
                              "shrink-0 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-semibold",
                              sig.direction === "short" ? "bg-bear-soft text-bear" : "bg-bull-soft text-bull"
                            )}
                          >
                            {sig.direction === "short" ? "看空" : "看多"}
                          </span>
                        </span>
                        <div className="flex shrink-0 items-center gap-1">
                          <span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold", risk.cls)}>
                            {risk.label}
                          </span>
                          <span className="whitespace-nowrap rounded-full border border-border bg-card px-2 py-0.5 text-[11px] text-accent-text">
                            {srcName}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] text-text-3">
                          <span>
                            {srcName}触发{age ? ` · ${age}前` : ""}
                            {sig.score != null ? ` · 信号分 ${Math.round(sig.score)}` : ""}
                          </span>
                          <span className="tnum font-mono font-semibold text-text-2">置信度 {confPct}%</span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                          <div
                            className={cn(
                              "h-full rounded-full transition-all duration-300",
                              confPct >= 75 ? "bg-bull" : confPct >= 55 ? "bg-accent" : "bg-warn"
                            )}
                            style={{ width: `${Math.max(8, confPct)}%` }}
                          />
                        </div>
                      </div>

                      <div className="flex gap-1.5 pt-0.5" onClick={(e) => e.stopPropagation()}>
                        <VoltButton
                          size="sm"
                          variant="secondary"
                          disabled={quickPaperPending}
                          onClick={() => onQuickPaper(sig.id, sig.status)}
                          className="border-accent/35 text-accent-text hover:border-accent/60 hover:bg-accent-soft"
                        >
                          <Play className="size-3" /> 开启模拟跟踪
                        </VoltButton>
                        <VoltButton
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            onJumpFactory(
                              `ai=1&idea=${encodeURIComponent(
                                `围绕 ${sig.symbol} ${sig.direction === "short" ? "做空" : "做多"} 机会生成带止盈止损的量化策略`
                              )}`
                            )
                          }
                        >
                          去写策略
                        </VoltButton>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {tab === "hotspots" && (
          <div className="space-y-2.5">
            {hotspots.length === 0 ? (
              <div className="quant-well flex flex-col items-center gap-2 rounded-xl px-4 py-10 text-center text-[12px] text-text-3">
                <Flame className="size-5 text-accent-text" />
                <span>暂无实时突发快讯或 X 舆情</span>
                <Link
                  to="/settings?tab=connections&group=feed"
                  className="text-[12px] font-medium text-accent-text hover:underline"
                >
                  去连接快讯 / X 社交源 →
                </Link>
              </div>
            ) : (
              hotspots.slice(0, 16).map((h) => {
                const tk = h.tickers?.[0];
                const resolvedSym = tk ? normalizeTicker(tk) : "";
                const sentTone =
                  h.sentiment_score >= 0.15
                    ? "text-bull bg-bull-soft"
                    : h.sentiment_score <= -0.15
                    ? "text-bear bg-bear-soft"
                    : "text-text-2 bg-surface";

                return (
                  <div
                    key={h.id}
                    className="quant-well space-y-2 rounded-xl p-3.5 transition hover:bg-surface-hover"
                  >
                    <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                      <span className="rounded bg-card px-1.5 py-0.5 font-semibold text-accent-text">
                        {formatHotspotSourceCn(h.source)}
                      </span>
                      <div className="flex items-center gap-2">
                        <InlineMeterBar
                          pct={h.heat_score}
                          tone={h.heat_score >= 70 ? "warn" : "accent"}
                          width={36}
                        />
                        <span className={cn("rounded-full px-2 py-0.5 font-semibold", sentTone)}>
                          热度 {h.heat_score.toFixed(0)} · {sentimentCn(h.sentiment_label)}
                        </span>
                      </div>
                    </div>
                    {h.url ? (
                      <a
                        href={h.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="line-clamp-2 block text-[12.5px] leading-snug text-text transition hover:text-accent-text hover:underline"
                      >
                        {h.title}
                      </a>
                    ) : (
                      <p className="line-clamp-2 text-[12.5px] leading-snug text-text">{h.title}</p>
                    )}
                    {tk && (
                      <div className="flex items-center justify-between pt-0.5 font-mono text-[11px]">
                        <button
                          type="button"
                          onClick={() => onInspectSymbol(resolvedSym)}
                          className="font-semibold text-accent-text hover:underline"
                        >
                          {resolvedSym} 看 K 线结构
                        </button>
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => onJumpFactory(`keyword=${encodeURIComponent(tk)}`)}
                            className="text-text-2 hover:text-accent-text"
                          >
                            写策略
                          </button>
                          <button
                            type="button"
                            onClick={() => onJumpAI(resolvedSym)}
                            className="inline-flex items-center gap-0.5 text-text-2 hover:text-accent-text"
                          >
                            <Sparkles className="size-3" /> AI 研判
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
        </div>
      </div>
    </aside>
  );
}
