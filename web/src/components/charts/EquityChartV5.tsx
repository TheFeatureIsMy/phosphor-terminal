import { useEffect, useRef } from "react";
import {
  AreaSeries,
  ColorType,
  CrosshairMode,
  LineSeries,
  LineStyle,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type Time,
} from "lightweight-charts";
import { useTheme } from "@/theme/ThemeProvider";

export interface ChartPoint {
  date: string;
  value: number;
}

export interface MultiLineSeriesInput {
  id: string;
  label: string;
  color: string;
  dashed?: boolean;
  data: ChartPoint[];
}

export interface EquityChartHover {
  date: string;
  values: Record<string, number>;
}

/** Normalize ISO / date strings into strictly ascending unique YYYY-MM-DD or UTCTimestamp for lightweight-charts v5 */
function normalizeSeries(points: ChartPoint[]): Array<{ time: Time; value: number; rawDate: string }> {
  const byKey = new Map<string | number, { time: Time; value: number; rawDate: string; sortKey: number }>();

  for (const pt of points) {
    if (!Number.isFinite(pt.value) || !pt.date) continue;
    const raw = pt.date.trim();
    const isoDay = raw.slice(0, 10);
    // Prefer YYYY-MM-DD business-day format when valid; fallback to unix seconds for intraday timestamps
    if (/^\d{4}-\d{2}-\d{2}$/.test(isoDay) && raw.length <= 10) {
      const ms = Date.parse(`${isoDay}T00:00:00Z`);
      if (!Number.isNaN(ms)) {
        byKey.set(isoDay, { time: isoDay as Time, value: pt.value, rawDate: raw, sortKey: ms });
        continue;
      }
    }
    const ms = Date.parse(raw);
    if (!Number.isNaN(ms)) {
      if (raw.length > 10 && raw.includes(":")) {
        const sec = Math.floor(ms / 1000);
        byKey.set(sec, { time: sec as Time, value: pt.value, rawDate: raw, sortKey: ms });
      } else {
        const day = new Date(ms).toISOString().slice(0, 10);
        byKey.set(day, { time: day as Time, value: pt.value, rawDate: raw, sortKey: ms });
      }
    }
  }

  return Array.from(byKey.values())
    .sort((a, b) => a.sortKey - b.sortKey)
    .map(({ time, value, rawDate }) => ({ time, value, rawDate }));
}

function formatTimeKey(t: Time): string {
  if (typeof t === "string") return t;
  if (typeof t === "number") return new Date(t * 1000).toISOString().slice(0, 10);
  const mm = String(t.month).padStart(2, "0");
  const dd = String(t.day).padStart(2, "0");
  return `${t.year}-${mm}-${dd}`;
}

