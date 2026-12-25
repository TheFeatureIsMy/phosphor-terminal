import type { ManipulationEvidenceLayer } from "@/lib/types";

export const RADAR_TIMEFRAMES = ["5m", "15m", "1h", "4h"] as const;

export const LAYER_LABELS: Record<string, string> = {
  A_price: "A 量价",
  B_orderbook: "B 盘口",
  C_onchain: "C 链上",
  D_social: "D 舆情",
  E_cross_market: "E 合约",
};

export const FSM_STAGES = [
  { key: "suspected", aliases: ["suspected"], label: "嫌疑" },
  { key: "accumulate", aliases: ["accumulate", "accumulating"], label: "吸筹" },
  { key: "markup", aliases: ["markup"], label: "拉升" },
  { key: "distribute", aliases: ["distribute", "markdown"], label: "派发" },
  { key: "collapse", aliases: ["collapse", "completed"], label: "砸盘" },
] as const;

export const STAGE_ZH: Record<string, string> = {
  suspected: "嫌疑初现",
  accumulate: "暗中吸筹",
  accumulating: "暗中吸筹",
  markup: "拉升诱多",
  distribute: "高位派发",
  markdown: "高位派发",
  collapse: "砸盘收割",
  completed: "周期已结案",
  false_alarm: "误报排除",
  standby: "常态平稳",
  resolved: "已结案",
  closed: "已结案",
};

const MANIPULATION_TYPE_ZH: Record<string, string> = {
  pump_and_dump: "拉高出货",
  pump_dump: "拉高出货",
  stop_hunt: "插针扫损",
  spoofing: "盘口假墙诱捕",
  wash_trading: "对倒洗盘",
  liquidity_trap: "流动性陷阱",
  funding_squeeze: "费率轧空挤压",
  bear_raid: "砸盘打压",
  short_squeeze: "逼空拉爆",
  long_squeeze: "多杀多连环爆",
  accumulation_breakout: "暗中吸筹拉升",
  distribution_dump: "高位派发砸盘",
  whale_dump: "巨鲸集中抛售",
  front_running: "抢跑夹击",
};

export const RISK_LEVEL_ZH: Record<string, string> = {
  critical: "极高危",
  extreme: "极高危",
  high: "高危",
  elevated: "偏高",
  medium: "中危",
  moderate: "中危",
  low: "低危",
  normal: "平稳",
  none: "平稳",
};

export const DIRECTION_ZH: Record<string, string> = {
  long: "偏多",
  short: "偏空",
  neutral: "观望",
  buy: "偏多",
  sell: "偏空",
  none: "观望",
};

const ACTION_ZH: Record<string, string> = {
  avoid: "规避开仓",
  block: "禁止新开",
  hard_block: "强制拦截",
  reduce: "减仓防守",
  exit: "清仓离场",
  exit_or_short: "离场/择机反手",
  ambush: "小仓埋伏",
  ride: "顺势持有",
  caution: "收紧止损",
  watch: "持续观察",
  wait: "暂缓观察",
  hold: "维持观察",
  follow: "顺势跟进",
  long: "顺势偏多",
  short: "反手偏空",
  alert: "高危警戒",
  warning: "预警关注",
  monitor: "持续盯盘",
};

const SIZING_ZH: Record<string, string> = {
  small: "轻仓",
  medium: "中仓",
  large: "重仓",
  reduce: "减仓",
  none: "空仓观望",
};

/** Aligned with backend `case_repository.COMPLETED_STAGES = {"completed", "false_alarm"}` */
export function isCaseClosed(stage?: string | null): boolean {
  const s = (stage ?? "").trim().toLowerCase();
  return s === "completed" || s === "false_alarm" || s === "resolved" || s === "closed";
}

export function formatStageCn(stage?: string | null): string {
  if (!stage) return "常态平稳";
  const key = stage.trim().toLowerCase();
  return STAGE_ZH[key] ?? stage;
}

export function formatManipulationTypeCn(raw?: string | null): string {
  if (!raw) return "异常异动";
  const key = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
  return MANIPULATION_TYPE_ZH[key] ?? raw;
}

export function formatRiskLevelCn(level?: string | null): string {
  if (!level) return "平稳";
  const key = level.trim().toLowerCase();
  return RISK_LEVEL_ZH[key] ?? level;
}

export function formatDirectionCn(dir?: string | null): string {
  if (!dir) return "观望";
  const key = dir.trim().toLowerCase();
  return DIRECTION_ZH[key] ?? dir;
}

export function formatActionCn(action?: string | null): string {
  if (!action) return "持续观察";
  const key = action.trim().toLowerCase().replace(/[\s-]+/g, "_");
  return ACTION_ZH[key] ?? action;
}

export function formatSizingCn(sizing?: string | null): string {
  if (!sizing) return "标准";
  const key = sizing.trim().toLowerCase();
  return SIZING_ZH[key] ?? sizing;
}

export function normalizeStageKey(stage?: string | null): string {
  const s = (stage ?? "").toLowerCase();
  if (s === "accumulating") return "accumulate";
  if (s === "markdown") return "distribute";
  if (s === "completed") return "collapse";
  return s;
}

export function normalizePct(val: number | null | undefined): number {
  const num = Number.isFinite(val) ? Number(val) : 0;
  const scaled = num > 1 ? num : num * 100;
  return Math.min(Math.max(scaled, 0), 100);
}

/** Detect default English backend rationale so UI can render crisp Chinese guidance instead */
export function isPlainAsciiSentence(text?: string | null): boolean {
  if (!text) return false;
  return !/[\u4e00-\u9fff]/.test(text);
}

export function normalizeEvidenceFeatures(
  raw?: ManipulationEvidenceLayer["features"]
): Array<{ name: string; value: string }> {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.map((f) => ({
      name: String(f.name),
      value: Number.isFinite(Number(f.value)) ? Number(f.value).toFixed(2) : String(f.value),
    }));
  }
  if (typeof raw === "object") {
    return Object.entries(raw)
      .filter(([, v]) => v !== null && v !== undefined && typeof v !== "object")
      .map(([k, v]) => ({
        name: k,
        value: typeof v === "number" && Number.isFinite(v) ? v.toFixed(2) : String(v),
      }));
  }
  return [];
}
