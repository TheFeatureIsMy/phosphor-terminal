import { useState } from "react";
import { Activity, ListOrdered, Package } from "lucide-react";
import FuseButton from "@/components/FuseButton";
import HoldButton from "@/components/HoldButton";
import SlideCommit from "@/components/SlideCommit";
import { ChainReplay } from "@/components/trace/ChainReplay";
import { EmptyState } from "@/components/shell/EmptyState";
import { ObsidianDrawer } from "@/components/shell/ObsidianDrawer";
import { PageHeader } from "@/components/shell/PageHeader";
import { VoltButton } from "@/components/shell/VoltButton";
import { VoltCard } from "@/components/shell/VoltCard";
import { WorkbenchFrame } from "@/components/shell/WorkbenchSection";
import { FadeIn } from "@/components/effects/FadeIn";
import {
  useCancelAllOrders,
  useCancelOrder,
  useClosePosition,
  useForceCloseAllPositions,
  useOrdersPositions,
} from "@/lib/hooks";
import { useToast } from "@/lib/toast";
import { cn } from "@/lib/utils";

const fmt2 = (v: number) =>
  v.toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function sideChip(side: string) {
  const k = side.toLowerCase();
  if (k === "long" || k === "buy") return "bg-bull/12 text-bull";
  if (k === "short" || k === "sell") return "bg-bear/12 text-bear";
  return "bg-surface text-text-2";
}

