import { Bell, ShieldAlert } from "lucide-react";
import { Link } from "react-router-dom";
import AnimatedContent from "@/components/AnimatedContent";
import BorderGlow from "@/components/BorderGlow";
import StatusMark from "@/components/StatusMark";
import { useGlobalStatus } from "@/lib/hooks";

/** 通知下拉面板（结合全局风控与引擎实时状态） */
export function NotificationPopover({ onClose }: { onClose: () => void }) {
  const { data: status } = useGlobalStatus();
  const codes = status?.reason_codes ?? [];

  return (
    <div className="fixed inset-0 z-40" onClick={onClose}>
      <div className="absolute right-6 top-16 w-[340px]" onClick={(e) => e.stopPropagation()}>
        <AnimatedContent trigger="mount" distance={6} duration={0.18} blur={0}>
          <BorderGlow glowColor={codes.length > 0 ? "353 84 60" : "40 76 57"} backgroundColor="#0d1017" borderRadius={14}>
            <div className="obsidian-hairline overflow-hidden rounded-[14px] bg-[#0d1017]/95 shadow-modal backdrop-blur-md">
              <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#eef0f3]">
                  实时系统事件流
                </span>
                <StatusMark
                  status={codes.length > 0 ? "failed" : "done"}
                  size={16}
                  color={codes.length > 0 ? "#ef455a" : "#14c878"}
                />
              </div>

              {codes.length > 0 ? (
                <div className="divide-y divide-white/[0.06]">
                  {codes.map((c) => (
                    <div key={c} className="flex items-start gap-2.5 px-4 py-3 text-xs">
                      <ShieldAlert className="mt-0.5 size-4 shrink-0 text-[#ef455a]" />
                      <div className="min-w-0 flex-1">
                        <div className="font-mono font-semibold text-[#eef0f3]">{c}</div>
                        <div className="mt-0.5 text-[11px] text-[#949ba6]">
                          来自全局遥测总线状态告警
                        </div>
                      </div>
                    </div>
                  ))}
                  <div className="px-4 py-2.5 text-right">
                    <Link
                      to="/risk"
                      onClick={onClose}
                      className="font-mono text-[11px] font-semibold text-[#e5a93c] hover:underline"
                    >
                      前往风控中心处理 →
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2.5 py-9">
                  <Bell className="size-6 text-[#6b7280]" />
                  <div className="text-[13px] font-medium text-[#cbd5e1]">遥测链路平稳，暂无异常通知</div>
                  <div className="px-8 text-center text-[11.5px] text-[#6b7280]">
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
}
