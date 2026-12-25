import type { ReactNode } from "react";
import DecryptedText from "@/components/DecryptedText";
import { useTheme } from "@/theme/ThemeProvider";
import { useEmbeddedWorkbench } from "./WorkbenchSection";
import { useZenMode } from "@/lib/zen";
import { cn } from "@/lib/utils";

/**
 * 全站统一页头（双主题自适应）：
 * - VOLT 电光：Archivo 800 大标题 + 宽字距 Eyebrow
 * - Cyber Terminal Glass：Instrument Sans 24px 标题 + DecryptedText 字符解密动效 + `// ` 终端标签
 */
export function PageHeader({
  eyebrow,
  title,
  subtitle,
  trailing,
  className,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  trailing?: ReactNode;
  className?: string;
}) {
  const embedded = useEmbeddedWorkbench();
  const { zenMode } = useZenMode();
  const { isCyber } = useTheme();

  if (zenMode) {
    if (!trailing) return null;
    return (
      <div className={cn("flex flex-wrap items-center justify-between gap-2 pb-1", className)}>
        <span className="font-display text-[13.5px] font-extrabold text-text">{title}</span>
        <div className="flex flex-wrap items-center gap-2">{trailing}</div>
      </div>
    );
  }

  if (embedded) {
    if (!trailing && !subtitle) return null;
    return (
      <div className={cn("flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3", className)}>
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-2.5">
            <h2 className="font-display text-[17px] font-bold tracking-tight text-text">
              {isCyber ? (
                <DecryptedText
                  text={title}
                  speed={30}
                  maxIterations={7}
                  animateOn="view"
                  scrambleColor="#00ff9d"
                />
              ) : (
                title
              )}
            </h2>
            {subtitle && (
              <span className="hidden max-w-[72ch] text-[12px] text-text-2 lg:inline">{subtitle}</span>
            )}
          </div>
        </div>
        {trailing && <div className="flex flex-wrap items-center gap-2">{trailing}</div>}
      </div>
    );
  }

  return (
    <div className={cn("border-b border-border pb-4", className)}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 space-y-1">
          {eyebrow && (
            <div className="volt-eyebrow text-accent-text">
              {eyebrow}
              {isCyber && <span className="cyber-blink ml-1 text-accent-text">█</span>}
            </div>
          )}
          <h1
            className={cn(
              "font-display leading-tight tracking-[-0.025em] text-text",
              isCyber ? "text-[24px] font-bold" : "text-[26px] font-extrabold"
            )}
          >
            {isCyber ? (
              <DecryptedText
                text={title}
                speed={32}
                maxIterations={8}
                animateOn="view"
                scrambleColor="#00ff9d"
              />
            ) : (
              title
            )}
          </h1>
          {subtitle && (
            <p className="max-w-[76ch] text-[12.5px] leading-relaxed text-text-2">{subtitle}</p>
          )}
        </div>
        {trailing && <div className="flex flex-wrap items-center gap-2">{trailing}</div>}
      </div>
    </div>
  );
}
