import { useState } from "react";
import { CheckCircle2, ChevronDown, ChevronUp, Radio, ShieldAlert, Sparkles, XCircle } from "lucide-react";
import { ObsidianModal } from "@/components/shell/ObsidianModal";
import { SymbolIcon } from "@/components/shell/SymbolIcon";
import { VoltButton } from "@/components/shell/VoltButton";
import {
 useConfirmStrategyDraft,
 useGenerateStrategyDraft,
 usePublishResearchSignal,
 useResearchCandidates,
 useResearchReport,
} from "@/lib/hooks";
import { useToast } from "@/lib/toast";
import type { StrategyDraftResponse } from "@/lib/types";
import { cn } from "@/lib/utils";

function stanceColor(stance: string): string {
 const s = stance.toLowerCase();
 if (s.includes("bull") || s === "buy" || s === "long") return "text-bull border-bull/25 bg-bull-soft/45";
 if (s.includes("bear") || s === "sell" || s === "short" || s === "cautious") return "text-bear border-bear/25 bg-bear-soft/45";
 return "text-accent-text border-accent/25 bg-accent-soft/45";
}

function MetricGauge({
 label,
 value,
 tone,
 hint,
}: {
 label: string;
 value: number;
 tone: "bull" | "warn" | "accent";
 hint: string;
}) {
 const clamped = Math.max(0, Math.min(100, value));
 const barCls = tone === "bull" ? "bg-bull" : tone === "warn" ? "bg-warn" : "bg-accent";
 const textCls = tone === "bull" ? "text-bull" : tone === "warn" ? "text-warn" : "text-accent-text";
 return (
    <div className="space-y-1.5 rounded-xl border border-border bg-card p-3.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[11.5px] font-medium text-text-2">{label}</span>
        <span className={cn("font-mono text-[20px] font-bold tnum", textCls)}>{clamped}%</span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
        <div className={cn("h-full rounded-full transition-all duration-300", barCls)} style={{ width: `${clamped}%` }} />
      </div>
      <div className="text-[11px] text-text-3">{hint}</div>
    </div>
  );
}

