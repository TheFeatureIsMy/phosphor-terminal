import { useEffect, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import BlurText from "@/components/BlurText";
import LightRays from "@/components/LightRays";
import FadeContent from "@/components/reactbits/FadeContent/FadeContent";

/**
 * Obsidian 启动过渡页：
 * 黑曜石底盘 + 钨金琥珀微光 + 品牌标 + 极细加载条，1.6s 后平滑进入工作区。
 */
export function LandingPage({ onDone }: { onDone: () => void }) {
  const [progress, setProgress] = useState(0);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    const start = performance.now();
    const dur = 1600;
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min((now - start) / dur, 1);
      setProgress(p);
      if (p < 1) raf = requestAnimationFrame(tick);
      else {
        setLeaving(true);
        window.setTimeout(onDone, 320);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [onDone]);

  return (
    <div
      className="relative flex h-full cursor-pointer flex-col items-center justify-center overflow-hidden bg-[#07090d] transition-opacity duration-400 ease-out"
      style={{ opacity: leaving ? 0 : 1 }}
      onClick={() => {
        setLeaving(true);
        window.setTimeout(onDone, 220);
      }}
      title="点击立即进入"
    >
      <div className="pointer-events-none fixed inset-0 z-0" aria-hidden="true">
        <LightRays raysOrigin="top-center" raysColor="#e5a93c" opacity={0.14} rayLength={1.2} lightSpread={1.1} />
      </div>

      <FadeContent duration={700} delay={80}>
        <div className="relative z-10 flex flex-col items-center gap-5">
          <span className="inline-flex size-16 items-center justify-center rounded-[15px] border border-[#e5a93c]/40 bg-[#e5a93c]/15 text-[#e5a93c] shadow-[0_0_32px_-4px_rgba(229,169,60,0.38)]">
            <ArrowUpRight size={34} strokeWidth={2.8} />
          </span>

          <div className="text-center">
            <BlurText
              text="ALPHALOOP"
              animateBy="letters"
              delay={35}
              trigger="load"
              className="font-display text-[28px] font-black tracking-[0.08em] text-[#eef0f3]"
            />
            <div className="mt-1 font-mono text-[10px] tracking-[0.26em] text-[#6b7280]">
              OBSIDIAN QUANT TERMINAL
            </div>
          </div>

          <div className="mt-1 h-[2px] w-[196px] overflow-hidden rounded-full bg-white/[0.08]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#b98222] via-[#e5a93c] to-[#f4c76b] transition-[width] duration-150 ease-out"
              style={{ width: `${progress * 100}%` }}
            />
          </div>
        </div>
      </FadeContent>
    </div>
  );
}
