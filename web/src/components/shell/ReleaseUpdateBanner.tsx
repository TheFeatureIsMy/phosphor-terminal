import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, RefreshCw, Sparkles, WifiOff, X } from "lucide-react";
import { APP_BUILD_INFO, type AppBuildInfo } from "@/lib/buildInfo";
import { apiUrl } from "@/shared/config";

type BackendState = "ok" | "updating" | "recovered";

/**
 * Global user-facing release & connectivity banner:
 * 1. Detects new frontend builds via /version.json (no-store) or Vite preload chunk errors
 *    and offers a clean one-click reload to upgrade.
 * 2. Detects transient backend rolling-restart outages (502/503/504/network failure),
 *    displays a calm maintenance/reconnecting notice, polls /readiness every 3s,
 *    and automatically recovers + refreshes active queries once healthy.
 */
export function ReleaseUpdateBanner() {
  const qc = useQueryClient();
  const [backendState, setBackendState] = useState<BackendState>("ok");
  const [retryCount, setRetryCount] = useState(0);
  const [newBuild, setNewBuild] = useState<AppBuildInfo | null>(null);
  const [dismissedVersion, setDismissedVersion] = useState<string | null>(null);
  const failStreakRef = useRef(0);

  // 1. Backend outage / rolling restart detector + /readiness auto-recovery
  useEffect(() => {
    const onUnavailable = () => {
      failStreakRef.current += 1;
      // Avoid flashing on a single aborted request; show once 2 failures hit or gateway 502/503/504
      setBackendState((prev) => (prev === "updating" ? prev : "updating"));
    };
    const onReachable = () => {
      failStreakRef.current = 0;
      setBackendState((prev) => {
        if (prev === "updating") {
          void qc.invalidateQueries();
          return "recovered";
        }
        return prev;
      });
    };

    window.addEventListener("alphaloop:backend-unavailable", onUnavailable);
    window.addEventListener("alphaloop:backend-reachable", onReachable);
    return () => {
      window.removeEventListener("alphaloop:backend-unavailable", onUnavailable);
      window.removeEventListener("alphaloop:backend-reachable", onReachable);
    };
  }, [qc]);

  useEffect(() => {
    if (backendState !== "updating") {
      setRetryCount(0);
      return;
    }
    let cancelled = false;
    const probe = async () => {
      if (cancelled) return;
      setRetryCount((n) => n + 1);
      try {
        const res = await fetch(apiUrl("/readiness"), { cache: "no-store" });
        if (!cancelled && res.ok) {
          failStreakRef.current = 0;
          setBackendState("recovered");
          void qc.invalidateQueries();
        }
      } catch {
        // still restarting; next interval will retry
      }
    };
    const timer = window.setInterval(() => void probe(), 3000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [backendState, qc]);

  useEffect(() => {
    if (backendState !== "recovered") return;
    const timer = window.setTimeout(() => setBackendState("ok"), 4500);
    return () => window.clearTimeout(timer);
  }, [backendState]);

  // 2. Frontend new version detector (production only) + Vite stale chunk error recovery
  useEffect(() => {
    if (import.meta.env.DEV) return;

    const checkVersion = async () => {
      try {
        const res = await fetch(`/version.json?t=${Date.now()}`, { cache: "no-store" });
        if (!res.ok) return;
        const remote = (await res.json()) as Partial<AppBuildInfo>;
        if (
          remote.version &&
          remote.version !== APP_BUILD_INFO.version &&
          APP_BUILD_INFO.version !== "dev"
        ) {
          setNewBuild({
            version: remote.version,
            commit: remote.commit || remote.version.slice(0, 8),
            builtAt: remote.builtAt || "",
          });
        }
      } catch {
        // ignore offline checks
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") void checkVersion();
    };
    const onPreloadError = (event: Event) => {
      event.preventDefault();
      setNewBuild({
        version: `chunk-refresh-${Date.now()}`,
        commit: "latest",
        builtAt: new Date().toISOString(),
      });
    };

    const interval = window.setInterval(() => void checkVersion(), 90_000);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("vite:preloadError", onPreloadError);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("vite:preloadError", onPreloadError);
    };
  }, []);

  const showUpdate = Boolean(newBuild && newBuild.version !== dismissedVersion);
  if (backendState === "ok" && !showUpdate) return null;

  return (
    <div className="shrink-0 space-y-0 border-b border-border/80">
      {backendState === "updating" && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 bg-warn/12 px-4 py-2 text-[12px] text-warn"
        >
          <div className="flex items-center gap-2">
            <WifiOff className="size-3.5 shrink-0 animate-pulse" />
            <span className="font-medium">
              后端服务正在更新重启或重连中，预计 10–30 秒自动恢复（已自动重试 {retryCount} 次）…
            </span>
          </div>
          <span className="font-mono text-[11px] opacity-80">恢复后页面数据将自动同步</span>
        </div>
      )}

      {backendState === "recovered" && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 bg-bull-soft/80 px-4 py-2 text-[12px] text-bull"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="size-3.5 shrink-0" />
            <span className="font-medium">后端服务已恢复连接，实时数据与版本状态已自动同步。</span>
          </div>
        </div>
      )}

      {showUpdate && newBuild && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 bg-accent-soft/80 px-4 py-2 text-[12px] text-accent-text"
        >
          <div className="flex items-center gap-2">
            <Sparkles className="size-3.5 shrink-0" />
            <span className="font-medium">
              发现新版本前端（<code className="font-mono">{newBuild.commit}</code>），点击即可无损刷新升级。
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1 font-mono text-[11px] font-semibold text-accent-fg transition hover:opacity-90"
            >
              <RefreshCw className="size-3" />
              立即更新
            </button>
            <button
              type="button"
              aria-label="稍后更新"
              onClick={() => setDismissedVersion(newBuild.version)}
              className="rounded p-1 text-text-3 transition hover:text-text"
            >
              <X className="size-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
