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
 * 全站统一页头（Quant HUD 动能标题）：
 * 保留流光眉标与首访快速解码，嵌套于 WorkbenchTabBar 内时自动退让为紧凑控制行。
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
        <span className="font-mono text-[11px] font-semibold tracking-wide text-accent-text">
          {title}
        </span>
        <div className="flex flex-wrap items-center gap-2">{trailing}</div>
      </div>
    );
  }

  if (embedded) {
    if (!trailing && !subtitle) return null;
    return (
      <div className={cn("flex flex-wrap items-center justify-between gap-3 border-b border-border pb-2.5", className)}>
        <div className="flex items-center gap-2.5">
          <span className="h-4 w-[2px] rounded-full bg-gradient-to-b from-accent to-accent/30" />
          <div className="flex flex-wrap items-baseline gap-2.5">
            <h2 className="font-display text-[14.5px] font-bold tracking-[-0.015em] text-text">
              {title}
            </h2>
            {subtitle && (
              <span className="hidden max-w-[68ch] text-[12px] text-text-3 lg:inline">
                {subtitle}
              </span>
            )}
          </div>
        </div>
        {trailing && <div className="flex flex-wrap items-center gap-2">{trailing}</div>}
      </div>
    );
  }

  return (
    <div className={cn("space-y-2.5", className)}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="h-6 w-[2.5px] rounded-full bg-gradient-to-b from-accent to-accent/25" />
          <div className="space-y-0.5">
            <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em]">
              <ShinyText
                text={eyebrow}
                speed={2.8}
                color="var(--accent-text)"
                shineColor="var(--accent-shine)"
                className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em]"
              />
            </div>
            <h1 className="font-display text-[20px] font-bold leading-tight tracking-[-0.02em] text-text">
              {firstVisit ? (
                <DecryptedText
                  text={title}
                  animateOn="view"
                  speed={26}
                  maxIterations={8}
                  sequential
                  characters="01ABCDEX#"
                />
              ) : (
                title
              )}
            </h1>
            {subtitle && (
              <p className="max-w-[70ch] text-[12.5px] leading-relaxed text-text-2">{subtitle}</p>
            )}
          </div>
        </div>
        {trailing && <div className="flex flex-wrap items-center gap-2">{trailing}</div>}
      </div>
      <div className="h-px bg-border" />
    </div>
  );
}
