import { useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { X } from "lucide-react";
import BorderGlow from "@/components/BorderGlow";
import WarmTooltip from "@/components/WarmTooltip";
import { useDialogFocus } from "@/lib/useDialogFocus";
import { useTheme } from "@/theme/ThemeProvider";
import { cn } from "@/lib/utils";

const GLOW_TONES = {
  default: "220 20 65",
  amber: "40 76 57",
  danger: "353 84 60",
  bull: "152 80 43",
} as const;

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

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
  const panelRef = useRef<HTMLDivElement>(null);
  const backdropMouseDownRef = useRef(false);
  const titleId = useId();
  const reduce = useReducedMotion();
  const { isDark } = useTheme();
  useDialogFocus(open, panelRef, onClose);

  const content = (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduce ? 0.05 : 0.16, ease: "easeOut" }}
          className={cn(
            "fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-md sm:p-6",
            isDark ? "bg-black/65" : "bg-slate-900/22"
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
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.97 }}
            animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: reduce ? 0.05 : 0.22, ease: EASE_OUT_EXPO }}
            className={cn("w-full outline-none", maxWidth)}
            onClick={(e) => e.stopPropagation()}
          >
            <BorderGlow
              glowColor={GLOW_TONES[tone]}
              backgroundColor="var(--card)"
              borderRadius={16}
              glowIntensity={0.9}
            >
              <div className="obsidian-hairline w-full overflow-hidden rounded-[16px] bg-card text-text shadow-modal">
                {(title || eyebrow) && (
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
                        <div className="mt-1 text-[12px] leading-relaxed text-text-2">
                          {subtitle}
                        </div>
                      )}
                    </div>
                    <WarmTooltip content="关闭 (ESC)">
                      <button
                        type="button"
                        onClick={onClose}
                        aria-label="关闭弹窗"
                        className="cursor-pointer rounded-lg border border-border bg-surface p-1.5 text-text-2 transition hover:border-border-hover hover:text-text"
                      >
                        <X className="size-4" />
                      </button>
                    </WarmTooltip>
                  </div>
                )}
                <div className="max-h-[75vh] overflow-y-auto px-6 py-5">{children}</div>
                {footer && (
                  <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-border bg-surface/80 px-6 py-3.5">
                    {footer}
                  </div>
                )}
              </div>
            </BorderGlow>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
  return typeof document !== "undefined" ? createPortal(content, document.body) : content;
}
