import { useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { X } from "lucide-react";
import WarmTooltip from "@/components/WarmTooltip";
import { useDialogFocus } from "@/lib/useDialogFocus";
import { useTheme } from "@/theme/ThemeProvider";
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
  const { isDark } = useTheme();
  useDialogFocus(open, asideRef, onClose);

  const content = (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduce ? 0.05 : 0.18, ease: "easeOut" }}
          className={cn(
            "fixed inset-0 z-50 flex justify-end backdrop-blur-sm",
            isDark ? "bg-black/60" : "bg-slate-900/22"
          )}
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
              "obsidian-hairline flex h-full w-full flex-col border-l border-border bg-card text-text shadow-modal outline-none",
              maxWidth
            )}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-border px-6 py-4">
              <div className="min-w-0">
                {eyebrow && (
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-accent-text">
                    {eyebrow}
                  </div>
                )}
                {title && (
                  <div id={titleId} className="mt-0.5 font-display text-[17px] font-bold text-text">
                    {title}
                  </div>
                )}
                {subtitle && (
                  <div className="mt-0.5 text-[12px] text-text-2">{subtitle}</div>
                )}
              </div>
              <WarmTooltip content="关闭 (ESC)">
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="关闭抽屉"
                  className="cursor-pointer rounded-lg border border-border bg-surface p-1.5 text-text-2 transition hover:border-border-hover hover:text-text"
                >
                  <X className="size-4" />
                </button>
              </WarmTooltip>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>

            {footer && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-bg px-6 py-4">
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
