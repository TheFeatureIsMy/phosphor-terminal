import { currencyPrefixForSymbol, type MarketScopeId } from "@/lib/market";

/**
 * Global portfolio & BFF overview accounts are denominated in USD/USDT base.
 * Never swap this symbol to ¥ / HK$ when filtering the scanner market scope.
 */
export const ACCOUNT_BASE_CURRENCY = "$";
export const ACCOUNT_BASE_CURRENCY_CODE = "USD";

/** Market-native quote currency prefix for market-scoped prices & 24h turnover only. */
export function marketCurrencySymbol(market: MarketScopeId): string {
  if (market === "a_share") return "¥";
  if (market === "hk_stock") return "HK$";
  return "$";
}

/** Signed currency formatter that always places sign before currency prefix (e.g. -$62.70, +$12.50). */
export function formatSignedCurrency(
  value: number | null | undefined,
  prefix = ACCOUNT_BASE_CURRENCY,
  decimals = 2
): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const sign = value > 0 ? "+" : value < 0 ? "-" : "";
  return `${sign}${prefix}${Math.abs(value).toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

/**
 * Institutional financial price formatter with deterministic fixed decimal places
 * so numbers align cleanly down every table column.
 */
export function formatPrice(
  value: number | null | undefined,
  symbol?: string,
  opts?: { withPrefix?: boolean }
): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const withPrefix = opts?.withPrefix ?? true;
  const pfx = withPrefix && symbol ? currencyPrefixForSymbol(symbol) : "";
  const abs = Math.abs(value);

  let digits = 2;
  if (abs > 0 && abs < 0.01) digits = 5;
  else if (abs > 0 && abs < 1) digits = 4;
  else if (abs >= 1000) digits = 2;

  return `${pfx}${value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;
}

/**
 * Compact turnover / liquidity formatter (B / M / K) — never renders "$0M" for sub-$1M assets.
 */
export function formatVolume(value: number | null | undefined, prefix = "$"): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  if (abs >= 1e9) return `${prefix}${(value / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${prefix}${(value / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${prefix}${(value / 1e3).toFixed(0)}K`;
  return `${prefix}${value.toFixed(0)}`;
}

const STATUS_CN: Record<string, string> = {
  succeeded: "已完成",
  completed: "已完成",
  running: "运行中",
  active: "运行中",
  healthy: "正常",
  normal: "正常",
  ok: "正常",
  allow: "放行",
  pass: "已通过",
  passed: "已通过",
  ready: "已就绪",
  not_ready: "待达标",
  warning: "预警",
  warn: "预警",
  restricted: "已限流",
  blocked: "已拦截",
  standby: "待机",
  pending: "排队中",
  queued: "排队中",
  paused: "已暂停",
  stopped: "已停止",
  failed: "失败",
  error: "异常",
  cancelled: "已取消",
  timeout: "已超时",
  draft: "草稿",
  validated: "已校验",
  backtested: "已回测",
  paper: "模拟运行",
  paper_running: "模拟运行中",
  paper_passed: "模拟通过",
  live_pending: "待实盘审批",
  live_small: "小仓实盘中",
  rejected: "已驳回",
};

export function formatStatusCn(raw: string | null | undefined): string {
  if (!raw) return "—";
  const key = raw.trim().toLowerCase();
  return STATUS_CN[key] ?? raw;
}

const EXIT_REASON_CN: Record<string, string> = {
  stop_loss: "硬止损触发",
  stoploss: "硬止损触发",
  trailing_stop_loss: "移动止损",
  take_profit: "止盈触发",
  roi: "目标止盈",
  exit_signal: "策略平仓信号",
  sell_signal: "策略卖出信号",
  force_exit: "强制平仓",
  timeout: "持仓超时退出",
  emergency_stop: "风控熔断退出",
  manual: "手动平仓",
};

export function formatExitReasonCn(raw: string | null | undefined): string {
  if (!raw) return "—";
  const key = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
  return EXIT_REASON_CN[key] ?? raw;
}

const HOTSPOT_SOURCE_CN: Record<string, string> = {
  cls_cn: "东方财富 7×24",
  crypto_rss: "CoinTelegraph",
  fear_greed: "恐慌贪婪指数",
  cryptopanic: "CryptoPanic",
  cryptocompare_news: "CryptoCompare 新闻",
  cryptocompare_social: "CryptoCompare 社交",
  finnhub: "Finnhub 快讯",
  tiingo: "Tiingo 资讯",
  lunarcrush: "LunarCrush",
  x: "X 社交",
  twitter: "X 社交",
  news: "财经快讯",
  social: "社交舆情",
};

export function formatHotspotSourceCn(raw: string | null | undefined): string {
  if (!raw) return "情报源";
  const key = raw.trim().toLowerCase();
  return HOTSPOT_SOURCE_CN[key] ?? raw;
}
