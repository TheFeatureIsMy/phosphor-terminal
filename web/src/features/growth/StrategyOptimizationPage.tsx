import { useState } from "react";
import { ArrowRight, Check, CheckCircle2, FlaskConical, Play, ShieldCheck, Upload, Wand2 } from "lucide-react";
import { PageHeader } from "@/components/shell/PageHeader";
import { VoltButton } from "@/components/shell/VoltButton";
import { VoltCard } from "@/components/shell/VoltCard";
import { FadeIn } from "@/components/effects/FadeIn";
import {
  useAdvanceCandidate,
  useApproveUpgradeRequest,
  useBacktestShadowStrategy,
  useConfirmCandidate,
  useRequestShadowUpgrade,
  useShadowComparison,
  useShadowStrategies,
  useStrategyCandidates,
  useUpgradeRequests,
  useValidateShadowStrategy,
} from "@/lib/hooks";
import type { ShadowStrategyDraft } from "@/lib/types";
import { cn } from "@/lib/utils";

function statusTone(s: string): string {
  const k = s.toLowerCase();
  if (k === "confirmed" || k === "applied") return "var(--bull)";
  if (k === "pending" || k === "draft") return "var(--warn)";
  return "var(--text-3)";
}

function formatDelta(val: number, suffix = "") {
  const sign = val > 0 ? "+" : "";
  return `${sign}${val.toFixed(2)}${suffix}`;
}

