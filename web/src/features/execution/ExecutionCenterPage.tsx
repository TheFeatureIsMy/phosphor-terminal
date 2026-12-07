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
  useBrokerOverview,
  useBrokerStatus,
  useCancelBrokerOrder,
  useDisableAuto,
  useExecutionCenter,
  useOrdersPositions,
  usePaperSignalPositions,
  useRiskOverview,
  useSubmitBrokerOrder,
} from "@/lib/hooks";
import { ApiError } from "@/lib/api";
import { useState } from "react";
import { useMarketScope } from "@/lib/market";
import { useToast } from "@/lib/toast";
import { useTheme } from "@/theme/ThemeProvider";
import { useZenMode } from "@/lib/zen";
import { cn } from "@/lib/utils";

const REASON_LABELS: Record<string, string> = {
  freqtrade_status_error: "Freqtrade 执行容器尚未启动（当前本地 Paper 模拟盘与回测功能不受影响）",
  freqtrade_unavailable: "Freqtrade 实盘容器离线待机，如需实盘/Dry-run 托管请在设置或 Docker 中启动",
  data_source_unavailable: "行情数据源待接入或离线基准运行中",
  exchange_unreachable: "交易所连接待响应，请检查网络或 API 密钥",
};
function reasonText(codes: string[]): string {
  return codes.map((c) => REASON_LABELS[c] ?? c).join("；");
}

function heartbeatTone(h: string, standby = false): { color: string; label: string } {
  const k = h.toLowerCase();
  if (k === "alive" || k === "ok" || k === "healthy") return { color: "var(--bull)", label: "ALIVE" };
  if (standby || k === "unknown" || k === "standby" || k === "offline" || k === "unavailable") {
    return { color: "var(--accent-text)", label: "STANDBY" };
  }
  if (k === "stale") return { color: "var(--warn)", label: "STALE" };
  return { color: "var(--bear)", label: h.toUpperCase() };
}

