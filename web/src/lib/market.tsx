import { createContext, useContext, useState, type ReactNode } from "react";

export type MarketScopeId = "all" | "crypto" | "a_share" | "us_stock" | "hk_stock";

export interface MarketMeta {
  id: MarketScopeId;
  label: string;
  shortLabel: string;
  quoteAsset: string;
  defaultSymbol: string;
  watchSymbols: string[];
  settlement: string;
  description: string;
}

export const MARKET_METAS: Record<MarketScopeId, MarketMeta> = {
  all: {
    id: "all",
    label: "全市场",
    shortLabel: "全市场",
    quoteAsset: "*",
    defaultSymbol: "BTC/USDT",
    watchSymbols: ["BTC/USDT", "NVDA", "600519.SH", "00700.HK", "SOL/USDT"],
    settlement: "跨市场联扫",
    description: "聚合 Crypto、A股、美股与港股全量行情机会雷达",
  },
  crypto: {
    id: "crypto",
    label: "加密货币",
    shortLabel: "Crypto",
    quoteAsset: "USDT",
    defaultSymbol: "BTC/USDT",
    watchSymbols: ["BTC/USDT", "ETH/USDT", "SOL/USDT", "PEPE/USDT", "DOGE/USDT"],
    settlement: "24/7 · T+0",
    description: "主流现货与永续合约全市场量价/资金费率扫描",
  },
  a_share: {
    id: "a_share",
    label: "沪深 A 股",
    shortLabel: "A股",
    quoteAsset: "CNY",
    defaultSymbol: "600519.SH",
    watchSymbols: ["600519.SH", "300750.SZ", "688981.SH", "300059.SZ", "002594.SZ"],
    settlement: "T+1 · ±10%涨跌停",
    description: "沪深主板/创业板/科创板全市场量比动量与涨跌停约束",
  },
  us_stock: {
    id: "us_stock",
    label: "美股",
    shortLabel: "美股",
    quoteAsset: "USD",
    defaultSymbol: "NVDA",
    watchSymbols: ["NVDA", "AAPL", "TSLA", "MSFT", "SPY"],
    settlement: "美东盘中 · 允许做空",
    description: "NASDAQ / NYSE 科技龙头、ETF 与盘中放量异动扫描",
  },
  hk_stock: {
    id: "hk_stock",
    label: "港股",
    shortLabel: "港股",
    quoteAsset: "HKD",
    defaultSymbol: "00700.HK",
    watchSymbols: ["00700.HK", "09988.HK", "03690.HK", "01810.HK", "01211.HK"],
    settlement: "HKEX · T+0 · 100股/手",
    description: "香港主板科网/恒生指数成分放量异动与资金跟踪",
  },
};

export const MARKET_LIST: MarketMeta[] = [
  MARKET_METAS.all,
  MARKET_METAS.crypto,
  MARKET_METAS.a_share,
  MARKET_METAS.us_stock,
  MARKET_METAS.hk_stock,
];

interface MarketScopeContextValue {
  market: MarketScopeId;
  meta: MarketMeta;
  setMarket: (next: MarketScopeId) => void;
}

const MarketScopeContext = createContext<MarketScopeContextValue>({
  market: "all",
  meta: MARKET_METAS.all,
  setMarket: () => {},
});

export function MarketScopeProvider({ children }: { children: ReactNode }) {
  const [market, setMarketState] = useState<MarketScopeId>(() => {
    const saved = window.localStorage.getItem("alphaloop_market_scope") as MarketScopeId | null;
    return saved && saved in MARKET_METAS ? saved : "all";
  });

  const setMarket = (next: MarketScopeId) => {
    setMarketState(next);
    window.localStorage.setItem("alphaloop_market_scope", next);
  };

  return (
    <MarketScopeContext.Provider value={{ market, meta: MARKET_METAS[market], setMarket }}>
      {children}
    </MarketScopeContext.Provider>
  );
}

export function inferMarketFromSymbol(symbol: string): MarketScopeId {
  const s = symbol.trim().toUpperCase();
  if (!s) return "crypto";
  if (s.endsWith(".SH") || s.endsWith(".SZ") || /^\d{6}$/.test(s)) return "a_share";
  if (s.endsWith(".HK") || /^\d{5}(\.HK)?$/.test(s)) return "hk_stock";
  if (s.includes("/") || s.endsWith("USDT") || s.endsWith("BUSD") || s.endsWith("USDC")) return "crypto";
  return "us_stock";
}

export function symbolMatchesMarket(symbol: string, market: MarketScopeId): boolean {
  if (market === "all") return true;
  return inferMarketFromSymbol(symbol) === market;
}

export function defaultExchangeForMarket(market: MarketScopeId, symbol?: string): string {
  const resolved = market === "all" && symbol ? inferMarketFromSymbol(symbol) : market;
  switch (resolved) {
    case "a_share":
      return "eastmoney";
    case "us_stock":
      return "alpaca";
    case "hk_stock":
      return "hkex";
    default:
      return "binance";
  }
}

export function currencyPrefixForSymbol(symbol: string): string {
  const m = inferMarketFromSymbol(symbol);
  if (m === "a_share") return "¥";
  if (m === "hk_stock") return "HK$";
  return "$";
}

export function useMarketScope() {
  return useContext(MarketScopeContext);
}
