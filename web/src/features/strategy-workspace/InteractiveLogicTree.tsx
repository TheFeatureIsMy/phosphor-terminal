import { useMemo } from "react";
import { Cpu, Plus, RotateCcw, Save, ShieldCheck, X } from "lucide-react";
import { InlineParamChip } from "@/components/clarity/MotionPrimitives";
import { cn } from "@/lib/utils";

export const RANK_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "low_vol_quality_momentum", label: "低波质量动量 (Q-Mom)" },
  { value: "rs_leaders", label: "相对强弱 (RS)" },
  { value: "momentum", label: "动量趋势" },
  { value: "volume_surge", label: "放量突破" },
  { value: "oversold_reversal", label: "超卖反转" },
  { value: "composite", label: "多因子共振" },
];

export const TIMEFRAME_OPTIONS = ["15m", "1h", "4h", "1d", "1w"] as const;
export const REBALANCE_OPTIONS = ["4h", "1d", "1w", "1M"] as const;
const OP_OPTIONS = ["<", "<=", ">", ">="] as const;

const OP_SYMBOL: Record<string, string> = {
  "<": "<",
  "<=": "≤",
  ">": ">",
  ">=": "≥",
  "==": "=",
  crosses_above: "上穿",
  crosses_below: "下穿",
};

const RANK_MAP = Object.fromEntries(RANK_OPTIONS.map((r) => [r.value, r.label]));

export interface DslDiffItem {
  key: string;
  label: string;
  before: string;
  after: string;
}

function summarizeRuleText(rule: Record<string, unknown>): string {
  const type = String(rule.type ?? "");
  const ind = String(rule.indicator ?? "").toUpperCase();
  const params = (rule.params ?? {}) as Record<string, unknown>;
  const period = params.period != null ? `(${params.period})` : "";
  if (type === "indicator_cross") {
    const cInd = String(rule.cross_indicator ?? "").toUpperCase();
    const cParams = (rule.cross_params ?? {}) as Record<string, unknown>;
    const cPeriod = cParams.period != null ? `(${cParams.period})` : "";
    const dir = OP_SYMBOL[String(rule.direction ?? "")] ?? String(rule.direction ?? "交叉");
    return `${ind}${period} ${dir} ${cInd}${cPeriod}`;
  }
  if (type === "indicator_threshold") {
    const op = OP_SYMBOL[String(rule.operator ?? "")] ?? String(rule.operator ?? "");
    return `${ind}${period} ${op} ${String(rule.value ?? "")}`;
  }
  if (type === "news_heat_filter") return `热点热度 ${String(rule.operator ?? ">=")} ${String(rule.value ?? 55)}`;
  if (type === "sentiment_filter") return `舆情情绪 ${String(rule.operator ?? ">=")} ${String(rule.value ?? 0)}`;
  if (type === "manipulation_score_filter") return `反操纵得分 ≤ ${String(rule.max_score ?? 0.5)}`;
  return type || "自定义规则";
}

