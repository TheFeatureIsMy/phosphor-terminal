import { getSectorMeta, inferMarketFromSymbol, type MarketScopeId } from "@/lib/market";

export interface PromptSymbolResolution {
  symbol: string;
  market: MarketScopeId | "macro";
  matchedExplicit: boolean;
  sectorId?: string;
}

const ENTITY_ALIASES: Record<string, { symbol: string; market: MarketScopeId }> = {
  // A 股核心标的
  宁德时代: { symbol: "300750.SZ", market: "a_share" },
  贵州茅台: { symbol: "600519.SH", market: "a_share" },
  茅台: { symbol: "600519.SH", market: "a_share" },
  比亚迪: { symbol: "002594.SZ", market: "a_share" },
  东方财富: { symbol: "300059.SZ", market: "a_share" },
  中芯国际: { symbol: "688981.SH", market: "a_share" },
  五粮液: { symbol: "000858.SZ", market: "a_share" },
  招商银行: { symbol: "600036.SH", market: "a_share" },
  中国平安: { symbol: "601318.SH", market: "a_share" },
  中信证券: { symbol: "600030.SH", market: "a_share" },
  药明康德: { symbol: "603259.SH", market: "a_share" },
  迈瑞医疗: { symbol: "300760.SZ", market: "a_share" },
  恒瑞医药: { symbol: "600276.SH", market: "a_share" },
  隆基绿能: { symbol: "601012.SH", market: "a_share" },
  海康威视: { symbol: "002415.SZ", market: "a_share" },
  立讯精密: { symbol: "002475.SZ", market: "a_share" },
  工业富联: { symbol: "601138.SH", market: "a_share" },
  寒武纪: { symbol: "688256.SH", market: "a_share" },
  紫金矿业: { symbol: "601899.SH", market: "a_share" },
  长江电力: { symbol: "600900.SH", market: "a_share" },
  工商银行: { symbol: "601398.SH", market: "a_share" },
  美的集团: { symbol: "000333.SZ", market: "a_share" },
  格力电器: { symbol: "000651.SZ", market: "a_share" },
  中际旭创: { symbol: "300308.SZ", market: "a_share" },
  新易盛: { symbol: "300502.SZ", market: "a_share" },
  阳光电源: { symbol: "300274.SZ", market: "a_share" },
  赛力斯: { symbol: "601127.SH", market: "a_share" },
  北方华创: { symbol: "002371.SZ", market: "a_share" },
  海光信息: { symbol: "688041.SH", market: "a_share" },
  // 港股
  腾讯控股: { symbol: "00700.HK", market: "hk_stock" },
  腾讯: { symbol: "00700.HK", market: "hk_stock" },
  阿里巴巴: { symbol: "09988.HK", market: "hk_stock" },
  阿里: { symbol: "09988.HK", market: "hk_stock" },
  美团: { symbol: "03690.HK", market: "hk_stock" },
  小米集团: { symbol: "01810.HK", market: "hk_stock" },
  小米: { symbol: "01810.HK", market: "hk_stock" },
  京东: { symbol: "09618.HK", market: "hk_stock" },
  快手: { symbol: "01024.HK", market: "hk_stock" },
  网易: { symbol: "09999.HK", market: "hk_stock" },
  中海油: { symbol: "00883.HK", market: "hk_stock" },
  理想汽车: { symbol: "02015.HK", market: "hk_stock" },
  小鹏汽车: { symbol: "09868.HK", market: "hk_stock" },
  // 美股
  英伟达: { symbol: "NVDA", market: "us_stock" },
  特斯拉: { symbol: "TSLA", market: "us_stock" },
  苹果: { symbol: "AAPL", market: "us_stock" },
  微软: { symbol: "MSFT", market: "us_stock" },
  谷歌: { symbol: "GOOGL", market: "us_stock" },
  亚马逊: { symbol: "AMZN", market: "us_stock" },
  台积电: { symbol: "TSM", market: "us_stock" },
  博通: { symbol: "AVGO", market: "us_stock" },
  拼多多: { symbol: "PDD", market: "us_stock" },
  奈飞: { symbol: "NFLX", market: "us_stock" },
  // Crypto
  比特币: { symbol: "BTC/USDT", market: "crypto" },
  大饼: { symbol: "BTC/USDT", market: "crypto" },
  以太坊: { symbol: "ETH/USDT", market: "crypto" },
  以太: { symbol: "ETH/USDT", market: "crypto" },
  索拉纳: { symbol: "SOL/USDT", market: "crypto" },
  狗狗币: { symbol: "DOGE/USDT", market: "crypto" },
};

