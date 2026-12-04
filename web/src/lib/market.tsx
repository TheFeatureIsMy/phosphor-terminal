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

export interface SectorMeta {
  id: string;
  name: string;
  shortName: string;
  marketId: Exclude<MarketScopeId, "all">;
  benchmarkSymbol: string;
  tickers: string[];
  description: string;
}

export const SECTOR_METAS: SectorMeta[] = [
  {
    id: "crypto_ai_depin",
    name: "AI 算力与 DePIN",
    shortName: "AI/DePIN",
    marketId: "crypto",
    benchmarkSymbol: "TAO/USDT",
    tickers: ["TAO/USDT", "NEAR/USDT", "INJ/USDT", "RENDER/USDT", "FET/USDT"],
    description: "去中心化算力网络、AI Agent 基础设施与分布式渲染",
  },
  {
    id: "crypto_l1",
    name: "Layer1 公链核心",
    shortName: "公链",
    marketId: "crypto",
    benchmarkSymbol: "BTC/USDT",
    tickers: ["BTC/USDT", "ETH/USDT", "SOL/USDT", "SUI/USDT", "AVAX/USDT"],
    description: "高吞吐底层公链、模块化清算层与核心主流资产",
  },
  {
    id: "crypto_defi_infra",
    name: "DeFi 与预言机基础设施",
    shortName: "DeFi",
    marketId: "crypto",
    benchmarkSymbol: "LINK/USDT",
    tickers: ["LINK/USDT", "AAVE/USDT", "ARB/USDT", "UNI/USDT"],
    description: "去中心化借贷、永续 DEX、预言机与 Layer2 路由",
  },
  {
    id: "crypto_meme",
    name: "高弹性 Meme 赛道",
    shortName: "Meme",
    marketId: "crypto",
    benchmarkSymbol: "DOGE/USDT",
    tickers: ["PEPE/USDT", "DOGE/USDT", "WIF/USDT"],
    description: "高换手社群共识与情绪动量驱动的高 Beta 资产",
  },
  {
    id: "a_ai_semi",
    name: "AI 算力与半导体",
    shortName: "半导体/算力",
    marketId: "a_share",
    benchmarkSymbol: "688981.SH",
    tickers: ["688981.SH", "688256.SH", "300308.SZ", "300502.SZ", "588000.SH"],
    description: "国产光模块、AI 芯片、晶圆代工与科创核心产业链",
  },
  {
    id: "a_nev_battery",
    name: "新能源与锂电智驾",
    shortName: "新能源",
    marketId: "a_share",
    benchmarkSymbol: "300750.SZ",
    tickers: ["300750.SZ", "002594.SZ", "300274.SZ", "601012.SH", "601127.SH"],
    description: "动力电池、光储逆变器、整车新能源与智驾产业链",
  },
  {
    id: "a_finance_broker",
    name: "金融证券与高股息银行",
    shortName: "金融证券",
    marketId: "a_share",
    benchmarkSymbol: "300059.SZ",
    tickers: ["300059.SZ", "600030.SH", "601318.SH", "600036.SH", "000001.SZ"],
    description: "互联网券商权重与低估值高股息银行防御资产",
  },
  {
    id: "a_consumer_core",
    name: "大消费与白马龙头",
    shortName: "大消费",
    marketId: "a_share",
    benchmarkSymbol: "600519.SH",
    tickers: ["600519.SH", "000858.SZ", "000333.SZ", "000651.SZ"],
    description: "高端白酒、白色家电及沪深核心蓝筹龙头",
  },
  {
    id: "us_ai_semi",
    name: "AI 算力与半导体",
    shortName: "AI半导体",
    marketId: "us_stock",
    benchmarkSymbol: "NVDA",
    tickers: ["NVDA", "AVGO", "TSM", "AMD", "SMH"],
    description: "GPU 算力芯片、先进制程代工与费城半导体链",
  },
  {
    id: "us_bigtech_cloud",
    name: "大模型与云软件",
    shortName: "科技云软件",
    marketId: "us_stock",
    benchmarkSymbol: "QQQ",
    tickers: ["MSFT", "META", "AAPL", "GOOGL", "PLTR", "AMZN"],
    description: "超大规模云厂、企业级 AI SaaS 与端侧消费生态",
  },
  {
    id: "us_ev_autonomy",
    name: "新能源与 Robotaxi",
    shortName: "电动车智驾",
    marketId: "us_stock",
    benchmarkSymbol: "TSLA",
    tickers: ["TSLA", "UBER"],
    description: "自动驾驶 FSD、智能电动车与机器人制造",
  },
  {
    id: "us_macro_etf",
    name: "宏观宽基与避险 ETF",
    shortName: "宽基ETF",
    marketId: "us_stock",
    benchmarkSymbol: "SPY",
    tickers: ["SPY", "QQQ", "GLD", "TLT"],
    description: "美股核心宽基指数、黄金及长久期美债避险资产",
  },
  {
    id: "hk_internet",
    name: "科网互联网平台",
    shortName: "科网平台",
    marketId: "hk_stock",
    benchmarkSymbol: "00700.HK",
    tickers: ["00700.HK", "09988.HK", "03690.HK", "01024.HK"],
    description: "港股核心社交电商、本地生活与恒生科技龙头",
  },
  {
    id: "hk_smart_ev_hw",
    name: "智能汽车与消费硬件",
    shortName: "智能硬件/汽车",
    marketId: "hk_stock",
    benchmarkSymbol: "01810.HK",
    tickers: ["01810.HK", "01211.HK", "02015.HK"],
    description: "港股新能源造车新势力与智能终端生态龙头",
  },
  {
    id: "hk_semi_energy",
    name: "港股硬科技与高股息",
    shortName: "硬科技/红利",
    marketId: "hk_stock",
    benchmarkSymbol: "02800.HK",
    tickers: ["00981.HK", "00883.HK", "02800.HK"],
    description: "晶圆代工、高股息能源央企及恒生宽基指数",
  },
];