/** Compute concise, human-readable diffs between two StrategyRuleDSL snapshots. */
export function computeDslDiffs(
  base: Record<string, unknown> | null | undefined,
  next: Record<string, unknown> | null | undefined,
): DslDiffItem[] {
  if (!base || !next) return [];
  const diffs: DslDiffItem[] = [];

  const bTf = String(base.timeframe ?? "1d");
  const nTf = String(next.timeframe ?? "1d");
  if (bTf !== nTf) diffs.push({ key: "timeframe", label: "K线周期", before: bTf, after: nTf });

  const bUniv = (base.universe ?? {}) as Record<string, unknown>;
  const nUniv = (next.universe ?? {}) as Record<string, unknown>;
  if (String(bUniv.rank_by ?? "") !== String(nUniv.rank_by ?? "")) {
    diffs.push({
      key: "rank_by",
      label: "排序因子",
      before: RANK_MAP[String(bUniv.rank_by ?? "")] ?? String(bUniv.rank_by ?? "—"),
      after: RANK_MAP[String(nUniv.rank_by ?? "")] ?? String(nUniv.rank_by ?? "—"),
    });
  }
  if (Number(bUniv.top_k ?? 0) !== Number(nUniv.top_k ?? 0) && (bUniv.top_k != null || nUniv.top_k != null)) {
    diffs.push({ key: "top_k", label: "Top-K 池", before: String(bUniv.top_k ?? "—"), after: String(nUniv.top_k ?? "—") });
  }
  if (String(bUniv.rebalance_interval ?? "") !== String(nUniv.rebalance_interval ?? "")) {
    diffs.push({
      key: "rebalance",
      label: "换仓周期",
      before: String(bUniv.rebalance_interval ?? "—"),
      after: String(nUniv.rebalance_interval ?? "—"),
    });
  }
  if (Number(bUniv.hold_rank_buffer ?? 0) !== Number(nUniv.hold_rank_buffer ?? 0)) {
    diffs.push({
      key: "hold_rank_buffer",
      label: "缓冲带",
      before: `Top-${String(bUniv.hold_rank_buffer ?? "—")}`,
      after: `Top-${String(nUniv.hold_rank_buffer ?? "—")}`,
    });
  }

  const bRisk = (base.risk ?? {}) as Record<string, unknown>;
  const nRisk = (next.risk ?? {}) as Record<string, unknown>;
  const bStop = Math.round(Math.abs(Number(bRisk.stoploss ?? -0.08)) * 100);
  const nStop = Math.round(Math.abs(Number(nRisk.stoploss ?? -0.08)) * 100);
  if (bStop !== nStop) {
    diffs.push({ key: "stoploss", label: "硬止损", before: `-${bStop}%`, after: `-${nStop}%` });
  }

  const bSlots = Number(bUniv.max_open_trades ?? bRisk.max_open_trades ?? 5);
  const nSlots = Number(nUniv.max_open_trades ?? nRisk.max_open_trades ?? 5);
  if (bSlots !== nSlots) {
    diffs.push({ key: "slots", label: "并发槽位", before: `${bSlots}只`, after: `${nSlots}只` });
  }

  const bPos = Math.round(Number(((base.position_sizing ?? {}) as Record<string, unknown>).position_pct ?? 0.1) * 100);
  const nPos = Math.round(Number(((next.position_sizing ?? {}) as Record<string, unknown>).position_pct ?? 0.1) * 100);
  if (bPos !== nPos) {
    diffs.push({ key: "position_pct", label: "单仓比例", before: `${bPos}%`, after: `${nPos}%` });
  }

  const diffRuleGroup = (groupKey: "entry" | "exit", title: string) => {
    const bGrp = (base[groupKey] ?? {}) as Record<string, unknown>;
    const nGrp = (next[groupKey] ?? {}) as Record<string, unknown>;
    if (String(bGrp.logic ?? "AND") !== String(nGrp.logic ?? "AND")) {
      diffs.push({
        key: `${groupKey}-logic`,
        label: `${title}组合`,
        before: String(bGrp.logic ?? "AND"),
        after: String(nGrp.logic ?? "AND"),
      });
    }
    const bRules = Array.isArray(bGrp.rules) ? (bGrp.rules as Record<string, unknown>[]) : [];
    const nRules = Array.isArray(nGrp.rules) ? (nGrp.rules as Record<string, unknown>[]) : [];
    const maxLen = Math.max(bRules.length, nRules.length);
    for (let i = 0; i < maxLen; i++) {
      const bt = bRules[i] ? summarizeRuleText(bRules[i]) : "无";
      const nt = nRules[i] ? summarizeRuleText(nRules[i]) : "无";
      if (bt !== nt) {
        diffs.push({ key: `${groupKey}-r${i}`, label: `${title}规则 ${i + 1}`, before: bt, after: nt });
      }
    }
  };

  diffRuleGroup("entry", "入场");
  diffRuleGroup("exit", "出场");

  const bFilters = Array.isArray(base.filters) ? (base.filters as Record<string, unknown>[]) : [];
  const nFilters = Array.isArray(next.filters) ? (next.filters as Record<string, unknown>[]) : [];
  if (bFilters.length !== nFilters.length) {
    diffs.push({
      key: "filters-len",
      label: "过滤护盾",
      before: `${bFilters.length} 条`,
      after: `${nFilters.length} 条`,
    });
  } else {
    for (let i = 0; i < bFilters.length; i++) {
      const bf = summarizeRuleText(bFilters[i]);
      const nf = summarizeRuleText(nFilters[i]);
      if (bf !== nf) diffs.push({ key: `filter-${i}`, label: `过滤 ${i + 1}`, before: bf, after: nf });
    }
  }

  return diffs;
}

