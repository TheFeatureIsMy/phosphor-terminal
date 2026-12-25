import type { HTMLAttributes, ReactNode } from "react";
import { useTheme } from "@/theme/ThemeProvider";
import { cn } from "@/lib/utils";
import { CyberDepthCard } from "./CyberDepthCard";

/**
 * Dual-Theme Primary Card:
 * - VOLT Terminal: Matte charcoal (#121216), 14px corners, electric lime border + circuit trace.
 * - Cyber Terminal Glass: Frosted obsidian glass (rgba(24,24,27,0.56), blur 14px), 8px corners,
 *   cursor-tracking 360px emerald spotlight, top 1px emerald sheen hairline, optional 3D tilt & violet protocol glass.
 */
export function VoltCard({
  className,
  voltBorder = false,
  circuit = false,
  spotlight = false,
  protocol = false,
  children,
  ...rest
}: HTMLAttributes<HTMLDivElement> & {
  voltBorder?: boolean;
  circuit?: boolean;
  spotlight?: boolean;
  protocol?: boolean;
}) {
  const { isCyber } = useTheme();

  if (isCyber) {
    return (
      <CyberDepthCard
        tilt={voltBorder || spotlight}
        maxRotation={2.8}
        sheen={voltBorder || spotlight || !protocol}
        spotlightColor={protocol ? "rgba(168, 85, 247, 0.11)" : "rgba(0, 255, 157, 0.09)"}
        className={cn(
          protocol ? "cyber-card-protocol" : "quant-card rounded-[8px]",
          voltBorder && "volt-border-card",
          className
        )}
        {...rest}
      >
        {children}
      </CyberDepthCard>
    );
  }

  return (
    <div
      className={cn(
        "quant-card relative overflow-hidden rounded-[14px]",
        voltBorder && "volt-border-card",
        className
      )}
      {...rest}
    >
      {circuit && (
        <svg
          aria-hidden="true"
          viewBox="0 0 200 200"
          fill="none"
          className="pointer-events-none absolute -bottom-10 -right-8 size-64 opacity-40"
        >
          <path
            d="M10 180 V100 H70 V60 H130 M10 180 H60 M70 100 H140 V140 M130 60 V20 H180 M140 140 H190"
            stroke="var(--accent)"
            strokeOpacity="0.22"
            strokeWidth="1"
          />
          <circle cx="70" cy="100" r="3" fill="var(--accent)" fillOpacity="0.55" />
          <circle cx="130" cy="60" r="3" fill="var(--accent)" fillOpacity="0.55" />
          <circle cx="140" cy="140" r="3" fill="var(--violet)" fillOpacity="0.55" />
        </svg>
      )}
      {children}
    </div>
  );
}

/** Card section header adapting cleanly between VOLT Archivo bold & Cyber Instrument Sans */
export function VoltCardTitle({
  icon,
  children,
  className,
}: {
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const { isCyber } = useTheme();
  return (
    <div className={cn("flex items-center gap-2 font-sans", className)}>
      {icon && (
        <span
          className={cn(
            "inline-flex size-5 items-center justify-center bg-accent-soft text-accent-text [&>svg]:size-3.5",
            isCyber ? "rounded-[2px] border border-accent/25" : "rounded-[6px]"
          )}
        >
          {icon}
        </span>
      )}
      <span className="font-display text-[14px] font-bold tracking-tight text-text">{children}</span>
    </div>
  );
}
