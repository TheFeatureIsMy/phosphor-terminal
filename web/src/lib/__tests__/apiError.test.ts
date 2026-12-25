import assert from "node:assert/strict";
import { formatApiErrorMessage } from "@/lib/api";

export const tests: Array<[string, () => void]> = [
  [
    "formatApiErrorMessage parses FastAPI string detail",
    () => {
      assert.equal(
        formatApiErrorMessage(JSON.stringify({ detail: "Invalid credentials" }), 401, "Unauthorized"),
        "Invalid credentials"
      );
    },
  ],
  [
    "formatApiErrorMessage formats Pydantic validation array in Chinese",
    () => {
      const body = JSON.stringify({
        detail: [
          { loc: ["body", "initial_capital"], type: "missing", msg: "Field required" },
          {
            loc: ["body", "timeframe"],
            type: "literal_error",
            input: "7m",
            ctx: { expected: "'1h' or '1d'" },
          },
        ],
      });
      const out = formatApiErrorMessage(body, 422, "Unprocessable Entity");
      assert.ok(out.includes("缺少必填参数：初始资金"));
      assert.ok(out.includes("K线周期取值「7m」暂不受后端支持"));
    },
  ],
  [
    "formatApiErrorMessage falls back cleanly on empty or plain-text bodies",
    () => {
      assert.equal(formatApiErrorMessage("", 502, "Bad Gateway"), "Bad Gateway");
      assert.equal(formatApiErrorMessage("upstream timeout", 504, "Timeout"), "upstream timeout");
    },
  ],
];
