import { createContext, useContext, type ReactNode } from "react";
import DecryptedText from "@/components/DecryptedText";
import { useTheme } from "@/theme/ThemeProvider";
import { cn } from "@/lib/utils";

const WorkbenchEmbedContext = createContext(false);

export function WorkbenchEmbedProvider({
  embedded = true,
  children,
}: {
  embedded?: boolean;
  children: ReactNode;
}) {
  return (
    <WorkbenchEmbedContext.Provider value={embedded}>
      {children}
    </WorkbenchEmbedContext.Provider>
  );
}

export function useEmbeddedWorkbench(): boolean {
  return useContext(WorkbenchEmbedContext);
}

export function WorkbenchFrame({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const embedded = useEmbeddedWorkbench();
  return (
    <div
      className={cn(
        "w-full",
        embedded ? "space-y-3 px-5 py-3 xl:px-7 2xl:px-8" : "space-y-4 px-6 py-5 xl:px-7 2xl:px-8",
        className
      )}
    >
      {children}
    </div>
  );
}

export function SectionBar({
  eyebrow,
  title,
  badge,
  trailing,
  className,
}: {
  eyebrow?: string;
  title: string;
  badge?: ReactNode;
  trailing?: ReactNode;
  className?: string;
}) {
  const { isCyber } = useTheme();
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5",
        className
      )}
    >
      <div className="flex items-center gap-2.5">
        <span className={cn("h-4 bg-accent shadow-[0_0_8px_var(--accent)]", isCyber ? "w-[2px] rounded-none" : "w-[3px] rounded-[2px]")} />
        <div className="flex flex-wrap items-baseline gap-2">
          {eyebrow && (
            <span className="volt-eyebrow text-accent-text">
              {eyebrow}
            </span>
          )}
          <h2 className="font-display text-[15.5px] font-bold tracking-tight text-text">
            {isCyber ? (
              <DecryptedText
                text={title}
                speed={30}
                maxIterations={6}
                animateOn="view"
                scrambleColor="#00ff9d"
              />
            ) : (
              title
            )}
          </h2>
          {badge}
        </div>
      </div>
      {trailing && <div className="flex flex-wrap items-center gap-2">{trailing}</div>}
    </div>
  );
}