export function sectorsForMarket(market: MarketScopeId): SectorMeta[] {
  if (market === "all") {
    return SECTOR_METAS;
  }
  return SECTOR_METAS.filter((s) => s.marketId === market);
}

export function getSectorMeta(sectorId: string | null | undefined): SectorMeta | null {
  if (!sectorId || sectorId === "all") return null;
  return SECTOR_METAS.find((s) => s.id === sectorId) ?? null;
}

export function activeBasketSymbols(market: MarketScopeId, sectorId: string = "all"): string[] {
  const sec = getSectorMeta(sectorId);
  if (sec) return sec.tickers;
  return MARKET_METAS[market].watchSymbols;
}

interface MarketScopeContextValue {
  market: MarketScopeId;
  meta: MarketMeta;
  setMarket: (next: MarketScopeId) => void;
  sector: string;
  sectorMeta: SectorMeta | null;
  sectors: SectorMeta[];
  setSector: (next: string) => void;
  activeBasket: string[];
}

const MarketScopeContext = createContext<MarketScopeContextValue>({
  market: "all",
  meta: MARKET_METAS.all,
  setMarket: () => {},
  sector: "all",
  sectorMeta: null,
  sectors: SECTOR_METAS,
  setSector: () => {},
  activeBasket: MARKET_METAS.all.watchSymbols,
});

export function MarketScopeProvider({ children }: { children: ReactNode }) {
  const [market, setMarketState] = useState<MarketScopeId>(() => {
    const saved = window.localStorage.getItem("alphaloop_market_scope") as MarketScopeId | null;
    return saved && saved in MARKET_METAS ? saved : "all";
  });
  const [sector, setSectorState] = useState<string>(() => {
    const saved = window.localStorage.getItem("alphaloop_sector_scope");
    return saved || "all";
  });

  const setMarket = (next: MarketScopeId) => {
    setMarketState(next);
    setSectorState("all");
    window.localStorage.setItem("alphaloop_market_scope", next);
    window.localStorage.setItem("alphaloop_sector_scope", "all");
  };

  const setSector = (next: string) => {
    const val = next || "all";
    setSectorState(val);
    window.localStorage.setItem("alphaloop_sector_scope", val);
    // If clicking a specific sector from "all", auto-align sectorMeta cleanly without losing "all" unless needed
  };

  const sectors = sectorsForMarket(market);
  const sectorMeta = getSectorMeta(sector);
  const activeBasket = activeBasketSymbols(market, sector);

  return (
    <MarketScopeContext.Provider
      value={{
        market,
        meta: MARKET_METAS[market],
        setMarket,
        sector,
        sectorMeta,
        sectors,
        setSector,
        activeBasket,
      }}
    >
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
