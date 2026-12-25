import { useEffect, useState } from "react";
import { ArrowUpRight, Terminal } from "lucide-react";
import BlurText from "@/components/BlurText";
import FadeContent from "@/components/reactbits/FadeContent/FadeContent";
import { useTheme } from "@/theme/ThemeProvider";

/**
 * 双主题统一启动过渡页（VOLT 电光终端 / Cyber 赛博终端玻璃）：
 * 同步当前主题色板与品牌标，严格遵守 >=11px 字体底线与 prefers-reduced-motion。
 */
export function LandingPage({ onDone }: { onDone: () => void }) {
  const { isCyber } = useTheme();
  const [progress, setProgress] = useState(0);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      onDone();
      return;
    }

    const start = performance.now();
    const dur = 1000;
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min((now - start) / dur, 1);
      setProgress(p);
      if (p < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        setLeaving(true);
        window.setTimeout(onDone, 240);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [onDone]);

  return (
    <div
      className="relative flex h-full cursor-pointer flex-col items-center justify-center overflow-hidden bg-bg text-text transition-opacity duration-300 ease-out"
      style={{ opacity: leaving ? 0 : 1 }}
      onClick={() => {
        setLeaving(true);
        window.setTimeout(onDone, 160);
      }}
      title="点击立即进入工作台"
    >
      {isCyber && (
        <>
          <div className="cyber-bg-mesh" aria-hidden="true" />
          <div className="cyber-grid-overlay" aria-hidden="true" />
        </>
      )}

      <FadeContent duration={520} delay={40}>
        <div className="relative z-10 flex flex-col items-center gap-5">
          {isCyber ? (
            <span className="cyber-logo-box grid size-16 place-items-center">
              <Terminal size={30} strokeWidth={2.2} />
            </span>
          ) : (
            <span className="volt-logo-mark inline-flex size-16 items-center justify-center">
              <ArrowUpRight size={34} strokeWidth={2.8} />
            </span>
          )}

          <div className="text-center">
            <BlurText
              text="ALPHALOOP"
              animateBy="letters"
              delay={28}
              trigger="load"
              className="font-display text-[28px] font-black tracking-[0.08em] text-text"
            />
            <div className="mt-1.5 font-mono text-[11px] uppercase tracking-[0.2em] text-text-3">
              {isCyber ? "CYBER QUANT WORKSTATION" : "VOLT QUANT WORKSTATION"}
            </div>
          </div>

          <div className="volt-bar mt-1 w-[196px]">
            <div className="volt-bar-fill" style={{ width: `${Math.max(6, progress * 100)}%` }} />
          </div>
        </div>
      </FadeContent>
    </div>
  );
}
