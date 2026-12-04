import { useState, type ReactNode } from "react";
import ShinyText from "@/components/reactbits/ShinyText/ShinyText";
import DecryptedText from "@/components/reactbits/DecryptedText/DecryptedText";
import { useEmbeddedWorkbench } from "./WorkbenchSection";
import { useZenMode } from "@/lib/zen";
import { cn } from "@/lib/utils";

/** 每页面只播放一次解码动画(session 级) */
function useFirstVisit(key: string): boolean {
  const [first] = useState(() => {
    const k = `alphaloop-decrypt-${key}`;
    if (sessionStorage.getItem(k)) return false;
    sessionStorage.setItem(k, "1");
    return true;
  });
  return first;
}

/**
 * 全站统一页头(Swift QuantPageHeader + ReactBits 增强):
 * 当置于 WorkbenchEmbedProvider 内时自动折叠为紧凑 Section Header，避免重复大标题。
 */
export function PageHeader({
  eyebrow,
  title,
  subtitle,
  trailing,
  className,
}: {
  eyebrow: string;
  title: string;
  subtitle?: string;
  trailing?: ReactNode;
  className?: string;
}) {
  const embedded = useEmbeddedWorkbench();
  const { zenMode } = useZenMode();
  const firstVisit = useFirstVisit(eyebrow);

  if (zenMode) {
    if (!trailing) return null;
    return (
      <div className={cn("flex flex-wrap items-center justify-between gap-2 pb-1", className)}>
        <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.14em] text-accent-text">
          {title}
        </span>
        <div className="flex flex-wrap items-center gap-2">{trailing}</div>
      </div>
    );
  }

  if (embedded) {
    return (
      <div className={cn("space-y-2", className)}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span
              className="h-4 w-[2px] rounded-full bg-gradient-to-b from-[#e5a93c] to-[#e5a93c]/30"
              style={{ boxShadow: "0 0 8px rgba(229, 169, 60, 0.35)" }}
            />
            <div className="flex flex-wrap items-baseline gap-2.5">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#e5a93c]/85">
                {eyebrow}
              </span>
              <h2 className="font-display text-[15px] font-bold tracking-[-0.01em] text-[#eef0f3]">
                {title}
              </h2>
              {subtitle && (
                <span className="hidden text-[12px] text-[#949ba6] md:inline">
                  · {subtitle}
                </span>
              )}
            </div>
          </div>
          {trailing && <div className="flex flex-wrap items-center gap-2">{trailing}</div>}
        </div>
        <div className="h-px bg-white/[0.06]" />
      </div>
    );
  }

  return (
    <div className={cn("space-y-2.5", className)}>
      <div className="flex flex-wrap items-baseline gap-4">
        <div className="flex items-center gap-3">
          <span
            className="h-6 w-[2.5px] rounded-full bg-gradient-to-b from-[#e5a93c] to-[#e5a93c]/20"
            style={{ boxShadow: "0 0 10px rgba(229, 169, 60, 0.35)" }}
          />
          <div className="space-y-0.5">
            <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em]">
              <ShinyText
                text={"// " + eyebrow}
                speed={3}
                color="var(--accent-text)"
                shineColor="var(--accent-shine)"
                className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em]"
              />
            </div>
            <h1 className="font-display text-[20px] font-bold leading-tight tracking-[-0.02em] text-text">
              {firstVisit ? (
                <DecryptedText
                  text={title}
                  animateOn="view"
                  speed={45}
                  maxIterations={14}
                  sequential
                  characters="01ABCDEX#/<>_-"
                />
              ) : (
                title
              )}
            </h1>
            {subtitle && <p className="text-[12.5px] text-text-2">{subtitle}</p>}
          </div>
        </div>
        <div className="flex-1" />
        {trailing}
      </div>
      <div className="h-px bg-border" />
    </div>
  );
}