export default function OrdersPositionsPage() {
  const { notify } = useToast();
  const { data } = useOrdersPositions();
  const cancelOrder = useCancelOrder();
  const closePos = useClosePosition();
  const cancelAll = useCancelAllOrders();
  const forceCloseAll = useForceCloseAllPositions();
  const [traceOpen, setTraceOpen] = useState(false);

  const orders = data?.orders ?? [];
  const positions = data?.positions ?? [];

  return (
    <WorkbenchFrame>
      <FadeIn index={0}>
        <PageHeader
          eyebrow="ORDERS & POSITIONS"
          title="订单 / 持仓"
          subtitle={`${positions.length} 持仓 · ${orders.length} 挂单`}
          trailing={
            <div className="flex flex-wrap items-center gap-2.5">
              <VoltButton size="sm" variant="secondary" icon={<Activity />} onClick={() => setTraceOpen(true)}>
                成交溯源回放
              </VoltButton>
              <HoldButton
                size="sm"
                holdTime={750}
                backgroundColor="#1c1917"
                fillColor="#e5a93c"
                textColor="#f5c96e"
                fillTextColor="#08090c"
                doneLabel="已全撤"
                disabled={orders.length === 0 || cancelAll.isPending}
                onHold={() =>
                  cancelAll.mutate(undefined, {
                    onSuccess: () => notify("已撤销全部挂单", "全部委托已提交撤单", "amber"),
                    onError: (e) => notify("全撤失败", e instanceof Error ? e.message : "请重试", "bear"),
                  })
                }
              >
                长按全撤挂单
              </HoldButton>
              <SlideCommit
                label="右滑全部强平"
                doneLabel="强平指令已提交"
                disabled={positions.length === 0 || forceCloseAll.isPending}
                successColor="#ef455a"
                trackColor="#1f1216"
                handleColor="#ef455a"
                width={205}
                onConfirm={async () => {
                  await forceCloseAll.mutateAsync();
                  notify("全部强平已触发", "持仓平仓命令已送出", "bear");
                }}
              />
            </div>
          }
        />
      </FadeIn>

      {/* 持仓 */}
      <FadeIn index={1}>
        <VoltCard spotlight className="overflow-hidden">
          <div className="border-b border-border px-5 py-3.5 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
            开放持仓
          </div>
          {positions.length === 0 ? (
            <EmptyState compact icon={<Package />} title="当前无持仓" description="策略开仓后,持仓与未实现盈亏会实时显示在这里。" />
          ) : (
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b border-border text-left font-mono text-[10px] uppercase tracking-[0.08em] text-text-3">
                  <th className="px-5 py-3 font-medium">标的</th>
                  <th className="px-3 py-3 font-medium">方向</th>
                  <th className="px-3 py-3 font-medium text-right">数量</th>
                  <th className="px-3 py-3 font-medium text-right">均价</th>
                  <th className="px-3 py-3 font-medium text-right">现价</th>
                  <th className="px-3 py-3 font-medium text-right">未实现盈亏</th>
                  <th className="px-3 py-3 font-medium text-right">止损 / 止盈</th>
                  <th className="px-5 py-3 font-medium text-right">操作</th>
                </tr>
              </thead>
              <tbody>
                {positions.map((p) => (
                  <tr key={p.id} className="border-b border-border/50 transition-colors last:border-0 hover:bg-surface-hover">
                    <td className="px-5 py-3 font-semibold text-text">{p.symbol}</td>
                    <td className="px-3 py-3">
                      <span className={cn("rounded-md px-2 py-0.5 text-[11.5px] font-semibold", sideChip(p.side))}>
                        {p.side}
                      </span>
                    </td>
                    <td className="tnum px-3 py-3 text-right font-mono text-text">{p.quantity}</td>
                    <td className="tnum px-3 py-3 text-right font-mono text-text-2">{fmt2(p.avg_entry_price)}</td>
                    <td className="tnum px-3 py-3 text-right font-mono text-text">{fmt2(p.current_price)}</td>
                    <td className={cn("tnum px-3 py-3 text-right font-mono font-semibold", p.unrealized_pnl >= 0 ? "text-bull" : "text-bear")}>
                      {p.unrealized_pnl >= 0 ? "+" : ""}{fmt2(p.unrealized_pnl)}
                      <span className="ml-1 text-[11px] opacity-70">({fmt2(p.unrealized_pnl_pct)}%)</span>
                    </td>
                    <td className="tnum px-3 py-3 text-right font-mono text-[12px] text-text-3">
                      {p.stop_loss ? fmt2(p.stop_loss) : "—"} / {p.take_profit ? fmt2(p.take_profit) : "—"}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <FuseButton
                        size="sm"
                        label="平仓"
                        undoLabel="撤回"
                        doneLabel="已平"
                        fuseColor="#ef455a"
                        onCommit={() => closePos.mutate(p.id)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </VoltCard>
      </FadeIn>

      {/* 挂单 */}
      <FadeIn index={2}>
        <VoltCard spotlight className="overflow-hidden">
          <div className="border-b border-border px-5 py-3.5 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
            待处理订单
          </div>
          {orders.length === 0 ? (
            <EmptyState compact icon={<ListOrdered />} title="当前无挂单" description="限价单、止损单等待成交的订单会显示在这里。" />
          ) : (
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b border-border text-left font-mono text-[10px] uppercase tracking-[0.08em] text-text-3">
                  <th className="px-5 py-3 font-medium">标的</th>
                  <th className="px-3 py-3 font-medium">方向</th>
                  <th className="px-3 py-3 font-medium">类型</th>
                  <th className="px-3 py-3 font-medium text-right">数量</th>
                  <th className="px-3 py-3 font-medium text-right">价格</th>
                  <th className="px-3 py-3 font-medium">状态</th>
                  <th className="px-3 py-3 font-medium">创建时间</th>
                  <th className="px-5 py-3 font-medium text-right">操作</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o.id} className="border-b border-border/50 transition-colors last:border-0 hover:bg-surface-hover">
                    <td className="px-5 py-3 font-semibold text-text">{o.symbol}</td>
                    <td className="px-3 py-3">
                      <span className={cn("rounded-md px-2 py-0.5 text-[11.5px] font-semibold", sideChip(o.side))}>
                        {o.side}
                      </span>
                    </td>
                    <td className="px-3 py-3 font-mono text-text-2">{o.type}</td>
                    <td className="tnum px-3 py-3 text-right font-mono text-text">{o.quantity}</td>
                    <td className="tnum px-3 py-3 text-right font-mono text-text">{o.price ? fmt2(o.price) : "市价"}</td>
                    <td className="px-3 py-3">
                      <span className="rounded-md bg-warn/12 px-2 py-0.5 text-[11.5px] font-semibold text-warn">
                        {o.status}
                      </span>
                    </td>
                    <td className="px-3 py-3 font-mono text-[11px] text-text-3">
                      {o.created_at ? new Date(o.created_at).toLocaleString("zh-CN", { hour12: false }) : "—"}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <FuseButton
                        size="sm"
                        label="撤单"
                        undoLabel="撤销"
                        doneLabel="已撤"
                        fuseColor="#e5a93c"
                        onCommit={() => cancelOrder.mutate(o.id)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </VoltCard>
      </FadeIn>

      {traceOpen && (
        <ObsidianDrawer
          open
          onClose={() => setTraceOpen(false)}
          maxWidth="max-w-[820px]"
          eyebrow="TRADE TRACE REPLAY"
          title="决策与成交全链路回放"
          subtitle="K 线信号触发 → 风控门禁判定 → 订单簿/持仓执行还原"
        >
          <ChainReplay />
        </ObsidianDrawer>
      )}
    </WorkbenchFrame>
  );
}
