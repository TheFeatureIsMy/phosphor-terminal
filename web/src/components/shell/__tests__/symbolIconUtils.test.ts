import assert from "node:assert/strict";
import { parseSymbolMeta } from "@/components/shell/symbolIconUtils";

export const tests: Array<[string, () => void]> = [
  [
    "parseSymbolMeta resolves Crypto spothq SVG + CoinCap PNG fallback",
    () => {
      const btc = parseSymbolMeta("BTC/USDT");
      assert.equal(btc.market, "crypto");
      assert.equal(btc.baseCode, "BTC");
      assert.equal(btc.monogram, "BTC");
      assert.ok(btc.urls[0].includes("spothq/cryptocurrency-icons@master/svg/color/btc.svg"));
      assert.ok(btc.urls[1].includes("assets.coincap.io/assets/icons/btc@2x.png"));

      const pepe = parseSymbolMeta("pepe-perp");
      assert.equal(pepe.market, "crypto");
      assert.equal(pepe.baseCode, "PEPE");
      assert.equal(pepe.monogram, "PEP");
    },
  ],
  [
    "parseSymbolMeta maps A-share .SH to FMP .SS and preserves .SZ",
    () => {
      const maotai = parseSymbolMeta("600519.SH");
      assert.equal(maotai.market, "a_share");
      assert.equal(maotai.urls[0], "https://images.financialmodelingprep.com/symbol/600519.SS.png");

      const catl = parseSymbolMeta("300750.SZ");
      assert.equal(catl.market, "a_share");
      assert.equal(catl.urls[0], "https://images.financialmodelingprep.com/symbol/300750.SZ.png");
    },
  ],
  [
    "parseSymbolMeta strips leading zero for 5-digit HK tickers",
    () => {
      const tencent = parseSymbolMeta("00700.HK");
      assert.equal(tencent.market, "hk_stock");
      assert.equal(tencent.urls[0], "https://images.financialmodelingprep.com/symbol/0700.HK.png");
      assert.equal(tencent.urls[1], "https://images.financialmodelingprep.com/symbol/00700.HK.png");
    },
  ],
  [
    "parseSymbolMeta resolves US stocks to FMP PNG",
    () => {
      const nvda = parseSymbolMeta("NVDA");
      assert.equal(nvda.market, "us_stock");
      assert.equal(nvda.baseCode, "NVDA");
      assert.equal(nvda.urls[0], "https://images.financialmodelingprep.com/symbol/NVDA.png");
    },
  ],
];
