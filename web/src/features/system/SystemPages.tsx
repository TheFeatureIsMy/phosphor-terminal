import { GitCommitHorizontal, RefreshCw, Rocket, Server } from "lucide-react";
import CountUp from "@/components/CountUp";
import { PageHeader } from "@/components/shell/PageHeader";
import { VoltButton } from "@/components/shell/VoltButton";
import { VoltCard } from "@/components/shell/VoltCard";
import { FadeIn } from "@/components/effects/FadeIn";
import { APP_BUILD_INFO } from "@/lib/buildInfo";
import { useGlobalStatus, useReleaseStatus, useSystemServices } from "@/lib/hooks";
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

const RELEASE_STATE_META: Record<string, { label: string; tone: string }> = {
  healthy: { label: "运行稳定", tone: "border-bull/30 bg-bull-soft text-bull" },
  deploying: { label: "正在部署", tone: "border-accent/40 bg-accent-soft text-accent-text" },
  rolling_back: { label: "自动回滚中", tone: "border-warn/40 bg-warn/15 text-warn" },
  rolled_back: { label: "已自动回滚", tone: "border-warn/40 bg-warn/15 text-warn" },
  failed: { label: "发布异常", tone: "border-bear/40 bg-bear-soft text-bear" },
};

function isHealthyStatus(status: string): boolean {
  const s = status.toLowerCase();
  return ["ok", "alive", "healthy", "running", "online", "connected", "local_fallback"].includes(s) || s.endsWith("ms");
}

function formatUptime(seconds?: number): string {
  if (!seconds || seconds < 60) return `${seconds ?? 0}s`;
  const mins = Math.floor(seconds / 60);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hours < 24) return `${hours}h ${remMins}m`;
  const days = Math.floor(hours / 24);
  return `${days}d ${hours % 24}h`;
}

function formatShortTime(iso?: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("zh-CN", {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  } catch {
    return iso;
  }
}

export function ServiceManagementPage() {
  const { data: globalStatus, refetch: refetchGlobal, isFetching: fetchingGlobal } = useGlobalStatus();
  const { data: liveServices, refetch: refetchServices, isFetching: fetchingServices } = useSystemServices();
  const { data: releaseStatus, refetch: refetchRelease, isFetching: fetchingRelease } = useReleaseStatus();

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
  const refreshing = fetchingGlobal || fetchingServices || fetchingRelease;
  const relMeta = RELEASE_STATE_META[releaseStatus?.state ?? "healthy"] ?? RELEASE_STATE_META.healthy;
  const relPct = Math.min(100, Math.max(0, releaseStatus?.progress_pct ?? 100));

  return (
    <div className="w-full space-y-4 px-5 py-4 xl:px-7 2xl:px-8">
      <FadeIn index={0}>
        <PageHeader
          eyebrow="SERVICES & RELEASE OBSERVABILITY"
          title="服务健康与版本发布状态"
          subtitle="实时探测核心服务探针，展示当前前后端线上版本、发布进度、自动回滚状态与最近部署记录。"
          trailing={
            <VoltButton
              size="sm"
              variant="secondary"
              disabled={refreshing}
              onClick={() => {
                void refetchServices();
                void refetchGlobal();
                void refetchRelease();
              }}
            >
              <RefreshCw className={cn("size-3.5", refreshing && "animate-spin")} />
              {refreshing ? "探测中…" : "重新探测"}
            </VoltButton>
          }
        />
      </FadeIn>

      {/* Release & Deployment Progress Card */}
      <FadeIn index={1}>
        <VoltCard className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3.5">
            <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-text-2">
              <Rocket className="size-4 text-accent-text" />
              线上版本与发布进度
            </div>
            <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold", relMeta.tone)}>
              {relMeta.label} · {relPct}%
            </span>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="rounded-xl border border-border bg-surface p-3.5">
              <div className="font-mono text-[11px] text-text-3">前端版本（Cloudflare Pages）</div>
              <div className="mt-1 flex items-center gap-1.5 font-mono text-[14px] font-semibold text-text">
                <GitCommitHorizontal className="size-4 text-accent-text" />
                <span>sha-{APP_BUILD_INFO.commit}</span>
              </div>
              <div className="mt-1 font-mono text-[11px] text-text-3">
                构建时间：{formatShortTime(APP_BUILD_INFO.builtAt)}
              </div>
            </div>

            <div className="rounded-xl border border-border bg-surface p-3.5">
              <div className="font-mono text-[11px] text-text-3">后端镜像（阿里云吉隆坡）</div>
              <div className="mt-1 flex items-center gap-1.5 font-mono text-[14px] font-semibold text-text">
                <GitCommitHorizontal className="size-4 text-bull" />
                <span className="truncate">{releaseStatus?.backend_tag ?? "local"}</span>
              </div>
              <div className="mt-1 font-mono text-[11px] text-text-3">
                本次运行时长：{formatUptime(releaseStatus?.uptime_seconds)} · v{releaseStatus?.app_version ?? "2.5.0"}
              </div>
            </div>

            <div className="rounded-xl border border-border bg-surface p-3.5">
              <div className="flex items-center justify-between font-mono text-[11px] text-text-3">
                <span>最近发布阶段</span>
                <span>{releaseStatus?.phase ?? "running"}</span>
              </div>
              <div className="mt-1.5 text-[12.5px] font-medium text-text">
                {releaseStatus?.message ?? "当前服务运行正常"}
              </div>
              <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-card">
                <div
                  className={cn(
                    "h-full rounded-full transition-all duration-300",
                    releaseStatus?.state === "failed"
                      ? "bg-bear"
                      : releaseStatus?.state === "rolled_back" || releaseStatus?.state === "rolling_back"
                      ? "bg-warn"
                      : releaseStatus?.state === "deploying"
                      ? "bg-accent"
                      : "bg-bull"
                  )}
                  style={{ width: `${relPct}%` }}
                />
              </div>
            </div>
          </div>

          {(releaseStatus?.history?.length ?? 0) > 0 && (
            <div className="mt-4 space-y-1.5 border-t border-border/80 pt-3.5">
              <div className="font-mono text-[11px] text-text-3">最近发布记录（含自动回滚追踪）</div>
              <div className="space-y-1.5">
                {releaseStatus!.history.slice(0, 5).map((item, idx) => {
                  const st = RELEASE_STATE_META[item.state] ?? RELEASE_STATE_META.healthy;
                  const tag = item.target_image.includes(":")
                    ? item.target_image.split(":").pop()
                    : item.target_image;
                  return (
                    <div
                      key={`${item.finished_at ?? idx}-${tag}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-surface/50 px-3 py-2 font-mono text-[11.5px]"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-semibold", st.tone)}>
                          {st.label}
                        </span>
                        <span className="font-semibold text-text">{tag}</span>
                        <span className="truncate text-text-2">{item.message ?? ""}</span>
                      </div>
                      <span className="shrink-0 text-text-3">{formatShortTime(item.finished_at)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </VoltCard>
      </FadeIn>

      <FadeIn index={2}>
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
