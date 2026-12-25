import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { parseSymbolMeta } from "./symbolIconUtils";

/**
 * Multi-Asset Official Symbol Icon (Crypto · US · HK · A-Share)
 *
 * Resolution strategy:
 * 1. Crypto (`BTC/USDT`, `SOL/USDT`, `PEPE/USDT`, ...):
 *    jsDelivr spothq circular vector SVG (`viewBox="0 0 32 32"`, scales cleanly to any size)
 *    -> CoinCap 128x128 circular @2x PNG (covers 1,000+ coins incl. PEPE/SUI/WIF/TAO)
 *    -> Deterministic brand monogram
 * 2. US / HK / A-Share Equities (`NVDA`, `00700.HK`, `600519.SH`, `300750.SZ`):
 *    FinancialModelingPrep official corporate logo PNG (mapped `.SH -> .SS`, 5-digit HK -> 4-digit) -> Monogram
 *    Rendered on a soft matte circular plate so dark corporate marks remain razor-sharp on dark terminals.
 * 3. Module-level cache remembers resolved & failed URLs across route switches for zero flicker.
 */

const resolvedUrlCache = new Map<string, string>();
const failedUrlCache = new Set<string>();

export type SymbolIconSize = "xs" | "sm" | "md" | "lg" | number;

export interface SymbolIconProps {
  symbol: string;
  size?: SymbolIconSize;
  className?: string;
}

const SIZE_CLS: Record<"xs" | "sm" | "md" | "lg", { box: string; text: string }> = {
  xs: { box: "size-4", text: "text-[11px] scale-[0.75]" },
  sm: { box: "size-5", text: "text-[11px] scale-[0.82]" },
  md: { box: "size-6", text: "text-[11px] scale-[0.88]" },
  lg: { box: "size-8", text: "text-[11px]" },
};

function resolveSize(size: SymbolIconSize): { box: string; text: string; px?: number } {
  if (typeof size === "number") {
    const text =
      size <= 16
        ? "text-[11px] scale-[0.75]"
        : size <= 20
        ? "text-[11px] scale-[0.82]"
        : size <= 24
        ? "text-[11px] scale-[0.88]"
        : "text-[11px]";
    return { box: "", text, px: size };
  }
  return SIZE_CLS[size];
}

/**
 * Renders the authentic brand logo for any Crypto, US, HK, or A-Share ticker
 * with automatic multi-CDN fallback and deterministic monogram badge.
 */
export function SymbolIcon({ symbol, size = "sm", className }: SymbolIconProps) {
  const meta = useMemo(() => parseSymbolMeta(symbol), [symbol]);
  const cacheKey = `${meta.market}:${meta.baseCode}`;

  const [candidateIdx, setCandidateIdx] = useState<number>(() => {
    const cached = resolvedUrlCache.get(cacheKey);
    if (cached) {
      const found = meta.urls.indexOf(cached);
      if (found >= 0) return found;
    }
    const firstValid = meta.urls.findIndex((u) => !failedUrlCache.has(u));
    return firstValid >= 0 ? firstValid : meta.urls.length;
  });
  const [loaded, setLoaded] = useState<boolean>(() => resolvedUrlCache.has(cacheKey));

  useEffect(() => {
    const cached = resolvedUrlCache.get(cacheKey);
    if (cached) {
      const found = meta.urls.indexOf(cached);
      if (found >= 0) {
        setCandidateIdx(found);
        setLoaded(true);
        return;
      }
    }
    const firstValid = meta.urls.findIndex((u) => !failedUrlCache.has(u));
    setCandidateIdx(firstValid >= 0 ? firstValid : meta.urls.length);
    setLoaded(false);
  }, [cacheKey, meta.urls]);

  const activeUrl = candidateIdx < meta.urls.length ? meta.urls[candidateIdx] : null;
  const isEquity = meta.market !== "crypto";
  const sz = resolveSize(size);

  const handleError = () => {
    if (activeUrl) failedUrlCache.add(activeUrl);
    setLoaded(false);
    let next = candidateIdx + 1;
    while (next < meta.urls.length && failedUrlCache.has(meta.urls[next])) {
      next++;
    }
    setCandidateIdx(next);
  };

  const handleLoad = () => {
    if (activeUrl) resolvedUrlCache.set(cacheKey, activeUrl);
    setLoaded(true);
  };

  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full select-none ring-1 ring-white/12",
        sz.box,
        className
      )}
      style={{
        ...(sz.px != null ? { width: sz.px, height: sz.px } : {}),
        background:
          activeUrl && loaded
            ? isEquity
              ? "rgba(241, 243, 247, 0.94)"
              : "transparent"
            : `color-mix(in srgb, ${meta.brandColor} 22%, var(--surface))`,
      }}
    >
      {/* Deterministic monogram shown while loading or when no logo is available */}
      {(!activeUrl || !loaded) && (
        <span
          className={cn("font-mono font-bold leading-none tracking-tighter", sz.text)}
          style={{ color: meta.brandColor }}
        >
          {meta.monogram}
        </span>
      )}

      {activeUrl && (
        <img
          src={activeUrl}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={handleLoad}
          onError={handleError}
          className={cn(
            "absolute inset-0 h-full w-full rounded-full transition-opacity duration-150",
            isEquity ? "object-contain p-[1.5px]" : "object-cover",
            loaded ? "opacity-100" : "opacity-0"
          )}
        />
      )}
    </span>
  );
}