const SECTOR_ALIASES: Record<string, { symbol: string; market: MarketScopeId }> = {
  美股半导体: { symbol: "SOXX", market: "us_stock" },
  费城半导体: { symbol: "SOXX", market: "us_stock" },
  美股芯片: { symbol: "SOXX", market: "us_stock" },
  A股半导体: { symbol: "588000.SH", market: "a_share" },
  A股芯片: { symbol: "588000.SH", market: "a_share" },
  科创50: { symbol: "588000.SH", market: "a_share" },
  科创板: { symbol: "588000.SH", market: "a_share" },
  半导体: { symbol: "SOXX", market: "us_stock" },
  芯片: { symbol: "SOXX", market: "us_stock" },
  美股科技: { symbol: "QQQ", market: "us_stock" },
  纳斯达克: { symbol: "QQQ", market: "us_stock" },
  纳指: { symbol: "QQQ", market: "us_stock" },
  AI算力: { symbol: "SMH", market: "us_stock" },
  人工智能: { symbol: "QQQ", market: "us_stock" },
  美股大盘: { symbol: "SPY", market: "us_stock" },
  标普500: { symbol: "SPY", market: "us_stock" },
  标普: { symbol: "SPY", market: "us_stock" },
  A股大盘: { symbol: "510300.SH", market: "a_share" },
  沪深300: { symbol: "510300.SH", market: "a_share" },
  上证指数: { symbol: "000001.SH", market: "a_share" },
  大A: { symbol: "510300.SH", market: "a_share" },
  港股科技: { symbol: "03033.HK", market: "hk_stock" },
  恒生科技: { symbol: "03033.HK", market: "hk_stock" },
  恒生指数: { symbol: "02800.HK", market: "hk_stock" },
  港股: { symbol: "02800.HK", market: "hk_stock" },
  新能源: { symbol: "516160.SH", market: "a_share" },
  光伏: { symbol: "515790.SH", market: "a_share" },
  黄金: { symbol: "GLD", market: "us_stock" },
  美债: { symbol: "TLT", market: "us_stock" },
  加密货币: { symbol: "BTC/USDT", market: "crypto" },
  币圈: { symbol: "BTC/USDT", market: "crypto" },
  数字货币: { symbol: "BTC/USDT", market: "crypto" },
};

const CRYPTO_TICKERS = new Set([
  "BTC", "ETH", "SOL", "BNB", "XRP", "DOGE", "PEPE", "ADA", "AVAX",
  "LINK", "SUI", "TON", "DOT", "UNI", "ARB", "OP", "APT", "NEAR",
  "FIL", "LTC", "BCH", "TRX", "WIF", "SHIB",
]);

const NON_SYMBOL_WORDS = new Set([
  "DEBATE", "BULL", "BEAR", "LONG", "SHORT", "HOLD", "BUY", "SELL",
  "HIGH", "LOW", "ALL", "TEST", "RAG", "DSL", "JSON", "TOP", "VS",
  "RISK", "AUTO", "AI", "ETF", "PE", "PB", "ROE", "EPS", "RSI", "EMA", "MACD",
  "MACRO", "FED", "FOMC", "CPI", "PPI", "GDP", "USD", "CNY", "RMB",
]);

const SORTED_ALIASES = Object.keys(ENTITY_ALIASES).sort((a, b) => b.length - a.length);
const SORTED_SECTORS = Object.keys(SECTOR_ALIASES).sort((a, b) => b.length - a.length);

