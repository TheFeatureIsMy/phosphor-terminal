import type { ReadinessCheck } from "@/lib/types";

const PASS_STATUSES = new Set(["healthy", "pass", "passed", "ok", "ready"]);

export function isReadinessCheckPassed(status?: string | null): boolean {
  if (!status) return false;
  return PASS_STATUSES.has(status.toLowerCase());
}

export function countPassedReadinessChecks(checks: ReadinessCheck[] | undefined): {
  passed: number;
  total: number;
  pct: number;
} {
  const list = Array.isArray(checks) ? checks : [];
  const total = list.length || 11;
  const passed = list.filter((c) => isReadinessCheckPassed(c.status)).length;
  const pct = total > 0 ? Math.min(100, Math.round((passed / total) * 100)) : 0;
  return { passed, total, pct };
}
