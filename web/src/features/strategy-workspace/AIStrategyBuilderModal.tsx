import { useState } from "react";
import { Bot, CheckCircle2, Send, ShieldAlert, Sparkles } from "lucide-react";
import { ObsidianModal } from "@/components/shell/ObsidianModal";
import { VoltButton } from "@/components/shell/VoltButton";
import StatusMark from "@/components/StatusMark";
import { api } from "@/lib/api";
import { getSectorMeta, useMarketScope } from "@/lib/market";
import { resolvePromptTarget } from "@/lib/symbolResolver";
import { useToast } from "@/lib/toast";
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

const PRESET_PROMPTS = [
  "全市场 AI 算力与半导体行业动态轮动 Top-5：量比突破且 RSI<48 分批介入，RSI>76 止盈",
  "沪深 A 股新能源与锂电行业多标的轮动：EMA7 上穿 EMA25 且低操纵风险过滤，-5% 严格止损",
  "Crypto Layer1 公链核心篮子 4h 趋势追踪：放量突破做多，叠加高危洗盘过滤",
];

function formatRuleSummary(dsl: Record<string, unknown> | null): string {
  if (!dsl) return "";
  const syms = Array.isArray(dsl.symbols) ? dsl.symbols.join(", ") : "—";
  const tf = String(dsl.timeframe ?? "1d");
  const entryRules = ((dsl.entry as { rules?: unknown[] } | undefined)?.rules ?? []).length;
  const exitRules = ((dsl.exit as { rules?: unknown[] } | undefined)?.rules ?? []).length;
  const stoploss = (dsl.risk as { stoploss?: number } | undefined)?.stoploss;
  const slText = typeof stoploss === "number" ? `${(stoploss * 100).toFixed(1)}%` : "—";
  return `标的 ${syms} · 周期 ${tf} · 入场 ${entryRules} 条 / 出场 ${exitRules} 条 · 止损 ${slText}`;
}

