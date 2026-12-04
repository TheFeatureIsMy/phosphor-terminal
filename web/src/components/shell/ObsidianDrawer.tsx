import { useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { X } from "lucide-react";
import WarmTooltip from "@/components/WarmTooltip";
import { useDialogFocus } from "@/lib/useDialogFocus";
import { cn } from "@/lib/utils";

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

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
  const asideRef = useRef<HTMLElement>(null);
  const titleId = useId();
  const reduce = useReducedMotion();
  useDialogFocus(open, asideRef, onClose);

  const content = (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduce ? 0.05 : 0.18, ease: "easeOut" }}
          className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.aside
            ref={asideRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={title ? titleId : undefined}
            tabIndex={-1}
            initial={reduce ? { opacity: 0 } : { x: 40, opacity: 0 }}
            animate={reduce ? { opacity: 1 } : { x: 0, opacity: 1 }}
            exit={reduce ? { opacity: 0 } : { x: 32, opacity: 0 }}
            transition={{ duration: reduce ? 0.05 : 0.24, ease: EASE_OUT_EXPO }}
            className={cn(
              "obsidian-hairline flex h-full w-full flex-col border-l border-white/[0.12] bg-[#0b0e14]/98 text-text shadow-2xl outline-none",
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
                  <div id={titleId} className="mt-0.5 font-display text-[17px] font-bold text-[#eef0f3]">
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
                  className="cursor-pointer rounded-lg border border-white/[0.08] bg-[#141821] p-1.5 text-[#949ba6] transition hover:border-white/20 hover:text-white"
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
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
  return typeof document !== "undefined" ? createPortal(content, document.body) : content;
}
