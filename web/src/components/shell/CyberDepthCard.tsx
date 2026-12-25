import { useCallback, useRef, useState, type HTMLAttributes, type MouseEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Cyber Terminal Glass — DepthCard (per cyber-terminal-ui skill):
 * - Subtle 3D tilt on mouse move (perspective 1100px, maxRotation <= 3.5deg, translateY -2px)
 * - Cursor-tracking 360px phosphor emerald radial spotlight
 * - Top 1px emerald gradient sheen hairline
 * - Respects prefers-reduced-motion and supports disabled prop (for static text-heavy panels)
 */
export function CyberDepthCard({
  children,
  className,
  tilt = true,
  maxRotation = 3.2,
  spotlightColor = "rgba(0, 255, 157, 0.11)",
  sheen = true,
  disabled = false,
  onMouseMove,
  onMouseLeave,
  style,
  ...rest
}: HTMLAttributes<HTMLDivElement> & {
  children: ReactNode;
  tilt?: boolean;
  maxRotation?: number;
  spotlightColor?: string;
  sheen?: boolean;
  disabled?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [transform, setTransform] = useState<string>("");
  const [spot, setSpot] = useState<{ x: number; y: number; visible: boolean }>({
    x: 0,
    y: 0,
    visible: false,
  });

  const handleMove = useCallback(
    (e: MouseEvent<HTMLDivElement>) => {
      onMouseMove?.(e);
      if (disabled) return;
      const el = ref.current;
      if (!el) return;
      const reduced =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      const rect = el.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      setSpot({ x, y, visible: true });

      if (tilt && !reduced && rect.width > 0 && rect.height > 0) {
        const px = (x / rect.width) * 2 - 1; // -1..1
        const py = (y / rect.height) * 2 - 1;
        const rx = (-py * maxRotation).toFixed(2);
        const ry = (px * maxRotation).toFixed(2);
        setTransform(`perspective(1100px) rotateX(${rx}deg) rotateY(${ry}deg) translateY(-2px)`);
      }
    },
    [disabled, tilt, maxRotation, onMouseMove]
  );

  const handleLeave = useCallback(
    (e: MouseEvent<HTMLDivElement>) => {
      onMouseLeave?.(e);
      setTransform("");
      setSpot((s) => (s.visible ? { ...s, visible: false } : s));
    },
    [onMouseLeave]
  );

  return (
    <div
      ref={ref}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      style={{
        ...style,
        transform: transform || style?.transform,
        transition: transform
          ? "transform 80ms ease-out, border-color 180ms ease, box-shadow 180ms ease"
          : "transform 260ms cubic-bezier(0.22, 1, 0.36, 1), border-color 180ms ease, box-shadow 180ms ease",
      }}
      className={cn(
        "depth-card relative isolate overflow-hidden [&>*:not([data-cyber-fx])]:relative [&>*:not([data-cyber-fx])]:z-10",
        className
      )}
      {...rest}
    >
      {sheen && (
        <span
          data-cyber-fx="true"
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 z-20 h-px"
          style={{
            background:
              "linear-gradient(90deg, transparent 5%, rgba(0, 255, 157, 0.42) 50%, transparent 95%)",
          }}
        />
      )}
      {!disabled && (
        <span
          data-cyber-fx="true"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 transition-opacity duration-300"
          style={{
            opacity: spot.visible ? 1 : 0,
            background: `radial-gradient(360px circle at ${spot.x}px ${spot.y}px, ${spotlightColor}, transparent 68%)`,
          }}
        />
      )}
      {children}
    </div>
  );
}
