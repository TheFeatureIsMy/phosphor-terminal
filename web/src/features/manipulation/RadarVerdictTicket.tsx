import { useState } from "react";
import {
  ArrowRight,
  Ban,
  FileClock,
  FileSearch,
  Send,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
  X,
} from "lucide-react";
import { SpringPillTabs } from "@/components/clarity/MotionPrimitives";
import type {
  ManipulationCaseDetail,
  ManipulationCaseSummary,
  ManipulationScore,
  ScannerHitItem,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import type { RadarViewMode } from "./RadarTopBar";
import {
  formatActionCn,
  formatManipulationTypeCn,
  formatRiskLevelCn,
  formatSizingCn,
  formatStageCn,
  isCaseClosed,
  isPlainAsciiSentence,
  normalizePct,
} from "./radarHelpers";

export interface RadarVerdictTicketProps {
  viewMode: RadarViewMode;
  symbol: string;
  lead?: ManipulationScore;
  leadScorePct: number;
  activeCase?: ManipulationCaseSummary;
  caseDetail?: ManipulationCaseDetail;
  activeHit?: ScannerHitItem;
  isExcluded: boolean;
  excludedSymbols: string[];
  mergedBlacklist: string[];
  conservativeSignal?: NonNullable<ManipulationCaseDetail["trading_signal"]>["conservative"];
  aggressiveSignal?: NonNullable<ManipulationCaseDetail["trading_signal"]>["aggressive"];
  counterActionBusy: boolean;
  onToggleExclude: (sym: string) => void;
  onExportBlacklist: () => void;
  onOpenCaseDetail?: (caseId: string) => void;
  onOpenHistoricalScan: () => void;
  onFilterInFactory: () => void;
  onFollowPaper: () => void;
  onInjectBacktest: () => void;
  onSelectSymbol: (sym: string) => void;
}

export function RadarVerdictTicket({
  viewMode,
  symbol,
  lead,
  leadScorePct,
  activeCase,
  caseDetail,
  activeHit,
  isExcluded,
  excludedSymbols,
  mergedBlacklist,
  conservativeSignal,
  aggressiveSignal,
  counterActionBusy,
  onToggleExclude,
  onExportBlacklist,
  onOpenCaseDetail,
  onOpenHistoricalScan,
  onFilterInFactory,
  onFollowPaper,
  onInjectBacktest,
  onSelectSymbol,
}: RadarVerdictTicketProps) {
  const [ticketTab, setTicketTab] = useState<"verdict" | "blacklist">("verdict");

  const isCaseView = viewMode === "cases";
  const caseClosed = activeCase ? isCaseClosed(caseDetail?.lifecycle_stage ?? activeCase.lifecycle_stage) : false;
  const displayScore =
    isCaseView && activeCase
      ? Math.round(normalizePct(caseDetail?.confidence ?? activeCase.confidence))
      : leadScorePct;
  const isDanger = isCaseView ? Boolean(activeCase && !caseClosed) : leadScorePct >= 65;
  const isWarn = isCaseView ? Boolean(activeCase && caseClosed) : !isDanger && leadScorePct >= 40;
  const stageKey = caseDetail?.lifecycle_stage ?? activeCase?.lifecycle_stage ?? "standby";
  const caseTypeCn = activeCase ? formatManipulationTypeCn(activeCase.manipulation_type) : "";

  const rawCaseRationale =
    caseDetail?.trading_signal?.aggressive?.rationale ??
    caseDetail?.trading_signal?.conservative?.rationale;
  const usableCaseRationale =
    rawCaseRationale && !isPlainAsciiSentence(rawCaseRationale) ? rawCaseRationale : null;

  const intentText = isCaseView
    ? usableCaseRationale ??
      (activeCase
        ? caseClosed
          ? `该笔「${caseTypeCn}」历史操纵周期已完结，已沉淀至案例库供模式相似度比对与策略护盾回测参考。`
          : `案件已确认「${caseTypeCn}」特征，当前处于「${formatStageCn(stageKey)}」阶段。建议严控多头仓位并结合深度卷宗评估策略暴露。`
        : "从左侧选择一笔历史或活跃操纵案例，即可查看对应复盘结论与风控联动建议。")
    : lead?.reasoning && !isPlainAsciiSentence(lead.reasoning)
    ? lead.reasoning
    : activeHit?.tags?.length
    ? `实时扫盘特征：${activeHit.tags.join(" · ")}（24h ${activeHit.change_24h_pct.toFixed(2)}%，量比 ${activeHit.volume_ratio.toFixed(2)}x）。`
    : isDanger
    ? `${symbol} 实时异动分偏高，建议暂缓追高或加入策略工坊防骗炮黑名单。`
    : `${symbol} 当前未检出明显异常控盘或诱多特征，策略可按常规风控放行。`;

  return (
    <aside className="quant-card flex min-h-0 w-full shrink-0 flex-col overflow-hidden rounded-2xl xl:h-full xl:w-[344px] 2xl:w-[368px]">
      <div className="border-b border-border px-4 py-3">
        <SpringPillTabs
          size="sm"
          className="w-full justify-between"
          value={ticketTab}
          onChange={(v) => setTicketTab(v as "verdict" | "blacklist")}
          items={[
            { id: "verdict", label: isCaseView ? "案件裁决与反制" : "实时研判与防护" },
            {
              id: "blacklist",
              label: "防骗炮黑名单",
              badge: mergedBlacklist.length > 0 ? mergedBlacklist.length : undefined,
            },
          ]}
        />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {ticketTab === "verdict" ? (
          <div className="space-y-4">
            {/* Risk / Confidence Summary Banner */}
            <div className="rounded-2xl border border-border bg-surface/65 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-text">
                  {isCaseView ? "案件确认置信度" : "实时安全评级"}
                </span>
                <span
                  className={cn(
                    "tnum rounded-full px-2.5 py-0.5 font-mono text-[11.5px] font-bold",
                    isDanger
                      ? "bg-bear-soft text-bear"
                      : isWarn
                      ? "bg-warn/15 text-warn"
                      : "bg-bull-soft text-bull"
                  )}
                >
                  {isCaseView
                    ? activeCase
                      ? `${displayScore}% · ${formatStageCn(stageKey)}`
                      : "未选定案件"
                    : `${leadScorePct} / 100 · ${formatRiskLevelCn(isDanger ? "high" : isWarn ? "medium" : "normal")}`}
                </span>
              </div>

              <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-card">
                <div
                  className={cn(
                    "h-full rounded-full transition-all duration-500",
                    isDanger ? "bg-bear" : isWarn ? "bg-warn" : "bg-bull"
                  )}
                  style={{ width: `${Math.max(4, displayScore)}%` }}
                />
              </div>

              <div className="mt-2.5 text-[11.5px] text-text-2">
                {isCaseView
                  ? activeCase
                    ? `手法分类：${caseTypeCn}`
                    : "请选择左侧案例或发起历史回溯建案"
                  : isDanger
                  ? "建议限制追高开仓，必要时加入黑名单拦截"
                  : "当前盘面正常，未触发强拦截门槛"}
              </div>
            </div>

            {/* Plain-Chinese Intent Callout */}
            <div className="space-y-1.5">
              <div className="text-[12px] font-semibold text-text">
                {isCaseView ? "案件复盘结论" : "实时盘面解读"}
              </div>
              <p className="rounded-2xl border border-border bg-surface/45 px-3.5 py-3 text-[12.5px] leading-relaxed text-text-2">
                {intentText}
              </p>
            </div>

            {/* Strategy Firewall Guardrails */}
            <div className="space-y-2">
              <div className="text-[12px] font-semibold text-text">策略防火墙联动建议</div>
              <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface/45">
                <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                  <span className="text-[12px] font-medium text-text-2">保守避险组</span>
                  <span
                    className={cn(
                      "text-right font-mono text-[11.5px] font-semibold",
                      isDanger ? "text-bear" : "text-bull"
                    )}
                  >
                    {conservativeSignal?.action
                      ? `${formatActionCn(conservativeSignal.action)}（${formatSizingCn(conservativeSignal.sizing)}）`
                      : isDanger
                      ? "拦截新开多单"
                      : "1.0x 正常放行"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                  <span className="text-[12px] font-medium text-text-2">激进趋势组</span>
                  <span
                    className={cn(
                      "text-right font-mono text-[11.5px] font-semibold",
                      isDanger ? "text-warn" : "text-bull"
                    )}
                  >
                    {aggressiveSignal?.action
                      ? `${formatActionCn(aggressiveSignal.action)}（${formatSizingCn(aggressiveSignal.sizing)}）`
                      : isDanger
                      ? "限仓 0.5x 防反抽"
                      : "允许追踪突破"}
                  </span>
                </div>
              </div>
            </div>

            {/* Action Stack */}
            <div className="space-y-2.5 pt-1">
              {isCaseView ? (
                <>
                  <button
                    type="button"
                    disabled={counterActionBusy || !activeCase}
                    onClick={onFollowPaper}
                    aria-label={`开启 ${symbol} 模拟跟单验证`}
                    className="quant-btn-primary flex h-11 w-full items-center justify-center gap-2 rounded-full text-[13.5px] font-semibold disabled:opacity-45"
                  >
                    <Send className="size-4" />
                    <span>{counterActionBusy ? "提交验证中…" : "按案件信号开启模拟验证"}</span>
                  </button>
                  {activeCase && onOpenCaseDetail && (
                    <button
                      type="button"
                      onClick={() => onOpenCaseDetail(activeCase.id)}
                      className="flex h-10 w-full items-center justify-center gap-2 rounded-full border border-accent/35 bg-accent-soft/50 text-[13px] font-semibold text-accent-text transition hover:bg-accent-soft"
                    >
                      <FileSearch className="size-4" />
                      <span>打开完整深度裁决卷宗</span>
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => onToggleExclude(symbol)}
                    className={cn(
                      "flex h-10 w-full items-center justify-center gap-2 rounded-[10px] text-[13px] font-semibold transition-colors",
                      isExcluded
                        ? "border border-warn/45 bg-warn/12 text-warn hover:bg-warn/18"
                        : isDanger
                        ? "border border-bear/45 bg-bear-soft text-bear hover:bg-bear hover:text-on-bear"
                        : "border border-border bg-surface text-text hover:border-border-hover hover:bg-surface-hover"
                    )}
                  >
                    {isExcluded ? (
                      <>
                        <ShieldCheck className="size-4" />
                        <span>已隔离 {symbol}（点击解除）</span>
                      </>
                    ) : (
                      <>
                        <Ban className="size-4" />
                        <span>隔离 {symbol} 加入防骗炮黑名单</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={onOpenHistoricalScan}
                    className="flex h-10 w-full items-center justify-center gap-2 rounded-[10px] border border-border bg-card text-[13px] font-semibold text-text-2 transition hover:border-border-hover hover:bg-surface hover:text-text"
                  >
                    <FileClock className="size-4 text-accent-text" />
                    <span>回溯 {symbol} 历史操纵案例</span>
                  </button>
                </>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={onFilterInFactory}
                  className="flex h-9 items-center justify-center gap-1.5 rounded-xl border border-border bg-card text-[12px] font-medium text-text-2 transition hover:border-border-hover hover:bg-surface hover:text-text"
                >
                  <ShieldAlert className="size-3.5 text-bear" />
                  <span>工坊避险过滤</span>
                </button>
                <button
                  type="button"
                  onClick={onInjectBacktest}
                  className="flex h-9 items-center justify-center gap-1.5 rounded-xl border border-border bg-card text-[12px] font-medium text-text-2 transition hover:border-border-hover hover:bg-surface hover:text-text"
                >
                  <TrendingUp className="size-3.5 text-accent-text" />
                  <span>注入组合回测</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-2xl border border-border bg-surface/60 p-3.5 text-[12px] leading-relaxed text-text-2">
              被纳入黑名单的高危标的，将在「策略工坊」组合回测与自动选股中自动剔除，防止策略在主力洗盘/派发期接盘。
            </div>

            {mergedBlacklist.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border py-10 text-center text-[12.5px] text-text-3">
                当前暂无高危黑名单标的
              </div>
            ) : (
              <div className="space-y-1.5">
                {mergedBlacklist.map((sym) => {
                  const manual = excludedSymbols.includes(sym);
                  return (
                    <div
                      key={sym}
                      className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface/50 px-3 py-2"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectSymbol(sym);
                          setTicketTab("verdict");
                        }}
                        className="flex min-w-0 items-center gap-2 text-left"
                      >
                        <span className="size-1.5 shrink-0 rounded-full bg-warn" />
                        <span className="truncate font-mono text-[12.5px] font-semibold text-text hover:text-accent-text">
                          {sym}
                        </span>
                        <span className="rounded bg-card px-1.5 py-0.5 text-[11px] text-text-3">
                          {manual ? "手动隔离" : "自动预警"}
                        </span>
                      </button>
                      {manual && (
                        <button
                          type="button"
                          onClick={() => onToggleExclude(sym)}
                          aria-label={`移出黑名单 ${sym}`}
                          className="rounded-md p-1 text-text-3 transition hover:bg-card hover:text-bear"
                        >
                          <X className="size-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              disabled={mergedBlacklist.length === 0}
              onClick={onExportBlacklist}
              className="quant-btn-primary flex h-10 w-full items-center justify-center gap-2 rounded-full text-[13px] font-semibold disabled:opacity-40"
            >
              <Ban className="size-4" />
              <span>携 {mergedBlacklist.length} 只隔离名单前往策略工坊</span>
              <ArrowRight className="size-3.5" />
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