export function DebateReportPanel({ runId }: { runId: number }) {
 const { notify } = useToast();
 const { data: report, isLoading, isError } = useResearchReport(runId);
 const { data: candidates } = useResearchCandidates(runId);
 const publishSignal = usePublishResearchSignal();
 const generateDraft = useGenerateStrategyDraft();
 const confirmDraft = useConfirmStrategyDraft();

 const [draft, setDraft] = useState<StrategyDraftResponse | null>(null);
 const [traceOpen, setTraceOpen] = useState(false);
 const [showRawJson, setShowRawJson] = useState(false);

 if (isLoading) {
 return (
      <div className="flex items-center justify-center gap-2.5 py-8 text-[12.5px] text-text-2">
        <span className="size-2 animate-pulse rounded-full bg-accent" />
        <span>正在加载结构化 v2 辩论研报…</span>
      </div>
    );
  }

 if (isError || !report) {
 return (
      <div className="rounded-xl border border-border bg-surface p-4 text-xs text-text-2">
        该运行暂无结构化 v2 研报细节（可能为早期 v1 运行，或尚未完成执行）。
      </div>
    );
  }

 const opinions = Object.entries(report.agent_opinions ?? {});
 const confPct = Math.round((report.confidence ?? 0) * 100);
 const uncertPct = Math.round((report.uncertainty ?? 0.5) * 100);
 const traceSteps = [
    `1. 收集并隔离 ${opinions.length} 席智能体对抗立场：${opinions.map(([k, op]) => `${op.role || k}(${op.stance})`).join(" / ") || "单席综合"}`,
    `2. 客观事实层 (Facts)：${(report.facts ?? []).slice(0, 2).join("；") || "结构与行情快照"}`,
    `3. 模型解读层：${report.model_interpretation || "—"}`,
    `4. 交易含义 & L4 风险警示：${report.risk_warning || report.trading_implication || "严格执行 L4 硬止损"}`,
 ];

 const ruleDsl = (draft?.rule_dsl ?? {}) as Record<string, unknown>;

 return (
    <div className="mt-4 space-y-4 border-t border-border pt-4">
      {/* Top Verdict + Dual Gauges */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.5fr_1fr]">
        <div className="rounded-xl border border-border bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="inline-flex items-center gap-2 font-display text-[16px] font-bold tracking-tight text-text">
              <SymbolIcon symbol={report.symbol} size={22} />
              <span>{report.symbol} · {report.rating} ({report.direction.toUpperCase()})</span>
            </h4>
            <VoltButton
 size="sm"
 variant="primary"
 disabled={publishSignal.isPending}
 onClick={() =>
 publishSignal.mutate(runId, {
 onSuccess: () => notify("已发布至信号中心", `研究 #${runId} (${report.symbol}) 已转为可追踪信号`, "bull"),
 onError: (e) => notify("发布失败", e instanceof Error ? e.message : "请确认研究已完成", "bear"),
                })
              }
            >
              <Radio className="size-3.5" /> 发布到信号中心
            </VoltButton>
          </div>
          {report.summary && (
            <p className="mt-2.5 text-[13px] leading-relaxed text-text-2">{report.summary}</p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-surface p-3">
          <MetricGauge
 label="研究置信度"
 value={confPct}
 tone="bull"
 hint={confPct >= 70 ? "多席共识较强" : "建议结合人工复核"}
          />
          <MetricGauge
 label="认知不确定性"
 value={uncertPct}
 tone="warn"
 hint={uncertPct >= 50 ? "分歧偏高，慎用高仓位" : "分歧处于可控区间"}
          />
        </div>
      </div>

      {/* Multi-Agent Debate Opinions */}
      {opinions.length > 0 && (
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
          {opinions.map(([key, op]) => (
            <div key={key} className={cn("rounded-xl border p-3.5 text-xs", stanceColor(op.stance))}>
              <div className="flex items-center justify-between font-bold">
                <span>
                  {op.role || key} · {op.stance.toUpperCase()}
                </span>
                <span className="font-mono tnum">置信 {Math.round((op.confidence ?? 0) * 100)}%</span>
              </div>
              <p className="mt-1.5 leading-relaxed text-text-2">{op.reasoning}</p>
              {(op.key_factors ?? []).length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {op.key_factors.map((kf, i) => (
                    <span key={i} className="rounded-md border border-border bg-card px-2 py-0.5 font-mono text-[11px] text-text">
                      {kf}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Collapsible Reasoning Trace */}
      <div className="rounded-xl border border-border bg-surface">
        <button
 type="button"
 onClick={() => setTraceOpen((v) => !v)}
 className="flex w-full items-center justify-between px-4 py-2.5 text-left text-[12px] font-medium text-text-2 transition hover:text-text"
        >
          <span className="flex items-center gap-2">
            <Sparkles className="size-3.5 text-accent" />
            多 Agent 四层证据推演已完成（{opinions.length} 席观点 · {(report.facts ?? []).length} 事实条目）
          </span>
          {traceOpen ? <ChevronUp className="size-4 text-text-3" /> : <ChevronDown className="size-4 text-text-3" />}
        </button>
        {traceOpen && (
          <div className="space-y-1.5 border-t border-border px-4 py-3 text-[12px] leading-relaxed text-text-2">
            {traceSteps.map((s, idx) => (
              <div key={idx}>{s}</div>
            ))}
          </div>
        )}
      </div>

      {/* 4-Layer Evidence Isolation */}
      <div className="grid grid-cols-1 gap-2.5 text-xs md:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-border bg-surface p-3.5">
          <div className="font-mono text-[11px] font-bold text-bull">1. 客观事实 (FACTS)</div>
          <ul className="mt-2 space-y-1 text-text-2">
            {(report.facts ?? []).length === 0 ? (
              <li>暂无结构化事实条目</li>
            ) : (
 report.facts.slice(0, 4).map((f, i) => <li key={i}>• {f}</li>)
            )}
          </ul>
        </div>
        <div className="rounded-xl border border-border bg-surface p-3.5">
          <div className="font-mono text-[11px] font-bold text-accent-text">2. 模型逻辑解读</div>
          <p className="mt-2 leading-relaxed text-text-2">{report.model_interpretation || "—"}</p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-3.5">
          <div className="font-mono text-[11px] font-bold text-info">3. 交易含义 & 影响</div>
          <p className="mt-2 leading-relaxed text-text-2">{report.trading_implication || report.strategy_impact || "—"}</p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-3.5">
          <div className="flex items-center gap-1 font-mono text-[11px] font-bold text-bear">
            <ShieldAlert className="size-3.5" /> 4. 风险警示 ({report.risk_level})
          </div>
          <p className="mt-2 leading-relaxed text-text-2">{report.risk_warning || "严格执行 L4 交易所保护止损。"}</p>
        </div>
      </div>

      {/* Extracted SignalCandidates -> Draft DSL Flow */}
      {(candidates ?? []).length > 0 && (
        <div className="space-y-2.5">
          <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-text-2">
            可转化信号候选 ({candidates!.length})
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {candidates!.map((c) => (
              <div
 key={c.id}
 className="flex flex-col justify-between space-y-2.5 rounded-xl border border-border bg-card p-4 text-xs shadow-card transition hover:border-border-hover"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 font-display text-[14px] font-bold text-text">
                      <SymbolIcon symbol={c.symbol} size={20} />
                      <span>{c.symbol} · {c.direction.toUpperCase()}</span>
                    </span>
                    <span className="rounded-full bg-accent-soft px-2 py-0.5 font-mono text-[11px] font-semibold text-accent-text tnum">
                      置信 {Math.round(c.confidence * 100)}% · {c.time_horizon}
                    </span>
                  </div>
                  <p className="leading-relaxed text-text-2">{c.reasoning || c.entry_logic}</p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5">
                  <span className="font-mono text-[11px] text-text-3">需人工确认 · 禁止直连实盘</span>
                  <VoltButton
 size="sm"
 variant="secondary"
 disabled={generateDraft.isPending}
 onClick={() =>
 generateDraft.mutate(
                        { candidateId: c.id },
                        {
 onSuccess: (res) => {
 setShowRawJson(false);
 setDraft(res);
                          },
 onError: (e) => notify("生成 DSL 草稿失败", e instanceof Error ? e.message : "请检查 LLM 配置", "bear"),
                        }
                      )
                    }
                  >
                    <Sparkles className="size-3.5" />
                    {generateDraft.isPending ? "生成 DSL…" : "转为策略草稿"}
                  </VoltButton>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Strategy Draft DSL Preview + Confirmation Modal */}
      {draft && (
        <ObsidianModal
 open
 onClose={() => setDraft(null)}
 tone={draft.dsl_valid ? "bull" : "danger"}
 maxWidth="max-w-[680px]"
 eyebrow="AI 策略生成 · 规则校验 (Rule DSL v2.5)"
 title={draft.name}
 subtitle={draft.description || "人工确认后写入策略工坊（status=draft），不会自动启动实盘交易。"}
 footer={
            <div className="flex w-full flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs">
                {draft.dsl_valid ? (
                  <CheckCircle2 className="size-4 text-bull" />
                ) : (
                  <XCircle className="size-4 text-bear" />
                )}
                <span className={draft.dsl_valid ? "font-medium text-bull" : "font-medium text-bear"}>
                  {draft.dsl_valid ? "策略规则校验通过" : `校验发现 ${draft.dsl_errors.length} 项错误`}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <VoltButton variant="secondary" size="sm" onClick={() => setDraft(null)}>
                  关闭
                </VoltButton>
                <VoltButton
 variant="primary"
 size="sm"
 disabled={!draft.dsl_valid || confirmDraft.isPending}
 onClick={async () => {
 try {
 await confirmDraft.mutateAsync(draft.id);
 notify("已写入策略工坊", `${draft.name} 已写入策略工坊（草稿态）`, "bull");
 setDraft(null);
                    } catch (e) {
 notify("写入失败", e instanceof Error ? e.message : "请稍后重试", "bear");
                    }
                  }}
                >
                  {confirmDraft.isPending ? "写入中…" : "确认写入策略工坊"}
                </VoltButton>
              </div>
            </div>
          }
        >
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-xl border border-border bg-surface p-3">
                <div className="text-[11px] text-text-3">标的 / 周期</div>
                <div className="mt-0.5 font-mono text-[12.5px] font-semibold text-text">
                  {String(ruleDsl.symbol ?? "—")} · {String(ruleDsl.timeframe ?? "1d")}
                </div>
              </div>
              <div className="rounded-xl border border-border bg-surface p-3">
                <div className="text-[11px] text-text-3">方向</div>
                <div className="mt-0.5 font-mono text-[12.5px] font-semibold text-text">
                  {String(ruleDsl.side ?? "long").toUpperCase()}
                </div>
              </div>
              <div className="rounded-xl border border-border bg-surface p-3">
                <div className="text-[11px] text-text-3">入场 / 出场规则</div>
                <div className="mt-0.5 font-mono text-[12.5px] font-semibold text-text tnum">
                  {Array.isArray((ruleDsl.entry as Record<string, unknown> | undefined)?.rules)
                    ? ((ruleDsl.entry as Record<string, unknown>).rules as unknown[]).length
                    : 0}{" "}
                  /{" "}
                  {Array.isArray((ruleDsl.exit as Record<string, unknown> | undefined)?.rules)
                    ? ((ruleDsl.exit as Record<string, unknown>).rules as unknown[]).length
                    : 0}{" "}
                  条
                </div>
              </div>
              <div className="rounded-xl border border-border bg-surface p-3">
                <div className="text-[11px] text-text-3">保护止损</div>
                <div className="mt-0.5 font-mono text-[12.5px] font-semibold text-bear tnum">
                  {String((ruleDsl.risk as Record<string, unknown> | undefined)?.stop_loss_pct ?? "—")}%
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-[12px] font-medium text-text-2">规则结构预览</span>
              <button
 type="button"
 onClick={() => setShowRawJson((v) => !v)}
 className="font-mono text-[11px] text-accent-text hover:underline"
              >
                {showRawJson ? "收起原始 DSL JSON" : "查看原始 DSL JSON"}
              </button>
            </div>

            {showRawJson && (
              <pre className="max-h-[300px] overflow-auto rounded-xl border border-border bg-surface p-4 font-mono text-[11.5px] leading-relaxed text-text">
                {JSON.stringify(draft.rule_dsl, null, 2)}
              </pre>
            )}

            {draft.dsl_errors.length > 0 && (
              <div className="rounded-lg border border-bear/25 bg-bear-soft p-3 font-mono text-[11px] text-bear">
                {draft.dsl_errors.map((err, i) => (
                  <div key={i}>• {typeof err === "string" ? err : JSON.stringify(err)}</div>
                ))}
              </div>
            )}
          </div>
        </ObsidianModal>
      )}
    </div>
  );
}
