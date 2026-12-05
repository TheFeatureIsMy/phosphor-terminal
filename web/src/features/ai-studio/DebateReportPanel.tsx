import { useState } from "react";
import { Radio, Rocket, ShieldAlert, Sparkles } from "lucide-react";
import BlurText from "@/components/BlurText";
import CometDial from "@/components/CometDial";
import GlareHover from "@/components/GlareHover";
import LatticeLoader from "@/components/LatticeLoader";
import SlideCommit from "@/components/SlideCommit";
import SpecularButton from "@/components/SpecularButton";
import StatusMark from "@/components/StatusMark";
import ThoughtLine from "@/components/ThoughtLine";
import TextType from "@/components/reactbits/TextType/TextType";
import { ObsidianModal } from "@/components/shell/ObsidianModal";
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
import { useTheme } from "@/theme/ThemeProvider";
import { cn } from "@/lib/utils";

function stanceColor(stance: string): string {
  const s = stance.toLowerCase();
  if (s.includes("bull") || s === "buy" || s === "long") return "text-bull border-bull/30 bg-bull/5";
  if (s.includes("bear") || s === "sell" || s === "short" || s === "cautious") return "text-bear border-bear/30 bg-bear/5";
  return "text-accent-text border-accent/30 bg-accent-soft/40";
}

