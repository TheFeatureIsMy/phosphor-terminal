import { Lock, OctagonX, RefreshCcw, Unlock } from "lucide-react";
import { EmptyState } from "@/components/shell/EmptyState";
import { SymbolIcon } from "@/components/shell/SymbolIcon";
import { VoltButton } from "@/components/shell/VoltButton";
import { VoltCard } from "@/components/shell/VoltCard";
import { FadeIn } from "@/components/effects/FadeIn";
import { formatPrice } from "@/lib/format";
import { useExchangeStops, useStopAction, useStopProtection, useVolatilityLocks } from "@/lib/hooks";
import { useToast } from "@/lib/toast";
import { cn } from "@/lib/utils";

function sideCn(side: string): string {
  const k = side.toLowerCase();
  if (k === "long" || k === "buy") return "做多";
  if (k === "short" || k === "sell") return "做空";
  return side;
}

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
      <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-text-3">
        {tier} · {label}
      </div>
      <div
        className={cn(
          "tnum mt-0.5 font-mono text-[13px] font-bold",
          critical ? "text-bear" : highlight ? "text-accent-text" : "text-text"
        )}
      >
        {value != null ? formatPrice(value) : "—"}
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
    <div className="w-full space-y-4 px-5 py-4 xl:px-7 2xl:px-8">
      <FadeIn index={0}>
        <VoltCard className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface/40 px-5 py-3">
            <span className="text-[13px] font-semibold text-text">
              四级止损水位 ({positions.length} 个持仓)
            </span>
            <span className="text-[11.5px] text-text-3">
              L1 结构 / L2 已知良好 / L3 运行时 / L4 交易所 Reduce-Only
            </span>
          </div>
          {positions.length === 0 ? (
            <EmptyState compact icon={<OctagonX />} title="暂无持仓需要止损保护" description="开放持仓后，四层止损水位与强锁/刷新操作会显示在这里。" />
          ) : (
            <div className="divide-y divide-border/50">
              {positions.map((p) => (
                <div key={p.position_id} className="flex flex-wrap items-center gap-4 px-5 py-4">
                  <div className="flex w-44 items-center gap-2.5">
                    <SymbolIcon symbol={p.symbol} size={24} />
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-text">{p.symbol}</div>
                      <div className="font-mono text-[11px] text-text-3">
                        {sideCn(p.side)} · 入场 {formatPrice(p.entry_price, p.symbol)}
                      </div>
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
                      {formatPrice(p.current_price)}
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

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <FadeIn index={1}>
          <VoltCard className="p-5">
            <div className="mb-3 text-[12.5px] font-semibold text-text">
              波动率保护锁定 ({(volLocks ?? []).length})
            </div>
            {(volLocks ?? []).length === 0 ? (
              <div className="text-[12px] text-text-3">当前无异常波动率锁定持仓。</div>
            ) : (
              <div className="space-y-2 text-[12px]">
                {volLocks!.map((l, i) => {
                  const codes = Array.isArray(l.reason_codes) ? (l.reason_codes as unknown[]).map(String).join(", ") : "";
                  const label = String(l.lock_type ?? l.reason ?? (codes || (l.locked ? "波动率已锁定" : l.status ?? "已锁定")));
                  return (
                    <div key={i} className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-2 font-mono">
                      <span className="inline-flex min-w-0 items-center gap-2 text-text">
                        {l.symbol ? <SymbolIcon symbol={String(l.symbol)} size={18} /> : null}
                        <span className="truncate">{String(l.symbol ?? l.position_id ?? "—")}</span>
                      </span>
                      <span className="shrink-0 text-warn">{label}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </VoltCard>
        </FadeIn>

        <FadeIn index={2}>
          <VoltCard className="p-5">
            <div className="mb-3 text-[12.5px] font-semibold text-text">
              交易所原生 L4 保护委托 ({(exStops ?? []).length})
            </div>
            {(exStops ?? []).length === 0 ? (
              <div className="text-[12px] text-text-3">暂无交易所 Reduce-Only 保护单记录。</div>
            ) : (
              <div className="space-y-2 text-[12px]">
                {exStops!.map((s, i) => {
                  const stopVal = s.exchange_protective_stop ?? s.stop_price;
                  const curVal = s.current_rate ?? s.current_price;
                  return (
                    <div key={i} className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-2 font-mono">
                      <span className="inline-flex min-w-0 items-center gap-2 text-text">
                        {s.symbol ? <SymbolIcon symbol={String(s.symbol)} size={18} /> : null}
                        <span className="truncate">{String(s.symbol ?? "—")}</span>
                      </span>
                      <span className="tnum shrink-0 text-bull">
                        {stopVal != null ? `止损 ${formatPrice(Number(stopVal))}` : String(s.status ?? "已布防")}
                        {curVal != null ? ` · 现价 ${formatPrice(Number(curVal))}` : ""}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </VoltCard>
        </FadeIn>
      </div>
    </div>
  );
}
