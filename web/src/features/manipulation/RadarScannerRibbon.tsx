import { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { VoltCard } from "@/components/shell/VoltCard";
import type { ManipulationCaseSummary, ManipulationScore, ScannerHitItem } from "@/lib/types";
import { cn } from "@/lib/utils";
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
 * 全市场实时狩猎声波带（三主题自适应 + 键盘无障碍支持）：
 * - 实时融合 scannerHits + manipulationScores + activeCases 生成最多 24 路脉冲矩阵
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
  const { palette, isDark } = useTheme();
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

    // Dual-theme aligned palette tokens (VOLT vs Cyber Terminal Glass)
    const isCyber = palette === "cyber";
    const accentColor = isCyber ? "#00ff9d" : "#d8ff3d";
    const beamRgb = isCyber ? "0,255,157" : "216,255,61";
    const dangerColor = isCyber ? "#ff3b3b" : "#ff4d6d";
    const warnColor = isCyber ? "#ffb800" : "#ffb84d";
    const safeColor = isCyber ? "#00ff9d" : "#3df584";

    const resize = () => {
      const rect = canvas.parentElement?.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const w = Math.max(360, rect?.width ?? 900);
      const h = 68;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const draw = () => {
      const rect = canvas.parentElement?.getBoundingClientRect();
      const w = rect?.width ?? 900;
      const h = 68;
      if (!reduce && !paused) phase += scanning ? 0.12 : 0.05;

      ctx.clearRect(0, 0, w, h);
      const padX = 18;
      const plotW = w - padX * 2;
      const baseY = 47;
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
        grad.addColorStop(0, `rgba(${beamRgb},0)`);
        grad.addColorStop(0.75, `rgba(${beamRgb},${isDark ? 0.18 : 0.14})`);
        grad.addColorStop(1, `rgba(${beamRgb},0)`);
        ctx.fillStyle = grad;
        ctx.fillRect(beamX - 48, 4, 64, baseY - 4);
      }

      slots.forEach((slot, idx) => {
        const cx = padX + (idx + 0.5) * slotW;
        const isSel = slot.symbol === activeSymbol;
        const isBeam = idx === scanIdx && !paused && !reduce;
        const isHov = idx === hoveredIdx;
        const jitter =
          reduce || paused
            ? 0
            : slot.hasSignal
            ? Math.sin(phase + idx) * 2.2
            : Math.sin(phase * 0.5 + idx) * 0.9;
        const amp = Math.max(4, (slot.score / 100) * 35 + (isBeam ? 5 : 0) + jitter);
        const topY = Math.max(6, baseY - amp);

        const col = !slot.hasSignal
          ? isBeam
            ? accentColor
            : isDark
            ? "rgba(255,255,255,0.22)"
            : "rgba(15,23,42,0.20)"
          : slot.score >= 70
          ? dangerColor
          : slot.score >= 45
          ? warnColor
          : safeColor;

        ctx.strokeStyle = isSel ? accentColor : col;
        ctx.lineWidth = isSel ? 2.5 : slot.hasSignal ? 1.8 : 1.1;
        ctx.beginPath();
        ctx.moveTo(cx, baseY);
        ctx.lineTo(cx, topY);
        ctx.stroke();

        if (slot.hasSignal || isBeam || isHov) {
          ctx.fillStyle = isSel ? accentColor : col;
          ctx.fillRect(cx - 2, topY - 2, 4, 4);
        }

        ctx.font = isSel || slot.hasSignal ? "700 10px monospace" : "500 9.5px monospace";
        ctx.textAlign = "center";
        ctx.fillStyle = isSel
          ? accentColor
          : slot.hasSignal
          ? isDark
            ? "#f4f4f6"
            : "#0f172a"
          : isBeam
          ? accentColor
          : isDark
          ? "#8a8b99"
          : "#4e5c72";
        ctx.fillText(slot.label, cx, 61);
      });

      if (!reduce) raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, [slots, scanIdx, activeSymbol, hoveredIdx, paused, scanning, palette, isDark]);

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

  const stepActiveSymbol = (delta: number) => {
    if (slots.length === 0) return;
    const cur = slots.findIndex((s) => s.symbol === activeSymbol);
    const next = cur < 0 ? 0 : (cur + delta + slots.length) % slots.length;
    onSelectSymbol(slots[next].symbol);
  };

  return (
    <VoltCard className="p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span
            className={cn(
              "size-2 rounded-full",
              paused ? "bg-text-3" : scanning ? "animate-ping bg-bull" : "bg-accent"
            )}
          />
          <span className="font-semibold text-text">
            {marketLabel} 狩猎声波带 ·{" "}
            {scanning ? "全市场扫盘定位中…" : `巡检 ${currentScanningSlot?.symbol ?? "—"}`}
          </span>
          <span className="hidden text-text-2 sm:inline">
            · 捕获 <strong className="tnum font-mono text-text">{activeSignalsCount}</strong> 个异动目标（点击或左右方向键切换）
          </span>
          {hoveredSlot && (
            <span className="rounded-md border border-border bg-surface px-2 py-0.5 font-mono text-[11px] text-text">
              {hoveredSlot.symbol} · {hoveredSlot.hasSignal ? `异动分 ${hoveredSlot.score}` : "平稳监控"}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <span
            className={cn(
              "rounded-full border px-2 py-0.5 text-[11px] font-medium",
              wsLive
                ? "border-bull/30 bg-bull-soft text-bull"
                : paused
                ? "border-border bg-surface text-text-3"
                : "border-accent/25 bg-accent-soft text-accent-text"
            )}
          >
            {wsLive ? "实时推送" : paused ? "已暂停" : "高频轮询"}
          </span>
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            aria-label={paused ? "恢复声波扫描" : "暂停声波扫描"}
            className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-2.5 py-1 text-[11px] font-medium text-text-2 transition hover:border-border-hover hover:text-text"
          >
            {paused ? <Play className="size-3" /> : <Pause className="size-3" />}
            <span>{paused ? "恢复" : "暂停"}</span>
          </button>
        </div>
      </div>

      <div
        role="region"
        tabIndex={0}
        aria-label={`${marketLabel} 实时狩猎声波带，当前焦点 ${activeSymbol}，共 ${activeSignalsCount} 个异动标的，使用左右方向键切换`}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") {
            e.preventDefault();
            stepActiveSymbol(1);
          } else if (e.key === "ArrowLeft") {
            e.preventDefault();
            stepActiveSymbol(-1);
          }
        }}
        className="relative h-[68px] w-full overflow-hidden rounded-xl border border-border/70 bg-surface"
      >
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
          className="block h-[68px] w-full cursor-pointer"
        />
      </div>
    </VoltCard>
  );
}
