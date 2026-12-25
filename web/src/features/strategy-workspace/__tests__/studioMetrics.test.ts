import assert from "node:assert/strict";
import {
  asProfitFactor,
  asWinRate,
  calcDrawdowns,
  normalizeIntelTab,
  sliceCurve,
  summarizeRule,
} from "@/features/strategy-workspace/studioMetrics";

export const tests: Array<[string, () => void]> = [
  [
    "asProfitFactor and asWinRate handle ratios, nulls, and NaN",
    () => {
      assert.equal(asProfitFactor(null), "∞");
      assert.equal(asProfitFactor(1.856), "1.86");
      assert.equal(asProfitFactor("oops"), "—");
      assert.equal(asWinRate(0.625, true), "62.5%");
      assert.equal(asWinRate(62.5, false), "62.5%");
      assert.equal(asWinRate(undefined, true), "—");
    },
  ],
  [
    "calcDrawdowns computes peak-to-trough drawdown percentages",
    () => {
      const dd = calcDrawdowns([100, 120, 90, 110, 150, 135]);
      assert.deepEqual(
        dd.map((v) => Number(v.toFixed(2))),
        [0, 0, -25, -8.33, 0, -10]
      );
    },
  ],
  [
    "sliceCurve trims by calendar horizon and preserves full curve on ALL",
    () => {
      const pts = [
        { date: "2025-01-01", value: 100 },
        { date: "2025-06-01", value: 110 },
        { date: "2025-11-15", value: 120 },
        { date: "2025-12-20", value: 130 },
      ];
      assert.equal(sliceCurve(pts, "ALL").length, 4);
      assert.equal(sliceCurve(pts, "3M").length, 2);
    },
  ],
  [
    "summarizeRule renders indicator cross and threshold rules in Chinese",
    () => {
      assert.equal(
        summarizeRule({
          type: "indicator_cross",
          indicator: "ema",
          params: { period: 7 },
          direction: "crosses_above",
          cross_indicator: "ema",
          cross_params: { period: 25 },
        }),
        "EMA(7) 上穿 EMA(25)"
      );
      assert.equal(
        summarizeRule({
          type: "indicator_threshold",
          indicator: "rsi",
          params: { period: 14 },
          operator: "<=",
          value: 30,
        }),
        "RSI(14) ≤ 30"
      );
      assert.equal(normalizeIntelTab("heatmap"), "tearsheet");
      assert.equal(normalizeIntelTab("versions"), "evolution");
    },
  ],
];
