import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { fetchWsTicket } from "@/lib/api";
import { apiUrl } from "@/shared/config";

export interface LiveTick {
  price: number;
  change_24h_pct: number;
  volume: number;
  market_id?: string;
  ts: number;
}

export function useMarketTickStream(enabled = true) {
  const qc = useQueryClient();
  const [connected, setConnected] = useState(false);
  const [lastTickAt, setLastTickAt] = useState<number>(0);
  const [ticksBySymbol, setTicksBySymbol] = useState<Record<string, LiveTick>>({});
  const unmountedRef = useRef(false);

  useEffect(() => {
    unmountedRef.current = false;
    if (!enabled) return;

    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let attempt = 0;

    const connect = async () => {
      try {
        const ticket = await fetchWsTicket();
        if (unmountedRef.current) return;
        const base = new URL(apiUrl("/ws"), window.location.origin);
        base.protocol = base.protocol === "https:" ? "wss:" : "ws:";
        base.searchParams.set("ticket", ticket);

        ws = new WebSocket(base.toString());
        ws.onopen = () => {
          attempt = 0;
          setConnected(true);
          ws?.send(
            JSON.stringify({
              action: "subscribe",
              channels: ["market_ticks", "paper_positions"],
            }),
          );
        };
        ws.onmessage = (ev) => {
          try {
            const msg = JSON.parse(String(ev.data)) as {
              channel?: string;
              data?: { ticks?: Record<string, LiveTick> };
            };
            if (msg.channel === "market_ticks" && msg.data?.ticks) {
              setTicksBySymbol((prev) => ({ ...prev, ...msg.data!.ticks }));
              setLastTickAt(Date.now());
            } else if (msg.channel === "paper_positions") {
              void qc.invalidateQueries({ queryKey: ["signals", "paper-positions"] });
            }
          } catch {
            // ignore malformed frame
          }
        };
        ws.onclose = () => {
          setConnected(false);
          if (!unmountedRef.current) {
            const delay = Math.min(15_000, 1_500 * Math.pow(1.6, attempt++));
            reconnectTimer = window.setTimeout(connect, delay);
          }
        };
        ws.onerror = () => {
          ws?.close();
        };
      } catch {
        setConnected(false);
        if (!unmountedRef.current) {
          const delay = Math.min(15_000, 3_000 * Math.pow(1.5, attempt++));
          reconnectTimer = window.setTimeout(connect, delay);
        }
      }
    };

    void connect();

    return () => {
      unmountedRef.current = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [enabled, qc]);

  return { connected, lastTickAt, ticksBySymbol };
}
