import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  Code2,
  Layers,
  Shield,
  ShieldAlert,
  Sparkles,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import { api } from "@/lib/api";
import { getSectorMeta, useMarketScope } from "@/lib/market";
import { resolvePromptTarget } from "@/lib/symbolResolver";
import { useToast } from "@/lib/toast";
import { useDialogFocus } from "@/lib/useDialogFocus";
import { useTheme } from "@/theme/ThemeProvider";
import { cn } from "@/lib/utils";

interface CanvasGenerateResult {
  dsl: Record<string, unknown>;
  valid: boolean;
  error_count: number;
  warning_count: number;
  errors: Array<{ code: string; path: string; message: string }>;
  warnings: Array<{ code: string; path: string; message: string }>;
  llm_error: string | null;
}

interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

const STARTER_CARDS = [
  {
    tag: "行业轮动",
    title: "AI 算力 & 半导体 Top-5",
    desc: "量比突破 + RSI 回调介入，高位超买止盈",
    prompt: "全市场 AI 算力与半导体行业动态轮动 Top-5：量比突破且 RSI<48 分批介入，RSI>76 止盈",
  },
  {
    tag: "趋势风控",
    title: "新能源双均线 + 防割盾",
    desc: "EMA7 上穿 EMA25，叠加反操纵过滤与 -5% 止损",
    prompt: "沪深 A 股新能源与锂电行业多标的轮动：EMA7 上穿 EMA25 且低操纵风险过滤，-5% 严格止损",
  },
  {
    tag: "低波质量",
    title: "蓝筹低波质量动量",
    desc: "月度调仓优选低波动强势股，-12% 严控回撤",
    prompt: "A股大盘蓝筹低波质量动量轮动：日线站上 20 日均线买入，跌破 120 日均线离场，-12% 硬止损",
  },
  {
    tag: "均值回归",
    title: "公链篮子 4h 超卖反抽",
    desc: "放量突破叠加高危洗盘过滤，适合震荡行情",
    prompt: "Crypto Layer1 公链核心篮子 4h 趋势追踪：放量突破做多，叠加高危洗盘过滤，-6% 止损",
  },
];

const QUICK_REFINEMENTS = [
  "把硬止损收紧到 -5%",
  "改成日线周期、最多持仓 5 只",
  "加上反操纵雷达风险过滤",
  "出场条件增加 RSI > 75 止盈",
];

const OP_TEXT: Record<string, string> = {
  "<": "<",
  "<=": "≤",
  ">": ">",
  ">=": "≥",
  "==": "=",
  crosses_above: "上穿",
  crosses_below: "下穿",
};

function ruleToReadable(rule: Record<string, unknown>): string {
  const type = String(rule.type ?? "");
  const ind = String(rule.indicator ?? "").toUpperCase();
  const params = (rule.params ?? {}) as Record<string, unknown>;
  const p = params.period != null ? `(${params.period})` : "";
  if (type === "indicator_cross") {
    const cInd = String(rule.cross_indicator ?? "").toUpperCase();
    const cp = (rule.cross_params as { period?: number } | undefined)?.period;
    const dir = OP_TEXT[String(rule.direction ?? "")] ?? "交叉";
    return `${ind}${p} ${dir} ${cInd}${cp != null ? `(${cp})` : ""}`;
  }
  if (type === "indicator_threshold") {
    const op = OP_TEXT[String(rule.operator ?? "")] ?? String(rule.operator ?? "");
    return `${ind}${p} ${op} ${String(rule.value ?? "")}`;
  }
  if (type === "manipulation_score_filter") return `反操纵风险得分 ≤ ${String(rule.max_score ?? 0.5)}`;
  if (type === "news_heat_filter") return `热点热度 ${String(rule.operator ?? ">=")} ${String(rule.value ?? 55)}`;
  if (type === "sentiment_filter") return `舆情情绪 ${String(rule.operator ?? ">=")} ${String(rule.value ?? 0)}`;
  return type || "自定义规则";
}

