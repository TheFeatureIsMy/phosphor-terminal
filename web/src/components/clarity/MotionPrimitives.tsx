import { useEffect, useId, useRef, useState, type ComponentType, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Smoothly interpolated financial figure (Coinbase / Wealthfront style).
 * Uses Plus Jakarta Sans + tabular-nums by default (NOT monospace) for crisp display numbers.
 */
export function AnimatedNumber({
  value,
  decimals = 2,
  prefix = "",
  suffix = "",
  showSign = false,
  formatLocale = false,
  duration = 320,
  className,
}: {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  showSign?: boolean;
  formatLocale?: boolean;
  duration?: number;
  className?: string;
}) {
  const [display, setDisplay] = useState(value);
  const prevRef = useRef(value);

  useEffect(() => {
    const from = prevRef.current;
    const to = value;
    if (!Number.isFinite(to)) return;
    if (from === to) {
      setDisplay(to);
      return;
    }

    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced || duration <= 0) {
      prevRef.current = to;
      setDisplay(to);
      return;
    }

    let rafId = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      // cubic-bezier(0.22, 1, 0.36, 1) ease-out quint-like
      const eased = 1 - Math.pow(1 - t, 3);
      const cur = from + (to - from) * eased;
      setDisplay(cur);
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        prevRef.current = to;
        setDisplay(to);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [value, duration]);

  const abs = Math.abs(display);
  const formatted = formatLocale
    ? abs.toLocaleString(undefined, {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })
    : abs.toFixed(decimals);
  const sign = display < 0 ? "-" : showSign && display > 0 ? "+" : "";

  return (
    <span className={cn("tnum", className)}>
      {sign}
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}

/**
 * Smooth flat spring-animated pill segment switcher using motion layoutId.
 */
export function SpringPillTabs<T extends string>({
  items,
  value,
  onChange,
  size = "md",
  className,
}: {
  items: ReadonlyArray<{
    id: T;
    label: ReactNode;
    icon?: ComponentType<{ className?: string }>;
    badge?: string | number;
  }>;
  value: T;
  onChange: (next: T) => void;
  size?: "sm" | "md";
  className?: string;
}) {
  const uid = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  return (
    <div
      role="tablist"
      className={cn(
        "cyber-control inline-flex items-center gap-0.5 rounded-[8px] border border-border bg-card p-[3px] font-sans",
        className
      )}
    >
      {items.map((item, idx) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            ref={(el) => {
              tabRefs.current[idx] = el;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            data-motion="true"
            onClick={() => onChange(item.id)}
            onKeyDown={(e) => {
              if (e.key !== "ArrowRight" && e.key !== "ArrowLeft" && e.key !== "Home" && e.key !== "End") return;
              e.preventDefault();
              const nextIdx =
                e.key === "Home"
                  ? 0
                  : e.key === "End"
                  ? items.length - 1
                  : (idx + (e.key === "ArrowRight" ? 1 : -1) + items.length) % items.length;
              onChange(items[nextIdx].id);
              tabRefs.current[nextIdx]?.focus();
            }}
            className={cn(
              "relative z-10 inline-flex items-center justify-center gap-1.5 rounded-[6px] transition-colors whitespace-nowrap",
              size === "sm" ? "px-3 py-1 text-[12px]" : "px-3.5 py-1.5 text-[12.5px]",
              active ? "font-display font-bold text-on-nav-sel" : "font-semibold text-text-2 hover:bg-surface hover:text-text"
            )}
          >
            {active && (
              <motion.span
                layoutId={`spring-pill-${uid}`}
                transition={{ type: "spring", stiffness: 500, damping: 36 }}
                className="cyber-tab-active absolute inset-0 -z-10 rounded-[6px] bg-nav-sel shadow-card"
              />
            )}
            {item.icon && <item.icon className="size-3.5 shrink-0" aria-hidden="true" />}
            <span>{item.label}</span>
            {item.badge !== undefined && (
              <span
                className={cn(
                  "tnum rounded-[5px] px-1.5 py-0.5 font-mono text-[11px] font-bold leading-none",
                  active ? "bg-accent-soft text-accent-text" : "bg-surface text-text-3"
                )}
              >
                {item.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Smooth progressive-disclosure height container.
 */
export function SmoothCollapse({
  open,
  children,
  className,
}: {
  open: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className={cn("overflow-hidden", className)}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * Composer.trade-style inline editable parameter chip inside a plain-language strategy sentence.
 * Clicking opens a crisp anchored stepper popover so users edit rules right in context.
 */
export function InlineParamChip({
  label,
  value,
  min,
  max,
  step = 1,
  format,
  modified = false,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  format: (v: number) => string;
  modified?: boolean;
  onChange: (next: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draftText, setDraftText] = useState(() => String(value));
  const [pos, setPos] = useState({ left: 0, top: 0 });
  const wrapRef = useRef<HTMLSpanElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraftText(String(value));
  }, [value, open]);

  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
    return () => cancelAnimationFrame(raf);
  }, [open]);

  const commitDraft = () => {
    const parsed = Number(draftText.trim());
    if (Number.isFinite(parsed) && draftText.trim() !== "") {
      const clamped = Math.max(min, Math.min(max, Number(parsed.toFixed(2))));
      onChange(clamped);
      setDraftText(String(clamped));
    } else {
      setDraftText(String(value));
    }
  };

  const updatePos = () => {
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect) return;
    const popW = 224;
    const popH = 148;
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - popW - 12));
    const placeAbove = window.innerHeight - rect.bottom < popH && rect.top > popH;
    const top = placeAbove ? Math.max(12, rect.top - popH - 8) : rect.bottom + 8;
    setPos({ left, top });
  };

  useEffect(() => {
    if (!open) return;
    updatePos();
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        !(wrapRef.current?.contains(target) ?? false) &&
        !(popRef.current?.contains(target) ?? false)
      ) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onRelayout = () => updatePos();
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onRelayout);
    window.addEventListener("scroll", onRelayout, true);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onRelayout);
      window.removeEventListener("scroll", onRelayout, true);
    };
  }, [open]);

  const atMin = value <= min;
  const atMax = value >= max;

  return (
    <span ref={wrapRef} className="relative inline-block align-baseline">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          if (!open) updatePos();
          setOpen((v) => !v);
        }}
        className={cn(
          "tnum mx-0.5 inline-flex items-center gap-1 rounded-[6px] border px-2 py-0.5 font-mono text-[12.5px] font-bold transition-all",
          modified
            ? "border-accent bg-accent text-on-accent shadow-[var(--glow-accent)]"
            : "border-accent/35 bg-accent-soft text-accent-text hover:border-accent hover:bg-accent/20"
        )}
      >
        {format(value)}
      </button>

      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                ref={popRef}
                role="dialog"
                aria-label={`编辑${label}`}
                initial={{ opacity: 0, y: 4, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 4, scale: 0.98 }}
                transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
                style={{ left: pos.left, top: pos.top }}
                className="fixed z-[90] w-56 rounded-2xl border border-border bg-card p-3 shadow-elevated"
              >
                <div className="text-[11.5px] font-semibold text-text-2">{label}</div>
                <div className="mt-2 flex items-center justify-between gap-1 rounded-xl border border-border bg-surface p-1">
                  <button
                    type="button"
                    disabled={atMin}
                    aria-label={`减少${label}`}
                    onClick={() => onChange(Math.max(min, Number((value - step).toFixed(2))))}
                    className="grid size-8 shrink-0 place-items-center rounded-lg bg-card text-text shadow-card hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <Minus className="size-3.5" />
                  </button>
                  <input
                    ref={inputRef}
                    type="number"
                    min={min}
                    max={max}
                    step={step}
                    value={draftText}
                    aria-label={label}
                    onChange={(e) => setDraftText(e.target.value)}
                    onBlur={commitDraft}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        commitDraft();
                        setOpen(false);
                      }
                    }}
                    className="tnum w-full min-w-0 bg-transparent text-center font-mono text-[14px] font-bold text-text"
                  />
                  <button
                    type="button"
                    disabled={atMax}
                    aria-label={`增加${label}`}
                    onClick={() => onChange(Math.min(max, Number((value + step).toFixed(2))))}
                    className="grid size-8 shrink-0 place-items-center rounded-lg bg-card text-text shadow-card hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <Plus className="size-3.5" />
                  </button>
                </div>
                <div className="mt-2 flex items-center justify-between text-[11px] text-text-3">
                  <span className="tnum font-mono">
                    {format(min)} ~ {format(max)}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      commitDraft();
                      setOpen(false);
                    }}
                    className="font-semibold text-accent-text hover:underline"
                  >
                    完成
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </span>
  );
}
