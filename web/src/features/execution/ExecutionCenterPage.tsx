import { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bell,
  Building2,
  Clock,
  Heart,
  Layers,
  ListOrdered,
  Package,
  PlayCircle,
  Send,
  Shield,
  ShieldCheck,
  Timer,
  XCircle,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { SpringPillTabs } from "@/components/clarity/MotionPrimitives";
import { ChainReplay } from "@/components/trace/ChainReplay";
import { EmptyState } from "@/components/shell/EmptyState";
import { ObsidianDrawer } from "@/components/shell/ObsidianDrawer";
import { ObsidianModal } from "@/components/shell/ObsidianModal";
import { Skeleton } from "@/components/shell/Skeleton";
import { SymbolIcon } from "@/components/shell/SymbolIcon";
import { VoltButton } from "@/components/shell/VoltButton";
import { VoltCard } from "@/components/shell/VoltCard";
import { FadeIn } from "@/components/effects/FadeIn";
import {
  useBrokerOverview,
  useBrokerStatus,
  useCancelAllOrders,
  useCancelBrokerOrder,
  useCancelOrder,
  useClosePosition,
  useExecutionCenter,
  useForceCloseAllPositions,
  useLiveReadiness,
  useOrdersPositions,
  usePaperSignalPositions,
  useRiskOverview,
  useSendSignalDigest,
  useSubmitBrokerOrder,
  useUpdateSignalPushConfig,
} from "@/lib/hooks";
import type { SignalPushConfig } from "@/lib/types";
import { ApiError } from "@/lib/api";
import { formatPrice, formatStatusCn } from "@/lib/format";
import { useMarketScope } from "@/lib/market";
import { countPassedReadinessChecks } from "@/lib/readinessStatus";
import { useToast } from "@/lib/toast";
import { cn } from "@/lib/utils";

const CHANNEL_LABELS: Record<string, string> = {
  wecom: "企业微信",
  dingtalk: "钉钉",
  telegram: "Telegram",
  webhook: "Webhook",
  discord: "Discord",
  wxpusher: "个人微信",
  email: "邮件",
};

const PUSH_MODE_LABELS: Record<string, string> = {
  instant: "每次出信号立即推送",
  daily: "每日定时汇总推送",
  instant_and_daily: "实时 + 每日定时汇总",
  off: "已暂停推送",
};

const REASON_LABELS: Record<string, string> = {
  freqtrade_status_error: "Freqtrade 执行容器尚未启动（当前本地 Paper 模拟盘与回测功能不受影响）",
  freqtrade_unavailable: "Freqtrade 实盘容器离线待机，如需实盘/模拟托管请在设置或 Docker 中启动",
  data_source_unavailable: "行情数据源待接入或离线基准运行中",
  exchange_unreachable: "交易所连接待响应，请检查网络或 API 密钥",
};

function reasonText(codes: string[]): string {
  return codes.map((c) => REASON_LABELS[c] ?? c).join("；");
}

function heartbeatLabel(h: string, standby = false): { color: string; label: string } {
  const k = h.toLowerCase();
  if (k === "alive" || k === "ok" || k === "healthy") return { color: "var(--bull)", label: "在线" };
  if (standby || k === "unknown" || k === "standby" || k === "offline" || k === "unavailable") {
    return { color: "var(--accent-text)", label: "待机" };
  }
  if (k === "stale") return { color: "var(--warn)", label: "延迟" };
  return { color: "var(--bear)", label: "异常" };
}

function formatSideCn(side: string): { label: string; tone: string } {
  const k = side.toLowerCase();
  if (k === "long" || k === "buy") return { label: "做多", tone: "bg-bull-soft text-bull" };
  if (k === "short" || k === "sell") return { label: "做空", tone: "bg-bear-soft text-bear" };
  return { label: side, tone: "bg-surface text-text-2" };
}

function formatOrderTypeCn(t: string): string {
  const k = t.toLowerCase();
  if (k === "market") return "市价";
  if (k === "limit") return "限价";
  if (k === "stop" || k === "stop_loss") return "止损";
  if (k === "take_profit") return "止盈";
  return t;
}

function formatModeCn(mode: string): string {
  const k = mode.toLowerCase();
  if (k === "paper" || k === "dry_run" || k === "dry-run") return "模拟运行";
  if (k === "live_small") return "小仓实盘";
  if (k === "live" || k === "live_full") return "实盘";
  if (k === "backtest") return "回测";
  return mode;
}

const fmt2 = (v: number) =>
  v.toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function ExecutionCenterPage({
  onJumpTab,
}: {
  onJumpTab?: (target: "execution" | "risk" | "readiness" | "reconcile") => void;
}) {
  const navigate = useNavigate();
  const { notify } = useToast();
  const { market, meta } = useMarketScope();

  const { data, isLoading, error: execError } = useExecutionCenter();
  const { data: ordersData } = useOrdersPositions();
  const { data: paperData } = usePaperSignalPositions();
  const { data: riskOverview } = useRiskOverview();
  const { data: readinessData } = useLiveReadiness({});
  const { data: brokerStatus } = useBrokerStatus();
  const hasConfiguredBroker = (brokerStatus?.brokers ?? []).some((b) => b.configured);
  const { data: brokerOverview } = useBrokerOverview(hasConfiguredBroker);

  const submitBrokerOrder = useSubmitBrokerOrder();
  const cancelBrokerOrder = useCancelBrokerOrder();
  const cancelOrder = useCancelOrder();
  const closePos = useClosePosition();
  const cancelAll = useCancelAllOrders();
  const forceCloseAll = useForceCloseAllPositions();

  const [deskTab, setDeskTab] = useState<"positions" | "orders" | "sessions">("positions");
  const [traceOpen, setTraceOpen] = useState(false);
  const [confirmBulk, setConfirmBulk] = useState<"cancel_all" | "force_close_all" | null>(null);
  const [armedPosId, setArmedPosId] = useState<string | null>(null);
  const [armedOrderId, setArmedOrderId] = useState<string | null>(null);

  const defaultBrokerSymbol = meta.defaultSymbol.includes("/") ? "NVDA" : meta.defaultSymbol;
  const [stkSymbol, setStkSymbol] = useState(defaultBrokerSymbol);
  const [stkSide, setStkSide] = useState<"buy" | "sell">("buy");
  const [stkQty, setStkQty] = useState("1");
  const [stkType, setStkType] = useState<"market" | "limit">("market");
  const [stkLimit, setStkLimit] = useState("");
  const [confirmBrokerOrder, setConfirmBrokerOrder] = useState(false);
  const [showManualBrokerTicket, setShowManualBrokerTicket] = useState(false);
  const [showPushModal, setShowPushModal] = useState(false);
  const [pushDraft, setPushDraft] = useState<SignalPushConfig | null>(null);
  const updateSignalPush = useUpdateSignalPushConfig();
  const sendDigest = useSendSignalDigest();

  useEffect(() => {
    setStkSymbol(meta.defaultSymbol.includes("/") ? "NVDA" : meta.defaultSymbol);
  }, [market, meta.defaultSymbol]);

  const currSym = meta.settlement === "CNY" ? "¥" : meta.settlement === "HKD" ? "HK$" : "$";
  const executionRestricted = execError instanceof ApiError && execError.status === 403;
  const healthy = data?.state === "running" || data?.state === "healthy";
  const sandboxStandby =
    executionRestricted ||
    (!healthy &&
      (data?.state === "degraded" ||
        data?.state === "unhealthy" ||
        data?.freqtrade_heartbeat === "unavailable" ||
        Boolean(data?.reason_codes?.some((c) => c.includes("freqtrade")))));
  const hb = heartbeatLabel(data?.freqtrade_heartbeat ?? "unknown", sandboxStandby);

  const positions = ordersData?.positions ?? [];
  const orders = ordersData?.orders ?? [];
  const sessions = data?.sessions ?? [];
  const openPaperPositions = (paperData?.positions ?? []).filter((p) => p.status === "open");

  const totalSlots = 6;
  const activeSlots = Math.min(totalSlots, positions.length + openPaperPositions.length);
  const openNotional =
    positions.reduce(
      (sum, p) => sum + Math.abs((p.quantity ?? 0) * (p.current_price ?? p.avg_entry_price ?? 0)),
      0
    ) + openPaperPositions.reduce((sum, p) => sum + (p.size_usdt ?? 0), 0);

  const totalUnrealizedPnl = positions.reduce((sum, p) => sum + (p.unrealized_pnl ?? 0), 0);
  const { passed: passedChecks, total: totalChecks } = countPassedReadinessChecks(
    readinessData?.checks ?? []
  );

  return (
    <div className="w-full space-y-4 px-5 py-4 xl:px-7 2xl:px-8">
      {/* Top Unified Telemetry Ribbon */}
      <FadeIn index={0}>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3 shadow-card">
          <div className="flex flex-wrap items-center gap-3">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-semibold",
                healthy
                  ? "border-bull/35 bg-bull-soft text-bull"
                  : sandboxStandby
                  ? "border-accent/35 bg-accent-soft text-accent-text"
                  : "border-bear/35 bg-bear-soft text-bear"
              )}
            >
              <span
                className="size-1.5 rounded-full"
                style={{
                  background: healthy ? "var(--bull)" : sandboxStandby ? "var(--accent)" : "var(--bear)",
                }}
              />
              {healthy ? "执行引擎在线" : sandboxStandby ? "沙盒就绪 · 引擎待机" : "引擎待检查"}
            </span>

            <span className="hidden h-4 w-px bg-border sm:block" />

            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-accent-text">
                <Layers className="size-3.5" />
                并发槽位 {activeSlots}/{totalSlots}
              </span>
              <div className="flex items-center gap-1" aria-label={`并发槽位占用 ${activeSlots}/${totalSlots}`}>
                {Array.from({ length: totalSlots }, (_, idx) => (
                  <span
                    key={idx}
                    className={cn(
                      "h-2 w-3.5 rounded-sm transition-colors",
                      idx < activeSlots ? "bg-accent" : "bg-surface-2"
                    )}
                  />
                ))}
              </div>
            </div>

            <span className="hidden h-4 w-px bg-border md:block" />

            <div className="flex flex-wrap items-center gap-3 font-mono text-[11.5px] text-text-2">
              <span>
                名义敞口{" "}
                <strong className="tnum text-text">
                  {currSym}
                  {openNotional.toLocaleString("zh-CN", { maximumFractionDigits: 0 })}
                </strong>
              </span>
              <span>
                浮动盈亏{" "}
                <strong className={cn("tnum", totalUnrealizedPnl >= 0 ? "text-bull" : "text-bear")}>
                  {totalUnrealizedPnl >= 0 ? "+" : ""}
                  {currSym}
                  {fmt2(totalUnrealizedPnl)}
                </strong>
              </span>
              <span className="hidden items-center gap-1 xl:inline-flex">
                <Heart className="size-3" style={{ color: hb.color }} />
                心跳 <strong style={{ color: hb.color }}>{hb.label}</strong>
              </span>
              <span className="hidden items-center gap-1 xl:inline-flex">
                <Timer className="size-3 text-accent-text" />
                延迟{" "}
                <strong className="tnum text-text">
                  {data?.execution_latency_ms != null && healthy ? `${data.execution_latency_ms}ms` : "—"}
                </strong>
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <VoltButton size="sm" variant="secondary" icon={<Activity />} onClick={() => setTraceOpen(true)}>
              成交溯源回放
            </VoltButton>
            <VoltButton
              size="sm"
              variant="secondary"
              icon={<ArrowRight />}
              onClick={() => navigate("/factory?view=evolve")}
            >
              归因与进化
            </VoltButton>
          </div>
        </div>
      </FadeIn>

      {!healthy && data && !sandboxStandby && (
        <FadeIn index={0}>
          <div className="flex items-center gap-3 rounded-xl border border-warn/30 bg-warn/10 px-4 py-3">
            <AlertTriangle className="size-4 shrink-0 text-warn" />
            <div className="min-w-0">
              <div className="text-[12.5px] font-semibold text-text">实盘执行容器状态异常</div>
              {data.reason_codes.length > 0 && (
                <div className="mt-0.5 text-[12px] text-text-2">{reasonText(data.reason_codes)}</div>
              )}
            </div>
          </div>
        </FadeIn>
      )}

      {/* Main Asymmetric 2-Column Execution Desk */}
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1.6fr)_380px]">
        {/* Left Main Stage: Unified Positions / Orders / Sessions Workbench */}
        <FadeIn index={1}>
          <VoltCard className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface/40 px-4 py-3">
              <SpringPillTabs
                size="sm"
                value={deskTab}
                onChange={(id) => setDeskTab(id as "positions" | "orders" | "sessions")}
                items={[
                  {
                    id: "positions",
                    label: "开放持仓",
                    badge: positions.length > 0 ? positions.length : undefined,
                    icon: Package,
                  },
                  {
                    id: "orders",
                    label: "待处理委托",
                    badge: orders.length > 0 ? orders.length : undefined,
                    icon: ListOrdered,
                  },
                  {
                    id: "sessions",
                    label: "运行会话",
                    badge: sessions.length > 0 ? sessions.length : undefined,
                    icon: PlayCircle,
                  },
                ]}
              />

              <div className="flex flex-wrap items-center gap-2">
                <span className="hidden rounded-full border border-border bg-card px-2.5 py-1 font-mono text-[11px] text-text-3 sm:inline-flex">
                  模拟持仓 {openPaperPositions.length} 笔
                </span>
                <VoltButton
                  size="sm"
                  variant="secondary"
                  disabled={orders.length === 0 || cancelAll.isPending}
                  onClick={() => setConfirmBulk("cancel_all")}
                >
                  全撤挂单 ({orders.length})
                </VoltButton>
                <VoltButton
                  size="sm"
                  variant="danger"
                  disabled={positions.length === 0 || forceCloseAll.isPending}
                  onClick={() => setConfirmBulk("force_close_all")}
                >
                  全部强平 ({positions.length})
                </VoltButton>
              </div>
            </div>

            {isLoading ? (
              <div className="space-y-2.5 p-5">
                {Array.from({ length: 4 }, (_, i) => (
                  <Skeleton key={i} className="h-10 w-full" />
                ))}
              </div>
            ) : deskTab === "positions" ? (
              positions.length === 0 ? (
                <EmptyState
                  compact
                  icon={<Package />}
                  title="当前无实盘持仓"
                  description="策略开仓后，实时持仓、未实现盈亏与止盈止损水位会同步显示在这里。"
                />
              ) : (
                <div className="overflow-x-auto [scroll-padding-top:44px]">
                  <table className="w-full text-[13px]">
                    <thead>
                      <tr className="border-b border-border bg-surface/35 text-left text-[11px] font-medium text-text-3">
                        <th className="px-4 py-2.5">标的</th>
                        <th className="px-3 py-2.5">方向</th>
                        <th className="px-3 py-2.5 text-right">数量</th>
                        <th className="px-3 py-2.5 text-right">入场均价</th>
                        <th className="px-3 py-2.5 text-right">最新现价</th>
                        <th className="px-3 py-2.5 text-right">未实现盈亏</th>
                        <th className="px-3 py-2.5 text-right">止损 / 止盈</th>
                        <th className="px-4 py-2.5 text-right">操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {positions.map((p) => {
                        const armed = armedPosId === p.id;
                        const side = formatSideCn(p.side);
                        return (
                          <tr
                            key={p.id}
                            className="border-b border-border/50 transition-colors last:border-0 hover:bg-surface/60"
                          >
                            <td className="px-4 py-3 font-mono font-semibold text-text">
                              <div className="flex items-center gap-2">
                                <SymbolIcon symbol={p.symbol} size="sm" />
                                <span>{p.symbol}</span>
                              </div>
                            </td>
                            <td className="px-3 py-3">
                              <span className={cn("rounded-full px-2.5 py-0.5 text-[11px] font-semibold", side.tone)}>
                                {side.label}
                              </span>
                            </td>
                            <td className="tnum px-3 py-3 text-right font-mono text-text">{p.quantity}</td>
                            <td className="tnum px-3 py-3 text-right font-mono text-text-2">
                              {formatPrice(p.avg_entry_price)}
                            </td>
                            <td className="tnum px-3 py-3 text-right font-mono text-text">
                              {formatPrice(p.current_price)}
                            </td>
                            <td
                              className={cn(
                                "tnum px-3 py-3 text-right font-mono font-semibold",
                                p.unrealized_pnl >= 0 ? "text-bull" : "text-bear"
                              )}
                            >
                              {p.unrealized_pnl >= 0 ? "+" : ""}
                              {fmt2(p.unrealized_pnl)}
                              <span className="ml-1 text-[11px] opacity-80">({fmt2(p.unrealized_pnl_pct)}%)</span>
                            </td>
                            <td className="tnum px-3 py-3 text-right font-mono text-[12px] text-text-3">
                              {p.stop_loss ? formatPrice(p.stop_loss) : "—"} /{" "}
                              {p.take_profit ? formatPrice(p.take_profit) : "—"}
                            </td>
                            <td className="px-4 py-3 text-right">
                              {armed ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <VoltButton
                                    size="sm"
                                    variant="danger"
                                    disabled={closePos.isPending}
                                    onClick={() => {
                                      setArmedPosId(null);
                                      closePos.mutate(p.id, {
                                        onSuccess: () => notify("平仓指令已提交", `${p.symbol} 已发送市价平仓`, "amber"),
                                        onError: (e) =>
                                          notify("平仓失败", e instanceof Error ? e.message : "请重试", "bear"),
                                      });
                                    }}
                                  >
                                    确认平仓
                                  </VoltButton>
                                  <button
                                    type="button"
                                    onClick={() => setArmedPosId(null)}
                                    className="text-[11.5px] text-text-3 hover:text-text"
                                  >
                                    取消
                                  </button>
                                </div>
                              ) : (
                                <VoltButton size="sm" variant="secondary" onClick={() => setArmedPosId(p.id)}>
                                  平仓
                                </VoltButton>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )
            ) : deskTab === "orders" ? (
              orders.length === 0 ? (
                <EmptyState
                  compact
                  icon={<Clock />}
                  title="当前无待处理挂单"
                  description="限价单、止损保护单等待成交的委托会实时列在此处。"
                />
              ) : (
                <div className="overflow-x-auto [scroll-padding-top:44px]">
                  <table className="w-full text-[13px]">
                    <thead>
                      <tr className="border-b border-border bg-surface/35 text-left text-[11px] font-medium text-text-3">
                        <th className="px-4 py-2.5">标的</th>
                        <th className="px-3 py-2.5">方向</th>
                        <th className="px-3 py-2.5">类型</th>
                        <th className="px-3 py-2.5 text-right">数量</th>
                        <th className="px-3 py-2.5 text-right">委托价</th>
                        <th className="px-3 py-2.5">状态</th>
                        <th className="px-3 py-2.5">提交时间</th>
                        <th className="px-4 py-2.5 text-right">操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {orders.map((o) => {
                        const armed = armedOrderId === o.id;
                        const side = formatSideCn(o.side);
                        return (
                          <tr
                            key={o.id}
                            className="border-b border-border/50 transition-colors last:border-0 hover:bg-surface/60"
                          >
                            <td className="px-4 py-3 font-mono font-semibold text-text">
                              <div className="flex items-center gap-2">
                                <SymbolIcon symbol={o.symbol} size="sm" />
                                <span>{o.symbol}</span>
                              </div>
                            </td>
                            <td className="px-3 py-3">
                              <span className={cn("rounded-full px-2.5 py-0.5 text-[11px] font-semibold", side.tone)}>
                                {side.label}
                              </span>
                            </td>
                            <td className="px-3 py-3 text-[12px] text-text-2">{formatOrderTypeCn(o.type)}</td>
                            <td className="tnum px-3 py-3 text-right font-mono text-text">{o.quantity}</td>
                            <td className="tnum px-3 py-3 text-right font-mono text-text">
                              {o.price ? formatPrice(o.price) : "市价"}
                            </td>
                            <td className="px-3 py-3">
                              <span className="rounded-full bg-warn/12 px-2.5 py-0.5 text-[11px] font-semibold text-warn">
                                {formatStatusCn(o.status)}
                              </span>
                            </td>
                            <td className="tnum px-3 py-3 font-mono text-[11.5px] text-text-3">
                              {o.created_at ? new Date(o.created_at).toLocaleString("zh-CN", { hour12: false }) : "—"}
                            </td>
                            <td className="px-4 py-3 text-right">
                              {armed ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <VoltButton
                                    size="sm"
                                    variant="danger"
                                    disabled={cancelOrder.isPending}
                                    onClick={() => {
                                      setArmedOrderId(null);
                                      cancelOrder.mutate(o.id, {
                                        onSuccess: () => notify("撤单已提交", `${o.symbol} 委托已撤回`, "amber"),
                                        onError: (e) =>
                                          notify("撤单失败", e instanceof Error ? e.message : "请重试", "bear"),
                                      });
                                    }}
                                  >
                                    确认撤单
                                  </VoltButton>
                                  <button
                                    type="button"
                                    onClick={() => setArmedOrderId(null)}
                                    className="text-[11.5px] text-text-3 hover:text-text"
                                  >
                                    取消
                                  </button>
                                </div>
                              ) : (
                                <VoltButton size="sm" variant="secondary" onClick={() => setArmedOrderId(o.id)}>
                                  撤单
                                </VoltButton>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )
            ) : sessions.length === 0 ? (
              <EmptyState
                compact
                icon={<PlayCircle />}
                title="暂无运行中的策略会话"
                description="在策略工坊或实盘准入页启动模拟/实盘策略后，会话状态与心跳会出现在这里。"
              />
            ) : (
              <div className="overflow-x-auto [scroll-padding-top:44px]">
                <table className="w-full text-[13px]">
                  <thead>
                    <tr className="border-b border-border bg-surface/35 text-left text-[11px] font-medium text-text-3">
                      <th className="px-4 py-2.5">策略名称</th>
                      <th className="px-3 py-2.5">模式</th>
                      <th className="px-3 py-2.5">标的</th>
                      <th className="px-3 py-2.5">状态</th>
                      <th className="px-3 py-2.5 text-right">持仓</th>
                      <th className="px-3 py-2.5 text-right">挂单</th>
                      <th className="px-4 py-2.5 text-right">最近心跳</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sessions.map((s) => (
                      <tr
                        key={s.run_id}
                        className="border-b border-border/50 transition-colors last:border-0 hover:bg-surface/60"
                      >
                        <td className="px-4 py-3 font-semibold text-text">
                          {s.strategy_name || s.run_id.slice(0, 8)}
                        </td>
                        <td className="px-3 py-3">
                          <span className="rounded-md bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent-text">
                            {formatModeCn(s.mode)}
                          </span>
                        </td>
                        <td className="px-3 py-3 font-mono text-text-2">{s.symbol}</td>
                        <td className="px-3 py-3">
                          <span
                            className={cn(
                              "rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                              s.status === "running" ? "bg-bull-soft text-bull" : "bg-surface text-text-3"
                            )}
                          >
                            {formatStatusCn(s.status)}
                          </span>
                        </td>
                        <td className="tnum px-3 py-3 text-right font-mono text-text">{s.open_positions}</td>
                        <td className="tnum px-3 py-3 text-right font-mono text-text">{s.pending_orders}</td>
                        <td className="tnum px-4 py-3 text-right font-mono text-[11.5px] text-text-3">
                          {s.last_heartbeat
                            ? new Date(s.last_heartbeat).toLocaleTimeString("zh-CN", { hour12: false })
                            : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </VoltCard>
        </FadeIn>

        {/* Right Control Rail: Broker Routing Ticket + Readiness & Firewall Quick Summary */}
        <FadeIn index={2}>
          <div className="space-y-4 xl:sticky xl:top-[68px]">
            {/* Quick Governance Summary */}
            <VoltCard className="p-4">
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => onJumpTab?.("readiness")}
                  className="rounded-xl border border-border bg-surface/60 p-3 text-left transition-colors hover:border-accent/45 hover:bg-surface"
                >
                  <div className="flex items-center justify-between text-[11px] font-medium text-text-3">
                    <span>实盘准入门禁</span>
                    <ShieldCheck className="size-3.5 text-accent-text" />
                  </div>
                  <div className="tnum mt-1.5 font-display text-[20px] font-bold text-text">
                    {passedChecks}
                    <span className="text-[12px] font-medium text-text-3"> / {totalChecks || 11}</span>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-card">
                    <div
                      className="h-full rounded-full bg-accent transition-[width] duration-300"
                      style={{
                        width: `${Math.min(100, Math.round((passedChecks / Math.max(1, totalChecks || 11)) * 100))}%`,
                      }}
                    />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onJumpTab?.("risk")}
                  className="rounded-xl border border-border bg-surface/60 p-3 text-left transition-colors hover:border-accent/45 hover:bg-surface"
                >
                  <div className="flex items-center justify-between text-[11px] font-medium text-text-3">
                    <span>风控防火墙</span>
                    <Shield className="size-3.5 text-accent-text" />
                  </div>
                  <div
                    className={cn(
                      "mt-1.5 font-display text-[17px] font-bold",
                      riskOverview?.emergency_locked
                        ? "text-bear"
                        : riskOverview?.state === "normal"
                        ? "text-bull"
                        : "text-warn"
                    )}
                  >
                    {riskOverview?.emergency_locked
                      ? "紧急锁定"
                      : riskOverview?.state === "normal"
                      ? "运行正常"
                      : "已限流"}
                  </div>
                  <div className="mt-1.5 font-mono text-[11px] text-text-3">
                    活跃锁 {riskOverview?.active_locks.length ?? 0} · 守卫 {riskOverview?.guards.length ?? 0}
                  </div>
                </button>
              </div>
            </VoltCard>

            {/* Multi-Market Auto vs Signal-Push Routing Card */}
            <VoltCard className="overflow-hidden">
              <div className="flex items-center justify-between gap-2 border-b border-border bg-surface/40 px-4 py-3">
                <div className="flex items-center gap-2">
                  <Building2 className="size-4 text-accent-text" />
                  <span className="text-[13px] font-semibold text-text">多市场自动交易与路由</span>
                </div>
                <VoltButton
                  size="sm"
                  variant="secondary"
                  onClick={() => navigate("/settings?tab=connections&group=trade")}
                >
                  配置通道
                </VoltButton>
              </div>

              <div className="space-y-3 p-4">
                <div className="grid grid-cols-2 gap-2">
                  {(
                    brokerStatus?.market_capabilities ?? [
                      {
                        market_id: "crypto",
                        label: "加密货币",
                        auto_trade_supported: true,
                        has_auto_broker: false,
                        active_mode: "signal_push",
                        mode_label: "可开通自动交易 · 当前推送",
                        summary: "个人支持 Binance / OKX / Bybit API 全自动交易",
                      },
                      {
                        market_id: "us_stock",
                        label: "美股",
                        auto_trade_supported: true,
                        has_auto_broker: Boolean(brokerStatus?.market_routes?.us_stock),
                        active_mode: brokerStatus?.market_routes?.us_stock ? "auto_broker" : "signal_push",
                        mode_label: brokerStatus?.market_routes?.us_stock ? "已接自动通道" : "支持 Alpaca 自动 / 推送",
                        summary: "个人支持 Alpaca 免费模拟/实盘 API 自动量化",
                      },
                      {
                        market_id: "hk_stock",
                        label: "港股",
                        auto_trade_supported: true,
                        has_auto_broker: Boolean(brokerStatus?.market_routes?.hk_stock),
                        active_mode: brokerStatus?.market_routes?.hk_stock ? "auto_broker" : "signal_push",
                        mode_label: brokerStatus?.market_routes?.hk_stock ? "已接自动通道" : "需富途 OpenD / 推送",
                        summary: "需富途 OpenAPI，未绑定时自动推送挂单指令",
                      },
                      {
                        market_id: "a_share",
                        label: "A 股",
                        auto_trade_supported: false,
                        has_auto_broker: false,
                        active_mode: "signal_push",
                        mode_label: "仅信号 + 挂单推送",
                        summary: "A 股不支持普通个人云端直连实盘，自动推送挂单信息",
                      },
                    ]
                  ).map((cap) => {
                    const route = cap.auto_trade_supported
                      ? brokerStatus?.market_routes?.[cap.market_id]
                      : null;
                    const isAuto = cap.auto_trade_supported && (cap.has_auto_broker || Boolean(route));
                    const isPushOnly = !cap.auto_trade_supported;
                    return (
                      <div
                        key={cap.market_id}
                        title={cap.summary}
                        className={cn(
                          "rounded-lg border px-2.5 py-2",
                          isAuto
                            ? "border-bull/30 bg-bull-soft/40"
                            : isPushOnly
                            ? "border-accent/30 bg-accent-soft/35"
                            : "border-border bg-surface/60"
                        )}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[11px] font-medium text-text-2">{cap.label}</span>
                          <span
                            className={cn(
                              "rounded px-1 py-0.5 font-mono text-[9.5px] font-semibold",
                              isAuto
                                ? "bg-bull-soft text-bull"
                                : isPushOnly
                                ? "bg-accent-soft text-accent-text"
                                : "bg-card text-text-3"
                            )}
                          >
                            {isAuto ? "自动执行" : isPushOnly ? "仅挂单推送" : "可自动/推送"}
                          </span>
                        </div>
                        <div
                          className={cn(
                            "mt-1 truncate font-mono text-[11px]",
                            isAuto ? "font-semibold text-bull" : isPushOnly ? "text-accent-text" : "text-text-3"
                          )}
                        >
                          {route ? `${route.provider_name} (${route.mode})` : isAuto ? "API 已就绪" : isPushOnly ? "推送后手动挂单" : "未绑实盘 · 走推送"}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Signal & Manual Order Ticket Push Strip (A-Share & Non-Auto Markets) */}
                <div className="rounded-xl border border-accent/25 bg-surface/70 p-3 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[12px] font-semibold text-text">
                        <Bell className="size-3.5 text-accent-text shrink-0" />
                        <span>不支持自动交易 / 未绑实盘 → 挂单推送</span>
                      </div>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-text-3">
                        {brokerStatus?.signal_push?.enabled
                          ? `${PUSH_MODE_LABELS[brokerStatus.signal_push.mode] ?? brokerStatus.signal_push.mode} · 每日 ${brokerStatus.signal_push.daily_time_utc8} (北京时间)`
                          : "当前已暂停外部挂单推送，仅记录站内消息。"}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {(brokerStatus?.notification_channels?.filter((c) => c.ready).length ?? 0) > 0 ? (
                      (
                        (brokerStatus?.signal_push?.channels?.length
                          ? brokerStatus.signal_push.channels
                          : brokerStatus?.notification_channels
                              ?.filter((c) => c.ready)
                              .map((c) => c.provider_name)) ?? []
                      ).map((ch) => (
                        <span
                          key={ch}
                          className="rounded-full border border-bull/30 bg-bull-soft px-2 py-0.5 font-mono text-[10.5px] font-medium text-bull"
                        >
                          {CHANNEL_LABELS[ch] ?? ch}
                        </span>
                      ))
                    ) : (
                      <button
                        type="button"
                        onClick={() => navigate("/settings?tab=connections&group=notify")}
                        className="rounded-full border border-warn/40 bg-warn/10 px-2.5 py-0.5 font-mono text-[10.5px] font-medium text-warn hover:bg-warn/20"
                      >
                        尚未绑定通知方式 · 点此接入企微 / 钉钉 / Telegram →
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <VoltButton
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setPushDraft(
                          brokerStatus?.signal_push ?? {
                            enabled: true,
                            mode: "instant_and_daily",
                            daily_time_utc8: "09:15",
                            channels: [],
                            markets: ["a_share", "hk_stock", "us_stock", "crypto"],
                            only_when_no_auto_broker: true,
                            default_order_amount_cny: 10000,
                            default_order_amount_usd: 1000,
                            last_daily_sent_date: null,
                          }
                        );
                        setShowPushModal(true);
                      }}
                    >
                      选择通知与频率
                    </VoltButton>
                    <VoltButton
                      size="sm"
                      variant="primary"
                      icon={<Send className="size-3" />}
                      disabled={sendDigest.isPending}
                      onClick={() =>
                        sendDigest.mutate(
                          { hours: 24 },
                          {
                            onSuccess: (res) =>
                              notify(
                                res.sent ? "今日挂单清单已推送" : "已生成站内挂单清单",
                                res.sent
                                  ? `共汇总 ${res.ticket_count} 条信号并送达外部通知渠道`
                                  : `共汇总 ${res.ticket_count} 条信号（尚未绑定外部通知或发送被拒，已写入站内通知）`,
                                res.sent ? "bull" : "amber"
                              ),
                            onError: (e) =>
                              notify("推送失败", e instanceof Error ? e.message : "请重试", "bear"),
                          }
                        )
                      }
                    >
                      {sendDigest.isPending ? "发送中…" : "立即发今日挂单"}
                    </VoltButton>
                  </div>
                </div>

                {hasConfiguredBroker ? (
                  <>
                    <div className="rounded-xl border border-border bg-surface/45">
                      <button
                        type="button"
                        aria-expanded={showManualBrokerTicket}
                        onClick={() => setShowManualBrokerTicket((v) => !v)}
                        className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-[12px] font-semibold text-text-2 transition-colors hover:text-text"
                      >
                        <span>应急人工证券委托（辅助通道）</span>
                        <span className="font-mono text-[11px] text-text-3">
                          {showManualBrokerTicket ? "收起 ▴" : "展开 ▾"}
                        </span>
                      </button>
                      {showManualBrokerTicket && (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            const qtyNum = Number(stkQty);
                            if (!stkSymbol.trim() || !Number.isFinite(qtyNum) || qtyNum <= 0) return;
                            setConfirmBrokerOrder(true);
                          }}
                          className="space-y-2.5 border-t border-border px-3.5 py-3"
                        >
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              value={stkSymbol}
                              onChange={(e) => setStkSymbol(e.target.value)}
                              placeholder="NVDA / 00700.HK / 600519.SH"
                              aria-label="证券标的"
                              className="rounded-lg border border-border bg-card px-2.5 py-1.5 font-mono text-[12px] text-text focus:border-accent"
                            />
                            <select
                              value={stkSide}
                              onChange={(e) => setStkSide(e.target.value as "buy" | "sell")}
                              aria-label="买卖方向"
                              className="rounded-lg border border-border bg-card px-2.5 py-1.5 font-mono text-[12px] text-text focus:border-accent"
                            >
                              <option value="buy">买入</option>
                              <option value="sell">卖出</option>
                            </select>
                            <input
                              type="number"
                              min="0.01"
                              step="any"
                              value={stkQty}
                              onChange={(e) => setStkQty(e.target.value)}
                              placeholder="数量 (股)"
                              aria-label="委托数量"
                              className="rounded-lg border border-border bg-card px-2.5 py-1.5 font-mono text-[12px] text-text focus:border-accent"
                            />
                            <select
                              value={stkType}
                              onChange={(e) => setStkType(e.target.value as "market" | "limit")}
                              aria-label="委托类型"
                              className="rounded-lg border border-border bg-card px-2.5 py-1.5 font-mono text-[12px] text-text focus:border-accent"
                            >
                              <option value="market">市价单</option>
                              <option value="limit">限价单</option>
                            </select>
                          </div>
                          {stkType === "limit" && (
                            <input
                              type="number"
                              step="any"
                              value={stkLimit}
                              onChange={(e) => setStkLimit(e.target.value)}
                              placeholder="限价价格"
                              aria-label="限价价格"
                              className="w-full rounded-lg border border-border bg-card px-2.5 py-1.5 font-mono text-[12px] text-text focus:border-accent"
                            />
                          )}
                          <VoltButton
                            type="submit"
                            size="sm"
                            variant="secondary"
                            className="w-full"
                            disabled={submitBrokerOrder.isPending}
                          >
                            {submitBrokerOrder.isPending ? "委托发送中…" : "发送证券委托"}
                          </VoltButton>
                        </form>
                      )}
                    </div>

                    {(brokerOverview?.accounts?.length ?? 0) > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-medium text-text-3">券商账户快照</div>
                        {brokerOverview!.accounts.map((acc) => (
                          <div
                            key={`${acc.provider}-${acc.account_id}`}
                            className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface/50 px-3 py-2 font-mono text-[11.5px]"
                          >
                            <span className="font-semibold text-text">{acc.provider}</span>
                            <span className="tnum text-text-2">
                              {acc.currency} {acc.equity.toLocaleString("zh-CN")}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {(brokerOverview?.orders?.length ?? 0) > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-medium text-text-3">证券挂单</div>
                        {brokerOverview!.orders.map((ord) => {
                          const stLower = ord.status.toLowerCase();
                          const canCancel = [
                            "new",
                            "accepted",
                            "submitted",
                            "open",
                            "pending_new",
                            "partially_filled",
                          ].includes(stLower);
                          return (
                            <div
                              key={`${ord.provider}-${ord.order_id}`}
                              className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-surface/40 px-3 py-1.5 font-mono text-[11.5px]"
                            >
                              <span className="truncate text-text">
                                {ord.symbol} {ord.side.toLowerCase() === "buy" ? "买" : "卖"} {ord.qty}
                              </span>
                              <span className="text-text-3">{formatStatusCn(ord.status)}</span>
                              {canCancel && (
                                <button
                                  type="button"
                                  disabled={cancelBrokerOrder.isPending}
                                  onClick={() =>
                                    cancelBrokerOrder.mutate(
                                      { provider_name: ord.provider, order_id: ord.order_id },
                                      {
                                        onSuccess: () =>
                                          notify("证券委托已撤销", `${ord.symbol} #${ord.order_id}`, "amber"),
                                        onError: (e) =>
                                          notify("撤单失败", e instanceof Error ? e.message : "请重试", "bear"),
                                      }
                                    )
                                  }
                                  className="shrink-0 font-semibold text-bear hover:underline disabled:opacity-45"
                                >
                                  撤单
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {(brokerOverview?.errors ?? []).map((er) => (
                      <div key={er.provider} className="rounded-lg bg-warn/10 px-3 py-2 text-[11.5px] text-warn">
                        {er.provider}：{er.error}
                      </div>
                    ))}
                  </>
                ) : (
                  <div className="rounded-xl border border-border/80 bg-surface/50 p-3.5 text-[12px] leading-relaxed text-text-2">
                    Crypto 与美股支持个人接入 Binance / OKX / Alpaca 开启自动量化；A 股及未绑定实盘的市场会自动切换为上方「信号 + 挂单指令推送」模式。
                  </div>
                )}
              </div>
            </VoltCard>
          </div>
        </FadeIn>
      </div>

      {/* Signal & Manual Order Ticket Push Settings Modal */}
      {showPushModal && pushDraft && (
        <ObsidianModal
          open
          onClose={() => setShowPushModal(false)}
          tone="amber"
          maxWidth="max-w-[540px]"
          eyebrow="SIGNAL-TO-MANUAL · 信号与挂单指令推送"
          title="配置不支持自动下单市场的通知方式"
          subtitle="A 股（及未绑实盘的港/美/加密市场）出信号时，自动计算建议限价、整百股数与止损止盈并推送给您手动挂单。"
          footer={
            <>
              <VoltButton size="sm" variant="secondary" onClick={() => setShowPushModal(false)}>
                取消
              </VoltButton>
              <VoltButton
                size="sm"
                variant="primary"
                disabled={updateSignalPush.isPending}
                onClick={() =>
                  updateSignalPush.mutate(pushDraft, {
                    onSuccess: () => {
                      notify("推送设置已保存", "后续新信号与每日盘前挂单清单将按此规则发送", "bull");
                      setShowPushModal(false);
                    },
                    onError: (e) =>
                      notify("保存失败", e instanceof Error ? e.message : "请重试", "bear"),
                  })
                }
              >
                {updateSignalPush.isPending ? "保存中…" : "保存推送规则"}
              </VoltButton>
            </>
          }
        >
          <div className="space-y-4 text-[12.5px]">
            {/* 1. Delivery cadence */}
            <div>
              <div className="mb-1.5 font-mono text-[11px] text-text-3">1. 推送时机</div>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: "instant_and_daily", label: "实时 + 每日定时汇总", desc: "出信号立刻推，每天盘前再汇总一次" },
                    { id: "instant", label: "每次出信号立即推送", desc: "适合盘中紧跟挂单" },
                    { id: "daily", label: "仅每日定时汇总", desc: "适合每天盘前统一挂单不打扰" },
                    { id: "off", label: "暂停外部推送", desc: "仅在站内信号中心查看" },
                  ] as const
                ).map((opt) => {
                  const active = pushDraft.mode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        setPushDraft((prev) =>
                          prev ? { ...prev, mode: opt.id, enabled: opt.id !== "off" } : prev
                        )
                      }
                      className={cn(
                        "rounded-xl border p-2.5 text-left transition",
                        active
                          ? "border-accent bg-accent-soft/60 text-text"
                          : "border-border bg-surface text-text-2 hover:border-border-hover"
                      )}
                    >
                      <div className="font-semibold">{opt.label}</div>
                      <div className="mt-0.5 text-[11px] text-text-3">{opt.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Notification Channels */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="font-mono text-[11px] text-text-3">2. 接收通知方式（留空默认发往所有已绑定渠道）</span>
                <button
                  type="button"
                  onClick={() => {
                    setShowPushModal(false);
                    navigate("/settings?tab=connections&group=notify");
                  }}
                  className="font-mono text-[11px] text-accent-text hover:underline"
                >
                  去绑定新通道 →
                </button>
              </div>
              {(brokerStatus?.notification_channels?.length ?? 0) === 0 ? (
                <div className="rounded-xl border border-warn/35 bg-warn/10 px-3 py-2.5 text-[11.5px] text-warn">
                  您尚未配置任何外部通知渠道（企业微信 / 钉钉 / Telegram / Webhook）。请先点击右上角「去绑定新通道」，完成后即可推送到手机。
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {brokerStatus!.notification_channels!.map((ch) => {
                    const selected = pushDraft.channels.includes(ch.provider_name);
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() =>
                          setPushDraft((prev) => {
                            if (!prev) return prev;
                            const exists = prev.channels.includes(ch.provider_name);
                            return {
                              ...prev,
                              channels: exists
                                ? prev.channels.filter((x) => x !== ch.provider_name)
                                : [...prev.channels, ch.provider_name],
                            };
                          })
                        }
                        className={cn(
                          "rounded-lg border px-3 py-1.5 font-mono text-[11.5px] transition",
                          selected
                            ? "border-accent bg-accent-soft font-semibold text-accent-text"
                            : "border-border bg-surface text-text-2 hover:text-text"
                        )}
                      >
                        {CHANNEL_LABELS[ch.provider_name] ?? ch.provider_name}
                        {!ch.ready && " (未填密钥)"}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 3. Daily Time + Markets */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <span className="mb-1.5 block font-mono text-[11px] text-text-3">3. 每日汇总推送时间（北京时间）</span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="time"
                    value={pushDraft.daily_time_utc8}
                    onChange={(e) =>
                      setPushDraft((prev) => (prev ? { ...prev, daily_time_utc8: e.target.value || "09:15" } : prev))
                    }
                    className="rounded-lg border border-border bg-surface px-2.5 py-1.5 font-mono text-[12px] text-text focus:border-accent"
                  />
                  {[
                    { label: "09:15 A股", val: "09:15" },
                    { label: "21:00 美股", val: "21:00" },
                  ].map((p) => (
                    <button
                      key={p.val}
                      type="button"
                      onClick={() => setPushDraft((prev) => (prev ? { ...prev, daily_time_utc8: p.val } : prev))}
                      className="rounded-lg border border-border bg-surface px-2 py-1 font-mono text-[10.5px] text-text-2 hover:border-accent/50 hover:text-text"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="mb-1.5 block font-mono text-[11px] text-text-3">4. 推送覆盖市场</span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: "a_share", label: "A 股" },
                    { id: "hk_stock", label: "港股" },
                    { id: "us_stock", label: "美股" },
                    { id: "crypto", label: "Crypto" },
                  ].map((m) => {
                    const active = pushDraft.markets.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() =>
                          setPushDraft((prev) => {
                            if (!prev) return prev;
                            const next = active
                              ? prev.markets.filter((x) => x !== m.id)
                              : [...prev.markets, m.id];
                            return { ...prev, markets: next.length ? next : ["a_share"] };
                          })
                        }
                        className={cn(
                          "rounded-lg border px-2.5 py-1 font-mono text-[11px] transition",
                          active
                            ? "border-accent bg-accent-soft font-semibold text-accent-text"
                            : "border-border bg-surface text-text-3 hover:text-text"
                        )}
                      >
                        {m.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* 5. Auto-broker skip rule + Default Order Sizing */}
            <label className="flex items-start justify-between gap-3 rounded-xl border border-border bg-surface/60 px-3 py-2.5 cursor-pointer">
              <div className="min-w-0">
                <div className="text-[12px] font-medium text-text">已绑定自动实盘的市场跳过挂单推送</div>
                <div className="mt-0.5 text-[11px] text-text-3">
                  开启时：A 股及未绑定实盘的市场（含仅绑模拟盘）仍会推送；关闭时：上面勾选的全部市场都推送。
                </div>
              </div>
              <input
                type="checkbox"
                checked={pushDraft.only_when_no_auto_broker}
                onChange={(e) =>
                  setPushDraft((prev) =>
                    prev ? { ...prev, only_when_no_auto_broker: e.target.checked } : prev
                  )
                }
                className="mt-1 size-4 shrink-0 accent-accent"
              />
            </label>

            <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-surface/50 p-3">
              <label className="block">
                <span className="font-mono text-[11px] text-text-3">A 股单笔参考金额 (¥ · 自动算整百股)</span>
                <input
                  type="number"
                  min={1000}
                  step={1000}
                  value={pushDraft.default_order_amount_cny}
                  onChange={(e) =>
                    setPushDraft((prev) =>
                      prev ? { ...prev, default_order_amount_cny: Math.max(1000, Number(e.target.value) || 10000) } : prev
                    )
                  }
                  className="mt-1 w-full rounded-lg border border-border bg-card px-2.5 py-1.5 font-mono text-[12px] text-text focus:border-accent"
                />
              </label>
              <label className="block">
                <span className="font-mono text-[11px] text-text-3">美/港/Crypto 单笔参考 ($)</span>
                <input
                  type="number"
                  min={50}
                  step={100}
                  value={pushDraft.default_order_amount_usd}
                  onChange={(e) =>
                    setPushDraft((prev) =>
                      prev ? { ...prev, default_order_amount_usd: Math.max(50, Number(e.target.value) || 1000) } : prev
                    )
                  }
                  className="mt-1 w-full rounded-lg border border-border bg-card px-2.5 py-1.5 font-mono text-[12px] text-text focus:border-accent"
                />
              </label>
            </div>
          </div>
        </ObsidianModal>
      )}

      {/* Bulk Action Confirmation Modal */}
      {confirmBulk && (
        <ObsidianModal
          open
          onClose={() => setConfirmBulk(null)}
          tone="danger"
          maxWidth="max-w-[420px]"
          title={
            <span className="flex items-center gap-2">
              {confirmBulk === "force_close_all" ? (
                <AlertTriangle className="size-5 text-bear" />
              ) : (
                <XCircle className="size-5 text-warn" />
              )}
              {confirmBulk === "force_close_all" ? "确认全部强平？" : "确认撤销全部挂单？"}
            </span>
          }
          subtitle={
            confirmBulk === "force_close_all"
              ? `将向交易所发送 ${positions.length} 笔持仓的市价强平指令，无法撤回。`
              : `将撤销当前全部 ${orders.length} 笔未成交挂单。`
          }
          footer={
            <>
              <VoltButton variant="secondary" onClick={() => setConfirmBulk(null)}>
                取消
              </VoltButton>
              <VoltButton
                variant="danger"
                disabled={cancelAll.isPending || forceCloseAll.isPending}
                onClick={() => {
                  const action = confirmBulk;
                  setConfirmBulk(null);
                  if (action === "cancel_all") {
                    cancelAll.mutate(undefined, {
                      onSuccess: () => notify("已撤销全部挂单", "全部委托已提交撤单", "amber"),
                      onError: (e) => notify("全撤失败", e instanceof Error ? e.message : "请重试", "bear"),
                    });
                  } else {
                    forceCloseAll.mutate(undefined, {
                      onSuccess: () => notify("全部强平已触发", "持仓平仓命令已送出", "bear"),
                      onError: (e) => notify("强平失败", e instanceof Error ? e.message : "请重试", "bear"),
                    });
                  }
                }}
              >
                {confirmBulk === "force_close_all" ? "确认全部强平" : "确认全部撤单"}
              </VoltButton>
            </>
          }
        >
          <p className="text-[13px] leading-relaxed text-text-2">
            请再次核对当前账户状态；执行结果将通过命令总线和对账系统实时回写。
          </p>
        </ObsidianModal>
      )}

      {/* Broker Order Confirmation Modal */}
      {confirmBrokerOrder && (
        <ObsidianModal
          open
          onClose={() => setConfirmBrokerOrder(false)}
          tone="amber"
          maxWidth="max-w-[420px]"
          title="确认发送证券委托？"
          subtitle="该委托将经由已绑定的券商路由直接提交。"
          footer={
            <>
              <VoltButton variant="secondary" onClick={() => setConfirmBrokerOrder(false)}>
                取消
              </VoltButton>
              <VoltButton
                variant="primary"
                disabled={submitBrokerOrder.isPending}
                onClick={() => {
                  setConfirmBrokerOrder(false);
                  const qtyNum = Number(stkQty);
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
                        notify(
                          "证券委托已提交",
                          `${r.provider ?? ""} ${r.symbol ?? stkSymbol} #${r.order_id ?? ""}`,
                          "bull"
                        );
                      },
                      onError: (err) =>
                        notify("证券委托被拒", err instanceof Error ? err.message : "请检查配置或风控锁", "bear"),
                    }
                  );
                }}
              >
                确认下单
              </VoltButton>
            </>
          }
        >
          <div className="rounded-xl border border-border bg-surface p-3.5 font-mono text-[12.5px] leading-relaxed text-text">
            <div>标的：{stkSymbol.trim().toUpperCase()}</div>
            <div>方向：{stkSide === "buy" ? "买入" : "卖出"}</div>
            <div>
              数量：{stkQty} 股 · {stkType === "limit" ? `限价 ${stkLimit}` : "市价"}
            </div>
          </div>
        </ObsidianModal>
      )}

      {/* Trade Trace Replay Drawer */}
      {traceOpen && (
        <ObsidianDrawer
          open
          onClose={() => setTraceOpen(false)}
          maxWidth="max-w-[820px]"
          eyebrow="TRADE TRACE REPLAY"
          title="决策与成交全链路回放"
          subtitle="K 线信号触发 → 风控门禁判定 → 订单簿与持仓执行还原"
        >
          <ChainReplay />
        </ObsidianDrawer>
      )}
    </div>
  );
}
