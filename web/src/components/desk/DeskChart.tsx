import { useEffect, useRef } from "react";
import {
  CandlestickSeries,
  ColorType,
  HistogramSeries,
  LineStyle,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type SeriesMarker,
  type Time,
} from "lightweight-charts";
import { useTheme } from "@/theme/ThemeProvider";

export interface DeskCandle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export interface DeskPriceLine {
  price: number;
  title: string;
  color: string;
  dashed?: boolean;
}

export interface DeskMarker {
  time: number;
  position: "aboveBar" | "belowBar" | "inBar";
  color: string;
  shape: "circle" | "square" | "arrowUp" | "arrowDown";
  text?: string;
}

export function DeskChart({
  candles,
  priceLines = [],
  markers = [],
  volume = false,
  background = "#0b0d10",
  text = "#949ba6",
  grid = "#141820",
  up = "#14c878",
  down = "#ef455a",
  crosshairColor = "#e5a93c",
}: {
  candles: DeskCandle[];
  priceLines?: DeskPriceLine[];
  markers?: DeskMarker[];
  volume?: boolean;
  background?: string;
  text?: string;
  grid?: string;
  up?: string;
  down?: string;
  crosshairColor?: string;
}) {
  const { isDark } = useTheme();
  const darkBgSet = new Set(["#07080b", "#090b0f", "#0b0d10", "#0e1116"]);
  const darkGridSet = new Set(["#141820", "#151922", "#171b24", "#1a2030"]);
  const resolvedBg = !isDark && darkBgSet.has(background.toLowerCase()) ? "#ffffff" : background;
  const resolvedText = !isDark && (text.toLowerCase() === "#949ba6" || text.toLowerCase() === "#8b93a3" || text.toLowerCase() === "#9aa3b2") ? "#475569" : text;
  const resolvedGrid = !isDark && darkGridSet.has(grid.toLowerCase()) ? "#e2e8f0" : grid;
  const resolvedScaleBorder = isDark ? "#202530" : "#cbd5e1";
  const resolvedCrosshairLabelBg = isDark ? "#171b24" : "#f1f5f9";
  const resolvedCrosshair = !isDark && crosshairColor.toLowerCase() === "#e5a93c" ? "#b45309" : crosshairColor;

  const node = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const series = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const markersPlugin = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const volumeSeries = useRef<ISeriesApi<"Histogram"> | null>(null);
  const lineRefs = useRef<IPriceLine[]>([]);

  useEffect(() => {
    const el = node.current;
    if (!el) return;
    const next = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: resolvedBg },
        textColor: resolvedText,
        fontFamily: '"JetBrains Mono", ui-monospace, monospace',
        fontSize: 11,
        attributionLogo: false,
      },
      grid: {
        vertLines: { color: resolvedGrid },
        horzLines: { color: resolvedGrid },
      },
      rightPriceScale: { borderColor: resolvedScaleBorder },
      timeScale: { borderColor: resolvedScaleBorder, timeVisible: true, secondsVisible: false },
      crosshair: {
        vertLine: { color: resolvedCrosshair, labelBackgroundColor: resolvedCrosshairLabelBg },
        horzLine: { color: resolvedCrosshair, labelBackgroundColor: resolvedCrosshairLabelBg },
      },
      handleScroll: true,
      handleScale: true,
    });
    const price = next.addSeries(CandlestickSeries, {
      upColor: up,
      downColor: down,
      borderUpColor: up,
      borderDownColor: down,
      wickUpColor: up,
      wickDownColor: down,
    });
    const bars = volume
      ? next.addSeries(HistogramSeries, {
          priceFormat: { type: "volume" },
          priceScaleId: "volume",
        })
      : null;
    if (bars) next.priceScale("volume").applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
    chart.current = next;
    series.current = price;
    markersPlugin.current = createSeriesMarkers(price, []);
    volumeSeries.current = bars;
    let resizeRaf = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(() => next.timeScale().fitContent());
    });
    observer.observe(el);
    return () => {
      cancelAnimationFrame(resizeRaf);
      observer.disconnect();
      markersPlugin.current?.detach();
      markersPlugin.current = null;
      lineRefs.current = [];
      next.remove();
      chart.current = null;
      series.current = null;
      volumeSeries.current = null;
    };
  }, [resolvedBg, resolvedText, resolvedGrid, resolvedScaleBorder, resolvedCrosshair, resolvedCrosshairLabelBg, up, down, volume]);

  useEffect(() => {
    if (!series.current || candles.length === 0) return;
    const rows = candles.map((bar) => ({
      time: bar.time as Time,
      open: bar.open,
      high: bar.high,
      low: bar.low,
      close: bar.close,
    }));
    series.current.setData(rows);
    volumeSeries.current?.setData(
      candles.map((bar) => ({
        time: bar.time as Time,
        value: bar.volume ?? 0,
        color: bar.close >= bar.open ? "rgba(20,200,120,0.3)" : "rgba(239,69,90,0.3)",
      }))
    );
    chart.current?.timeScale().fitContent();
  }, [candles]);

  useEffect(() => {
    const s = series.current;
    if (!s) return;
    for (const prev of lineRefs.current) {
      try {
        s.removePriceLine(prev);
      } catch {
        // ignore stale handle during chart unmount
      }
    }
    lineRefs.current = priceLines
      .filter((item) => Number.isFinite(item.price) && item.price > 0)
      .map((pl) =>
        s.createPriceLine({
          price: pl.price,
          color: pl.color,
          lineWidth: 1,
          lineStyle: pl.dashed === false ? LineStyle.Solid : LineStyle.Dashed,
          axisLabelVisible: true,
          title: pl.title,
        })
      );
  }, [priceLines, candles]);

  useEffect(() => {
    if (!markersPlugin.current) return;
    const mapped: SeriesMarker<Time>[] = markers
      .filter((m) => Number.isFinite(m.time))
      .slice()
      .sort((a, b) => a.time - b.time)
      .map((m) => ({
        time: m.time as Time,
        position: m.position,
        color: m.color,
        shape: m.shape,
        text: m.text,
      }));
    markersPlugin.current.setMarkers(mapped);
  }, [markers, candles]);

  return <div ref={node} className="h-full min-h-0 w-full" />;
}