export function EquityChartV5({
  mode = "equity",
  primaryData = [],
  overlayData = [],
  drawdownData = [],
  multiSeries = [],
  positive = true,
  height = 300,
  valueSuffix = "%",
  onHover,
}: {
  mode?: "equity" | "dd" | "multi";
  primaryData?: ChartPoint[];
  overlayData?: ChartPoint[];
  drawdownData?: ChartPoint[];
  multiSeries?: MultiLineSeriesInput[];
  positive?: boolean;
  height?: number;
  valueSuffix?: string;
  onHover?: (hover: EquityChartHover | null) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const onHoverRef = useRef(onHover);
  onHoverRef.current = onHover;
  const { palette, isCnPolarity } = useTheme();

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const isCyber = palette === "cyber";
    const bg = isCyber ? "rgba(24, 24, 27, 0)" : "#121216";
    const text = isCyber ? "#a1a1aa" : "#9ba0ae";
    const grid = isCyber ? "rgba(255,255,255,0.035)" : "#26262c";
    const border = isCyber ? "rgba(255,255,255,0.07)" : "#26262c";
    const rawGreen = isCyber ? "#00ff9d" : "#3df584";
    const rawRed = isCyber ? "#ff3b3b" : "#ff4d6d";
    const bull = isCnPolarity ? rawRed : rawGreen;
    const bear = isCnPolarity ? rawGreen : rawRed;
    const greenTop = isCyber ? "rgba(0, 255, 157, 0.14)" : "rgba(61, 245, 132, 0.24)";
    const redTop = isCyber ? "rgba(255, 59, 59, 0.16)" : "rgba(255, 77, 109, 0.24)";
    const bullTop = isCnPolarity ? redTop : greenTop;
    const bearTop = isCnPolarity ? greenTop : redTop;
    const ddTop = isCnPolarity ? "rgba(0, 255, 157, 0.02)" : "rgba(255, 59, 59, 0.02)";
    const ddBottom = isCnPolarity
      ? isCyber ? "rgba(0, 255, 157, 0.18)" : "rgba(61, 245, 132, 0.22)"
      : isCyber ? "rgba(255, 59, 59, 0.2)" : "rgba(255, 77, 109, 0.22)";
    const accent = isCyber ? "#00ff9d" : "#d8ff3d";
    const crosshairLabel = isCyber ? "#111111" : "#17171c";

    const chart: IChartApi = createChart(el, {
      width: el.clientWidth || 640,
      height,
      layout: {
        background: { type: ColorType.Solid, color: bg },
        textColor: text,
        fontFamily: isCyber
          ? "'IBM Plex Mono', ui-monospace, monospace"
          : "'JetBrains Mono', ui-monospace, monospace",
        fontSize: 11,
        attributionLogo: false,
      },
      grid: {
        vertLines: { visible: false },
        horzLines: { color: grid, style: LineStyle.Dashed },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: isCyber ? "rgba(0,255,157,0.28)" : "rgba(255,255,255,0.22)",
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: crosshairLabel,
        },
        horzLine: {
          color: isCyber ? "rgba(0,255,157,0.18)" : "rgba(255,255,255,0.16)",
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: crosshairLabel,
        },
      },
      rightPriceScale: {
        borderVisible: false,
        scaleMargins: { top: 0.12, bottom: 0.08 },
      },
      timeScale: {
        borderColor: border,
        timeVisible: false,
        fixLeftEdge: true,
        fixRightEdge: true,
      },
      handleScroll: { mouseWheel: false, pressedMouseMove: true },
      handleScale: { mouseWheel: false, pinch: true, axisPressedMouseMove: true },
    });

    const seriesMap = new Map<string, ISeriesApi<"Area" | "Line">>();
    const fmt = (v: number) =>
      valueSuffix === "%"
        ? `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`
        : `${v.toFixed(2)}${valueSuffix}`;

    if (mode === "multi") {
      for (const s of multiSeries) {
        const norm = normalizeSeries(s.data);
        if (norm.length < 2) continue;
        const line = chart.addSeries(LineSeries, {
          color: s.color,
          lineWidth: s.dashed ? 1.5 as 2 : 2,
          lineStyle: s.dashed ? LineStyle.Dashed : LineStyle.Solid,
          priceLineVisible: false,
          crosshairMarkerRadius: 4,
          priceFormat: { type: "custom", formatter: fmt },
        });
        line.setData(norm.map((p) => ({ time: p.time, value: p.value })));
        seriesMap.set(s.id, line);
      }
    } else if (mode === "dd") {
      const normDd = normalizeSeries(drawdownData);
      if (normDd.length >= 2) {
        const ddSeries = chart.addSeries(AreaSeries, {
          lineColor: bear,
          lineWidth: 2,
          topColor: ddTop,
          bottomColor: ddBottom,
          invertFilledArea: true,
          priceLineVisible: false,
          priceFormat: { type: "custom", formatter: (v: number) => `${v.toFixed(1)}%` },
        });
        ddSeries.setData(normDd.map((p) => ({ time: p.time, value: p.value })));
        seriesMap.set("dd", ddSeries);
      }
    } else {
      const normPrimary = normalizeSeries(primaryData);
      if (normPrimary.length >= 2) {
        const lineColor = positive ? bull : bear;
        const area = chart.addSeries(AreaSeries, {
          lineColor,
          lineWidth: 2,
          topColor: positive ? bullTop : bearTop,
          bottomColor: "rgba(0, 0, 0, 0)",
          priceLineVisible: true,
          priceLineColor: lineColor,
          priceLineStyle: LineStyle.Dotted,
          crosshairMarkerRadius: 4,
          priceFormat: { type: "custom", formatter: fmt },
        });
        area.setData(normPrimary.map((p) => ({ time: p.time, value: p.value })));
        seriesMap.set("primary", area);
      }

      const normOverlay = normalizeSeries(overlayData);
      if (normOverlay.length >= 2) {
        const ov = chart.addSeries(LineSeries, {
          color: accent,
          lineWidth: 1.5 as 2,
          lineStyle: LineStyle.Dashed,
          priceLineVisible: false,
          priceFormat: { type: "custom", formatter: fmt },
        });
        ov.setData(normOverlay.map((p) => ({ time: p.time, value: p.value })));
        seriesMap.set("overlay", ov);
      }
    }

    chart.timeScale().fitContent();

    chart.subscribeCrosshairMove((param) => {
      if (!onHoverRef.current) return;
      if (!param.time || !param.point || param.point.x < 0 || param.point.y < 0) {
        onHoverRef.current(null);
        return;
      }
      const values: Record<string, number> = {};
      for (const [id, s] of seriesMap.entries()) {
        const pt = param.seriesData.get(s) as { value?: number } | undefined;
        if (pt && typeof pt.value === "number" && Number.isFinite(pt.value)) {
          values[id] = pt.value;
        }
      }
      if (Object.keys(values).length > 0) {
        onHoverRef.current({ date: formatTimeKey(param.time), values });
      }
    });

    const ro = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (width && width > 40) {
        chart.applyOptions({ width: Math.floor(width) });
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.remove();
    };
  }, [mode, primaryData, overlayData, drawdownData, multiSeries, positive, height, valueSuffix, palette, isCnPolarity]);

  return <div ref={containerRef} className="w-full" style={{ height }} />;
}
