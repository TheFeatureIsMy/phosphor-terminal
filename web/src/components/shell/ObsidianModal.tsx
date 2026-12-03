import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import AnimatedContent from "@/components/AnimatedContent";
import BorderGlow from "@/components/BorderGlow";
import WarmTooltip from "@/components/WarmTooltip";
import { cn } from "@/lib/utils";

const GLOW_TONES = {
  default: "220 20 65",
  amber: "40 76 57",
  danger: "353 84 60",
  bull: "152 80 43",
} as const;

export function ObsidianModal({
  open = true,
  onClose,
  eyebrow,
  title,
  subtitle,
  tone = "amber",
  maxWidth = "max-w-[480px]",
  children,
  footer,
}: {
  open?: boolean;
  onClose: () => void;
  eyebrow?: string;
  title?: ReactNode;
  subtitle?: ReactNode;
  tone?: keyof typeof GLOW_TONES;
  maxWidth?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const content = (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-md sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={cn("w-full", maxWidth)}
        onClick={(e) => e.stopPropagation()}
      >
        <AnimatedContent trigger="mount" distance={10} duration={0.22} blur={0}>
          <BorderGlow
            glowColor={GLOW_TONES[tone]}
            backgroundColor="#0d1017"
            borderRadius={16}
            glowIntensity={0.9}
          >
            <div className="obsidian-hairline w-full overflow-hidden rounded-[16px] bg-[#0d1017]/95 text-text shadow-modal">
              {(title || eyebrow) && (
                <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] px-6 py-4">
                  <div className="min-w-0">
                    {eyebrow && (
                      <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#e5a93c]">
                        {eyebrow}
                      </div>
                    )}
                    {title && (
                      <div className="mt-0.5 font-display text-[17px] font-bold text-[#eef0f3]">
                        {title}
                      </div>
                    )}
                    {subtitle && (
                      <div className="mt-1 text-[12px] leading-relaxed text-[#949ba6]">
                        {subtitle}
                      </div>
                    )}
                  </div>
                  <WarmTooltip content="关闭 (ESC)">
                    <button
                      type="button"
                      onClick={onClose}
                      aria-label="关闭弹窗"
                      className="rounded-lg border border-white/[0.08] bg-[#141821] p-1.5 text-[#949ba6] transition hover:border-white/20 hover:text-white"
                    >
                      <X className="size-4" />
                    </button>
                  </WarmTooltip>
                </div>
              )}
              <div className="max-h-[75vh] overflow-y-auto px-6 py-5">{children}</div>
              {footer && (
                <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-white/[0.08] bg-[#0a0c11]/80 px-6 py-3.5">
                  {footer}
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