export function DebateReportPanel({ runId }: { runId: number }) {
  const { notify } = useToast();
  const { isDark } = useTheme();
  const { data: report, isLoading, isError } = useResearchReport(runId);
  const { data: candidates } = useResearchCandidates(runId);
  const publishSignal = usePublishResearchSignal();
  const generateDraft = useGenerateStrategyDraft();
  const confirmDraft = useConfirmStrategyDraft();

  const [draft, setDraft] = useState<StrategyDraftResponse | null>(null);

  if (isLoading) {
    return (
      <div className="flex justify-center py-8">
        <LatticeLoader pattern="ripple" color={isDark ? "#e5a93c" : "#c26d0b"} label="LOADING V2 DEBATE REPORT" />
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

  return (
    <div className="mt-4 space-y-4 border-t border-border pt-4">
      {/* Top Verdict: BlurText + Dual CometDial + Summary */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.5fr_1fr]">
        <div className="rounded-xl border border-border bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <BlurText
              text={`${report.symbol} · ${report.rating} (${report.direction.toUpperCase()})`}
              animateBy="words"
              delay={20}
              trigger="load"
              className="font-display text-[16px] font-bold text-text"
            />
            <SpecularButton
              size="sm"
              tint="#e5a93c"
              tintOpacity={0.28}
              disabled={publishSignal.isPending}
              onClick={() =>
                publishSignal.mutate(runId, {
                  onSuccess: () => notify("已发布至信号中心", `研究 #${runId} (${report.symbol}) 已转为可追踪信号`, "bull"),
                  onError: (e) => notify("发布失败", e instanceof Error ? e.message : "请确认研究已完成", "bear"),
                })
              }
            >
              <Radio className="size-3.5" /> 发布到信号中心
            </SpecularButton>
          </div>
          {report.summary && (
            <div className="mt-2.5 text-[13px] leading-relaxed text-text-2">
              <TextType text={report.summary} typingSpeed={8} showCursor={false} loop={false} />
            </div>
          )}
        </div>

        <div className="flex items-center justify-around gap-3 rounded-xl border border-border bg-surface p-3">
          <CometDial
            value={confPct}
            min={0}
            max={100}
            unit="%"
            label="研究置信度"
            accent={isDark ? "#14c878" : "#059669"}
            ink={isDark ? "#eef0f3" : "#0f172a"}
            trackColor={isDark ? "#1c222e" : "#e2e6ed"}
            size={114}
            disabled
          />
          <CometDial
            value={uncertPct}
            min={0}
            max={100}
            unit="%"
            label="认知不确定性"
            accent={isDark ? "#e5a93c" : "#c26d0b"}
            ink={isDark ? "#eef0f3" : "#0f172a"}
            trackColor={isDark ? "#1c222e" : "#e2e6ed"}
            size={114}
            disabled
          />
        </div>
      </div>

      {/* Multi-Agent Debate Opinions */}
      {opinions.length > 0 && (
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
          {opinions.map(([key, op]) => (
            <div key={key} className={cn("rounded-xl border p-3.5 text-xs", stanceColor(op.stance))}>
              <div className="flex items-center justify-between font-bold">
                <span>{op.role || key} · {op.stance.toUpperCase()}</span>
                <span className="font-mono">置信 {Math.round((op.confidence ?? 0) * 100)}%</span>
              </div>
              <p className="mt-1.5 leading-relaxed text-text-2">{op.reasoning}</p>
              {(op.key_factors ?? []).length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {op.key_factors.map((kf, i) => (
                    <span key={i} className="rounded border border-border bg-card px-2 py-0.5 font-mono text-[10px] text-text">
                      {kf}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Reasoning Trace + 4-Layer Evidence Isolation */}
      <ThoughtLine
        working={false}
        collapsible
        glyph="sparkle"
        color={isDark ? "#949ba6" : "#475569"}
        glyphColor={isDark ? "#e5a93c" : "#c26d0b"}
        doneLabel={`多 Agent 四层证据推演已完成（${opinions.length} 席观点 · ${(report.facts ?? []).length} 事实条目）`}
        steps={[
          `1. 收集并隔离 ${opinions.length} 席智能体对抗立场：${opinions.map(([k, op]) => `${op.role || k}(${op.stance})`).join(" / ") || "单席综合"}`,
          `2. 客观事实层 (Facts)：${(report.facts ?? []).slice(0, 2).join("；") || "结构与行情快照"}`,
          `3. 模型解读层：${report.model_interpretation || "—"}`,
          `4. 交易含义 & L4 风险警示：${report.risk_warning || report.trading_implication || "严格执行 L4 硬止损"}`,
        ]}
      />
      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-4 text-xs">
        <div className="rounded-xl border border-border bg-surface p-3.5">
          <div className="font-mono text-[10.5px] font-bold text-bull">1. 客观事实 (FACTS)</div>
          <ul className="mt-2 space-y-1 text-text-2">
            {(report.facts ?? []).length === 0 ? <li>暂无结构化事实条目</li> : report.facts.slice(0, 4).map((f, i) => <li key={i}>• {f}</li>)}
          </ul>
        </div>
        <div className="rounded-xl border border-border bg-surface p-3.5">
          <div className="font-mono text-[10.5px] font-bold text-accent-text">2. 模型逻辑解读</div>
          <p className="mt-2 leading-relaxed text-text-2">{report.model_interpretation || "—"}</p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-3.5">
          <div className="font-mono text-[10.5px] font-bold text-info">3. 交易含义 & 影响</div>
          <p className="mt-2 leading-relaxed text-text-2">{report.trading_implication || report.strategy_impact || "—"}</p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-3.5">
          <div className="flex items-center gap-1 font-mono text-[10.5px] font-bold text-bear">
            <ShieldAlert className="size-3.5" /> 4. 风险警示 ({report.risk_level})
          </div>
          <p className="mt-2 leading-relaxed text-text-2">{report.risk_warning || "严格执行 L4 交易所保护止损。"}</p>
        </div>
      </div>

      {/* Extracted SignalCandidates -> Draft DSL Flow */}
      {(candidates ?? []).length > 0 && (
        <div className="space-y-2.5">
          <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
            可转化信号候选 ({candidates!.length})
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {candidates!.map((c) => (
              <GlareHover
                key={c.id}
                width="100%"
                height="auto"
                borderRadius="12px"
                background={isDark ? "#121620" : "#ffffff"}
                borderColor={isDark ? "rgba(255,255,255,0.08)" : "#e2e6ed"}
                glareColor={isDark ? "#e5a93c" : "#c26d0b"}
                glareOpacity={0.14}
              >
                <div className="w-full space-y-2 p-4 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-display text-[14px] font-bold text-text">
                      {c.symbol} · {c.direction.toUpperCase()}
                    </span>
                    <span className="font-mono text-accent-text">
                      置信 {Math.round(c.confidence * 100)}% · {c.time_horizon}
                    </span>
                  </div>
                  <p className="text-text-2">{c.reasoning || c.entry_logic}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5">
                    <span className="font-mono text-[10.5px] text-text-3">
                      需人工确认 · 禁止直连实盘
                    </span>
                    <VoltButton
                      size="sm"
                      disabled={generateDraft.isPending}
                      onClick={() =>
                        generateDraft.mutate(
                          { candidateId: c.id },
                          {
                            onSuccess: (res) => setDraft(res),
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
              </GlareHover>
            ))}
          </div>
        </div>
      )}

      {/* Strategy Draft DSL Preview + SlideCommit Confirmation Modal */}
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
                <StatusMark status={draft.dsl_valid ? "done" : "failed"} size={16} color={draft.dsl_valid ? "#14c878" : "#ef455a"} />
                <span className={draft.dsl_valid ? "text-bull" : "text-bear"}>
                  {draft.dsl_valid ? "策略规则校验通过" : `校验发现 ${draft.dsl_errors.length} 项错误`}
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <VoltButton variant="secondary" onClick={() => setDraft(null)}>关闭</VoltButton>
                <SlideCommit
                  label="右滑确认写入策略工坊"
                  doneLabel="已写入策略工坊"
                  disabled={!draft.dsl_valid || confirmDraft.isPending}
                  successColor={isDark ? "#14c878" : "#059669"}
                  trackColor={isDark ? "#181c26" : "#f0f2f5"}
                  handleColor={isDark ? "#e5a93c" : "#c26d0b"}
                  width={240}
                  onConfirm={async () => {
                    await confirmDraft.mutateAsync(draft.id);
                    notify("已写入策略工坊", `${draft.name} 已写入策略工坊`, "bull");
                    window.setTimeout(() => setDraft(null), 800);
                  }}
                />
              </div>
            </div>
          }
        >
          <pre className="max-h-[360px] overflow-auto rounded-xl border border-border bg-surface p-4 font-mono text-[11.5px] leading-relaxed text-text">
            {JSON.stringify(draft.rule_dsl, null, 2)}
          </pre>
          {draft.dsl_errors.length > 0 && (
            <div className="mt-3 rounded-lg border border-bear/25 bg-bear/10 p-3 font-mono text-[11px] text-bear">
              {JSON.stringify(draft.dsl_errors)}
            </div>
          )}
        </ObsidianModal>
      )}
    </div>
  );
}
