import assert from "node:assert/strict";
import {
  ACCOUNT_BASE_CURRENCY,
  ACCOUNT_BASE_CURRENCY_CODE,
  formatExitReasonCn,
  formatHotspotSourceCn,
  formatPrice,
  formatSignedCurrency,
  formatStatusCn,
  formatVolume,
  marketCurrencySymbol,
} from "@/lib/format";

export const tests: Array<[string, () => void]> = [
  [
    "formatSignedCurrency places sign before currency prefix",
    () => {
      assert.equal(formatSignedCurrency(-62.7), "-$62.70");
      assert.equal(formatSignedCurrency(75.2), "+$75.20");
      assert.equal(formatSignedCurrency(0), "$0.00");
      assert.equal(formatSignedCurrency(-1234.5, "¥", 2), "-¥1,234.50");
      assert.equal(formatSignedCurrency(null), "—");
      assert.equal(formatSignedCurrency(Number.NaN), "—");
    },
  ],
  [
    "global account base currency stays USD while marketCurrencySymbol maps quotes",
    () => {
      assert.equal(ACCOUNT_BASE_CURRENCY, "$");
      assert.equal(ACCOUNT_BASE_CURRENCY_CODE, "USD");
      assert.equal(marketCurrencySymbol("a_share"), "¥");
      assert.equal(marketCurrencySymbol("hk_stock"), "HK$");
      assert.equal(marketCurrencySymbol("us_stock"), "$");
      assert.equal(marketCurrencySymbol("crypto"), "$");
      assert.equal(marketCurrencySymbol("all"), "$");
    },
  ],
  [
    "formatPrice handles multi-market prefixes and small crypto decimals",
    () => {
      assert.equal(formatPrice(84500.5, "BTC/USDT"), "$84,500.50");
      assert.equal(formatPrice(0.00012, "PEPE/USDT"), "$0.00012");
      assert.equal(formatPrice(0.216, "DIA/USDT"), "$0.2160");
      assert.equal(formatPrice(1520.5, "600519.SH"), "¥1,520.50");
      assert.equal(formatPrice(385.2, "00700.HK"), "HK$385.20");
      assert.equal(formatPrice(undefined, "NVDA"), "—");
    },
  ],
  [
    "formatVolume compacts B/M/K without turning small numbers into $0M",
    () => {
      assert.equal(formatVolume(2_500_000_000, "$"), "$2.50B");
      assert.equal(formatVolume(14_250_000, "¥"), "¥14.3M");
      assert.equal(formatVolume(42_000, "HK$"), "HK$42K");
      assert.equal(formatVolume(850, "$"), "$850");
      assert.equal(formatVolume(null), "—");
    },
  ],
  [
    "formatStatusCn and formatExitReasonCn localize backend statuses cleanly",
    () => {
      assert.equal(formatStatusCn("passed"), "已通过");
      assert.equal(formatStatusCn("READY"), "已就绪");
      assert.equal(formatStatusCn("blocked"), "已拦截");
      assert.equal(formatStatusCn("paper"), "模拟运行");
      assert.equal(formatStatusCn(null), "—");
      assert.equal(formatExitReasonCn("stop_loss"), "硬止损触发");
      assert.equal(formatExitReasonCn("emergency-stop"), "风控熔断退出");
      assert.equal(formatHotspotSourceCn("cls_cn"), "东方财富 7×24");
      assert.equal(formatHotspotSourceCn("crypto_rss"), "CoinTelegraph");
      assert.equal(formatHotspotSourceCn("fear_greed"), "恐慌贪婪指数");
    },
  ],
];
