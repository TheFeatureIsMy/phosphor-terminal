import assert from "node:assert/strict";
import { countPassedReadinessChecks, isReadinessCheckPassed } from "@/lib/readinessStatus";

export const tests: Array<[string, () => void]> = [
  [
    "isReadinessCheckPassed recognizes healthy/pass/passed/ok/ready",
    () => {
      for (const s of ["healthy", "pass", "passed", "OK", "ready", "PASSED"]) {
        assert.equal(isReadinessCheckPassed(s), true, `expected ${s} to pass`);
      }
      for (const s of ["warning", "failed", "blocked", "not_ready", "", null, undefined]) {
        assert.equal(isReadinessCheckPassed(s), false, `expected ${String(s)} to fail`);
      }
    },
  ],
  [
    "countPassedReadinessChecks computes totals and percentage safely",
    () => {
      const empty = countPassedReadinessChecks(undefined);
      assert.deepEqual(empty, { passed: 0, total: 11, pct: 0 });

      const partial = countPassedReadinessChecks([
        { name: "a", status: "passed" },
        { name: "b", status: "ready" },
        { name: "c", status: "warning" },
        { name: "d", status: "failed" },
      ] as never);
      assert.deepEqual(partial, { passed: 2, total: 4, pct: 50 });
    },
  ],
];
