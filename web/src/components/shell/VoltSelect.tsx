import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronDown, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

export interface VoltSelectOption {
  value: string;
  label: string;
}

/**
 * Production-grade financial dropdown selector:
 * - Dedicated menuRef outside-click guard (fixes portal click race)
 * - Viewport collision flip & max-h scroll container
 * - Full WAI-ARIA listbox semantics + keyboard navigation
 * - Supports disabled, loading, error states without decorative per-item stagger
 */
export function VoltSelect({
  label,
  value,
  options,
  placeholder = "未选择",
  disabled = false,
  loading = false,
  error,
  onChange,
}: {
  label: string;
  value: string;
  options: VoltSelectOption[];
  placeholder?: string;
  disabled?: boolean;
  loading?: boolean;
  error?: string;
  onChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [hoverIdx, setHoverIdx] = useState(-1);
  const [pos, setPos] = useState<{ left: number; top: number; width: number; placeAbove: boolean }>({
    left: 0,
    top: 0,
    width: 0,
    placeAbove: false,
  });
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();
  const labelId = useId();

  const selected = options.find((o) => o.value === value);
  const isDisabled = disabled || loading;

  const updatePos = () => {
    const rect = rootRef.current?.getBoundingClientRect();
    if (!rect) return;
    const estMenuH = Math.min(280, Math.max(120, (options.length + 1) * 40 + 8));
    const spaceBelow = window.innerHeight - rect.bottom;
    const placeAbove = spaceBelow < estMenuH && rect.top > estMenuH;
    setPos({
      left: Math.max(8, Math.min(rect.left, window.innerWidth - rect.width - 8)),
      top: placeAbove ? Math.max(8, rect.top - estMenuH - 6) : rect.bottom + 6,
      width: rect.width,
      placeAbove,
    });
  };

  const toggleDropdown = () => {
    if (isDisabled) return;
    if (!open) {
      updatePos();
      const idx = options.findIndex((o) => o.value === value);
      setHoverIdx(idx >= 0 ? idx : 0);
    }
    setOpen((v) => !v);
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      const inRoot = rootRef.current?.contains(target) ?? false;
      const inMenu = menuRef.current?.contains(target) ?? false;
      if (!inRoot && !inMenu) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        return;
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        setHoverIdx((i) => {
          const next = e.key === "ArrowDown" ? i + 1 : i - 1;
          return Math.max(0, Math.min(options.length - 1, next < 0 ? 0 : next));
        });
      }
      if (e.key === "Enter" && hoverIdx >= 0 && options[hoverIdx]) {
        e.preventDefault();
        onChange(options[hoverIdx].value);
        setOpen(false);
      }
    };
    const onScrollOrResize = () => updatePos();

    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onScrollOrResize);
    window.addEventListener("scroll", onScrollOrResize, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onScrollOrResize);
      window.removeEventListener("scroll", onScrollOrResize, true);
    };
  }, [open, hoverIdx, options, onChange]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        disabled={isDisabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-labelledby={labelId}
        aria-invalid={Boolean(error)}
        aria-busy={loading}
        onClick={toggleDropdown}
        className={cn(
          "block w-full rounded-[10px] border bg-surface px-4 py-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50",
          error
            ? "border-bear"
            : open
            ? "border-accent-text/60"
            : "border-border hover:border-border-hover"
        )}
      >
        <div
          id={labelId}
          className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-text-3"
        >
          {label}
        </div>
        <div className="mt-1 flex items-center justify-between gap-2">
          <span className={cn("truncate text-[14px] font-semibold", selected ? "text-text" : "text-text-3")}>
            {loading ? "加载选项中…" : selected?.label ?? placeholder}
          </span>
          {loading ? (
            <Loader2 className="size-4 shrink-0 animate-spin text-accent-text" />
          ) : (
            <ChevronDown
              className={cn(
                "size-4 shrink-0 transition-transform duration-150",
                open ? "rotate-180 text-accent-text" : "text-text-3"
              )}
            />
          )}
        </div>
      </button>

      {error && (
        <div className="mt-1 text-[11.5px] font-medium text-bear" role="alert">
          {error}
        </div>
      )}

      {createPortal(
        <AnimatePresence>
          {open && (
            <motion.div
              ref={menuRef}
              id={listboxId}
              role="listbox"
              aria-labelledby={labelId}
              initial={{ opacity: 0, y: pos.placeAbove ? 4 : -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: pos.placeAbove ? 4 : -4 }}
              transition={{ duration: 0.14, ease: "easeOut" }}
              className="cyber-control fixed z-[90] max-h-64 overflow-y-auto rounded-[10px] border border-border-hover bg-surface-elevated shadow-modal"
              style={{ left: pos.left, top: pos.top, width: pos.width }}
            >
              <button
                type="button"
                role="option"
                aria-selected={value === ""}
                onClick={() => {
                  onChange("");
                  setOpen(false);
                }}
                className="flex w-full items-center gap-2.5 border-b border-border/60 px-3.5 py-2.5 text-left text-[13px] text-text-3 transition-colors hover:bg-surface-hover hover:text-text"
              >
                <span className="size-3.5 shrink-0" />
                <span className="truncate">{placeholder}</span>
              </button>

              {options.map((o, i) => {
                const active = o.value === value;
                return (
                  <button
                    key={o.value}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onMouseEnter={() => setHoverIdx(i)}
                    onClick={() => {
                      onChange(o.value);
                      setOpen(false);
                    }}
                    className={cn(
                      "flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-[13px] transition-colors",
                      active
                        ? "bg-nav-sel font-display font-bold text-on-nav-sel"
                        : hoverIdx === i
                        ? "bg-surface font-medium text-text"
                        : "font-medium text-text-2"
                    )}
                  >
                    {active ? (
                      <Check className="size-3.5 shrink-0" />
                    ) : (
                      <span className="size-3.5 shrink-0" />
                    )}
                    <span className="flex-1 truncate">{o.label}</span>
                    {active && <span className="size-1.5 shrink-0 rounded-full bg-on-nav-sel" />}
                  </button>
                );
              })}

              {options.length === 0 && (
                <div className="px-3.5 py-6 text-center text-[12px] text-text-3">暂无可选项</div>
              )}
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </div>
  );
}
