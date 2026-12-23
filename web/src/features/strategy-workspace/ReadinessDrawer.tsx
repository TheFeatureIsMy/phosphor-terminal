import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, GitBranch, RefreshCcw, ShieldCheck, X } from "lucide-react";
import { useLiveReadiness } from "@/lib/hooks";
import { cn } from "@/lib/utils";

const GROUP_LABELS: Record<string, string> = {
  mode: "运行模式",
  strategy: "策略门禁",
  capital: "资金池",
  risk: "风控防线",
  system: "系统状态",
  execution: "执行通道",
};

function statusDot(status: string): { dot: string; text: string } {
  const k = status.toLowerCase();
  if (k === "healthy" || k === "pass" || k === "ok") return { dot: "bg-bull", text: "text-bull" };
  if (k === "warning") return { dot: "bg-warn", text: "text-warn" };
  return { dot: "bg-bear", text: "text-bear" };
}

export function ReadinessDrawer({
  open,
  strategyId,
  strategyName,
  onClose,
}: {
  open: boolean;
  strategyId: string | null;
  strategyName?: string;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const { data, isFetching, refetch } = useLiveReadiness({
    mode: "live_small",
    strategy_id: strategyId ?? "",
  });

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const checks = data?.checks ?? [];
  const groups = [...new Set(checks.map((c) => c.group))];
  const passed = checks.filter((c) => ["healthy", "pass", "ok"].includes(c.status.toLowerCase())).length;
  const ready = data?.state === "READY";

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="策略体检与上线门禁"
        className="flex h-full w-full max-w-[460px] flex-col border-l border-border bg-card shadow-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <ShieldCheck className={cn("size-4", ready ? "text-bull" : "text-accent-text")} />
              <h2 className="truncate font-display text-[16px] font-bold text-text">
                体检与实盘准入
              </h2>
            </div>
            {strategyName && (
              <div className="mt-0.5 truncate text-[12px] text-text-3">{strategyName}</div>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void refetch()}
              aria-label="刷新门禁"
              className="grid size-8 place-items-center rounded-lg text-text-2 transition-colors hover:bg-surface hover:text-text"
            >
              <RefreshCcw className={cn("size-3.5", isFetching && "animate-spin")} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭抽屉"
              className="grid size-8 place-items-center rounded-lg text-text-2 transition-colors hover:bg-surface hover:text-text"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {/* Score Header */}
          <div className="flex items-center justify-between rounded-xl border border-border bg-surface/60 px-4 py-3.5">
            <div>
              <div className="text-[11.5px] text-text-3">门禁通过率</div>
              <div className="tnum mt-1 font-display text-[22px] font-bold text-text">
                {passed} / {checks.length || 11}
              </div>
            </div>
            <span
              className={cn(
                "rounded-full px-3 py-1 text-[11.5px] font-semibold",
                ready ? "bg-bull/15 text-bull" : "bg-bear/15 text-bear",
              )}
            >
              {ready ? "满足实盘准入" : data?.grand_status || "未就绪"}
            </span>
          </div>

          {/* Grouped Gate List */}
          <div className="space-y-4">
            {groups.map((g) => (
              <div key={g} className="space-y-1.5">
                <div className="text-[11px] font-semibold text-text-3">
                  {GROUP_LABELS[g] ?? g}
                </div>
                <div className="divide-y divide-border/50 rounded-xl border border-border bg-surface/40 px-3.5">
                  {checks
                    .filter((c) => c.group === g)
                    .map((c) => {
                      const tone = statusDot(c.status);
                      return (
                        <div key={c.key} className="flex items-center justify-between gap-3 py-2.5">
                          <div className="flex min-w-0 items-center gap-2">
                            <span className={cn("size-1.5 shrink-0 rounded-full", tone.dot)} />
                            <span className="truncate text-[12.5px] text-text-2">{c.label}</span>
                          </div>
                          <span className={cn("tnum shrink-0 font-mono text-[11.5px] font-semibold", tone.text)}>
                            {c.value || c.status}
                          </span>
                        </div>
                      );
                    })}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Bottom Contextual Shortcuts */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-surface/40 px-5 py-3.5">
          <button
            type="button"
            onClick={() => {
              onClose();
              navigate("/factory?tab=evolve&sub=clusters");
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3.5 py-1.5 text-[12px] font-semibold text-text-2 hover:text-text"
          >
            <GitBranch className="size-3.5 text-accent-text" />
            失败聚类与补丁
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              navigate("/factory?tab=readiness");
            }}
            className="inline-flex items-center gap-1.5 rounded-full bg-accent px-4 py-1.5 text-[12px] font-bold text-on-accent hover:brightness-105"
          >
            进入完整实盘授权
            <ArrowRight className="size-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
