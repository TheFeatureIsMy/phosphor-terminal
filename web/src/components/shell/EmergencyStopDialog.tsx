import { useState } from "react";
import { OctagonAlert } from "lucide-react";
import HoldButton from "@/components/HoldButton";
import { ObsidianModal } from "./ObsidianModal";
import { api } from "@/lib/api";

/** 紧急停止确认弹窗: 遮罩 + BorderGlow 危险外框 + HoldButton 长按提交 /api/v2/emergency/stop */
export function EmergencyStopDialog({ onClose }: { onClose: () => void }) {
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");

  const confirm = async () => {
    setState("sending");
    try {
      await api.post("/api/v2/emergency/stop", {});
      setState("done");
      window.setTimeout(onClose, 1200);
    } catch {
      setState("error");
    }
  };

  return (
    <ObsidianModal
      open
      onClose={onClose}
      tone="danger"
      maxWidth="max-w-[440px]"
      eyebrow="SAFETY FIREWALL · L4"
      title={
        <span className="flex items-center gap-2">
          <OctagonAlert className="size-5 text-[#ef455a]" />
          确认紧急停止？
        </span>
      }
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/10 bg-[#141821] px-4 py-2 text-[13px] font-medium text-[#949ba6] transition hover:text-white"
          >
            取消
          </button>
          <HoldButton
            size="md"
            holdTime={900}
            backgroundColor="#261217"
            fillColor="#ef455a"
            textColor="#fda4af"
            fillTextColor="#ffffff"
            doneLabel="已执行紧急停止"
            disabled={state === "sending" || state === "done"}
            onHold={confirm}
          >
            {state === "sending" ? "执行中…" : "长按确认紧急停止"}
          </HoldButton>
        </>
      }
    >
      <p className="text-[13px] leading-relaxed text-[#949ba6]">
        将立即停止所有运行中的策略、撤销全部挂单，并锁定账户进入安全状态。此操作需要人工解除锁定后才能恢复交易。
      </p>

      {state === "done" && (
        <div className="mt-4 rounded-lg border border-bull/25 bg-bull/12 px-3 py-2 text-[12.5px] font-semibold text-bull">
          已执行紧急停止
        </div>
      )}
      {state === "error" && (
        <div className="mt-4 rounded-lg border border-bear/25 bg-bear/12 px-3 py-2 text-[12.5px] font-semibold text-bear">
          执行失败，请检查后端连接后重试
        </div>
      )}
    </ObsidianModal>
  );
}
