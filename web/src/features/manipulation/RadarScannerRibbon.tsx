import { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import BorderGlow from "@/components/BorderGlow";
import ShinyText from "@/components/ShinyText";
import StatusMark from "@/components/StatusMark";
import type { ManipulationCaseSummary, ManipulationScore, ScannerHitItem } from "@/lib/types";
import { useTheme } from "@/theme/ThemeProvider";

interface RibbonSlot {
  label: string;
  symbol: string;
  score: number;
  hasSignal: boolean;
  direction?: string;
}

const FALLBACK_TICKERS = [
  "BTC/USDT", "ETH/USDT", "SOL/USDT", "BNB/USDT", "XRP/USDT", "DOGE/USDT",
  "AVAX/USDT", "ORDI/USDT", "PEPE/USDT", "SUI/USDT", "WIF/USDT", "ARB/USDT",
  "OP/USDT", "APT/USDT", "TIA/USDT", "INJ/USDT", "SEI/USDT", "RNDR/USDT",
  "NEAR/USDT", "TON/USDT", "LINK/USDT", "AAVE/USDT", "STX/USDT", "TAO/USDT",
];

function shortTicker(sym: string): string {
  return sym.replace(/\/(USDT|USD|USDC|PERP)$/i, "");
}

function normalizeScore(val: number): number {
  const num = Number.isFinite(val) ? val : 0;
  const scaled = num > 1 ? num : num * 100;
  return Math.min(100, Math.max(0, Math.round(scaled)));
}

/**
 * 全市场实时狩猎声波带：
 * - 实时融合 scannerHits + manipulationScores + activeCases 生成 24 路脉冲矩阵
 * - 支持悬停检视、点击波峰锁定标的、暂停/恢复扫描、遵循 prefers-reduced-motion
 */
export function RadarScannerRibbon({
  hits,
  scores,
  cases,
  fallbackTickers,
  activeSymbol,
  marketLabel,
  wsLive,
  scanning,
  onSelectSymbol,
}: {
  hits: ScannerHitItem[];
  scores: ManipulationScore[];
  cases: ManipulationCaseSummary[];
  fallbackTickers?: string[];
  activeSymbol: string;
  marketLabel: string;
  wsLive: boolean;
  scanning: boolean;
  onSelectSymbol: (symbol: string) => void;
}) {
  const { isDark } = useTheme();
  const [paused, setPaused] = useState(false);
  const [scanIdx, setScanIdx] = useState(0);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const slots = useMemo<RibbonSlot[]>(() => {
    const map = new Map<string, RibbonSlot>();

    for (const h of hits) {
      const rawScore = Number(
        h.score ?? Math.min(96, Math.max(40, 52 + ((h.volume_ratio ?? 1) - 1) * 14))
      );
      const dir = h.direction ?? (Number(h.change_24h_pct ?? 0) >= 0 ? "long" : "short");
      map.set(h.symbol, {
        label: shortTicker(h.symbol),
        symbol: h.symbol,
        score: Math.min(100, Math.max(0, Math.round(rawScore))),
        hasSignal: true,
        direction: dir,
      });
    }
    for (const s of scores) {
      const sc = normalizeScore(s.manipulation_score);
      const prev = map.get(s.symbol);
      if (!prev || sc > prev.score) {
        map.set(s.symbol, {
          label: shortTicker(s.symbol),
          symbol: s.symbol,
          score: sc,
          hasSignal: true,
          direction: prev?.direction ?? (sc >= 65 ? "short" : "long"),
        });
      }
    }
    for (const c of cases) {
      if (!map.has(c.symbol)) {
        const sc = normalizeScore(c.confidence);
        map.set(c.symbol, {
          label: shortTicker(c.symbol),
          symbol: c.symbol,
          score: sc,
          hasSignal: true,
        });
      }
    }
    const fillList = fallbackTickers && fallbackTickers.length > 0 ? fallbackTickers : FALLBACK_TICKERS;
    for (const fallback of fillList) {
      if (map.size >= 24) break;
      if (!map.has(fallback)) {
        map.set(fallback, {
          label: shortTicker(fallback),
          symbol: fallback,
          score: 12,
          hasSignal: false,
        });
      }
    }

    return Array.from(map.values()).slice(0, 24);
  }, [hits, scores, cases, fallbackTickers]);

  useEffect(() => {
    if (paused || slots.length === 0) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    if (reduce) return;
    const t = window.setInterval(() => {
      setScanIdx((i) => (i + 1) % slots.length);
    }, scanning ? 160 : 380);
    return () => window.clearInterval(t);
  }, [paused, scanning, slots.length]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    let raf = 0;
    let phase = 0;

    const resize = () => {
      const rect = canvas.parentElement?.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const w = Math.max(360, rect?.width ?? 900);
      const h = 72;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const draw = () => {
      const rect = canvas.parentElement?.getBoundingClientRect();
      const w = rect?.width ?? 900;
      const h = 72;
      if (!reduce && !paused) phase += scanning ? 0.12 : 0.05;

      ctx.clearRect(0, 0, w, h);
      const padX = 18;
      const plotW = w - padX * 2;
      const baseY = 50;
      const n = Math.max(slots.length, 1);
      const slotW = plotW / n;
      const beamX = padX + (scanIdx + 0.5) * slotW;

      ctx.strokeStyle = isDark ? "rgba(255,255,255,0.08)" : "rgba(15,23,42,0.12)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padX, baseY);
      ctx.lineTo(w - padX, baseY);
      ctx.stroke();

      if (!paused && !reduce) {
        const grad = ctx.createLinearGradient(beamX - 48, 0, beamX + 16, 0);
        grad.addColorStop(0, "rgba(229,169,60,0)");
        grad.addColorStop(0.75, isDark ? "rgba(229,169,60,0.16)" : "rgba(217,119,6,0.18)");
        grad.addColorStop(1, "rgba(229,169,60,0)");
        ctx.fillStyle = grad;
        ctx.fillRect(beamX - 48, 4, 64, baseY - 4);
      }

      slots.forEach((slot, idx) => {
        const cx = padX + (idx + 0.5) * slotW;
        const isSel = slot.symbol === activeSymbol;
        const isBeam = idx === scanIdx && !paused && !reduce;
        const isHov = idx === hoveredIdx;
        const jitter = reduce || paused ? 0 : slot.hasSignal ? Math.sin(phase + idx) * 2.6 : Math.sin(phase * 0.5 + idx) * 1.1;
        const amp = Math.max(4, (slot.score / 100) * 38 + (isBeam ? 7 : 0) + jitter);
        const topY = Math.max(6, baseY - amp);

        const col = !slot.hasSignal
          ? isBeam
            ? isDark ? "#e5a93c" : "#b45309"
            : isDark ? "rgba(255,255,255,0.22)" : "rgba(15,23,42,0.18)"
          : slot.score >= 70
          ? isDark ? "#ef455a" : "#dc2626"
          : slot.score >= 45
          ? isDark ? "#e5a93c" : "#d97706"
          : isDark ? "#14c878" : "#059669";

        ctx.strokeStyle = isSel ? (isDark ? "#e5a93c" : "#b45309") : col;
        ctx.lineWidth = isSel ? 2.5 : slot.hasSignal ? 1.8 : 1.1;
        ctx.beginPath();
        ctx.moveTo(cx, baseY);
        ctx.lineTo(cx, topY);
        ctx.stroke();

        if (slot.hasSignal || isBeam || isHov) {
          ctx.fillStyle = isSel ? (isDark ? "#ffffff" : "#0f172a") : col;
          ctx.fillRect(cx - 2, topY - 2, 4, 4);
        }

        ctx.font = isSel || slot.hasSignal ? "700 9.5px monospace" : "500 9px monospace";
        ctx.textAlign = "center";
        ctx.fillStyle = isSel
          ? isDark ? "#e5a93c" : "#b45309"
          : slot.hasSignal
          ? isDark ? "#eef0f3" : "#0f172a"
          : isBeam
          ? isDark ? "#e5a93c" : "#b45309"
          : isDark ? "#6b7280" : "#64748b";
        ctx.fillText(slot.label, cx, 64);
      });

      if (!reduce) raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, [slots, scanIdx, activeSymbol, hoveredIdx, paused, scanning, isDark]);

  const slotAtX = (clientX: number): number | null => {
    const canvas = canvasRef.current;
    if (!canvas || slots.length === 0) return null;
    const rect = canvas.getBoundingClientRect();
    const padX = 18;
    const plotW = rect.width - padX * 2;
    const rel = (clientX - rect.left - padX) / plotW;
    if (rel < 0 || rel > 1) return null;
    return Math.min(slots.length - 1, Math.max(0, Math.floor(rel * slots.length)));
  };

  const currentScanningSlot = slots[scanIdx];
  const hoveredSlot = hoveredIdx !== null ? slots[hoveredIdx] : null;
  const activeSignalsCount = slots.filter((s) => s.hasSignal).length;

  return (
    <BorderGlow glowColor="40 76 57" backgroundColor={isDark ? "#0f1218" : "var(--card)"} borderRadius={12}>
      <div className="p-3.5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2.5 font-mono text-[11px]">
            <StatusMark
              status={paused ? "done" : "running"}
              size={13}
              color={scanning ? (isDark ? "#14c878" : "#059669") : isDark ? "#e5a93c" : "#c26d0b"}
            />
            <span className="font-bold uppercase tracking-[0.08em] text-accent-text">
              {marketLabel} 实时狩猎声波带 · {scanning ? "全市场扫盘定位中…" : `巡检 ${currentScanningSlot?.symbol ?? "—"}`}
            </span>
            <span className="hidden text-text-2 sm:inline">
              | 捕获 <strong className="text-text">{activeSignalsCount}</strong> 个异动目标（点击声波峰值切换主舞台）
            </span>
            {hoveredSlot && (
              <span className="rounded border border-border bg-surface px-2 py-0.5 text-[10.5px] text-text">
                {hoveredSlot.symbol} · {hoveredSlot.hasSignal ? `异动分 ${hoveredSlot.score}` : "平稳监控"}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <ShinyText
              text={wsLive ? "WS STREAM LIVE" : paused ? "PAUSED" : "POLLING ACTIVE"}
              color={wsLive ? (isDark ? "#14c878" : "#059669") : isDark ? "#e5a93c" : "#9a4a06"}
              shineColor={isDark ? "#ffffff" : "#f59e0b"}
            />
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2.5 py-1 font-mono text-[10.5px] text-text-2 transition hover:border-accent/50 hover:text-text"
            >
              {paused ? <Play className="size-3" /> : <Pause className="size-3" />}
              {paused ? "恢复" : "暂停"}
            </button>
          </div>
        </div>

        <div className="relative h-[72px] w-full overflow-hidden rounded-lg border border-border/60 bg-surface">
          <canvas
            ref={canvasRef}
            onMouseMove={(e) => setHoveredIdx(slotAtX(e.clientX))}
            onMouseLeave={() => setHoveredIdx(null)}
            onClick={(e) => {
              const idx = slotAtX(e.clientX);
              if (idx !== null && slots[idx]) {
                onSelectSymbol(slots[idx].symbol);
              }
            }}
            className="block h-[72px] w-full cursor-pointer"
          />
        </div>
      </div>
    </BorderGlow>
  );
}