const RULE_PRESETS: Array<{ id: string; label: string; build: (isExit: boolean) => Record<string, unknown> }> = [
  {
    id: "rsi",
    label: "+ RSI 阈值",
    build: (isExit) => ({
      type: "indicator_threshold",
      indicator: "rsi",
      params: { period: 14 },
      operator: isExit ? ">" : "<",
      value: isExit ? 72 : 35,
    }),
  },
  {
    id: "ma_cross",
    label: "+ 价格/均线交叉",
    build: (isExit) => ({
      type: "indicator_cross",
      indicator: "close",
      params: {},
      cross_indicator: "sma",
      cross_params: { period: isExit ? 60 : 20 },
      direction: isExit ? "crosses_below" : "crosses_above",
    }),
  },
  {
    id: "ema_cross",
    label: "+ 双 EMA 交叉",
    build: (isExit) => ({
      type: "indicator_cross",
      indicator: "ema",
      params: { period: 7 },
      cross_indicator: "ema",
      cross_params: { period: 25 },
      direction: isExit ? "crosses_below" : "crosses_above",
    }),
  },
];

function RuleInlineEditor({
  rule,
  baseRule,
  onChange,
}: {
  rule: Record<string, unknown>;
  baseRule?: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
}) {
  const type = String(rule.type ?? "");
  const ind = String(rule.indicator ?? "").toUpperCase();
  const params = (rule.params ?? {}) as Record<string, unknown>;
  const baseParams = (baseRule?.params ?? {}) as Record<string, unknown>;

  if (type === "indicator_cross") {
    const cInd = String(rule.cross_indicator ?? "").toUpperCase();
    const cParams = (rule.cross_params ?? {}) as Record<string, unknown>;
    const baseCParams = (baseRule?.cross_params ?? {}) as Record<string, unknown>;
    const dir = String(rule.direction ?? "crosses_above");
    const hasLeftPeriod = typeof params.period === "number";
    const hasRightPeriod = typeof cParams.period === "number";

    return (
      <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-card px-2.5 py-1.5 text-[13px] shadow-card">
        <span className="font-mono font-semibold text-text">{ind}</span>
        {hasLeftPeriod && (
          <InlineParamChip
            label={`${ind} 周期`}
            value={Number(params.period)}
            min={2}
            max={250}
            step={1}
            modified={params.period !== baseParams.period}
            format={(v) => `(${v})`}
            onChange={(v) => onChange({ ...rule, params: { ...params, period: v } })}
          />
        )}
        <button
          type="button"
          onClick={() =>
            onChange({
              ...rule,
              direction: dir === "crosses_above" ? "crosses_below" : "crosses_above",
            })
          }
          title="点击切换上穿/下穿"
          className={cn(
            "rounded-md border px-2 py-0.5 text-[12px] font-semibold transition-colors",
            dir !== String(baseRule?.direction ?? dir)
              ? "border-accent bg-accent text-on-accent"
              : "border-border bg-surface text-accent-text hover:border-accent/50",
          )}
        >
          {dir === "crosses_above" ? "上穿" : "下穿"}
        </button>
        <span className="font-mono font-semibold text-text">{cInd}</span>
        {hasRightPeriod && (
          <InlineParamChip
            label={`${cInd} 周期`}
            value={Number(cParams.period)}
            min={2}
            max={360}
            step={5}
            modified={cParams.period !== baseCParams.period}
            format={(v) => `(${v})`}
            onChange={(v) => onChange({ ...rule, cross_params: { ...cParams, period: v } })}
          />
        )}
      </div>
    );
  }

  if (type === "indicator_threshold") {
    const op = String(rule.operator ?? "<");
    const val = Number(rule.value ?? 30);
    const hasPeriod = typeof params.period === "number";
    return (
      <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-card px-2.5 py-1.5 text-[13px] shadow-card">
        <span className="font-mono font-semibold text-text">{ind}</span>
        {hasPeriod && (
          <InlineParamChip
            label={`${ind} 周期`}
            value={Number(params.period)}
            min={2}
            max={250}
            step={1}
            modified={params.period !== baseParams.period}
            format={(v) => `(${v})`}
            onChange={(v) => onChange({ ...rule, params: { ...params, period: v } })}
          />
        )}
        <select
          aria-label="比较符号"
          value={op}
          onChange={(e) => onChange({ ...rule, operator: e.target.value })}
          className="cursor-pointer rounded-md border border-border bg-surface px-1.5 py-0.5 font-mono text-[12px] font-semibold text-accent-text focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
        >
          {OP_OPTIONS.map((o) => (
            <option key={o} value={o}>
              {OP_SYMBOL[o] ?? o}
            </option>
          ))}
        </select>
        <InlineParamChip
          label={`${ind} 阈值`}
          value={Number.isFinite(val) ? val : 30}
          min={-100}
          max={1000}
          step={Math.abs(val) <= 5 ? 1 : 5}
          modified={val !== Number(baseRule?.value ?? val)}
          format={(v) => String(v)}
          onChange={(v) => onChange({ ...rule, value: v })}
        />
      </div>
    );
  }

  if (type === "manipulation_score_filter") {
    const pct = Math.round(Number(rule.max_score ?? 0.5) * 100);
    const basePct = Math.round(Number(baseRule?.max_score ?? rule.max_score ?? 0.5) * 100);
    return (
      <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-card px-2.5 py-1.5 text-[13px] shadow-card">
        <span className="text-text">反操纵雷达得分 ≤</span>
        <InlineParamChip
          label="反操纵阈值"
          value={pct}
          min={10}
          max={95}
          step={5}
          modified={pct !== basePct}
          format={(v) => `${(v / 100).toFixed(2)}`}
          onChange={(v) => onChange({ ...rule, max_score: Number((v / 100).toFixed(2)) })}
        />
      </div>
    );
  }

  if (type === "news_heat_filter" || type === "sentiment_filter") {
    const val = Number(rule.value ?? 55);
    return (
      <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-card px-2.5 py-1.5 text-[13px] shadow-card">
        <span className="text-text">{type === "news_heat_filter" ? "热点热度" : "舆情情绪"} {String(rule.operator ?? ">=")}</span>
        <InlineParamChip
          label="信号阈值"
          value={val}
          min={-100}
          max={100}
          step={5}
          modified={val !== Number(baseRule?.value ?? val)}
          format={(v) => String(v)}
          onChange={(v) => onChange({ ...rule, value: v })}
        />
      </div>
    );
  }

  return (
    <span className="rounded-lg bg-card px-2.5 py-1 font-mono text-[12px] text-text shadow-card">
      {summarizeRuleText(rule)}
    </span>
  );
}

