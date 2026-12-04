import { ArrowRight, BarChart3, Clock, Heart, Layers, PlayCircle, Power, ShieldAlert, Timer } from "lucide-react";
import { useNavigate } from "react-router-dom";
import CountUp from "@/components/CountUp";
import HoldButton from "@/components/HoldButton";
import StatusMark from "@/components/StatusMark";
import { EmptyState } from "@/components/shell/EmptyState";
import { PageHeader } from "@/components/shell/PageHeader";
import { Skeleton } from "@/components/shell/Skeleton";
import { VoltButton } from "@/components/shell/VoltButton";
import { VoltCard } from "@/components/shell/VoltCard";
import { MetricTileGrid } from "@/components/shell/MetricTile";
import { FadeIn } from "@/components/effects/FadeIn";
import {
  useDisableAuto,
  useExecutionCenter,
  useOrdersPositions,
  usePaperSignalPositions,
  useRiskOverview,
} from "@/lib/hooks";
import { useMarketScope } from "@/lib/market";
import { useQuantFlow } from "@/lib/quantFlow";
import { useToast } from "@/lib/toast";
import { useZenMode } from "@/lib/zen";
import { cn } from "@/lib/utils";

const REASON_LABELS: Record<string, string> = {
  freqtrade_status_error: "Freqtrade 引擎状态异常,请检查服务运行情况",
  freqtrade_unavailable: "Freqtrade 引擎未连接,请检查服务状态",
  data_source_unavailable: "行情数据源不可用,请检查数据源配置",
  exchange_unreachable: "交易所连接失败,请检查网络与 API 配置",
};
function reasonText(codes: string[]): string {
  return codes.map((c) => REASON_LABELS[c] ?? c).join(";");
}

function heartbeatTone(h: string): { color: string; label: string } {
  const k = h.toLowerCase();
  if (k === "alive" || k === "ok" || k === "healthy") return { color: "var(--bull)", label: "ALIVE" };
  if (k === "unknown" || k === "standby" || k === "offline") return { color: "var(--text-2)", label: "STANDBY" };
  if (k === "stale") return { color: "var(--warn)", label: "STALE" };
  return { color: "var(--bear)", label: h.toUpperCase() };
}

