import type { ButtonHTMLAttributes, ReactNode } from "react";
import ClickSpark from "@/components/reactbits/ClickSpark/ClickSpark";
import { cn } from "@/lib/utils";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

const variantCls: Record<Variant, string> = {
  primary:
    "bg-accent text-on-accent font-semibold hover:bg-accent-light active:bg-accent shadow-[0_6px_18px_-8px_rgba(229,169,60,0.45)]",
  secondary:
    "border border-white/[0.10] bg-surface text-text font-medium hover:border-white/[0.20] hover:bg-surface-hover",
  ghost:
    "text-text-2 font-medium hover:bg-surface-hover hover:text-text",
  danger:
    "border border-bear/25 bg-bear/12 text-bear font-semibold hover:bg-bear/18",
};

const sizeCls: Record<Size, string> = {
  sm: "px-2.5 py-1 text-[12px] rounded-lg gap-1",
  md: "px-3.5 py-2 text-[13px] rounded-lg gap-1.5",
  lg: "px-5 py-2.5 text-[14px] rounded-[10px] gap-2",
};

/**
 * 全站统一按钮。
 * primary=钨金琥珀 CTA(带 ClickSpark 粒子微反馈), secondary=描边, ghost=透明, danger=熔断红。
 */
export function VoltButton({
  variant = "primary",
  size = "md",
  icon,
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
  children: ReactNode;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children">) {
  const btn = (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "inline-flex cursor-pointer items-center justify-center transition-[color,background-color,border-color,box-shadow,transform,opacity] duration-150 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100",
        variantCls[variant],
        sizeCls[size],
        className
      )}
      {...rest}
    >
      {icon && <span className="[&>svg]:size-4">{icon}</span>}
      {children}
    </button>
  );

  if (variant === "primary" && !disabled) {
    return (
      <ClickSpark sparkColor="#f5c96e" sparkSize={8} sparkRadius={14} sparkCount={6} duration={320}>
        {btn}
      </ClickSpark>
    );
  }
  return btn;
}
