import { useMemo } from "react";
import { CheckCircle2, FlaskConical, GitBranch, Layers, ShieldCheck } from "lucide-react";
import { formatStatusCn } from "@/lib/format";
import {
  useApproveUpgradeRequest,
  useBacktestShadowStrategy,
  useRequestShadowUpgrade,
  useShadowStrategies,
  useUpgradeRequests,
  useValidateShadowStrategy,
} from "@/lib/hooks";
import { useToast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/shell/EmptyState";
import { SymbolIcon } from "@/components/shell/SymbolIcon";
import { VoltButton } from "@/components/shell/VoltButton";
import WarmTooltip from "@/components/WarmTooltip";

interface EquityPt {
  date: string;
  value: number;
}

interface DrawdownEpisode {
  peakDate: string;
  troughDate: string;
  recoveryDate: string | null;
  depthPct: number;
  durationDays: number;
}

function computeTopDrawdowns(curve: EquityPt[], limit = 5): DrawdownEpisode[] {
  if (curve.length < 3) return [];
  const episodes: DrawdownEpisode[] = [];
  let peakVal = curve[0].value;
  let peakIdx = 0;
  let troughVal = curve[0].value;
  let troughIdx = 0;
  let inDd = false;

  for (let i = 1; i < curve.length; i++) {
    const v = curve[i].value;
    if (v >= peakVal) {
      if (inDd && troughVal < peakVal) {
        const depthPct = ((troughVal - peakVal) / Math.max(peakVal, 1e-9)) * 100;
        const d0 = Date.parse(curve[peakIdx].date);
        const d1 = Date.parse(curve[i].date);
        const days = !Number.isNaN(d0) && !Number.isNaN(d1) ? Math.max(1, Math.round((d1 - d0) / 86_400_000)) : i - peakIdx;
        episodes.push({
          peakDate: curve[peakIdx].date.slice(0, 10),
          troughDate: curve[troughIdx].date.slice(0, 10),
          recoveryDate: curve[i].date.slice(0, 10),
          depthPct,
          durationDays: days,
        });
      }
      peakVal = v;
      peakIdx = i;
      troughVal = v;
      troughIdx = i;
      inDd = false;
    } else {
      inDd = true;
      if (v < troughVal) {
        troughVal = v;
        troughIdx = i;
      }
    }
  }
  if (inDd && troughVal < peakVal) {
    const depthPct = ((troughVal - peakVal) / Math.max(peakVal, 1e-9)) * 100;
    const d0 = Date.parse(curve[peakIdx].date);
    const d1 = Date.parse(curve[curve.length - 1].date);
    const days = !Number.isNaN(d0) && !Number.isNaN(d1) ? Math.max(1, Math.round((d1 - d0) / 86_400_000)) : curve.length - 1 - peakIdx;
    episodes.push({
      peakDate: curve[peakIdx].date.slice(0, 10),
      troughDate: curve[troughIdx].date.slice(0, 10),
      recoveryDate: null,
      depthPct,
      durationDays: days,
    });
  }
  return episodes.sort((a, b) => a.depthPct - b.depthPct).slice(0, limit);
}

/**
 * 深度诊断报告（收编原 BacktestSimulationPage 独有的 5 项机构级 Tearsheet 分析）：
 * 板块贡献、个股盈亏榜、MFE/MAE 与信号漏斗、Top-5 回撤恢复期、Walk-Forward 换仓窗口。
 */
export function DeepTearsheetPanel({
  resultObj,
  curve,
  selectedRunId,
}: {
  resultObj: Record<string, unknown>;
  curve: EquityPt[];
  selectedRunId: number | null;
}) {
  const sectorBreakdown = (Array.isArray(resultObj.sector_breakdown) ? resultObj.sector_breakdown : []) as Array<{
    sector_id: string;
    sector_name: string;
    trades: number;
    wins: number;
    win_rate: number;
    total_profit: number;
    contribution_pct: number;
  }>;
  const symbolBreakdown = (Array.isArray(resultObj.symbol_breakdown) ? resultObj.symbol_breakdown : []) as Array<{
    symbol: string;
    trades: number;
    wins: number;
    win_rate: number;
    total_profit: number;
    avg_return_pct: number;
    contribution_pct: number;
  }>;
  const universeWindows = (Array.isArray(resultObj.universe_windows) ? resultObj.universe_windows : []) as Array<{
    timestamp: string;
    selected_symbols: string[];
    eligible_count: number;
  }>;
  const eventsSummary = (resultObj.scanner_events_summary ?? null) as {
    signals_triggered?: number;
    executed_trades?: number;
    skipped_slot_cap?: number;
    avg_mfe_pct?: number;
    avg_mae_pct?: number;
    rebalance_windows?: number;
  } | null;

  const topDrawdowns = useMemo(() => computeTopDrawdowns(curve, 5), [curve]);

  if (selectedRunId == null && curve.length < 2) {
    return (
      <EmptyState
        compact
        icon={<Layers />}
        title="暂无深度诊断数据"
        description="运行一次单策略或全市场组合回测后，板块贡献、个股归因、MFE/MAE 与回撤恢复期将自动呈现于此。"
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* Scanner Funnel & MFE/MAE */}
      {eventsSummary && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          {[
            { k: "触发信号", v: String(eventsSummary.signals_triggered ?? "—") },
            { k: "实际成交", v: String(eventsSummary.executed_trades ?? "—") },
            { k: "槽位满跳过", v: String(eventsSummary.skipped_slot_cap ?? "—") },
            {
              k: "平均最大浮盈 MFE",
              v: eventsSummary.avg_mfe_pct != null ? `+${eventsSummary.avg_mfe_pct.toFixed(2)}%` : "—",
              tone: "text-bull",
              tip: "MFE（最大有利偏移）：每笔交易持仓期间曾达到过的平均最高浮盈，用来评估止盈是否过早或有更大盈利空间。",
            },
            {
              k: "平均最大浮亏 MAE",
              v: eventsSummary.avg_mae_pct != null ? `${eventsSummary.avg_mae_pct.toFixed(2)}%` : "—",
              tone: "text-bear",
              tip: "MAE（最大不利偏移）：每笔交易持仓期间承受过的平均最深浮亏，用来评估硬止损是否设得过宽或过紧。",
            },
            { k: "换仓窗口数", v: String(eventsSummary.rebalance_windows ?? "—") },
          ].map((item) => (
            <div key={item.k} className="rounded-xl border border-border bg-surface/65 px-3.5 py-2.5">
              {item.tip ? (
                <WarmTooltip content={item.tip}>
                  <span tabIndex={0} className="inline-block cursor-help text-[11.5px] text-text-3 underline decoration-dotted underline-offset-4">
                    {item.k}
                  </span>
                </WarmTooltip>
              ) : (
                <div className="text-[11.5px] text-text-3">{item.k}</div>
              )}
              <div className={cn("tnum mt-1 font-display text-[16px] font-bold text-text", item.tone)}>{item.v}</div>
            </div>
          ))}
        </div>
      )}

      {/* Wide 2-Column Grid: Sector & Symbol Attribution + Top-5 Drawdown Periods */}
      <div className="grid grid-cols-1 gap-5 2xl:grid-cols-2">
        {/* Top-5 Drawdown Episodes */}
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="flex items-center justify-between border-b border-border bg-surface/55 px-4 py-2.5">
            <span className="text-[12.5px] font-semibold text-text">历史前 5 大回撤与修复周期</span>
            <span className="text-[11.5px] text-text-3">按峰值深度排序</span>
          </div>
          {topDrawdowns.length === 0 ? (
            <div className="p-6 text-center text-[12.5px] text-text-3">区间内无显著回撤记录</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[12px]">
                <thead>
                  <tr className="border-b border-border text-[11.5px] text-text-3">
                    <th className="px-4 py-2 font-medium">峰值日</th>
                    <th className="px-2 py-2 font-medium">谷底日</th>
                    <th className="px-2 py-2 font-medium">修复日</th>
                    <th className="px-2 py-2 text-right font-medium">最大回撤</th>
                    <th className="px-4 py-2 text-right font-medium">历时</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border font-mono">
                  {topDrawdowns.map((ep, idx) => (
                    <tr key={idx} className="hover:bg-surface/50">
                      <td className="px-4 py-2.5 text-text-2">{ep.peakDate}</td>
                      <td className="px-2 py-2.5 text-text">{ep.troughDate}</td>
                      <td className="px-2 py-2.5 text-text-2">{ep.recoveryDate ?? "未创新高"}</td>
                      <td className="tnum px-2 py-2.5 text-right font-bold text-bear">{ep.depthPct.toFixed(2)}%</td>
                      <td className="tnum px-4 py-2.5 text-right text-text-2">{ep.durationDays} 天</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Symbol P&L Leaderboard */}
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="flex items-center justify-between border-b border-border bg-surface/55 px-4 py-2.5">
            <span className="text-[12.5px] font-semibold text-text">个股盈亏贡献榜</span>
            <span className="text-[11.5px] text-text-3">{symbolBreakdown.length} 只标的</span>
          </div>
          {symbolBreakdown.length === 0 ? (
            <div className="p-6 text-center text-[12.5px] text-text-3">
              单标的或未返回个股归因字段，运行全市场组合回测可查看完整贡献拆解
            </div>
          ) : (
            <div className="max-h-[260px] overflow-auto [scroll-padding-top:36px]">
              <table className="w-full text-left text-[12px]">
                <thead className="sticky top-0 bg-surface">
                  <tr className="border-b border-border text-[11.5px] text-text-3">
                    <th className="px-4 py-2 font-medium">标的</th>
                    <th className="px-2 py-2 text-right font-medium">笔数</th>
                    <th className="px-2 py-2 text-right font-medium">胜率</th>
                    <th className="px-2 py-2 text-right font-medium">均笔收益</th>
                    <th className="px-4 py-2 text-right font-medium">收益贡献</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border font-mono">
                  {symbolBreakdown.slice(0, 15).map((sb) => {
                    const pos = sb.total_profit >= 0;
                    return (
                      <tr key={sb.symbol} className="hover:bg-surface/50">
                        <td className="px-4 py-2 font-semibold text-text">
                          <span className="inline-flex items-center gap-2">
                            <SymbolIcon symbol={sb.symbol} size={18} />
                            <span>{sb.symbol}</span>
                          </span>
                        </td>
                        <td className="tnum px-2 py-2 text-right text-text-2">{sb.trades}</td>
                        <td className="tnum px-2 py-2 text-right text-text-2">{(sb.win_rate * 100).toFixed(0)}%</td>
                        <td className={cn("tnum px-2 py-2 text-right font-semibold", sb.avg_return_pct >= 0 ? "text-bull" : "text-bear")}>
                          {sb.avg_return_pct >= 0 ? "+" : ""}{sb.avg_return_pct.toFixed(2)}%
                        </td>
                        <td className={cn("tnum px-4 py-2 text-right font-bold", pos ? "text-bull" : "text-bear")}>
                          {pos ? "+" : ""}{sb.contribution_pct.toFixed(1)}%
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Sector Contribution Pills */}
      {sectorBreakdown.length > 0 && (
        <div className="rounded-xl border border-border bg-surface/55 p-4">
          <div className="mb-2.5 text-[12.5px] font-semibold text-text">板块收益归因</div>
          <div className="flex flex-wrap gap-2">
            {sectorBreakdown.map((sb) => {
              const pos = sb.total_profit >= 0;
              return (
                <div
                  key={sb.sector_id}
                  className="flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-[12px] shadow-card"
                >
                  <span className="font-semibold text-text">{sb.sector_name}</span>
                  <span className="text-text-3">{sb.trades}笔</span>
                  <span className={cn("tnum font-mono font-bold", pos ? "text-bull" : "text-bear")}>
                    {pos ? "+" : ""}{sb.contribution_pct.toFixed(1)}%
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Walk-Forward Rebalance Windows */}
      {universeWindows.length > 0 && (
        <div className="rounded-xl border border-border bg-card">
          <div className="border-b border-border bg-surface/55 px-4 py-2.5 text-[12.5px] font-semibold text-text">
            动态调仓窗口选股快照（最近 {Math.min(8, universeWindows.length)} 期）
          </div>
          <div className="divide-y divide-border">
            {universeWindows.slice(-8).reverse().map((w, i) => (
              <div key={i} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[12px]">
                <span className="font-mono text-text-2">{w.timestamp.slice(0, 10)}</span>
                <div className="flex flex-wrap gap-1.5">
                  {w.selected_symbols.slice(0, 8).map((s) => (
                    <span key={s} className="rounded-md bg-surface px-2 py-0.5 font-mono text-[11px] text-text">
                      {s}
                    </span>
                  ))}
                  {w.selected_symbols.length > 8 && (
                    <span className="text-[11px] text-text-3">+{w.selected_symbols.length - 8}</span>
                  )}
                </div>
                <span className="text-[11.5px] text-text-3">候选 {w.eligible_count} 只</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * 归因与影子进化闭环（直接绑定到当前 strategyId，打通断链！）
 */
export function StrategyEvolutionPanel({
  strategyId,
  strategyName,
}: {
  strategyId: string;
  strategyName?: string;
}) {
  const { notify } = useToast();
  const { data: allShadows = [] } = useShadowStrategies();
  const { data: upgradeReqs = [] } = useUpgradeRequests(strategyId);
  const validateShadow = useValidateShadowStrategy();
  const backtestShadow = useBacktestShadowStrategy();
  const requestUpgrade = useRequestShadowUpgrade();
  const approveUpgrade = useApproveUpgradeRequest();

  const myShadows = useMemo(
    () => allShadows.filter((s) => s.target_strategy_id === strategyId),
    [allShadows, strategyId]
  );

  if (myShadows.length === 0) {
    return (
      <EmptyState
        compact
        icon={<GitBranch />}
        title={`「${strategyName ?? "当前策略"}」暂无待处理影子补丁`}
        description="当策略积累模拟或实盘亏损样本后，可在顶部「归因进化」对失败聚类一键生成补丁草案，并自动出现在此处进行验证与一键升级。"
      />
    );
  }

  return (
    <div className="space-y-3">
      {myShadows.map((s) => {
        const pendingReq = upgradeReqs.find(
          (r) => r.shadow_strategy_draft_id === s.id && r.approval_status === "pending"
        );
        const patchCount = Array.isArray(s.dsl_patch)
          ? s.dsl_patch.length
          : s.dsl_patch && typeof s.dsl_patch === "object"
            ? Object.keys(s.dsl_patch as Record<string, unknown>).length
            : 0;
        return (
          <div key={s.id} className="rounded-xl border border-border bg-surface/55 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <FlaskConical className="size-4 text-accent-text" />
                  <span className="font-display text-[14px] font-bold text-text">{s.title || `影子补丁 #${s.id.slice(0, 6)}`}</span>
                  <span className="rounded-full bg-card px-2.5 py-0.5 text-[11px] font-semibold text-text-2 shadow-card">
                    {formatStatusCn(s.status)}
                  </span>
                </div>
                {s.summary && <p className="mt-1 text-[12.5px] text-text-2">{s.summary}</p>}
                {patchCount > 0 && (
                  <div className="mt-2 font-mono text-[11.5px] text-text-3">
                    包含 {patchCount} 项 DSL 补丁改动
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <VoltButton
                  size="sm"
                  variant="secondary"
                  disabled={validateShadow.isPending}
                  onClick={() =>
                    validateShadow.mutate(s.id, {
                      onSuccess: () => notify("影子补丁校验通过", s.title || s.id, "bull"),
                      onError: (e) => notify("校验失败", e instanceof Error ? e.message : "请检查", "bear"),
                    })
                  }
                >
                  <ShieldCheck className="size-3.5" />
                  校验补丁
                </VoltButton>
                <VoltButton
                  size="sm"
                  variant="secondary"
                  disabled={backtestShadow.isPending}
                  onClick={() =>
                    backtestShadow.mutate(s.id, {
                      onSuccess: () => notify("已提交影子对比回测", s.title || s.id, "bull"),
                      onError: (e) => notify("回测提交失败", e instanceof Error ? e.message : "请检查", "bear"),
                    })
                  }
                >
                  影子回测
                </VoltButton>
                {pendingReq ? (
                  <VoltButton
                    size="sm"
                    variant="primary"
                    disabled={approveUpgrade.isPending}
                    onClick={() =>
                      approveUpgrade.mutate(
                        { strategyId, requestId: pendingReq.id },
                        {
                          onSuccess: (res) => notify("策略已升级", `新版本 v${res.version_no} 已生效`, "bull"),
                          onError: (e) => notify("升级失败", e instanceof Error ? e.message : "请检查", "bear"),
                        }
                      )
                    }
                  >
                    <CheckCircle2 className="size-3.5" />
                    批准升级为新版本
                  </VoltButton>
                ) : (
                  <VoltButton
                    size="sm"
                    variant="accent"
                    disabled={requestUpgrade.isPending}
                    onClick={() =>
                      requestUpgrade.mutate(s.id, {
                        onSuccess: () => notify("已发起版本升级申请", "请点击「批准升级为新版本」确认合入", "bull"),
                        onError: (e) => notify("申请失败", e instanceof Error ? e.message : "请先完成校验与回测", "bear"),
                      })
                    }
                  >
                    发起版本升级
                  </VoltButton>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