export function AIStrategyBuilderModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (strategyId: string) => void;
}) {
  const { market, meta, sector, sectorMeta, activeBasket } = useMarketScope();
  const { notify } = useToast();
  const [input, setInput] = useState("");
  const [strategyName, setStrategyName] = useState("");
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [result, setResult] = useState<CanvasGenerateResult | null>(null);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);

  const previewTarget = input.trim()
    ? resolvePromptTarget(input, meta.defaultSymbol, market)
    : null;

  const sendPrompt = async (promptOverride?: string) => {
    const promptText = (promptOverride ?? input).trim();
    if (!promptText || generating) return;
    const resolved = resolvePromptTarget(promptText, meta.defaultSymbol, market);
    const resolvedSectorMeta = resolved.sectorId ? getSectorMeta(resolved.sectorId) : sectorMeta;
    const isBasketIntent =
      resolved.symbol.startsWith("SECTOR:") ||
      resolved.symbol === "MACRO" ||
      /(行业|板块|赛道|全市场|轮动|篮子|Top-)/i.test(promptText);
    const basketSymbols =
      resolvedSectorMeta?.tickers ??
      (isBasketIntent ? activeBasket : [resolved.matchedExplicit ? resolved.symbol : meta.defaultSymbol]);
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
      if (isBasketIntent && res.dsl) {
        const targetMkt = resolvedSectorMeta?.marketId ?? (market === "all" ? "crypto" : market);
        res.dsl = {
          ...res.dsl,
          symbols: basketSymbols.slice(0, 6),
          universe: {
            mode: "dynamic_screener",
            market_id: targetMkt,
            sector_id: resolvedSectorMeta?.id ?? sector ?? "all",
            rank_by: "volume_surge",
            top_k: 6,
            rebalance_interval: "4h",
            max_open_trades: 4,
          },
        };
      }
      setResult(res);
      if (!strategyName.trim()) {
        const titleTag = resolvedSectorMeta?.shortName ?? (isBasketIntent ? `${meta.shortLabel}轮动` : reqSymbol);
        setStrategyName(`AI-${titleTag}-${new Date().toISOString().slice(5, 10)}`);
      }
      const summary = formatRuleSummary(res.dsl);
      const reply = res.llm_error
        ? `模型降级使用稳健模板已生成规则：${summary}（校验：${res.valid ? "通过" : `${res.error_count} 项错误`}）`
        : `已根据描述生成${result ? "更新后的" : ""}策略规则：${summary}（校验：${res.valid ? "全部通过" : `${res.error_count} 项警告`}）`;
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
      notify("策略已生成并保存", `${finalName} 已写入策略工坊，可立即查看画布或发起回测`, "bull");
      onCreated(created.id);
      onClose();
    } catch (err) {
      notify("保存策略失败", err instanceof Error ? err.message : "请检查规则校验状态", "bear");
    } finally {
      setSaving(false);
    }
  };

  return (
    <ObsidianModal
      open={open}
      onClose={onClose}
      tone={result?.valid ? "bull" : "amber"}
      maxWidth="max-w-[760px]"
      eyebrow="AI CONVERSATIONAL STRATEGY BUILDER · 规则引擎 v2.5"
      title="AI 对话自动生成策略"
      subtitle="用自然语言描述交易想法与止损偏好，支持多轮追问修改并一键存入策略工坊（自动识别 A股 / 港股 / 美股 / Crypto）。"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs">
            {result ? (
              <>
                <StatusMark status={result.valid ? "done" : "failed"} size={16} color={result.valid ? "#14c878" : "#ef455a"} />
                <span className={result.valid ? "text-bull" : "text-bear"}>
                  {result.valid ? "策略规则校验通过，可立即保存" : `发现 ${result.error_count} 项规则错误，请继续对话微调`}
                </span>
              </>
            ) : (
              <span className="font-mono text-[11px] text-text-3">输入想法或点下方示例快速生成</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <VoltButton variant="secondary" onClick={onClose}>
              取消
            </VoltButton>
            <VoltButton
              variant="primary"
              disabled={!result?.valid || saving}
              onClick={() => void handleSave()}
            >
              <CheckCircle2 className="size-3.5" />
              {saving ? "保存中…" : "保存并进入策略工坊"}
            </VoltButton>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Preset prompt pills */}
        {turns.length === 0 && (
          <div className="flex flex-wrap gap-2">
            {PRESET_PROMPTS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => void sendPrompt(p)}
                className="rounded-lg border border-border bg-surface px-3 py-1.5 text-left text-[11.5px] text-text-2 transition hover:border-accent/50 hover:text-text"
              >
                <Sparkles className="mr-1 inline size-3 text-accent-text" />
                {p}
              </button>
            ))}
          </div>
        )}

        {/* Chat conversation thread */}
        {turns.length > 0 && (
          <div className="max-h-[190px] space-y-2 overflow-y-auto rounded-xl border border-border bg-bg p-3">
            {turns.map((t, i) => (
              <div
                key={i}
                className={cn(
                  "rounded-lg px-3 py-2 text-[12.5px] leading-relaxed",
                  t.role === "user"
                    ? "ml-8 border border-accent/25 bg-accent-soft text-text"
                    : "mr-8 border border-border bg-card text-text-2"
                )}
              >
                <span className="mr-1.5 font-mono text-[10px] font-bold uppercase text-accent-text">
                  {t.role === "user" ? "你" : "AI"}
                </span>
                {t.content}
              </div>
            ))}
            {generating && (
              <div className="flex items-center gap-2 px-2 py-1 font-mono text-[11px] text-accent-text">
                <Bot className="size-3.5 animate-pulse" />
                正在解析指标逻辑与风控参数…
              </div>
            )}
          </div>
        )}

        {/* Structured preview & Strategy Name */}
        {result && (
          <div className="space-y-2.5 rounded-xl border border-border bg-surface p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-mono text-[11px] font-semibold text-text">
                {formatRuleSummary(result.dsl)}
              </div>
              <input
                value={strategyName}
                onChange={(e) => setStrategyName(e.target.value)}
                placeholder="输入策略名称"
                className="w-60 rounded-lg border border-border bg-bg px-2.5 py-1 text-[12px] text-text outline-none focus:border-accent"
              />
            </div>
            <pre className="max-h-[170px] overflow-auto rounded-lg border border-border bg-bg p-2.5 font-mono text-[11px] leading-relaxed text-text-2">
              {JSON.stringify(result.dsl, null, 2)}
            </pre>
            {result.errors.length > 0 && (
              <div className="flex items-start gap-2 rounded-lg border border-bear/30 bg-bear/10 px-3 py-2 font-mono text-[11px] text-bear">
                <ShieldAlert className="mt-0.5 size-3.5 shrink-0" />
                <span>{result.errors.map((e) => `${e.path}: ${e.message}`).join("；")}</span>
              </div>
            )}
          </div>
        )}

        {/* Prompt Composer */}
        <div className="space-y-2">
          <div className="flex gap-2">
            <textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void sendPrompt();
                }
              }}
              placeholder={
                result
                  ? "继续追问修改规则，例如：把止损收紧到 3%，并加入成交量放大过滤…"
                  : "描述你要生成的策略规则，例如：宁德时代日线 RSI<30 分批介入，破 EMA25 止盈…"
              }
              className="flex-1 resize-none rounded-xl border border-border bg-bg px-3.5 py-2.5 text-[13px] text-text placeholder:text-text-3 outline-none focus:border-accent"
            />
            <VoltButton
              size="md"
              variant="primary"
              disabled={!input.trim() || generating}
              onClick={() => void sendPrompt()}
              className="self-end"
            >
              <Send className="size-3.5" />
              {generating ? "生成中" : result ? "微调" : "生成"}
            </VoltButton>
          </div>
          {previewTarget?.matchedExplicit && previewTarget.symbol !== "MACRO" && (
            <div className="font-mono text-[10.5px] text-accent-text">
              已识别目标标的：{previewTarget.symbol}
            </div>
          )}
        </div>
      </div>
    </ObsidianModal>
  );
}