function normalizeAShareCode(code: string): string {
  if (code.startsWith("5") || code.startsWith("6") || code.startsWith("9")) return `${code}.SH`;
  if (code.startsWith("4") || code.startsWith("8")) return `${code}.BJ`;
  return `${code}.SZ`;
}

const SECTOR_INTENT_RULES: Array<{ keywords: string[]; sectorId: string }> = [
  { keywords: ["depin", "算力代币"], sectorId: "crypto_ai_depin" },
  { keywords: ["公链", "layer1"], sectorId: "crypto_l1" },
  { keywords: ["defi", "预言机"], sectorId: "crypto_defi_infra" },
  { keywords: ["meme"], sectorId: "crypto_meme" },
  { keywords: ["a股半导体", "a股芯片", "光模块", "科创芯片"], sectorId: "a_ai_semi" },
  { keywords: ["新能源", "锂电", "光伏", "储能"], sectorId: "a_nev_battery" },
  { keywords: ["券商", "证券", "红利银行", "大金融", "金融板块"], sectorId: "a_finance_broker" },
  { keywords: ["大消费", "白酒", "白马龙头", "消费板块"], sectorId: "a_consumer_core" },
  { keywords: ["美股半导体", "美股芯片", "费城半导体", "ai算力", "半导体", "芯片"], sectorId: "us_ai_semi" },
  { keywords: ["大模型", "云软件", "美股科技", "saas"], sectorId: "us_bigtech_cloud" },
  { keywords: ["robotaxi", "自动驾驶"], sectorId: "us_ev_autonomy" },
  { keywords: ["宽基", "避险etf"], sectorId: "us_macro_etf" },
  { keywords: ["港股科网", "港股科技", "科网", "恒生科技", "互联网平台"], sectorId: "hk_internet" },
  { keywords: ["智能汽车", "消费硬件"], sectorId: "hk_smart_ev_hw" },
  { keywords: ["港股硬科技", "港股红利", "高股息"], sectorId: "hk_semi_energy" },
];

