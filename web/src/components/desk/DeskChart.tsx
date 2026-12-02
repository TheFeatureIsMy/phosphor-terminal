import { useEffect, useRef } from "react";
import {
  CandlestickSeries,
  ColorType,
  HistogramSeries,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type SeriesMarker,
  type Time,
} from "lightweight-charts";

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
  background = "#121216",
  text = "#9ba0ae",
  grid = "#1c1c22",
  up = "#3df584",
  down = "#ff4d6d",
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
}) {
  const node = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const series = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const markersPlugin = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const volumeSeries = useRef<ISeriesApi<"Histogram"> | null>(null);
  const activeLines = useRef<ReturnType<ISeriesApi<"Candlestick">["createPriceLine"]>[]>([]);

  useEffect(() => {
    const el = node.current;
    if (!el) return;
    const next = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: background },
        textColor: text,
        fontFamily: '"JetBrains Mono", ui-monospace, monospace',
        fontSize: 11,
        attributionLogo: false,
      },
      grid: {
        vertLines: { color: grid },
        horzLines: { color: grid },
      },
      rightPriceScale: { borderColor: "#26262c" },
      timeScale: { borderColor: "#26262c", timeVisible: true, secondsVisible: false },
      crosshair: {
        vertLine: { color: "#d8ff3d", labelBackgroundColor: "#22260f" },
        horzLine: { color: "#d8ff3d", labelBackgroundColor: "#22260f" },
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
    const observer = new ResizeObserver(() => next.timeScale().fitContent());
    observer.observe(el);
    return () => {
      observer.disconnect();
      markersPlugin.current?.detach();
      markersPlugin.current = null;
      next.remove();
      chart.current = null;
      series.current = null;
      volumeSeries.current = null;
    };
  }, [background, text, grid, up, down, volume]);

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
        color: bar.close >= bar.open ? "rgba(31,191,117,0.35)" : "rgba(240,68,82,0.35)",
      })),
    );
    chart.current?.timeScale().fitContent();
  }, [candles]);

  useEffect(() => {
    const s = series.current;
    if (!s) return;
    for (const line of activeLines.current) {
      try {
        s.removePriceLine(line);
      } catch {
        // ignore detached line cleanup
      }
    }
    activeLines.current = [];
    for (const item of priceLines) {
      if (!Number.isFinite(item.price) || item.price <= 0) continue;
      activeLines.current.push(
        s.createPriceLine({
          price: item.price,
          color: item.color,
          lineWidth: 1,
          lineStyle: 2,
          axisLabelVisible: true,
          title: item.title,
        }),
      );
    }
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