export function InteractiveLogicTree({
  draftDsl,
  baseDsl,
  symbols,
  savingVersion,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  onChangeDsl,
  onResetDraft,
  onSaveAsVersion,
  onOpenCanvas,
}: {
  draftDsl: Record<string, unknown> | null;
  baseDsl: Record<string, unknown> | null;
  symbols: string[];
  savingVersion: boolean;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  onChangeDsl: (next: Record<string, unknown>) => void;
  onResetDraft: () => void;
  onSaveAsVersion: () => void;
  onOpenCanvas: () => void;
}) {
  const diffs = useMemo(() => computeDslDiffs(baseDsl, draftDsl), [baseDsl, draftDsl]);

  if (!draftDsl) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-surface/40 p-6 text-center text-[13px] text-text-3">
        当前版本暂无可编辑规则，点击右上角进入 16 节点画布构建策略。
      </div>
    );
  }

  const univ = (draftDsl.universe ?? {}) as Record<string, unknown>;
  const baseUniv = (baseDsl?.universe ?? {}) as Record<string, unknown>;
  const risk = (draftDsl.risk ?? {}) as Record<string, unknown>;
  const baseRisk = (baseDsl?.risk ?? {}) as Record<string, unknown>;
  const sizing = (draftDsl.position_sizing ?? {}) as Record<string, unknown>;
  const baseSizing = (baseDsl?.position_sizing ?? {}) as Record<string, unknown>;

  const entryObj = (draftDsl.entry ?? { logic: "AND", rules: [] }) as Record<string, unknown>;
  const baseEntryObj = (baseDsl?.entry ?? { logic: "AND", rules: [] }) as Record<string, unknown>;
  const entryRules = Array.isArray(entryObj.rules) ? (entryObj.rules as Record<string, unknown>[]) : [];
  const baseEntryRules = Array.isArray(baseEntryObj.rules) ? (baseEntryObj.rules as Record<string, unknown>[]) : [];

  const exitObj = (draftDsl.exit ?? { logic: "OR", rules: [] }) as Record<string, unknown>;
  const baseExitObj = (baseDsl?.exit ?? { logic: "OR", rules: [] }) as Record<string, unknown>;
  const exitRules = Array.isArray(exitObj.rules) ? (exitObj.rules as Record<string, unknown>[]) : [];
  const baseExitRules = Array.isArray(baseExitObj.rules) ? (baseExitObj.rules as Record<string, unknown>[]) : [];
  const filters = Array.isArray(draftDsl.filters) ? (draftDsl.filters as Record<string, unknown>[]) : [];
  const baseFilters = Array.isArray(baseDsl?.filters) ? (baseDsl!.filters as Record<string, unknown>[]) : [];

  const stopPct = Math.max(1, Math.min(30, Math.round(Math.abs(Number(risk.stoploss ?? -0.08)) * 100)));
  const baseStopPct = Math.max(1, Math.min(30, Math.round(Math.abs(Number(baseRisk.stoploss ?? -0.08)) * 100)));
  const slots = Math.max(1, Math.min(30, Number(univ.max_open_trades ?? risk.max_open_trades ?? 5)));
  const baseSlots = Math.max(1, Math.min(30, Number(baseUniv.max_open_trades ?? baseRisk.max_open_trades ?? 5)));
  const posPct = Math.max(2, Math.min(100, Math.round(Number(sizing.position_pct ?? 0.1) * 100)));
  const basePosPct = Math.max(2, Math.min(100, Math.round(Number(baseSizing.position_pct ?? 0.1) * 100)));
  const hasDynamicUniverse = univ.mode === "dynamic_screener" || Boolean(univ.rank_by);
  const topK = Number(univ.top_k ?? 10);
  const baseTopK = Number(baseUniv.top_k ?? 10);
  const holdBuffer = univ.hold_rank_buffer != null ? Number(univ.hold_rank_buffer) : null;
  const baseHoldBuffer = baseUniv.hold_rank_buffer != null ? Number(baseUniv.hold_rank_buffer) : null;

  const patchDsl = (updater: (clone: Record<string, unknown>) => void) => {
    const clone = structuredClone(draftDsl);
    updater(clone);
    onChangeDsl(clone);
  };

  return (
    <div className="space-y-3">
      {/* Inline Modification Diff Bar */}
      {diffs.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-accent/30 bg-accent-soft px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
            <span className="font-semibold text-accent-text">待验证改动 ({diffs.length})：</span>
            {diffs.slice(0, 4).map((d) => (
              <span
                key={d.key}
                className="tnum rounded-full bg-card px-2 py-0.5 font-mono text-[11px] font-medium text-text shadow-card"
              >
                {d.label}: <span className="text-text-3 line-through">{d.before}</span> →{" "}
                <strong className="text-accent-text">{d.after}</strong>
              </span>
            ))}
            {diffs.length > 4 && <span className="text-accent-text">+{diffs.length - 4} 项</span>}
          </div>
          <div className="flex items-center gap-2">
            {onUndo && (
              <button
                type="button"
                disabled={!canUndo}
                onClick={onUndo}
                title="撤销上一步修改 (⌘Z)"
                className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 text-[11.5px] font-semibold text-text-2 hover:text-text disabled:cursor-not-allowed disabled:opacity-40"
              >
                撤销
              </button>
            )}
            {onRedo && canRedo && (
              <button
                type="button"
                onClick={onRedo}
                title="重做修改 (⇧⌘Z)"
                className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 text-[11.5px] font-semibold text-text-2 hover:text-text"
              >
                重做
              </button>
            )}
            <button
              type="button"
              onClick={onResetDraft}
              className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-3 py-1 text-[11.5px] font-semibold text-text-2 hover:text-text"
            >
              <RotateCcw className="size-3" />
              还原
            </button>
            <button
              type="button"
              disabled={savingVersion}
              onClick={onSaveAsVersion}
              className="inline-flex items-center gap-1 rounded-full bg-accent px-3 py-1 text-[11.5px] font-semibold text-on-accent hover:opacity-90 disabled:opacity-50"
            >
              <Save className="size-3" />
              {savingVersion ? "保存中…" : "存为新版本"}
            </button>
          </div>
        </div>
      )}

      {/* 2-Column Ultrawide Composer Logic Blocks */}
      <div className="grid grid-cols-1 gap-3 2xl:grid-cols-2">
        {/* 01: Universe & Timeframe */}
        <div className="rounded-xl border border-border bg-surface/40 p-4 transition-colors hover:border-border-hover">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-card px-2.5 py-0.5 text-[11.5px] font-semibold text-accent-text shadow-card">
              <span className="size-1.5 rounded-full bg-accent" />
              01 标的池与周期
            </span>
            <div className="flex items-center gap-1">
              {TIMEFRAME_OPTIONS.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => patchDsl((c) => { c.timeframe = t; })}
                  className={cn(
                    "rounded-md px-1.5 py-0.5 font-mono text-[11px] font-semibold transition-colors",
                    String(draftDsl.timeframe ?? "1d") === t
                      ? "bg-accent text-on-accent"
                      : "text-text-3 hover:bg-card hover:text-text",
                  )}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          {hasDynamicUniverse ? (
            <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[13.5px] leading-loose text-text">
              <span>按</span>
              <select
                aria-label="选股排序因子"
                value={String(univ.rank_by ?? "low_vol_quality_momentum")}
                onChange={(e) =>
                  patchDsl((c) => {
                    c.universe = { ...((c.universe as Record<string, unknown>) ?? {}), rank_by: e.target.value };
                  })
                }
                className="cursor-pointer rounded-lg border border-accent/35 bg-accent-soft px-2 py-0.5 text-[12.5px] font-semibold text-accent-text focus-visible:ring-2 focus-visible:ring-accent"
              >
                {RANK_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <span>筛选前</span>
              <InlineParamChip
                label="候选池 Top-K"
                value={topK}
                min={2}
                max={50}
                step={1}
                modified={topK !== baseTopK}
                format={(v) => `Top-${v}`}
                onChange={(v) =>
                  patchDsl((c) => {
                    c.universe = { ...((c.universe as Record<string, unknown>) ?? {}), top_k: v };
                  })
                }
              />
              <span>标的，每</span>
              <select
                aria-label="换仓周期"
                value={String(univ.rebalance_interval ?? "1M")}
                onChange={(e) =>
                  patchDsl((c) => {
                    c.universe = { ...((c.universe as Record<string, unknown>) ?? {}), rebalance_interval: e.target.value };
                  })
                }
                className="cursor-pointer rounded-lg border border-border bg-card px-2 py-0.5 font-mono text-[12px] font-semibold text-text shadow-card focus-visible:ring-2 focus-visible:ring-accent"
              >
                {REBALANCE_OPTIONS.map((rb) => (
                  <option key={rb} value={rb}>
                    {rb}
                  </option>
                ))}
              </select>
              <span>轮动调仓。</span>
            </div>
          ) : (
            <p className="mt-3 text-[13.5px] leading-relaxed text-text">
              在固定篮子 <strong className="font-mono font-semibold">{symbols.slice(0, 6).join(", ")}</strong>
              {symbols.length > 6 ? ` 等 ${symbols.length} 只标的` : ""} 中持续扫描信号。
            </p>
          )}
        </div>

        {/* 02: Entry Rules (Inline Editable + Add/Remove) */}
        <div className="rounded-xl border border-border bg-surface/40 p-4 transition-colors hover:border-border-hover">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-bull-soft px-2.5 py-0.5 text-[11.5px] font-semibold text-bull">
              <span className="size-1.5 rounded-full bg-bull" />
              02 满足条件时买入（点击高亮数值直接改参）
            </span>
            <div className="flex items-center gap-1.5">
              {entryRules.length >= 2 && (
                <button
                  type="button"
                  onClick={() =>
                    patchDsl((c) => {
                      const e = (c.entry ?? { logic: "AND", rules: [] }) as Record<string, unknown>;
                      e.logic = String(e.logic ?? "AND") === "AND" ? "OR" : "AND";
                      c.entry = e;
                    })
                  }
                  className="rounded-md border border-border bg-card px-2 py-0.5 font-mono text-[11px] font-semibold text-accent-text hover:border-accent"
                >
                  {String(entryObj.logic ?? "AND") === "AND" ? "且 (AND)" : "或 (OR)"}
                </button>
              )}
              <select
                aria-label="添加入场条件"
                value=""
                onChange={(e) => {
                  const preset = RULE_PRESETS.find((p) => p.id === e.target.value);
                  if (!preset) return;
                  patchDsl((c) => {
                    const grp = (c.entry ?? { logic: "AND", rules: [] }) as { logic: string; rules: Record<string, unknown>[] };
                    grp.rules = [...(Array.isArray(grp.rules) ? grp.rules : []), preset.build(false)];
                    c.entry = grp;
                  });
                }}
                className="cursor-pointer rounded-full border border-border bg-card px-2.5 py-0.5 text-[11px] font-semibold text-accent-text hover:border-accent focus-visible:ring-2 focus-visible:ring-accent"
              >
                <option value="">+ 添加条件</option>
                {RULE_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {entryRules.length === 0 ? (
              <span className="text-[12.5px] text-text-3">暂无入场规则，点击右上角「+ 添加条件」快速加入。</span>
            ) : (
              entryRules.map((r, idx) => (
                <div key={idx} className="flex items-center gap-1.5">
                  {idx > 0 && (
                    <span className="font-mono text-[11px] font-bold text-text-3">
                      {String(entryObj.logic ?? "AND") === "AND" ? "且 (AND)" : "或 (OR)"}
                    </span>
                  )}
                  <RuleInlineEditor
                    rule={r}
                    baseRule={baseEntryRules[idx]}
                    onChange={(nextRule) =>
                      patchDsl((c) => {
                        const e = (c.entry ?? { logic: "AND", rules: [] }) as { logic: string; rules: Record<string, unknown>[] };
                        e.rules[idx] = nextRule;
                        c.entry = e;
                      })
                    }
                  />
                  {entryRules.length > 1 && (
                    <button
                      type="button"
                      aria-label="删除该条入场规则"
                      onClick={() =>
                        patchDsl((c) => {
                          const e = (c.entry ?? { logic: "AND", rules: [] }) as { logic: string; rules: Record<string, unknown>[] };
                          e.rules = e.rules.filter((_, i) => i !== idx);
                          c.entry = e;
                        })
                      }
                      className="grid size-6 place-items-center rounded-full text-text-3 hover:bg-bear-soft hover:text-bear"
                    >
                      <X className="size-3" />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        {/* 03: Exit Rules (Inline Editable + Add/Remove) */}
        <div className="rounded-xl border border-border bg-surface/40 p-4 transition-colors hover:border-border-hover">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-warn/12 px-2.5 py-0.5 text-[11.5px] font-semibold text-warn">
              <span className="size-1.5 rounded-full bg-warn" />
              03 卖出与止盈逻辑
            </span>
            <div className="flex items-center gap-1.5">
              {exitRules.length >= 2 && (
                <button
                  type="button"
                  onClick={() =>
                    patchDsl((c) => {
                      const x = (c.exit ?? { logic: "OR", rules: [] }) as Record<string, unknown>;
                      x.logic = String(x.logic ?? "OR") === "OR" ? "AND" : "OR";
                      c.exit = x;
                    })
                  }
                  className="rounded-md border border-border bg-card px-2 py-0.5 font-mono text-[11px] font-semibold text-accent-text hover:border-accent"
                >
                  {String(exitObj.logic ?? "OR") === "AND" ? "且 (AND)" : "或 (OR)"}
                </button>
              )}
              <select
                aria-label="添加出场条件"
                value=""
                onChange={(e) => {
                  const preset = RULE_PRESETS.find((p) => p.id === e.target.value);
                  if (!preset) return;
                  patchDsl((c) => {
                    const grp = (c.exit ?? { logic: "OR", rules: [] }) as { logic: string; rules: Record<string, unknown>[] };
                    grp.rules = [...(Array.isArray(grp.rules) ? grp.rules : []), preset.build(true)];
                    c.exit = grp;
                  });
                }}
                className="cursor-pointer rounded-full border border-border bg-card px-2.5 py-0.5 text-[11px] font-semibold text-accent-text hover:border-accent focus-visible:ring-2 focus-visible:ring-accent"
              >
                <option value="">+ 添加条件</option>
                {RULE_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {exitRules.length === 0 ? (
              <span className="text-[12.5px] text-text-3">未设置独立出场信号，点击右上角「+ 添加条件」添加止盈/离场规则。</span>
            ) : (
              exitRules.map((r, idx) => (
                <div key={idx} className="flex items-center gap-1.5">
                  {idx > 0 && (
                    <span className="font-mono text-[11px] font-bold text-text-3">
                      {String(exitObj.logic ?? "OR") === "AND" ? "且 (AND)" : "或 (OR)"}
                    </span>
                  )}
                  <RuleInlineEditor
                    rule={r}
                    baseRule={baseExitRules[idx]}
                    onChange={(nextRule) =>
                      patchDsl((c) => {
                        const x = (c.exit ?? { logic: "OR", rules: [] }) as { logic: string; rules: Record<string, unknown>[] };
                        x.rules[idx] = nextRule;
                        c.exit = x;
                      })
                    }
                  />
                  {exitRules.length > 1 && (
                    <button
                      type="button"
                      aria-label="删除该条出场规则"
                      onClick={() =>
                        patchDsl((c) => {
                          const x = (c.exit ?? { logic: "OR", rules: [] }) as { logic: string; rules: Record<string, unknown>[] };
                          x.rules = x.rules.filter((_, i) => i !== idx);
                          c.exit = x;
                        })
                      }
                      className="grid size-6 place-items-center rounded-full text-text-3 hover:bg-bear-soft hover:text-bear"
                    >
                      <X className="size-3" />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        {/* 04: Sizing & Risk Shield */}
        <div className="rounded-xl border border-border bg-surface/40 p-4 transition-colors hover:border-border-hover">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-card px-2.5 py-0.5 text-[11.5px] font-semibold text-text shadow-card">
              <span className="size-1.5 rounded-full bg-ink-cta" />
              04 仓位与风控保护
            </span>
            <button
              type="button"
              onClick={onOpenCanvas}
              className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-accent-text hover:underline"
            >
              <Cpu className="size-3" />
              复杂节点去画布
            </button>
          </div>
          <p className="mt-3 text-[13.5px] leading-loose text-text">
            最多同时持有
            <InlineParamChip
              label="并发持仓上限"
              value={slots}
              min={1}
              max={25}
              step={1}
              modified={slots !== baseSlots}
              format={(v) => `${v} 只标的`}
              onChange={(v) =>
                patchDsl((c) => {
                  c.risk = { ...((c.risk as Record<string, unknown>) ?? {}), max_open_trades: v };
                  if (c.universe && typeof c.universe === "object") {
                    c.universe = { ...(c.universe as Record<string, unknown>), max_open_trades: v };
                  }
                })
              }
            />
            ，单仓分配
            <InlineParamChip
              label="单仓资金占比"
              value={posPct}
              min={5}
              max={100}
              step={5}
              modified={posPct !== basePosPct}
              format={(v) => `${v}%`}
              onChange={(v) =>
                patchDsl((c) => {
                  c.position_sizing = {
                    ...((c.position_sizing as Record<string, unknown>) ?? { type: "fixed_pct" }),
                    position_pct: Number((v / 100).toFixed(2)),
                  };
                })
              }
            />
            ，跌破
            <InlineParamChip
              label="单标的硬止损"
              value={stopPct}
              min={2}
              max={25}
              step={1}
              modified={stopPct !== baseStopPct}
              format={(v) => `-${v}%`}
              onChange={(v) =>
                patchDsl((c) => {
                  c.risk = { ...((c.risk as Record<string, unknown>) ?? {}), stoploss: -Number((v / 100).toFixed(4)) };
                })
              }
            />
            硬止损
            {holdBuffer != null && (
              <>
                ，持仓缓冲带
                <InlineParamChip
                  label="持仓缓冲带 Top-N"
                  value={holdBuffer}
                  min={topK}
                  max={60}
                  step={5}
                  modified={holdBuffer !== baseHoldBuffer}
                  format={(v) => `Top-${v}`}
                  onChange={(v) =>
                    patchDsl((c) => {
                      c.universe = { ...((c.universe as Record<string, unknown>) ?? {}), hold_rank_buffer: v };
                    })
                  }
                />
              </>
            )}
            。
          </p>

          {/* Inline Risk/Manipulation Filters Strip */}
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/70 pt-2.5">
            {filters.map((f, idx) => (
              <div key={idx} className="flex items-center gap-1">
                <RuleInlineEditor
                  rule={f}
                  baseRule={baseFilters[idx]}
                  onChange={(nextF) =>
                    patchDsl((c) => {
                      const arr = Array.isArray(c.filters) ? [...(c.filters as Record<string, unknown>[])] : [];
                      arr[idx] = nextF;
                      c.filters = arr;
                    })
                  }
                />
                <button
                  type="button"
                  aria-label="移除过滤护盾"
                  onClick={() =>
                    patchDsl((c) => {
                      const arr = Array.isArray(c.filters) ? (c.filters as Record<string, unknown>[]) : [];
                      c.filters = arr.filter((_, i) => i !== idx);
                    })
                  }
                  className="grid size-6 place-items-center rounded-full text-text-3 hover:bg-bear-soft hover:text-bear"
                >
                  <X className="size-3" />
                </button>
              </div>
            ))}
            {!filters.some((f) => f.type === "manipulation_score_filter") && (
              <button
                type="button"
                onClick={() =>
                  patchDsl((c) => {
                    const arr = Array.isArray(c.filters) ? [...(c.filters as Record<string, unknown>[])] : [];
                    arr.push({
                      type: "manipulation_score_filter",
                      max_score: 0.5,
                      missing_data_policy: "degrade_to_paper_only",
                    });
                    c.filters = arr;
                  })
                }
                className="inline-flex items-center gap-1 rounded-full border border-dashed border-border bg-card px-2.5 py-1 text-[11.5px] font-semibold text-accent-text hover:border-accent hover:bg-accent-soft"
              >
                <Plus className="size-3" />
                <ShieldCheck className="size-3" />
                添加反操纵雷达过滤
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