function formatRuleSummary(dsl: Record<string, unknown> | null): string {
  if (!dsl) return "";
  const syms = Array.isArray(dsl.symbols) ? dsl.symbols.slice(0, 3).join(", ") : "—";
  const tf = String(dsl.timeframe ?? "1d");
  const entryCount = ((dsl.entry as { rules?: unknown[] } | undefined)?.rules ?? []).length;
  const exitCount = ((dsl.exit as { rules?: unknown[] } | undefined)?.rules ?? []).length;
  const stoploss = (dsl.risk as { stoploss?: number } | undefined)?.stoploss;
  const slText = typeof stoploss === "number" ? `${(stoploss * 100).toFixed(0)}%` : "—";
  return `${syms} · ${tf} · 入场 ${entryCount} 条 / 出场 ${exitCount} 条 · 止损 ${slText}`;
}

export function AIStrategyBuilderModal({
  open,
  initialPrompt,
  onClose,
  onCreated,
}: {
  open: boolean;
  initialPrompt?: string;
  onClose: () => void;
  onCreated: (strategyId: string) => void;
}) {
  const { market, meta } = useMarketScope();
  const { notify } = useToast();
  const { isDark } = useTheme();
  const [input, setInput] = useState(initialPrompt ?? "");
  const [strategyName, setStrategyName] = useState("");
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [result, setResult] = useState<CanvasGenerateResult | null>(null);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showRawJson, setShowRawJson] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const lastInitialPromptRef = useRef<string | undefined>(initialPrompt);

  const resetSession = (nextPrompt = "") => {
    setInput(nextPrompt);
    setStrategyName("");
    setTurns([]);
    setResult(null);
    setShowRawJson(false);
  };

  useEffect(() => {
    if (open && initialPrompt && initialPrompt !== lastInitialPromptRef.current) {
      lastInitialPromptRef.current = initialPrompt;
      resetSession(initialPrompt);
    } else if (open && initialPrompt) {
      setInput(initialPrompt);
    }
  }, [open, initialPrompt]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [turns, generating]);

  const previewTarget = input.trim()
    ? resolvePromptTarget(input, meta.defaultSymbol, market)
    : null;

  const sendPrompt = async (promptOverride?: string) => {
    const promptText = (promptOverride ?? input).trim();
    if (!promptText || generating) return;
    const resolved = resolvePromptTarget(promptText, meta.defaultSymbol, market);
    const resolvedSectorMeta = resolved.sectorId ? getSectorMeta(resolved.sectorId) : null;
    const isBasketIntent =
      resolved.symbol.startsWith("SECTOR:") ||
      resolved.symbol === "MACRO" ||
      /(行业|板块|赛道|全市场|轮动|篮子|Top-)/i.test(promptText);
    const basketSymbols =
      resolvedSectorMeta?.tickers ??
      (isBasketIntent ? meta.watchSymbols : [resolved.matchedExplicit ? resolved.symbol : meta.defaultSymbol]);
    const existingSymbol = Array.isArray(result?.dsl?.symbols)
      ? String(result.dsl.symbols[0] ?? "")
      : "";
    const reqSymbol =
      isBasketIntent
        ? basketSymbols[0] || meta.defaultSymbol
        : resolved.matchedExplicit && resolved.symbol !== "MACRO"
          ? resolved.symbol
          : existingSymbol || meta.defaultSymbol;

    setGenerating(true);
    setTurns((prev) => [...prev, { role: "user", content: promptText }]);
    if (!promptOverride) setInput("");

    try {
      const res = await api.post<CanvasGenerateResult>("/api/canvas/ai-generate", {
        prompt: promptText,
        symbol: reqSymbol,
        previous_dsl: result?.dsl ?? undefined,
      });
      let filledDefaultsNote = "";
      if (isBasketIntent && res.dsl) {
        const targetMkt = resolvedSectorMeta?.marketId ?? (market === "all" ? "crypto" : market);
        const existingUniv =
          res.dsl.universe && typeof res.dsl.universe === "object"
            ? (res.dsl.universe as Record<string, unknown>)
            : {};
        const existingSymbols = Array.isArray(res.dsl.symbols) ? res.dsl.symbols : [];
        const usedFallbackUniv = Object.keys(existingUniv).length === 0;
        res.dsl = {
          ...res.dsl,
          symbols: existingSymbols.length > 0 ? existingSymbols : basketSymbols.slice(0, 6),
          universe: {
            mode: existingUniv.mode ?? "dynamic_screener",
            market_id: existingUniv.market_id ?? targetMkt,
            sector_id: existingUniv.sector_id ?? resolvedSectorMeta?.id ?? "all",
            rank_by: existingUniv.rank_by ?? "volume_surge",
            top_k: existingUniv.top_k ?? 6,
            rebalance_interval: existingUniv.rebalance_interval ?? "4h",
            max_open_trades: existingUniv.max_open_trades ?? 4,
            ...existingUniv,
          },
        };
        if (usedFallbackUniv) {
          filledDefaultsNote = "（后端未返回动态选股池配置，已自动补全缺省轮动参数，可在蓝图中直接调整）";
        }
      }
      setResult(res);
      if (!strategyName.trim()) {
        const titleTag = resolvedSectorMeta?.shortName ?? (isBasketIntent ? `${meta.shortLabel}轮动` : reqSymbol);
        setStrategyName(`AI-${titleTag}-${new Date().toISOString().slice(5, 10)}`);
      }
      const summary = formatRuleSummary(res.dsl);
      const reply = res.llm_error
        ? `已使用稳健引擎合成规则：${summary}${filledDefaultsNote}。可在右侧确认蓝图或继续追问微调。`
        : `已${result ? "更新" : "生成"}策略蓝图：${summary}${filledDefaultsNote}。右侧已实时同步结构化预览。`;
      setTurns((prev) => [...prev, { role: "assistant", content: reply }]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "生成策略规则失败";
      setTurns((prev) => [...prev, { role: "assistant", content: `生成失败：${msg}` }]);
      notify("AI 生成规则失败", msg, "bear");
    } finally {
      setGenerating(false);
    }
  };

  const handleSave = async () => {
    if (!result?.dsl || !result.valid || saving) return;
    setSaving(true);
    try {
      const finalName = strategyName.trim() || `AI 策略 ${new Date().toLocaleTimeString("zh-CN", { hour12: false })}`;
      const created = await api.post<{ id: string }>("/api/v2/strategies", {
        name: finalName,
        strategy_type: "rule_dsl",
        source_type: "ai_chat",
      });
      await api.post(`/api/v2/strategies/${created.id}/versions`, {
        rule_dsl: result.dsl,
        created_by: "ai_chat",
      });
      notify("策略已生成并保存", `${finalName} 已写入策略工坊`, "bull");
      onCreated(created.id);
      onClose();
    } catch (err) {
      notify("保存策略失败", err instanceof Error ? err.message : "请检查规则校验状态", "bear");
    } finally {
      setSaving(false);
    }
  };

  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocus(open, dialogRef, onClose);

  const dsl = result?.dsl ?? null;
  const dslSymbols = Array.isArray(dsl?.symbols) ? dsl.symbols.map(String) : [];
  const dslEntry = Array.isArray((dsl?.entry as { rules?: unknown[] } | undefined)?.rules)
    ? ((dsl!.entry as { rules: Record<string, unknown>[] }).rules)
    : [];
  const dslExit = Array.isArray((dsl?.exit as { rules?: unknown[] } | undefined)?.rules)
    ? ((dsl!.exit as { rules: Record<string, unknown>[] }).rules)
    : [];
  const dslFilters = Array.isArray(dsl?.filters) ? (dsl!.filters as Record<string, unknown>[]) : [];
  const dslRisk = (dsl?.risk ?? {}) as { stoploss?: number; max_open_trades?: number };
  const dslSizing = (dsl?.position_sizing ?? {}) as { position_pct?: number };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className={cn(
              "absolute inset-0 backdrop-blur-[3px]",
              isDark ? "bg-black/60" : "bg-slate-900/22"
            )}
          />
          <motion.div
            ref={dialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label="AI 策略共创台"
            initial={{ opacity: 0, scale: 0.97, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 10 }}
            transition={{ type: "spring", stiffness: 420, damping: 34 }}
            className="relative z-10 flex h-[min(720px,86vh)] w-full max-w-[980px] flex-col overflow-hidden rounded-[22px] border border-border bg-card shadow-elevated focus:outline-none"
          >
            {/* Clean 56px Studio Header */}
            <div className="flex h-14 shrink-0 items-center justify-between border-b border-border px-6">
              <div className="flex items-center gap-2.5">
                <div className="grid size-8 place-items-center rounded-xl bg-accent-soft text-accent-text">
                  <Sparkles className="size-4" />
                </div>
                <div>
                  <h2 className="font-display text-[15.5px] font-bold tracking-tight text-text">AI 策略共创台</h2>
                </div>
                <span className="rounded-full border border-border bg-surface px-2.5 py-0.5 text-[11.5px] font-medium text-text-2">
                  当前市场：{meta.shortLabel}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {(turns.length > 0 || result) && (
                  <button
                    type="button"
                    disabled={generating}
                    onClick={() => resetSession("")}
                    className="rounded-full border border-border bg-surface px-2.5 py-1 text-[11.5px] font-medium text-text-2 transition-colors hover:border-border-hover hover:text-text disabled:opacity-45"
                  >
                    清空重来
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="关闭 AI 策略共创台"
                  className="grid size-8 place-items-center rounded-full text-text-3 transition-colors hover:bg-surface hover:text-text"
                >
                  <X className="size-4" />
                </button>
              </div>
            </div>

            {/* Split-Stage Body: Left Conversational Composer | Right Live Strategy Blueprint */}
            <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[430px_minmax(0,1fr)]">
              {/* LEFT PANE: Prompt & Conversation */}
              <div className="flex min-h-0 flex-col border-b border-border bg-card lg:border-b-0 lg:border-r">
                <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
                  {turns.length === 0 ? (
                    <div className="space-y-5">
                      <div>
                        <div className="font-display text-[18px] font-bold tracking-tight text-text">
                          用一句话说出你的交易逻辑
                        </div>
                        <p className="mt-1 text-[13px] leading-relaxed text-text-2">
                          支持自然语言描述选股范围、买卖信号与止损偏好，AI 自动合成并通过规则校验，右侧实时呈现蓝图。
                        </p>
                      </div>

                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        {STARTER_CARDS.map((card) => (
                          <button
                            key={card.title}
                            type="button"
                            onClick={() => void sendPrompt(card.prompt)}
                            className="group flex flex-col justify-between rounded-2xl border border-border bg-surface/55 p-3.5 text-left transition-all hover:border-accent/45 hover:bg-card hover:shadow-card"
                          >
                            <div>
                              <span className="inline-block rounded-full bg-card px-2 py-0.5 text-[11px] font-semibold text-accent-text shadow-card">
                                {card.tag}
                              </span>
                              <div className="mt-2 font-display text-[13.5px] font-bold text-text group-hover:text-accent-text">
                                {card.title}
                              </div>
                              <p className="mt-1 text-[11.5px] leading-relaxed text-text-2">{card.desc}</p>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {turns.map((t, i) => (
                        <div
                          key={i}
                          className={cn(
                            "max-w-[90%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed",
                            t.role === "user"
                              ? "ml-auto bg-ink-cta text-on-ink-cta"
                              : "border border-border bg-surface/70 text-text",
                          )}
                        >
                          {t.content}
                        </div>
                      ))}
                      {generating && (
                        <div className="inline-flex items-center gap-2 rounded-2xl border border-border bg-surface/70 px-3.5 py-2.5 text-[12.5px] text-accent-text">
                          <span className="size-2 animate-pulse rounded-full bg-accent" />
                          正在合成规则树并校验风控参数…
                        </div>
                      )}
                      {result && !generating && (
                        <div className="flex flex-wrap gap-1.5 pt-2">
                          {QUICK_REFINEMENTS.map((q) => (
                            <button
                              key={q}
                              type="button"
                              onClick={() => void sendPrompt(q)}
                              className="rounded-full border border-border bg-card px-2.5 py-1 text-[11.5px] font-medium text-text-2 transition-colors hover:border-accent/40 hover:text-accent-text"
                            >
                              + {q}
                            </button>
                          ))}
                        </div>
                      )}
                      <div ref={chatEndRef} />
                    </div>
                  )}
                </div>

                {/* Modern Floating Prompt Composer */}
                <div className="shrink-0 border-t border-border bg-card p-4">
                  <div className="rounded-2xl border border-border bg-surface/55 p-3 transition-colors focus-within:border-accent focus-within:bg-card focus-within:ring-2 focus-within:ring-accent/35 focus-within:shadow-card">
                    <textarea
                      rows={2}
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                          e.preventDefault();
                          void sendPrompt();
                        }
                      }}
                      aria-label="输入策略需求描述"
                      placeholder={
                        result
                          ? "继续追问修改，例如：止损改成 -5%，换仓周期改为周线…"
                          : "描述你的策略想法，如：沪深300低波高动量月度轮动，跌破60日线离场…"
                      }
                      className="w-full resize-none bg-transparent text-[13px] leading-relaxed text-text placeholder:text-text-3 focus:outline-none"
                    />
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <div className="min-w-0 truncate text-[11.5px] text-text-3">
                        {previewTarget?.matchedExplicit && previewTarget.symbol !== "MACRO" ? (
                          <span className="rounded-full bg-accent-soft px-2 py-0.5 font-mono font-semibold text-accent-text">
                            识别标的：{previewTarget.symbol}
                          </span>
                        ) : (
                          <span>Enter 发送 · Shift+Enter 换行</span>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={!input.trim() || generating}
                        onClick={() => void sendPrompt()}
                        aria-label="发送生成指令"
                        className="inline-flex h-8 items-center gap-1.5 rounded-full bg-ink-cta px-3.5 text-[12px] font-semibold text-on-ink-cta transition-colors hover:bg-ink-cta-hover disabled:opacity-35"
                      >
                        <ArrowUp className="size-3.5" />
                        {generating ? "生成中" : result ? "微调" : "生成"}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* RIGHT PANE: Live Structured Blueprint Preview */}
              <div className="flex min-h-0 flex-col bg-surface/40">
                <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
                  {!result || !dsl ? (
                    <div className="flex h-full flex-col justify-between">
                      <div>
                        <div className="text-[12px] font-semibold text-text-3">实时策略蓝图预览</div>
                        <p className="mt-1 text-[13px] text-text-2">
                          在左侧输入想法或点击示例后，这里将实时呈现人类可读的 4 段式可执行规则，无需阅读晦涩代码。
                        </p>
                      </div>

                      <div className="my-6 space-y-2.5">
                        {[
                          { icon: Layers, title: "标的宇宙与周期", hint: "自动识别 A股 / 美股 / 港股 / Crypto 及动态轮动池" },
                          { icon: TrendingUp, title: "入场触发条件", hint: "指标阈值、均线交叉、量价突破或多因子组合" },
                          { icon: TrendingDown, title: "出场与止盈规则", hint: "趋势破位离场、超买落袋或周期换仓" },
                          { icon: Shield, title: "仓位与风控护盾", hint: "单仓比例、并发持仓上限、硬止损与反操纵过滤" },
                        ].map((item) => {
                          const Icon = item.icon;
                          return (
                            <div
                              key={item.title}
                              className="flex items-start gap-3 rounded-xl border border-border/80 bg-card/70 px-4 py-3"
                            >
                              <div className="grid size-8 shrink-0 place-items-center rounded-xl bg-surface text-text-3">
                                <Icon className="size-4" />
                              </div>
                              <div>
                                <div className="text-[13px] font-semibold text-text">{item.title}</div>
                                <div className="mt-0.5 text-[12px] text-text-3">{item.hint}</div>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="text-[11.5px] text-text-3">
                        生成后的策略会自动通过规则引擎 v2.5 校验，保存后可直接发起历史回测。
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {/* Strategy Name & Validation Pill */}
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <label className="mb-1 block text-[11.5px] font-medium text-text-3">策略名称（可直接修改）</label>
                          <input
                            value={strategyName}
                            onChange={(e) => setStrategyName(e.target.value)}
                            placeholder="输入策略名称"
                            maxLength={128}
                            className="w-full rounded-xl border border-border bg-card px-3.5 py-2 font-display text-[15px] font-bold text-text focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                          />
                        </div>
                        <span
                          className={cn(
                            "mt-5 inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold",
                            result.valid ? "bg-bull-soft text-bull" : "bg-bear-soft text-bear",
                          )}
                        >
                          {result.valid ? <CheckCircle2 className="size-3.5" /> : <ShieldAlert className="size-3.5" />}
                          {result.valid ? "规则校验通过" : `${result.error_count} 项待修正`}
                        </span>
                      </div>

                      {/* 4 Clean Plain-Chinese Blueprint Blocks */}
                      <div className="space-y-2.5">
                        <div className="rounded-2xl border border-border bg-card p-4 shadow-card">
                          <div className="flex items-center justify-between text-[11.5px]">
                            <span className="font-semibold text-accent-text">01 标的与周期</span>
                            <span className="rounded bg-surface px-2 py-0.5 font-mono font-semibold text-text">
                              {String(dsl.timeframe ?? "1d")}
                            </span>
                          </div>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {dslSymbols.slice(0, 8).map((s) => (
                              <span key={s} className="rounded-md bg-surface px-2 py-0.5 font-mono text-[11.5px] font-medium text-text">
                                {s}
                              </span>
                            ))}
                            {dslSymbols.length > 8 && (
                              <span className="text-[11.5px] text-text-3">等 {dslSymbols.length} 只</span>
                            )}
                          </div>
                        </div>

                        <div className="rounded-2xl border border-border bg-card p-4 shadow-card">
                          <div className="text-[11.5px] font-semibold text-bull">02 入场触发条件</div>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {dslEntry.length > 0 ? (
                              dslEntry.map((r, idx) => (
                                <span key={idx} className="rounded-lg bg-bull-soft/70 px-2.5 py-1 font-mono text-[12px] font-medium text-text">
                                  {ruleToReadable(r)}
                                </span>
                              ))
                            ) : (
                              <span className="text-[12px] text-text-3">暂无入场规则</span>
                            )}
                          </div>
                        </div>

                        <div className="rounded-2xl border border-border bg-card p-4 shadow-card">
                          <div className="text-[11.5px] font-semibold text-warn">03 出场与止盈规则</div>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {dslExit.length > 0 ? (
                              dslExit.map((r, idx) => (
                                <span key={idx} className="rounded-lg bg-surface px-2.5 py-1 font-mono text-[12px] font-medium text-text">
                                  {ruleToReadable(r)}
                                </span>
                              ))
                            ) : (
                              <span className="text-[12px] text-text-3">由硬止损或换仓控制离场</span>
                            )}
                          </div>
                        </div>

                        <div className="rounded-2xl border border-border bg-card p-4 shadow-card">
                          <div className="text-[11.5px] font-semibold text-text">04 风控与过滤护盾</div>
                          <div className="mt-2 grid grid-cols-3 gap-2">
                            <div className="rounded-xl bg-surface px-3 py-2">
                              <div className="text-[11px] text-text-3">硬止损</div>
                              <div className="tnum font-display text-[15px] font-bold text-bear">
                                {dslRisk.stoploss != null ? `${(dslRisk.stoploss * 100).toFixed(0)}%` : "—"}
                              </div>
                            </div>
                            <div className="rounded-xl bg-surface px-3 py-2">
                              <div className="text-[11px] text-text-3">并发持仓</div>
                              <div className="tnum font-display text-[15px] font-bold text-text">
                                {dslRisk.max_open_trades ?? "—"} 只
                              </div>
                            </div>
                            <div className="rounded-xl bg-surface px-3 py-2">
                              <div className="text-[11px] text-text-3">单仓比例</div>
                              <div className="tnum font-display text-[15px] font-bold text-text">
                                {dslSizing.position_pct != null ? `${Math.round(dslSizing.position_pct * 100)}%` : "—"}
                              </div>
                            </div>
                          </div>
                          {dslFilters.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {dslFilters.map((f, idx) => (
                                <span key={idx} className="rounded-md bg-accent-soft px-2 py-0.5 text-[11.5px] font-medium text-accent-text">
                                  {ruleToReadable(f)}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      {result.errors.length > 0 && (
                        <div
                          role="alert"
                          className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-bear/30 bg-bear-soft px-3.5 py-2.5 text-[12px] text-bear"
                        >
                          <div className="flex min-w-0 flex-1 items-start gap-2">
                            <ShieldAlert className="mt-0.5 size-4 shrink-0" />
                            <span>{result.errors.map((e) => `${e.path}: ${e.message}`).join("；")}</span>
                          </div>
                          <button
                            type="button"
                            disabled={generating}
                            onClick={() =>
                              void sendPrompt(
                                `请根据以下校验错误修复当前策略 DSL，保留原策略意图：${result.errors
                                  .map((e) => `${e.path}: ${e.message}`)
                                  .join("；")}`
                              )
                            }
                            className="shrink-0 rounded-full border border-bear/40 bg-card px-2.5 py-1 text-[11.5px] font-semibold text-bear hover:bg-bear hover:text-on-bear disabled:opacity-50"
                          >
                            让 AI 自动修复
                          </button>
                        </div>
                      )}

                      {/* Collapsible Raw JSON for power users */}
                      <div className="rounded-xl border border-border bg-card">
                        <button
                          type="button"
                          aria-expanded={showRawJson}
                          onClick={() => setShowRawJson((v) => !v)}
                          className="flex w-full items-center justify-between px-3.5 py-2 text-[12px] font-medium text-text-2 hover:text-text"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <Code2 className="size-3.5 text-text-3" />
                            查看原始 DSL JSON
                          </span>
                          <ChevronDown className={cn("size-3.5 transition-transform", showRawJson && "rotate-180")} />
                        </button>
                        {showRawJson && (
                          <pre className="max-h-[180px] overflow-auto border-t border-border bg-surface/60 p-3 font-mono text-[11px] leading-relaxed text-text-2">
                            {JSON.stringify(dsl, null, 2)}
                          </pre>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Bottom Action Bar */}
                <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border bg-card px-6 py-3.5">
                  <span className="text-[12px] text-text-3">
                    {result?.valid ? "蓝图已就绪，保存后可立即回测" : "生成并通过校验后即可一键存入工坊"}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onClose}
                      className="rounded-full border border-border bg-card px-4 py-2 text-[13px] font-semibold text-text-2 transition-colors hover:bg-surface hover:text-text"
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      disabled={!result?.valid || saving}
                      onClick={() => void handleSave()}
                      className="inline-flex items-center gap-1.5 rounded-full bg-ink-cta px-5 py-2 text-[13px] font-semibold text-on-ink-cta shadow-card transition-colors hover:bg-ink-cta-hover disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <CheckCircle2 className="size-4" />
                      {saving ? "保存中…" : "保存并进入策略工坊"}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
