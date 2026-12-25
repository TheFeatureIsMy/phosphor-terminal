import { inferMarketFromSymbol } from "@/lib/market";

export const SYMBOL_BRAND_COLORS: Record<string, string> = {
  // Crypto
  BTC: "#F7931A",
  ETH: "#627EEA",
  SOL: "#9945FF",
  BNB: "#F3BA2F",
  XRP: "#23292F",
  DOGE: "#C2A633",
  ADA: "#0033AD",
  AVAX: "#E84142",
  LINK: "#2A5ADA",
  PEPE: "#3E9F45",
  ARB: "#28A0F0",
  OP: "#FF0420",
  SUI: "#4DA2FF",
  TON: "#0098EA",
  DOT: "#E6007A",
  UNI: "#FF007A",
  AAVE: "#B6509E",
  NEAR: "#00C08B",
  TAO: "#7C3AED",
  LTC: "#345D9D",
  TRX: "#EF0027",
  // US Equities
  NVDA: "#76B900",
  TSLA: "#E31937",
  AAPL: "#6B7280",
  MSFT: "#00A4EF",
  GOOGL: "#4285F4",
  GOOG: "#4285F4",
  AMZN: "#FF9900",
  META: "#0668E1",
  AMD: "#ED1C24",
  TSM: "#C8102E",
  COIN: "#0052FF",
  SPY: "#2563EB",
  QQQ: "#0EA5E9",
  // HK / A-Share highlights
  "00700": "#07C160",
  "09988": "#FF6A00",
  "03690": "#FFC300",
  "01810": "#FF6900",
  "09618": "#E1251B",
  "600519": "#C8102E",
  "300750": "#0052D9",
  "002594": "#D91B24",
  "601318": "#FF6600",
  "600036": "#C60C30",
};

const FALLBACK_PALETTE = [
  "#3B82F6",
  "#10B981",
  "#8B5CF6",
  "#F59E0B",
  "#06B6D4",
  "#EC4899",
  "#6366F1",
  "#14B8A6",
];

function hashColor(key: string): string {
  let h = 0;
  for (let i = 0; i < key.length; i++) {
    h = (h * 31 + key.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_PALETTE[h % FALLBACK_PALETTE.length];
}

export interface ParsedSymbolMeta {
  market: "crypto" | "us_stock" | "hk_stock" | "a_share";
  baseCode: string;
  monogram: string;
  urls: string[];
  brandColor: string;
}

export function parseSymbolMeta(rawSymbol: string): ParsedSymbolMeta {
  const sym = (rawSymbol || "").trim().toUpperCase();
  const market = inferMarketFromSymbol(sym);

  if (market === "crypto") {
    const base =
      sym
        .split(/[/\-_:]/)[0]
        .replace(/(USDT|USDC|BUSD|USD|PERP)$/i, "") || sym.slice(0, 4);
    const lower = base.toLowerCase();
    const urls = [
      `https://cdn.jsdelivr.net/gh/spothq/cryptocurrency-icons@master/svg/color/${lower}.svg`,
      `https://assets.coincap.io/assets/icons/${lower}@2x.png`,
    ];
    return {
      market,
      baseCode: base,
      monogram: base.slice(0, 3),
      urls,
      brandColor: SYMBOL_BRAND_COLORS[base] ?? hashColor(base),
    };
  }

  if (market === "a_share") {
    const [code = sym, suffix = ""] = sym.split(".");
    const fmpSuffix = suffix === "SH" || code.startsWith("6") || code.startsWith("5") ? "SS" : "SZ";
    const urls = [`https://images.financialmodelingprep.com/symbol/${code}.${fmpSuffix}.png`];
    return {
      market,
      baseCode: code,
      monogram: code.slice(-2),
      urls,
      brandColor: SYMBOL_BRAND_COLORS[code] ?? hashColor(code),
    };
  }

  if (market === "hk_stock") {
    const rawCode = sym.split(".")[0] || sym;
    // FMP uses 4-digit HK codes (e.g. 00700.HK -> 0700.HK, 09988.HK -> 9988.HK)
    const hk4 = rawCode.length === 5 && rawCode.startsWith("0") ? rawCode.slice(1) : rawCode;
    const urls = [
      `https://images.financialmodelingprep.com/symbol/${hk4}.HK.png`,
      ...(hk4 !== rawCode ? [`https://images.financialmodelingprep.com/symbol/${rawCode}.HK.png`] : []),
    ];
    return {
      market,
      baseCode: rawCode,
      monogram: hk4.slice(0, 2),
      urls,
      brandColor: SYMBOL_BRAND_COLORS[rawCode] ?? hashColor(rawCode),
    };
  }

  // US equity / ETF
  const ticker = sym.split(".")[0].replace(/[^A-Z0-9-]/g, "");
  const urls = ticker ? [`https://images.financialmodelingprep.com/symbol/${ticker}.png`] : [];
  return {
    market: "us_stock",
    baseCode: ticker || sym,
    monogram: (ticker || sym).slice(0, 3),
    urls,
    brandColor: SYMBOL_BRAND_COLORS[ticker] ?? hashColor(ticker || sym),
  };
}