export function resolvePromptTarget(
  text: string,
  fallbackSymbol: string,
  currentMarket: MarketScopeId
): PromptSymbolResolution {
  const cleaned = text.trim().replace(/^\/[a-z0-9_-]+\s*/i, "");
  const explicitSector = cleaned.match(/SECTOR:([a-z0-9_]+)/i);
  if (explicitSector) {
    const sec = getSectorMeta(explicitSector[1]);
    return {
      symbol: `SECTOR:${explicitSector[1]}`,
      market: sec?.marketId ?? currentMarket,
      matchedExplicit: true,
      sectorId: explicitSector[1],
    };
  }

  // 1. Explicit @Chinese alias
  const atCn = cleaned.match(/@([\u4e00-\u9fa5]{2,10})/);
  if (atCn && ENTITY_ALIASES[atCn[1]]) {
    return { ...ENTITY_ALIASES[atCn[1]], matchedExplicit: true };
  }

  // 2. Explicit @symbol / @code
  const atMatch = cleaned.toUpperCase().match(/@([A-Z0-9]{1,10}(?:\/[A-Z]{2,6}|\.(?:SH|SZ|BJ|HK))?)/);
  if (atMatch) {
    const raw = atMatch[1];
    if (raw.includes("/") || raw.endsWith(".SH") || raw.endsWith(".SZ") || raw.endsWith(".BJ") || raw.endsWith(".HK")) {
      return { symbol: raw, market: inferMarketFromSymbol(raw), matchedExplicit: true };
    }
    if (/^\d{6}$/.test(raw)) {
      return { symbol: normalizeAShareCode(raw), market: "a_share", matchedExplicit: true };
    }
    if (/^\d{5}$/.test(raw)) {
      return { symbol: `${raw}.HK`, market: "hk_stock", matchedExplicit: true };
    }
    if (CRYPTO_TICKERS.has(raw) || currentMarket === "crypto") {
      return { symbol: `${raw}/USDT`, market: "crypto", matchedExplicit: true };
    }
    return { symbol: raw, market: "us_stock", matchedExplicit: true };
  }

  // 2b. Industry / sector portfolio intent (unless a specific company code/symbol is present)
  const lower = cleaned.toLowerCase();
  const isSectorQuery = /(板块|行业|赛道|轮动|组合|全市场)/.test(cleaned);
  if (isSectorQuery) {
    for (const rule of SECTOR_INTENT_RULES) {
      if (rule.keywords.some((kw) => lower.includes(kw))) {
        let secId = rule.sectorId;
        if (secId === "us_ai_semi" && currentMarket === "a_share" && !lower.includes("美股")) {
          secId = "a_ai_semi";
        }
        const sec = getSectorMeta(secId);
        if (sec) {
          return {
            symbol: `SECTOR:${sec.id}`,
            market: sec.marketId,
            matchedExplicit: true,
            sectorId: sec.id,
          };
        }
      }
    }
  }

  // 3. Exchange-suffixed code (e.g., 300750.SZ, 00700.HK)
  const suffixMatch = cleaned.toUpperCase().match(/(\d{6}\.(?:SH|SZ|BJ)|\d{5}\.HK)/);
  if (suffixMatch) {
    const sym = suffixMatch[1];
    return { symbol: sym, market: inferMarketFromSymbol(sym), matchedExplicit: true };
  }

  // 4. Bare 6-digit A-share / 5-digit HK stock code
  const bareCn = cleaned.match(/(?<!\d)(60\d{4}|68\d{4}|00\d{4}|30\d{4})(?!\d)/);
  if (bareCn) {
    return { symbol: normalizeAShareCode(bareCn[1]), market: "a_share", matchedExplicit: true };
  }
  const bareHk = cleaned.match(/(?<!\d)(0\d{4})(?!\d)/);
  if (bareHk) {
    return { symbol: `${bareHk[1]}.HK`, market: "hk_stock", matchedExplicit: true };
  }

  // 5. Known Chinese / English company & asset aliases anywhere in prompt
  for (const alias of SORTED_ALIASES) {
    if (lower.includes(alias.toLowerCase())) {
      return { ...ENTITY_ALIASES[alias], matchedExplicit: true };
    }
  }

  // 5b. Sector / index benchmark aliases
  for (const sector of SORTED_SECTORS) {
    if (lower.includes(sector.toLowerCase())) {
      if ((sector === "半导体" || sector === "芯片") && currentMarket === "a_share") {
        return { symbol: "588000.SH", market: "a_share", matchedExplicit: true };
      }
      return { ...SECTOR_ALIASES[sector], matchedExplicit: true };
    }
  }

  // 6. Explicit crypto pair
  const pairMatch = cleaned.toUpperCase().match(/([A-Z0-9]{2,10}\/[A-Z]{2,6})/);
  if (pairMatch) {
    return { symbol: pairMatch[1], market: "crypto", matchedExplicit: true };
  }

  // 7. Uppercase ticker tokens
  const tokens = cleaned.toUpperCase().match(/\b([A-Z]{2,6})\b/g) ?? [];
  const ticker = tokens.find((t) => !NON_SYMBOL_WORDS.has(t));
  if (ticker) {
    if (CRYPTO_TICKERS.has(ticker) || currentMarket === "crypto") {
      return { symbol: `${ticker}/USDT`, market: "crypto", matchedExplicit: true };
    }
    return { symbol: ticker, market: "us_stock", matchedExplicit: true };
  }

  // 8. No explicit symbol matched locally — let backend resolve Chinese company names or route free-form MACRO
  if (currentMarket === "all") {
    return {
      symbol: "MACRO",
      market: "macro",
      matchedExplicit: false,
    };
  }
  return {
    symbol: fallbackSymbol,
    market: currentMarket,
    matchedExplicit: false,
  };
}