export default function ExecutionCenterPage() {
  const navigate = useNavigate();
  const { notify } = useToast();
  const { zenMode } = useZenMode();
  const { isDark } = useTheme();
  const { meta } = useMarketScope();
  const { data, isLoading, error: execError } = useExecutionCenter();
  const { data: ordersData } = useOrdersPositions();
  const { data: paperData } = usePaperSignalPositions();
  const { data: riskOverview } = useRiskOverview();
  const { data: brokerStatus } = useBrokerStatus();
  const hasConfiguredBroker = (brokerStatus?.brokers ?? []).some((b) => b.configured);
  const { data: brokerOverview } = useBrokerOverview(hasConfiguredBroker);
  const submitBrokerOrder = useSubmitBrokerOrder();
  const cancelBrokerOrder = useCancelBrokerOrder();
  const disableAuto = useDisableAuto();
  const [stkSymbol, setStkSymbol] = useState("NVDA");
  const [stkSide, setStkSide] = useState<"buy" | "sell">("buy");
  const [stkQty, setStkQty] = useState("1");
  const [stkType, setStkType] = useState<"market" | "limit">("market");
  const [stkLimit, setStkLimit] = useState("");
  const executionRestricted = execError instanceof ApiError && execError.status === 403;
  const healthy = data?.state === "running" || data?.state === "healthy";
  const sandboxStandby =
    executionRestricted ||
    (!healthy &&
    (data?.state === "degraded" ||
      data?.state === "unhealthy" ||
      data?.freqtrade_heartbeat === "unavailable" ||
      Boolean(data?.reason_codes?.some((c) => c.includes("freqtrade")))));
  const hb = heartbeatTone(data?.freqtrade_heartbeat ?? "unknown", sandboxStandby);
  const totalSlots = 6;
  const activeSlots = Math.min(totalSlots, (ordersData?.positions.length ?? 0) + (paperData?.positions ?? []).filter((p) => p.status === "open").length);

  const openPaperPositions = (paperData?.positions ?? []).filter((p) => p.status === "open");
  const openNotional = (ordersData?.positions ?? []).reduce(
    (sum, p) => sum + Math.abs((p.quantity ?? 0) * (p.current_price ?? p.avg_entry_price ?? 0)),
    0,
  ) + openPaperPositions.reduce((sum, p) => sum + (p.size_usdt ?? 0), 0);

  return (
    <div className="w-full space-y-3.5 px-5 py-3.5 xl:px-7 2xl:px-8">
      <FadeIn index={0}>
        <PageHeader
          eyebrow="EXECUTION & SLOT SCHEDULER"
          title="执行与并发槽位调度"
          subtitle={`${data?.total_running ?? 0} 运行 · ${data?.total_open_positions ?? 0} 实盘持仓 · ${openPaperPositions.length} Paper 模拟`}
          trailing={
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  "flex items-center gap-2 rounded-lg border px-2.5 py-1.5 font-mono text-[10.5px] font-semibold",
                  healthy
                    ? "border-bull/35 bg-bull-soft text-bull"
                    : sandboxStandby
                    ? "border-accent/35 bg-accent-soft text-accent-text"
                    : "border-bear/35 bg-bear-soft text-bear"
                )}
              >
                <StatusMark
                  status={healthy ? "done" : "running"}
                  size={13}
                  color={healthy ? "var(--bull)" : sandboxStandby ? "var(--accent)" : "var(--bear)"}
                />
                {healthy ? "ENGINE ONLINE" : sandboxStandby ? "PAPER 沙盒就绪 · 引擎待机" : data?.state?.toUpperCase() ?? "—"}
              </span>
              <VoltButton
                size="sm"
                variant="secondary"
                icon={<ArrowRight />}
                onClick={() => navigate("/factory?tab=evolve")}
              >
                失败归因与进化
              </VoltButton>
              <HoldButton
                size="sm"
                holdTime={750}
                backgroundColor={isDark ? "#241318" : "#fff1f2"}
                fillColor="#ef455a"
                textColor={isDark ? "#fda4af" : "#be123c"}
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

      {/* 执行敞口、并发槽位分配条与风控闸门摘要 */}
      {!zenMode && (
        <FadeIn index={0}>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-2.5 text-[12px] shadow-card">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 rounded bg-accent-soft px-2 py-0.5 font-mono text-[10.5px] font-bold text-accent-text">
                <Layers className="size-3" />
                并发槽位 {activeSlots}/{totalSlots}
              </span>
              <div className="flex items-center gap-1" aria-label={`并发槽位占用 ${activeSlots}/${totalSlots}`}>
                {Array.from({ length: totalSlots }, (_, idx) => (
                  <span
                    key={idx}
                    className={cn(
                      "h-2 w-4 rounded-sm transition-colors",
                      idx < activeSlots ? "bg-accent" : "bg-surface-2"
                    )}
                  />
                ))}
              </div>
              <span className="font-medium text-text">{meta.label}</span>
              <span className="tnum rounded border border-border bg-surface px-2 py-0.5 font-mono text-[11px] text-text-2">
                实盘 {ordersData?.positions.length ?? 0} · Paper {openPaperPositions.length}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
              <span className="text-text-2">
                名义敞口{" "}
                <strong className="tnum text-text">
                  ${openNotional.toLocaleString("zh-CN", { maximumFractionDigits: 0 })}
                </strong>
              </span>
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded px-2 py-0.5 font-semibold",
                  riskOverview?.emergency_locked
                    ? "bg-bear/15 text-bear"
                    : riskOverview?.state === "restricted" || riskOverview?.state === "halted"
                    ? "bg-warn/15 text-warn"
                    : "bg-bull/12 text-bull"
                )}
              >
                <ShieldAlert className="size-3" />
                风控闸门: {riskOverview?.emergency_locked ? "LOCKED" : (riskOverview?.state ?? "normal").toUpperCase()}
              </span>
            </div>
          </div>
        </FadeIn>
      )}

      {!healthy && data && !zenMode && !sandboxStandby && (
        <FadeIn index={1}>
          <div className="flex items-center gap-3 rounded-lg border border-warn/25 bg-warn/10 p-3">
            <span className="text-warn">⚠</span>
            <div>
              <div className="text-[12.5px] font-semibold text-text">实盘执行容器状态异常</div>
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

      <FadeIn index={4}>
        <VoltCard spotlight className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-3.5">
            <div>
              <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
                MULTI-MARKET STOCK BROKERS · 美股 Alpaca / 港美股 LongPort / A 股 miniQMT
              </div>
              <div className="mt-0.5 text-[12px] text-text-3">
                按标的后缀自动路由下单（`600519.SH` → miniQMT、`00700.HK` → LongPort、`NVDA` → Alpaca/LongPort），统一受风控防火墙约束。
              </div>
            </div>
            <VoltButton size="sm" variant="secondary" onClick={() => navigate("/settings?tab=connections&group=trade")}>
              配置券商连接
            </VoltButton>
          </div>

          <div className="space-y-4 p-5">
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
              {[
                { key: "us_stock", label: "美股 US Equities" },
                { key: "hk_stock", label: "港股 HK Equities" },
                { key: "a_share", label: "沪深 A 股" },
              ].map((m) => {
                const r = brokerStatus?.market_routes?.[m.key];
                return (
                  <div key={m.key} className="rounded-lg border border-border bg-surface px-3.5 py-2.5">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-text-3">{m.label}</div>
                    <div className="mt-1 flex items-center justify-between font-mono text-[12px]">
                      <span className={r ? "font-semibold text-bull" : "text-text-3"}>
                        {r ? `${r.provider_name} (${r.mode})` : "未绑定主力券商"}
                      </span>
                      {r && <span className="text-[10.5px] text-text-3">P{r.priority}</span>}
                    </div>
                  </div>
                );
              })}
            </div>

            {hasConfiguredBroker ? (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.1fr_1.4fr]">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const qtyNum = Number(stkQty);
                    if (!stkSymbol.trim() || !Number.isFinite(qtyNum) || qtyNum <= 0) return;
                    const limitNum = stkType === "limit" ? Number(stkLimit) : undefined;
                    submitBrokerOrder.mutate(
                      {
                        symbol: stkSymbol.trim().toUpperCase(),
                        side: stkSide,
                        qty: qtyNum,
                        order_type: stkType,
                        limit_price: limitNum && limitNum > 0 ? limitNum : undefined,
                      },
                      {
                        onSuccess: (res) => {
                          const r = res as { provider?: string; order_id?: string; symbol?: string };
                          notify("证券委托已提交", `${r.provider ?? ""} ${r.symbol ?? stkSymbol} #${r.order_id ?? ""}`, "bull");
                        },
                        onError: (err) => notify("证券委托被拒", err instanceof Error ? err.message : "请检查配置或风控锁", "bear"),
                      },
                    );
                  }}
                  className="space-y-2.5 rounded-lg border border-border bg-surface p-3.5"
                >
                  <div className="font-mono text-[11px] font-semibold text-text-2">快捷股票委托单</div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      value={stkSymbol}
                      onChange={(e) => setStkSymbol(e.target.value)}
                      placeholder="NVDA / 00700.HK / 600519.SH"
                      className="rounded border border-border bg-bg px-2.5 py-1.5 font-mono text-[12px] text-text outline-none focus:border-accent"
                    />
                    <select
                      value={stkSide}
                      onChange={(e) => setStkSide(e.target.value as "buy" | "sell")}
                      className="rounded border border-border bg-bg px-2.5 py-1.5 font-mono text-[12px] text-text outline-none"
                    >
                      <option value="buy">BUY 买入</option>
                      <option value="sell">SELL 卖出</option>
                    </select>
                    <input
                      type="number"
                      min="0.01"
                      step="any"
                      value={stkQty}
                      onChange={(e) => setStkQty(e.target.value)}
                      placeholder="数量 (股)"
                      className="rounded border border-border bg-bg px-2.5 py-1.5 font-mono text-[12px] text-text outline-none focus:border-accent"
                    />
                    <select
                      value={stkType}
                      onChange={(e) => setStkType(e.target.value as "market" | "limit")}
                      className="rounded border border-border bg-bg px-2.5 py-1.5 font-mono text-[12px] text-text outline-none"
                    >
                      <option value="market">市价 Market</option>
                      <option value="limit">限价 Limit</option>
                    </select>
                  </div>
                  {stkType === "limit" && (
                    <input
                      type="number"
                      step="any"
                      value={stkLimit}
                      onChange={(e) => setStkLimit(e.target.value)}
                      placeholder="限价价格"
                      className="w-full rounded border border-border bg-bg px-2.5 py-1.5 font-mono text-[12px] text-text outline-none focus:border-accent"
                    />
                  )}
                  <VoltButton
                    type="submit"
                    size="sm"
                    variant="primary"
                    disabled={submitBrokerOrder.isPending}
                  >
                    {submitBrokerOrder.isPending ? "委托发送中…" : "发送证券委托"}
                  </VoltButton>
                </form>

                <div className="space-y-2.5 rounded-lg border border-border bg-surface p-3.5">
                  <div className="font-mono text-[11px] font-semibold text-text-2">
                    证券账户与实时持仓 / 挂单
                  </div>
                  {(brokerOverview?.accounts ?? []).map((acc) => (
                    <div key={`${acc.provider}-${acc.account_id}`} className="flex flex-wrap items-center justify-between gap-2 rounded border border-border bg-card px-3 py-2 font-mono text-[11.5px]">
                      <span className="font-semibold text-text">{acc.provider} ({acc.mode})</span>
                      <span className="text-text-2">净资产 {acc.currency} {acc.equity.toLocaleString()}</span>
                      <span className="text-text-3">购买力 {acc.buying_power.toLocaleString()}</span>
                    </div>
                  ))}
                  {(brokerOverview?.positions ?? []).slice(0, 5).map((pos) => (
                    <div key={`${pos.provider}-${pos.symbol}`} className="flex items-center justify-between rounded border border-border/60 bg-card/70 px-3 py-1.5 font-mono text-[11px]">
                      <span className="font-semibold text-text">{pos.symbol}</span>
                      <span className="text-text-2">{pos.qty} 股 @ {pos.avg_entry_price}</span>
                      <span className={pos.unrealized_pnl >= 0 ? "text-bull" : "text-bear"}>
                        {pos.unrealized_pnl >= 0 ? "+" : ""}{pos.unrealized_pnl.toFixed(2)}
                      </span>
                    </div>
                  ))}
                  {(brokerOverview?.orders ?? []).slice(0, 4).map((ord) => (
                    <div key={`${ord.provider}-${ord.order_id}`} className="flex items-center justify-between gap-2 rounded border border-border/60 bg-card/50 px-3 py-1.5 font-mono text-[11px]">
                      <span className="text-text">{ord.symbol} {ord.side.toUpperCase()} {ord.qty}</span>
                      <span className="text-text-3">{ord.status}</span>
                      {(ord.status === "new" || ord.status === "accepted" || ord.status === "submitted") && (
                        <button
                          type="button"
                          onClick={() => cancelBrokerOrder.mutate({ provider_name: ord.provider, order_id: ord.order_id })}
                          className="text-bear underline"
                        >
                          撤单
                        </button>
                      )}
                    </div>
                  ))}
                  {(brokerOverview?.accounts?.length ?? 0) === 0 && (brokerOverview?.errors?.length ?? 0) === 0 && (
                    <div className="font-mono text-[11px] text-text-3">已配置券商通道，等待拉取账户快照…</div>
                  )}
                  {(brokerOverview?.errors ?? []).map((er) => (
                    <div key={er.provider} className="font-mono text-[11px] text-warn">
                      {er.provider}: {er.error}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-border/70 bg-surface px-4 py-3 font-mono text-[12px] text-text-3">
                尚未配置美股 / 港股 / A 股券商。点击右上角「配置券商连接」填入 Alpaca 免费模拟盘、LongPort 或 miniQMT Bridge 即可在此直接下单并查看持仓。
              </div>
            )}
          </div>
        </VoltCard>
      </FadeIn>
    </div>
  );
}
