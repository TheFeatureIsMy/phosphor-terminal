export type TimeframeId = "3M" | "6M" | "1Y" | "ALL";
export type IntelTab = "pipeline" | "tearsheet" | "trades" | "heatmap" | "evolution" | "versions";
export type VisibleIntelTab = "pipeline" | "tearsheet" | "trades" | "evolution";

export interface EquityPt {
  date: string;
  value: number;
}

export function normalizeIntelTab(tab: IntelTab): VisibleIntelTab {
  if (tab === "heatmap") return "tearsheet";
  if (tab === "versions") return "evolution";
  return tab;
}

const RULE_OP_LABEL: Record<string, string> = {
  "<": "<",
  "<=": "≤",
  ">": ">",
  ">=": "≥",
  "==": "=",
  crosses_above: "上穿",
  crosses_below: "下穿",
};

export const RANK_LABEL: Record<string, string> = {
  low_vol_quality_momentum: "低波质量动量 (Q-Mom)",
  momentum: "动量趋势",
  volume_surge: "放量突破",
  rs_leaders: "相对强弱 (RS)",
  oversold_reversal: "超卖反转",
  composite: "多因子共振",
};

export function summarizeRule(rule: Record<string, unknown>): string {
  const type = String(rule.type ?? "");
  const ind = String(rule.indicator ?? "").toUpperCase();
  const params = (rule.params ?? {}) as Record<string, unknown>;
  const period = params.period != null ? `(${params.period})` : "";
  if (type === "indicator_cross") {
    const crossInd = String(rule.cross_indicator ?? "").toUpperCase();
    const cParams = (rule.cross_params ?? {}) as Record<string, unknown>;
    const cPeriod = cParams.period != null ? `(${cParams.period})` : "";
    const dir = RULE_OP_LABEL[String(rule.direction ?? "")] ?? String(rule.direction ?? "交叉");
    return `${ind}${period} ${dir} ${crossInd}${cPeriod}`;
  }
  if (type === "indicator_threshold") {
    const op = RULE_OP_LABEL[String(rule.operator ?? "")] ?? String(rule.operator ?? "");
    return `${ind}${period} ${op} ${String(rule.value ?? "")}`;
  }
  if (type === "news_heat_filter") {
    return `热点热度 ${String(rule.operator ?? ">=")} ${String(rule.value ?? 55)}`;
  }
  if (type === "sentiment_filter") {
    return `舆情情绪 ${String(rule.operator ?? ">=")} ${String(rule.value ?? 0)}`;
  }
  if (type === "manipulation_score_filter") {
    return `反操纵雷达得分 ≤ ${String(rule.max_score ?? 0.5)}`;
  }
  return type || "自定义规则";
}

export function asProfitFactor(value: unknown): string {
  if (value == null) return "∞";
  const n = Number(value);
  return Number.isNaN(n) ? "—" : n.toFixed(2);
}

export function asWinRate(value: unknown, isRatio: boolean): string {
  if (value == null || Number.isNaN(Number(value))) return "—";
  const n = Number(value);
  return `${(isRatio ? n * 100 : n).toFixed(1)}%`;
}

export function sliceCurve(curve: EquityPt[], tf: TimeframeId): EquityPt[] {
  if (curve.length < 2 || tf === "ALL") return curve;
  const lastMs = new Date(curve[curve.length - 1].date).getTime();
  const days = tf === "3M" ? 92 : tf === "6M" ? 184 : 366;
  if (Number.isNaN(lastMs)) {
    const keep = tf === "3M" ? 65 : tf === "6M" ? 130 : 252;
    return curve.slice(-Math.min(keep, curve.length));
  }
  const cutoff = lastMs - days * 86_400_000;
  const sliced = curve.filter((p) => new Date(p.date).getTime() >= cutoff);
  return sliced.length >= 2 ? sliced : curve;
}

export function calcDrawdowns(vals: number[]): number[] {
  let peak = vals[0] ?? 1;
  return vals.map((v) => {
    if (v > peak) peak = v;
    return peak > 0 ? ((v - peak) / peak) * 100 : 0;
  });
}
