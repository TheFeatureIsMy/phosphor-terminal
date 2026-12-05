import { useEffect } from "react";
import { createPortal } from "react-dom";
import { Bell, ShieldAlert } from "lucide-react";
import { Link } from "react-router-dom";
import AnimatedContent from "@/components/AnimatedContent";
import BorderGlow from "@/components/BorderGlow";
import StatusMark from "@/components/StatusMark";
import { useGlobalStatus } from "@/lib/hooks";
import { useTheme } from "@/theme/ThemeProvider";

/** 通知下拉面板（结合全局风控与引擎实时状态） */
export function NotificationPopover({ onClose }: { onClose: () => void }) {
  const { isDark } = useTheme();
  const { data: status } = useGlobalStatus();
  const codes = status?.reason_codes ?? [];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const content = (
    <div className="fixed inset-0 z-40" onClick={onClose}>
      <div className="absolute right-6 top-16 w-[340px]" onClick={(e) => e.stopPropagation()}>
        <AnimatedContent trigger="mount" distance={6} duration={0.18} blur={0}>
          <BorderGlow glowColor={codes.length > 0 ? "353 84 60" : "40 76 57"} backgroundColor="var(--card)" borderRadius={14}>
            <div className="obsidian-hairline overflow-hidden rounded-[14px] border border-border bg-card shadow-modal backdrop-blur-md">
              <div className="flex items-center justify-between border-b border-border px-4 py-3">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text">
                  实时系统事件流
                </span>
                <StatusMark
                  status={codes.length > 0 ? "failed" : "done"}
                  size={16}
                  color={codes.length > 0 ? (isDark ? "#ef455a" : "#d92d20") : (isDark ? "#14c878" : "#059669")}
                />
              </div>

              {codes.length > 0 ? (
                <div className="divide-y divide-border/60">
                  {codes.map((c) => (
                    <div key={c} className="flex items-start gap-2.5 px-4 py-3 text-xs">
                      <ShieldAlert className="mt-0.5 size-4 shrink-0 text-bear" />
                      <div className="min-w-0 flex-1">
                        <div className="font-mono font-semibold text-text">{c}</div>
                        <div className="mt-0.5 text-[11px] text-text-2">
                          来自全局遥测总线状态告警
                        </div>
                      </div>
                    </div>
                  ))}
                  <div className="px-4 py-2.5 text-right">
                    <Link
                      to="/risk"
                      onClick={onClose}
                      className="font-mono text-[11px] font-semibold text-accent-text hover:underline"
                    >
                      前往风控中心处理 →
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2.5 py-9">
                  <Bell className="size-6 text-text-3" />
                  <div className="text-[13px] font-medium text-text-2">遥测链路平稳，暂无异常通知</div>
                  <div className="px-8 text-center text-[11.5px] text-text-3">
                    风控拦截、对账漂移与熔断事件会实时推送到这里。
                  </div>
                </div>
              )}
            </div>
          </BorderGlow>
        </AnimatedContent>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(content, document.body) : content;
}
