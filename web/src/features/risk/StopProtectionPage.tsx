import { Lock, OctagonX, RefreshCcw, Unlock } from "lucide-react";
import { EmptyState } from "@/components/shell/EmptyState";
import { PageHeader } from "@/components/shell/PageHeader";
import { VoltButton } from "@/components/shell/VoltButton";
import { VoltCard } from "@/components/shell/VoltCard";
import { FadeIn } from "@/components/effects/FadeIn";
import { useExchangeStops, useStopAction, useStopProtection, useVolatilityLocks } from "@/lib/hooks";
import { useToast } from "@/lib/toast";
import { cn } from "@/lib/utils";

const fmt2 = (v: number) =>
  v.toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function StopCell({
  tier,
  label,
  value,
  highlight,
  critical,
}: {
  tier: string;
  label: string;
  value: number | null;
  highlight?: boolean;
  critical?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-lg border px-3 py-2",
        critical
          ? "border-bear/45 bg-bear-soft"
          : highlight
          ? "border-accent/40 bg-accent-soft"
          : "border-border bg-surface"
      )}
    >
      <div className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-text-3">
        {tier} · {label}
      </div>
      <div
        className={cn(
          "tnum mt-0.5 font-mono text-[13px] font-bold",
          critical ? "text-bear" : highlight ? "text-accent-text" : "text-text"
        )}
      >
        {value != null ? fmt2(value) : "—"}
      </div>
    </div>
  );
}

export default function StopProtectionPage() {
  const { notify } = useToast();
  const { data } = useStopProtection();
  const { data: volLocks } = useVolatilityLocks();
  const { data: exStops } = useExchangeStops();
  const stopAction = useStopAction();

  const positions = data?.positions ?? [];

  const act = (positionId: string, action: "refresh" | "force-lock" | "release-lock", label: string) => {
    stopAction.mutate(
      { positionId, action },
      {
        onSuccess: () => notify("止损指令已执行", `${positionId} · ${label}`, "bull"),
        onError: (e) => notify("操作失败", e instanceof Error ? e.message : "请重试", "bear"),
      }
    );
  };

  return (
    <div className="w-full space-y-3.5 px-5 py-3.5 xl:px-7 2xl:px-8">
      <FadeIn index={0}>
        <PageHeader
          eyebrow="STOP PROTECTION"
          title="止损保护"
          subtitle={`${positions.length} 个持仓的四层止损水位 · L1 结构 / L2 已知良好 / L3 运行时 / L4 交易所 Reduce-Only`}
        />
      </FadeIn>

      <FadeIn index={1}>
        <VoltCard spotlight className="overflow-hidden">
          {positions.length === 0 ? (
            <EmptyState compact icon={<OctagonX />} title="暂无持仓需要止损保护" description="开放持仓后,四层止损水位与强锁/刷新操作会显示在这里。" />
          ) : (
            <div className="divide-y divide-border/50">
              {positions.map((p) => (
                <div key={p.position_id} className="flex flex-wrap items-center gap-4 px-5 py-4">
                  <div className="w-36">
                    <div className="font-semibold text-text">{p.symbol}</div>
                    <div className="font-mono text-[11px] text-text-3">
                      {p.side} · 入场 {fmt2(p.entry_price)}
                    </div>
                  </div>
                  <div className="grid flex-1 grid-cols-2 gap-2.5 lg:grid-cols-4">
                    <StopCell tier="L1 RAW" label="结构止损" value={p.stops.raw_structure_stop} />
                    <StopCell tier="L2 LKG" label="已知良好" value={p.stops.last_known_good_stop} />
                    <StopCell tier="L3 SECURE" label="运行时" value={p.stops.secure_runtime_stop} highlight />
                    <StopCell tier="L4 CEX" label="交易所保护" value={p.stops.exchange_protective_stop} critical />
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="tnum mr-2 font-mono text-[13px] font-semibold text-text">
                      {fmt2(p.current_price)}
                    </span>
                    <VoltButton size="sm" variant="secondary" icon={<RefreshCcw />} onClick={() => act(p.position_id, "refresh", "刷新保护单")}>
                      刷新
                    </VoltButton>
                    {p.stops.volatility_locked ? (
                      <VoltButton size="sm" variant="secondary" icon={<Unlock />} onClick={() => act(p.position_id, "release-lock", "解除锁定")}>
                        解锁
                      </VoltButton>
                    ) : (
                      <VoltButton size="sm" variant="danger" icon={<Lock />} onClick={() => act(p.position_id, "force-lock", "强制锁定")}>
                        强锁
                      </VoltButton>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </VoltCard>
      </FadeIn>

      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
        <FadeIn index={2}>
          <VoltCard spotlight className="p-5">
            <div className="mb-3 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
              波动率保护锁定 ({(volLocks ?? []).length})
            </div>
            {(volLocks ?? []).length === 0 ? (
              <div className="text-xs text-text-3">当前无异常波动率锁定持仓。</div>
            ) : (
              <div className="space-y-2 text-xs">
                {volLocks!.map((l, i) => (
                  <div key={i} className="flex justify-between rounded-lg border border-border bg-surface px-3 py-2 font-mono">
                    <span className="text-text">{String(l.symbol ?? l.position_id ?? "—")}</span>
                    <span className="text-warn">{String(l.reason ?? l.status ?? "LOCKED")}</span>
                  </div>
                ))}
              </div>
            )}
          </VoltCard>
        </FadeIn>

        <FadeIn index={3}>
          <VoltCard spotlight className="p-5">
            <div className="mb-3 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
              交易所原生 L4 保护委托 ({(exStops ?? []).length})
            </div>
            {(exStops ?? []).length === 0 ? (
              <div className="text-xs text-text-3">暂无交易所 Reduce-Only 保护单记录。</div>
            ) : (
              <div className="space-y-2 text-xs">
                {exStops!.map((s, i) => (
                  <div key={i} className="flex justify-between rounded-lg border border-border bg-surface px-3 py-2 font-mono">
                    <span className="text-text">{String(s.symbol ?? "—")}</span>
                    <span className="text-bull">{String(s.stop_price ?? s.status ?? "ARMED")}</span>
                  </div>
                ))}
              </div>
            )}
          </VoltCard>
        </FadeIn>
      </div>
    </div>
  );
}
