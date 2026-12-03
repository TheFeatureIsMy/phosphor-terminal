import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import WarmTooltip from "@/components/WarmTooltip";
import { cn } from "@/lib/utils";

export function ObsidianDrawer({
  open = true,
  onClose,
  eyebrow,
  title,
  subtitle,
  maxWidth = "max-w-[660px]",
  children,
  footer,
}: {
  open?: boolean;
  onClose: () => void;
  eyebrow?: string;
  title?: ReactNode;
  subtitle?: ReactNode;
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
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        className={cn(
          "obsidian-hairline flex h-full w-full flex-col border-l border-white/[0.12] bg-[#0b0e14]/98 text-text shadow-2xl",
          maxWidth
        )}
        onClick={(e) => e.stopPropagation()}
      >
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
              <div className="mt-0.5 text-[12px] text-[#949ba6]">{subtitle}</div>
            )}
          </div>
          <WarmTooltip content="关闭 (ESC)">
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭抽屉"
              className="rounded-lg border border-white/[0.08] bg-[#141821] p-1.5 text-[#949ba6] transition hover:border-white/20 hover:text-white"
            >
              <X className="size-4" />
            </button>
          </WarmTooltip>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>

        {footer && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] bg-[#090b10] px-6 py-4">
            {footer}
          </div>
        )}
      </aside>
    </div>
  );
  return typeof document !== "undefined" ? createPortal(content, document.body) : content;
}
