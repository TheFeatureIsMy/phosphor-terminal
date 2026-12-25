import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

type Variant = "primary" | "accent" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

const variantCls: Record<Variant, string> = {
  primary:
    "quant-btn-primary cyber-control font-display font-bold tracking-[0.01em]",
  accent:
    "cyber-control bg-accent text-on-accent font-display font-bold tracking-[0.01em] border border-transparent hover:bg-accent-light hover:shadow-[var(--glow-accent)] hover:-translate-y-[1px]",
  secondary:
    "cyber-ghost-btn border border-border bg-card text-text font-display font-semibold hover:border-border-hover hover:bg-surface",
  ghost:
    "cyber-ghost-btn text-text-2 font-semibold hover:bg-surface hover:text-text border border-transparent",
  danger:
    "cyber-control border border-bear/45 bg-card text-bear font-display font-bold hover:bg-bear/12 hover:border-bear/70",
};

const sizeCls: Record<Size, string> = {
  sm: "h-8 px-3 text-[12px] rounded-[8px] gap-1.5",
  md: "h-9 px-4 text-[12.5px] rounded-[10px] gap-1.5",
  lg: "h-11 px-5 text-[13.5px] rounded-[10px] gap-2",
};

const iconOnlySizeCls: Record<Size, string> = {
  sm: "size-8 p-0 rounded-[8px]",
  md: "size-9 p-0 rounded-[10px]",
  lg: "size-11 p-0 rounded-[10px]",
};

/**
 * Authentic VOLT Electric Button (.vbtn / .obtn / .obtn.danger):
 * Sharp 8px-10px technical corners, Archivo bold display type, electric Volt hover glow.
 */
export function VoltButton({
  variant = "primary",
  size = "md",
  icon,
  loading = false,
  iconOnly = false,
  disabled = false,
  onClick,
  className,
  children,
  type = "button",
  ...rest
}: {
  variant?: Variant;
  size?: Size;
  icon?: ReactNode;
  loading?: boolean;
  iconOnly?: boolean;
  children?: ReactNode;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children">) {
  const isDisabled = disabled || loading;
  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      onClick={onClick}
      className={cn(
        "inline-flex shrink-0 cursor-pointer items-center justify-center whitespace-nowrap transition-[color,background-color,border-color,box-shadow,transform,opacity] duration-150 active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:translate-y-0 disabled:hover:shadow-none disabled:active:scale-100",
        variantCls[variant],
        iconOnly ? iconOnlySizeCls[size] : sizeCls[size],
        className
      )}
      {...rest}
    >
      {loading ? (
        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
      ) : (
        icon && <span className="[&>svg]:size-3.5" aria-hidden="true">{icon}</span>
      )}
      {children}
    </button>
  );
}
