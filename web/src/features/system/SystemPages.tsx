import { RefreshCw, Server } from "lucide-react";
import CountUp from "@/components/CountUp";
import { PageHeader } from "@/components/shell/PageHeader";
import { VoltButton } from "@/components/shell/VoltButton";
import { VoltCard } from "@/components/shell/VoltCard";
import { FadeIn } from "@/components/effects/FadeIn";
import { useGlobalStatus, useSystemServices } from "@/lib/hooks";
import { cn } from "@/lib/utils";

const SERVICE_META: Record<string, { label: string; desc: string }> = {
  backend: { label: "后端 API", desc: "FastAPI 应用与路由引擎" },
  api: { label: "后端 API", desc: "FastAPI 应用与路由引擎" },
  database: { label: "PostgreSQL / SQLite", desc: "主交易与策略持久化库" },
  db: { label: "PostgreSQL / SQLite", desc: "主交易与策略持久化库" },
  redis: { label: "Redis", desc: "缓存、状态锁与实时流总线" },
  freqtrade: { label: "Freqtrade 引擎", desc: "交易执行容器与策略沙盒" },
  worker: { label: "Worker Queue", desc: "异步回测与命令总线消费者" },
  scheduler: { label: "Scheduler", desc: "全市场定时巡检与风控调度" },
};

function isHealthyStatus(status: string): boolean {
  const s = status.toLowerCase();
  return ["ok", "alive", "healthy", "running", "online", "connected", "local_fallback"].includes(s) || s.endsWith("ms");
}

export function ServiceManagementPage() {
  const { data: globalStatus, refetch: refetchGlobal, isFetching: fetchingGlobal } = useGlobalStatus();
  const { data: liveServices, refetch: refetchServices, isFetching: fetchingServices } = useSystemServices();

  const rows =
    liveServices && liveServices.length > 0
      ? liveServices.map((svc) => {
          const key = String(svc.name ?? "service").toLowerCase();
          const meta = SERVICE_META[key] ?? { label: svc.name, desc: svc.detail ?? "系统组件" };
          const statusText = String(svc.status ?? "unknown");
          const ok = isHealthyStatus(statusText);
          return {
            key,
            label: meta.label,
            desc: svc.detail || meta.desc,
            status: statusText,
            latencyMs: typeof svc.latency_ms === "number" ? svc.latency_ms : null,
            ok,
          };
        })
      : [
          {
            key: "backend",
            label: SERVICE_META.backend.label,
            desc: SERVICE_META.backend.desc,
            status: globalStatus ? "ok" : "unknown",
            latencyMs: null,
            ok: Boolean(globalStatus),
          },
          {
            key: "redis",
            label: SERVICE_META.redis.label,
            desc: SERVICE_META.redis.desc,
            status: globalStatus?.redis_rtt_ms != null ? `${globalStatus.redis_rtt_ms}ms` : "local",
            latencyMs: globalStatus?.redis_rtt_ms ?? null,
            ok: Boolean(globalStatus),
          },
          {
            key: "freqtrade",
            label: SERVICE_META.freqtrade.label,
            desc: SERVICE_META.freqtrade.desc,
            status: globalStatus?.freqtrade_state ?? "standby",
            latencyMs: null,
            ok: isHealthyStatus(globalStatus?.freqtrade_state ?? ""),
          },
        ];

  const healthyCount = rows.filter((r) => r.ok).length;
  const refreshing = fetchingGlobal || fetchingServices;

  return (
    <div className="w-full space-y-4 px-5 py-4 xl:px-7 2xl:px-8">
      <FadeIn index={0}>
        <PageHeader
          eyebrow="SERVICES HEALTH"
          title="服务健康状态"
          subtitle="实时探测后端 API、数据库、Redis、执行引擎与调度进程的真实探针状态。数据源密钥请在「连接」页管理。"
          trailing={
            <VoltButton
              size="sm"
              variant="secondary"
              disabled={refreshing}
              onClick={() => {
                void refetchServices();
                void refetchGlobal();
              }}
            >
              <RefreshCw className={cn("size-3.5", refreshing && "animate-spin")} />
              {refreshing ? "探测中…" : "重新探测"}
            </VoltButton>
          }
        />
      </FadeIn>

      <FadeIn index={1}>
        <VoltCard className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3.5">
            <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-text-2">
              <Server className="size-4 text-accent-text" />
              核心运行服务 ({healthyCount} / {rows.length} 正常)
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-0.5 font-mono text-[11px] text-text-2">
              <span className={cn("size-1.5 rounded-full", healthyCount === rows.length ? "bg-bull" : "bg-warn")} />
              {liveServices && liveServices.length > 0 ? "实时探针 (/api/system/services)" : "基础状态回退"}
            </span>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
            {rows.map((s) => (
              <div
                key={s.key}
                className={cn(
                  "rounded-2xl border bg-surface p-4 transition",
                  s.ok ? "border-bull/25" : "border-bear/30"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className={cn("size-2.5 rounded-full", s.ok ? "bg-bull" : "bg-bear")} />
                    <span className="font-semibold text-text">{s.label}</span>
                  </div>
                  <span
                    className={cn(
                      "rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold",
                      s.ok ? "bg-bull-soft text-bull" : "bg-bear-soft text-bear"
                    )}
                  >
                    {s.status.toUpperCase()}
                  </span>
                </div>
                <div className="mt-1.5 text-[12px] text-text-2">{s.desc}</div>
                {s.latencyMs != null && Number.isFinite(s.latencyMs) && (
                  <div className="tnum mt-2 font-mono text-[11px] text-text-3">
                    探针延迟 <strong className="text-text"><CountUp to={s.latencyMs} from={0} />ms</strong>
                  </div>
                )}
              </div>
            ))}
          </div>
        </VoltCard>
      </FadeIn>
    </div>
  );
}