export default function ExecutionCenterPage() {
  const navigate = useNavigate();
  const { notify } = useToast();
  const { zenMode } = useZenMode();
  const { meta, sectors, sector } = useMarketScope();
  const { flow, cleanBasket } = useQuantFlow();
  const { data, isLoading } = useExecutionCenter();
  const { data: ordersData } = useOrdersPositions();
  const { data: paperData } = usePaperSignalPositions();
  const { data: riskOverview } = useRiskOverview();
  const disableAuto = useDisableAuto();
  const healthy = data?.state === "running" || data?.state === "healthy";
  const hb = heartbeatTone(data?.freqtrade_heartbeat ?? "unknown");

  const activeSectorLabel = sectors.find((s) => s.id === (flow.sector || sector))?.name ?? meta.label;
  const openPaperPositions = (paperData?.positions ?? []).filter((p) => p.status === "open");
  const livePositionSymbols = new Set([
    ...(ordersData?.positions ?? []).map((p) => p.symbol.toUpperCase()),
    ...openPaperPositions.map((p) => p.symbol.toUpperCase()),
    ...(data?.sessions ?? []).filter((s) => s.status === "running").map((s) => s.symbol.toUpperCase()),
  ]);
  const openNotional = (ordersData?.positions ?? []).reduce(
    (sum, p) => sum + Math.abs((p.quantity ?? 0) * (p.current_price ?? p.avg_entry_price ?? 0)),
    0,
  ) + openPaperPositions.reduce((sum, p) => sum + (p.size_usdt ?? 0), 0);

  return (
    <div className="w-full space-y-3.5 px-5 py-3.5 xl:px-7 2xl:px-8">
      <FadeIn index={0}>
        <PageHeader
          eyebrow="EXECUTION & PORTFOLIO DESK"
          title="执行中心 · 组合敞口"
          subtitle={`${data?.total_running ?? 0} 运行 · ${data?.total_open_positions ?? 0} 持仓 · ${data?.total_pending_orders ?? 0} 挂单`}
          trailing={
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex items-center gap-2 rounded-lg border border-border bg-surface px-2.5 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-text-2">
                <StatusMark status={healthy ? "done" : "running"} size={14} color={healthy ? "#14c878" : "#e5a93c"} />
                {data?.state?.toUpperCase() ?? "—"}
              </span>
              <VoltButton
                size="sm"
                variant="secondary"
                icon={<ArrowRight />}
                onClick={() => navigate("/factory?tab=evolve")}
              >
                送入 Step 4 归因进化
              </VoltButton>
              <HoldButton
                size="sm"
                holdTime={750}
                backgroundColor="#241318"
                fillColor="#ef455a"
                textColor="#fda4af"
                fillTextColor="#ffffff"
                doneLabel="已停止自动交易"
                icon={<Power className="size-3.5" />}
                disabled={disableAuto.isPending}
                onHold={() =>
                  disableAuto.mutate(
                    { reason: "manual_execution_center_stop" },
                    {
                      onSuccess: () => notify("自动交易已停用", "全部 Dry-run 已中止，开仓防火墙已激活", "amber"),
                      onError: (e) => notify("操作失败", e instanceof Error ? e.message : "请重试", "bear"),
                    }
                  )
                }
              >
                长按停用自动交易
              </HoldButton>
            </div>
          }
        />
      </FadeIn>

      {/* Step 5 组合与行业敞口 + QuantFlow 闭环状态带 */}
      {!zenMode && (
        <FadeIn index={0}>
          <div className="rounded-xl border border-border bg-card px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5 text-[12px]">
                <span className="inline-flex items-center gap-1.5 rounded bg-accent-soft px-2 py-0.5 font-mono text-[10.5px] font-bold uppercase tracking-wider text-accent-text">
                  <Layers className="size-3" />
                  STEP 5 组合敞口
                </span>
                <span className="font-semibold text-text">
                  {meta.label} · {activeSectorLabel}
                </span>
                {flow.strategyName && (
                  <span className="rounded border border-border bg-surface px-2 py-0.5 font-mono text-[11px] text-text-2">
                    策略: {flow.strategyName}
                  </span>
                )}
                {flow.backtestSummary && (
                  <button
                    type="button"
                    onClick={() => navigate(`/factory?tab=backtest&runId=${flow.backtestSummary?.id ?? ""}`)}
                    className="rounded border border-accent/25 bg-accent-soft/60 px-2 py-0.5 font-mono text-[11px] text-accent-text transition hover:bg-accent-soft"
                  >
                    回测 #{flow.backtestSummary.id} ·{" "}
                    {flow.backtestSummary.totalReturn >= 0 ? "+" : ""}
                    {flow.backtestSummary.totalReturn.toFixed(2)}% · Sharpe {flow.backtestSummary.sharpe.toFixed(2)}
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
                <span className="text-text-2">
                  活跃敞口 (实盘 {ordersData?.positions.length ?? 0} · Paper {openPaperPositions.length}):{" "}
                  <strong className="tnum text-text">
                    ${openNotional.toLocaleString("zh-CN", { maximumFractionDigits: 0 })}
                  </strong>
                </span>
                <span className={cn(
                  "inline-flex items-center gap-1 rounded px-2 py-0.5 font-semibold",
                  riskOverview?.emergency_locked
                    ? "bg-bear/15 text-bear"
                    : riskOverview?.state === "restricted" || riskOverview?.state === "halted"
                    ? "bg-warn/15 text-warn"
                    : "bg-bull/12 text-bull"
                )}>
                  <ShieldAlert className="size-3" />
                  风控闸门: {riskOverview?.emergency_locked ? "LOCKED" : (riskOverview?.state ?? "normal").toUpperCase()}
                </span>
              </div>
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-2.5">
              <span className="mr-1 font-mono text-[10px] uppercase tracking-[0.08em] text-text-3">
                目标组合篮子 ({cleanBasket.length}):
              </span>
              {cleanBasket.map((sym) => {
                const deployed = livePositionSymbols.has(sym.toUpperCase());
                return (
                  <span
                    key={sym}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-[11px]",
                      deployed
                        ? "border-bull/35 bg-bull/10 font-semibold text-bull"
                        : "border-border bg-surface text-text-2"
                    )}
                  >
                    <span className={cn("size-1.5 rounded-full", deployed ? "bg-bull" : "bg-text-3/60")} />
                    {sym}
                    <span className="text-[9.5px] opacity-75">{deployed ? "持仓中" : "待触发"}</span>
                  </span>
                );
              })}
              {flow.excludedSymbols.length > 0 && (
                <span className="ml-auto font-mono text-[10.5px] text-warn">
                  已由 Step 2 雷达隔离: {flow.excludedSymbols.join(", ")}
                </span>
              )}
            </div>
          </div>
        </FadeIn>
      )}

      {!healthy && data && !zenMode && (
        <FadeIn index={1}>
          <div className="flex items-center gap-3 rounded-lg border border-warn/20 bg-warn/10 p-3">
            <span className="text-warn">⚠</span>
            <div>
              <div className="text-[12.5px] font-semibold text-text">执行引擎异常</div>
              {data.reason_codes.length > 0 && (
                <div className="text-[11.5px] text-text-2">{reasonText(data.reason_codes)}</div>
              )}
            </div>
          </div>
        </FadeIn>
      )}

      {!zenMode && (
      <FadeIn index={2}>
        {isLoading ? (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="space-y-2 rounded-lg border border-border bg-surface p-4">
                <Skeleton className="h-2.5 w-14" />
                <Skeleton className="h-6 w-10" />
              </div>
            ))}
          </div>
        ) : (
          <MetricTileGrid
            columns={5}
            tiles={[
              { label: "运行会话", value: <CountUp to={data?.total_running ?? 0} from={0} />, color: "var(--bull)", icon: <PlayCircle /> },
              { label: "持仓", value: <CountUp to={data?.total_open_positions ?? 0} from={0} />, color: "var(--warn)", icon: <BarChart3 /> },
              { label: "挂单", value: <CountUp to={data?.total_pending_orders ?? 0} from={0} />, color: "var(--warn)", icon: <Clock /> },
              { label: "Freqtrade", value: hb.label, color: hb.color, icon: <Heart /> },
              {
                label: "延迟",
                value: data?.execution_latency_ms != null && healthy
                  ? <><CountUp to={data.execution_latency_ms} from={0} />ms</>
                  : "—",
                color: "var(--accent-text)",
                icon: <Timer />,
              },
            ]}
          />
        )}
      </FadeIn>
      )}

      <FadeIn index={3}>
        <VoltCard spotlight className="overflow-hidden">
          <div className="border-b border-border px-5 py-3.5 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
            运行会话
          </div>
          {(data?.sessions ?? []).length === 0 ? (
            <EmptyState compact icon={<PlayCircle />} title="暂无运行会话" description="启动一次回测、模拟或实盘后会出现在这里。" />
          ) : (
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b border-border text-left font-mono text-[10px] uppercase tracking-[0.08em] text-text-3">
                  <th className="px-5 py-3 font-medium">策略</th>
                  <th className="px-3 py-3 font-medium">模式</th>
                  <th className="px-3 py-3 font-medium">标的</th>
                  <th className="px-3 py-3 font-medium">状态</th>
                  <th className="px-3 py-3 font-medium">持仓</th>
                  <th className="px-3 py-3 font-medium">挂单</th>
                  <th className="px-5 py-3 font-medium">心跳</th>
                </tr>
              </thead>
              <tbody>
                {data!.sessions.map((s) => (
                  <tr key={s.run_id} className="border-b border-border/50 transition-colors last:border-0 hover:bg-surface-hover">
                    <td className="px-5 py-3 font-semibold text-text">{s.strategy_name || s.run_id.slice(0, 8)}</td>
                    <td className="px-3 py-3">
                      <span className="rounded-md bg-accent-soft px-2 py-0.5 font-mono text-[11px] font-semibold text-accent-text">
                        {s.mode}
                      </span>
                    </td>
                    <td className="px-3 py-3 font-mono text-text-2">{s.symbol}</td>
                    <td className="px-3 py-3">
                      <span
                        className={cn(
                          "rounded-md px-2 py-0.5 text-[11.5px] font-semibold",
                          s.status === "running" ? "bg-bull/12 text-bull" : "bg-surface text-text-3"
                        )}
                      >
                        {s.status}
                      </span>
                    </td>
                    <td className="tnum px-3 py-3 font-mono text-text">{s.open_positions}</td>
                    <td className="tnum px-3 py-3 font-mono text-text">{s.pending_orders}</td>
                    <td className="px-5 py-3 font-mono text-[11px] text-text-3">
                      {s.last_heartbeat ? new Date(s.last_heartbeat).toLocaleTimeString("zh-CN", { hour12: false }) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </VoltCard>
      </FadeIn>
    </div>
  );
}
