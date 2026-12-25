import { useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { X } from "lucide-react";
import { useDialogFocus } from "@/lib/useDialogFocus";
import { useTheme } from "@/theme/ThemeProvider";
import { cn } from "@/lib/utils";

type ModalTone = "default" | "amber" | "danger" | "bull";

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

export function ObsidianModal({
  open = true,
  onClose,
  eyebrow,
  title,
  subtitle,
  tone = "default",
  maxWidth = "max-w-[480px]",
  children,
  footer,
}: {
  open?: boolean;
  onClose: () => void;
  eyebrow?: string;
  title?: ReactNode;
  subtitle?: ReactNode;
  tone?: ModalTone;
  maxWidth?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const backdropMouseDownRef = useRef(false);
  const titleId = useId();
  const reduce = useReducedMotion();
  const { isDark } = useTheme();
  useDialogFocus(open, panelRef, onClose);

  const accentBorder =
    tone === "danger"
      ? "border-bear/55"
      : tone === "bull"
        ? "border-bull/55"
        : tone === "amber"
          ? "volt-border-card"
          : "border-border-hover";

  const content = (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduce ? 0.05 : 0.16, ease: "easeOut" }}
          className={cn(
            "fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-[3px] sm:p-6",
            isDark ? "bg-black/60" : "bg-ink-cta/25"
          )}
          onMouseDown={(e) => {
            backdropMouseDownRef.current = e.target === e.currentTarget;
          }}
          onClick={(e) => {
            if (backdropMouseDownRef.current && e.target === e.currentTarget) onClose();
            backdropMouseDownRef.current = false;
          }}
        >
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={title ? titleId : undefined}
            tabIndex={-1}
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.98 }}
            animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.98 }}
            transition={{ duration: reduce ? 0.05 : 0.2, ease: EASE_OUT_EXPO }}
            className={cn("w-full outline-none", maxWidth)}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={cn("w-full overflow-hidden rounded-[14px] border bg-card text-text shadow-modal", accentBorder)}>
              {(title || eyebrow) && (
                <div className="flex items-start justify-between gap-3 border-b border-border px-6 py-4">
                  <div className="min-w-0">
                    {eyebrow && (
                      <div className="volt-eyebrow text-accent-text">
                        {eyebrow}
                      </div>
                    )}
                    {title && (
                      <div id={titleId} className="mt-1 font-display text-[18px] font-extrabold tracking-tight text-text">
                        {title}
                      </div>
                    )}
                    {subtitle && (
                      <div className="mt-1 text-[12.5px] leading-relaxed text-text-2">{subtitle}</div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="关闭弹窗"
                    title="关闭 (ESC)"
                    className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-[8px] border border-border bg-surface text-text-2 transition-colors hover:border-border-hover hover:text-text"
                  >
                    <X className="size-4" />
                  </button>
                </div>
              )}
              <div className="max-h-[75vh] overflow-y-auto px-6 py-5">{children}</div>
              {footer && (
                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border bg-surface px-6 py-3.5">
                  {footer}
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
  return typeof document !== "undefined" ? createPortal(content, document.body) : content;
}