function ShadowDraftCard({
  s,
  onMsg,
}: {
  s: ShadowStrategyDraft;
  onMsg: (text: string) => void;
}) {
  const validateShadow = useValidateShadowStrategy();
  const backtestShadow = useBacktestShadowStrategy();
  const requestUpgrade = useRequestShadowUpgrade();
  const approveUpgrade = useApproveUpgradeRequest();
  const { data: comp } = useShadowComparison(s.id, Boolean(s.backtest_id));
  const { data: reqs } = useUpgradeRequests(s.target_strategy_id);
  const pendingReq = (reqs ?? []).find(
    (r) => r.shadow_strategy_draft_id === s.id && r.approval_status === "pending",
  );
  const patchList = Array.isArray(s.dsl_patch) ? (s.dsl_patch as Array<Record<string, unknown>>) : [];

  return (
    <VoltCard className="space-y-3 p-5">
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="font-semibold text-text">{s.title}</span>
        <span className="rounded bg-surface px-2 py-0.5 font-mono text-[11px] text-accent-text">
          {s.status}
        </span>
        {s.validation_state?.valid != null && (
          <span
            className={cn(
              "rounded px-2 py-0.5 font-mono text-[11px]",
              s.validation_state.valid ? "bg-bull/12 text-bull" : "bg-bear/12 text-bear",
            )}
          >
            {s.validation_state.valid ? "Patch 已校验" : `错误 ${s.validation_state.error_count ?? 0}`}
          </span>
        )}
      </div>

      {s.summary && <p className="text-[12.5px] text-text-2">{s.summary}</p>}

      {patchList.length > 0 && (
        <div className="rounded-lg border border-border bg-bg/40 px-3 py-2 font-mono text-[11px] text-text-2">
          {patchList.slice(0, 4).map((op, idx) => (
            <div key={idx}>
              [{String(op.op ?? "replace")}] {String(op.path ?? "")} → {JSON.stringify(op.value)}
            </div>
          ))}
        </div>
      )}

      {comp && (comp.baseline || comp.shadow) && (
        <div className="grid grid-cols-2 gap-2 rounded-lg border border-border bg-bg/50 p-3 font-mono text-[11px] sm:grid-cols-4">
          <div>
            <div className="text-text-3">胜率 (原 → 影)</div>
            <div className="mt-0.5 text-text">
              {(comp.baseline?.win_rate ?? 0).toFixed(1)}% → {(comp.shadow?.win_rate ?? 0).toFixed(1)}%
              {comp.deltas && (
                <span className={comp.deltas.win_rate >= 0 ? "ml-1 text-bull" : "ml-1 text-bear"}>
                  ({formatDelta(comp.deltas.win_rate, "%")})
                </span>
              )}
            </div>
          </div>
          <div>
            <div className="text-text-3">最大回撤</div>
            <div className="mt-0.5 text-text">
              {(comp.baseline?.max_drawdown ?? 0).toFixed(1)}% → {(comp.shadow?.max_drawdown ?? 0).toFixed(1)}%
              {comp.deltas && (
                <span className={comp.deltas.max_drawdown <= 0 ? "ml-1 text-bull" : "ml-1 text-bear"}>
                  ({formatDelta(comp.deltas.max_drawdown, "%")})
                </span>
              )}
            </div>
          </div>
          <div>
            <div className="text-text-3">夏普比率</div>
            <div className="mt-0.5 text-text">
              {(comp.baseline?.sharpe_ratio ?? 0).toFixed(2)} → {(comp.shadow?.sharpe_ratio ?? 0).toFixed(2)}
              {comp.deltas && (
                <span className={comp.deltas.sharpe_ratio >= 0 ? "ml-1 text-bull" : "ml-1 text-bear"}>
                  ({formatDelta(comp.deltas.sharpe_ratio)})
                </span>
              )}
            </div>
          </div>
          <div>
            <div className="text-text-3">累计收益</div>
            <div className="mt-0.5 text-text">
              {(comp.baseline?.total_return ?? 0).toFixed(1)}% → {(comp.shadow?.total_return ?? 0).toFixed(1)}%
              {comp.deltas && (
                <span className={comp.deltas.total_return >= 0 ? "ml-1 text-bull" : "ml-1 text-bear"}>
                  ({formatDelta(comp.deltas.total_return, "%")})
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-t border-border/40 pt-3">
        <VoltButton
          size="sm"
          variant="secondary"
          icon={<ShieldCheck />}
          disabled={validateShadow.isPending}
          onClick={() => {
            onMsg("");
            validateShadow.mutate(s.id, {
              onSuccess: (r) => onMsg(`影子草案校验完成：${r.valid ? "合法" : "存在错误"}`),
              onError: (e) => onMsg(e instanceof Error ? e.message : "校验失败"),
            });
          }}
        >
          校验 Patch
        </VoltButton>
        <VoltButton
          size="sm"
          variant="secondary"
          icon={<Play />}
          disabled={backtestShadow.isPending}
          onClick={() => {
            onMsg("");
            backtestShadow.mutate(s.id, {
              onSuccess: (r) => onMsg(`已入队对比回测命令 #${r.backtest_command_id.slice(0, 8)} (${r.command_status})`),
              onError: (e) => onMsg(e instanceof Error ? e.message : "入队回测失败"),
            });
          }}
        >
          发起对比回测
        </VoltButton>
        {(s.status === "validated" || s.status === "backtested" || s.status === "dryrun_passed") && !pendingReq && (
          <VoltButton
            size="sm"
            icon={<Upload />}
            disabled={requestUpgrade.isPending}
            onClick={() => {
              onMsg("");
              requestUpgrade.mutate(s.id, {
                onSuccess: (req) => onMsg(`已提交版本升级请求 (${req.proposed_version_name ?? req.id.slice(0, 8)})`),
                onError: (e) => onMsg(e instanceof Error ? e.message : "提交升级请求失败"),
              });
            }}
          >
            提交版本升级
          </VoltButton>
        )}
        {pendingReq && (
          <VoltButton
            size="sm"
            icon={<CheckCircle2 />}
            disabled={approveUpgrade.isPending}
            onClick={() => {
              onMsg("");
              approveUpgrade.mutate(
                { strategyId: s.target_strategy_id, requestId: pendingReq.id },
                {
                  onSuccess: (v) => onMsg(`已批准升级，生成新策略版本 v${v.version_no}`),
                  onError: (e) => onMsg(e instanceof Error ? e.message : "批准升级失败"),
                },
              );
            }}
          >
            确认生成新版本
          </VoltButton>
        )}
      </div>
    </VoltCard>
  );
}

export default function StrategyOptimizationPage() {
  const { data: candidates } = useStrategyCandidates();
  const { data: shadows } = useShadowStrategies();
  const advance = useAdvanceCandidate();
  const confirm = useConfirmCandidate();
  const [msg, setMsg] = useState("");

  return (
    <div className="mx-auto w-full max-w-[1340px] space-y-4 px-7 py-6">
      <FadeIn index={0}>
        <PageHeader
          eyebrow="STRATEGY OPTIMIZATION"
          title="策略优化"
          subtitle="复盘引擎产出的优化候选 DSL,确认后进入策略版本流"
        />
      </FadeIn>

      <FadeIn index={1}>
        {(candidates ?? []).length === 0 ? (
          <VoltCard className="flex flex-col items-center gap-3 py-16">
            <Wand2 className="size-8 text-accent-text" />
            <div className="text-[15px] font-semibold text-text">暂无优化候选</div>
            <div className="text-[13px] text-text-2">复盘报告产生改进建议后,候选 DSL 会出现在这里。</div>
          </VoltCard>
        ) : (
          <div className="space-y-3.5">
            {candidates!.map((c) => (
              <VoltCard key={c.id} spotlight className="p-5">
                <div className="flex items-center gap-3">
                  <span className="font-mono text-[13px] font-semibold text-text">
                    #{c.candidate_dsl_hash.slice(0, 10) || c.id.slice(0, 8)}
                  </span>
                  <span className={cn(
                    "rounded-md px-2 py-0.5 text-[11px] font-semibold",
                    c.dsl_valid ? "bg-bull/12 text-bull" : "bg-bear/12 text-bear"
                  )}>
                    {c.dsl_valid ? "DSL 有效" : "DSL 无效"}
                  </span>
                  <span
                    className="rounded-md px-2 py-0.5 text-[11px] font-semibold"
                    style={{
                      color: statusTone(c.status),
                      background: `color-mix(in srgb, ${statusTone(c.status)} 12%, transparent)`,
                    }}
                  >
                    {c.status}
                  </span>
                  <span className="ml-auto font-mono text-[11px] text-text-3">
                    {c.created_at ? new Date(c.created_at).toLocaleString("zh-CN", { hour12: false }) : "—"}
                  </span>
                </div>
                {c.rationale && (
                  <p className="mt-3 text-[13px] leading-relaxed text-text-2">{c.rationale}</p>
                )}
                {/* 操作按钮 */}
                <div className="mt-3.5 flex items-center gap-2 border-t border-border/40 pt-3.5">
                  {c.dsl_valid && c.status !== "confirmed" && c.status !== "applied" && (
                    <>
                      <VoltButton
                        size="sm"
                        variant="secondary"
                        icon={<ArrowRight />}
                        disabled={advance.isPending}
                        onClick={() => {
                          setMsg("");
                          advance.mutate(c.id, {
                            onSuccess: () => setMsg(`候选 #${c.id.slice(0, 8)} 已推进到下一阶段`),
                            onError: (e) => setMsg(e instanceof Error ? e.message : "推进失败"),
                          });
                        }}
                      >
                        推进
                      </VoltButton>
                      <VoltButton
                        size="sm"
                        icon={<Check />}
                        disabled={confirm.isPending}
                        onClick={() => {
                          setMsg("");
                          confirm.mutate(c.id, {
                            onSuccess: () => setMsg(`候选 #${c.id.slice(0, 8)} 已确认为策略版本`),
                            onError: (e) => setMsg(e instanceof Error ? e.message : "确认失败"),
                          });
                        }}
                      >
                        确认为策略
                      </VoltButton>
                    </>
                  )}
                  {(c.status === "confirmed" || c.status === "applied") && (
                    <span className="text-[12px] font-medium text-bull">已确认为策略版本</span>
                  )}
                </div>
              </VoltCard>
            ))}
            {msg && (
              <div className="rounded-lg bg-accent-soft px-3 py-2 text-[12px] font-medium text-accent-text">
                {msg}
              </div>
            )}
          </div>
        )}
      </FadeIn>

      {/* 影子策略补丁草案 */}
      {(shadows ?? []).length > 0 && (
        <FadeIn index={2}>
          <div className="space-y-3">
            <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
              <FlaskConical className="size-3.5 text-accent-text" />
              影子策略补丁草案 ({shadows!.length})
            </div>
            {shadows!.map((s) => (
              <ShadowDraftCard key={s.id} s={s} onMsg={setMsg} />
            ))}
          </div>
        </FadeIn>
      )}
      {msg && (candidates ?? []).length === 0 && (
        <div className="rounded-lg bg-accent-soft px-3 py-2 text-[12px] font-medium text-accent-text">
          {msg}
        </div>
      )}
    </div>
  );
}
