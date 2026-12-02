import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Brain, ChevronDown, ChevronUp, Play, Plus, SlidersHorizontal, Square, TestTube } from "lucide-react";
import GlareHover from "@/components/GlareHover";
import LatticeLoader from "@/components/LatticeLoader";
import PromptBar from "@/components/PromptBar";
import RubberSegment from "@/components/RubberSegment";
import SpringCheck from "@/components/SpringCheck";
import StatusMark from "@/components/StatusMark";
import WakeSlider from "@/components/WakeSlider";
import WarmTooltip from "@/components/WarmTooltip";
import { FadeIn } from "@/components/effects/FadeIn";
import { EmptyState } from "@/components/shell/EmptyState";
import { PageHeader } from "@/components/shell/PageHeader";
import { VoltButton } from "@/components/shell/VoltButton";
import { VoltCard } from "@/components/shell/VoltCard";
import {
  useAdminProviders,
  useAIResearchRuns,
  useCreateResearchRunV2,
  useExecuteResearchRun,
  useExecuteResearchRunV2,
  useTestProvider,
  useToggleProvider,
} from "@/lib/hooks";
import { useToast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { DebateReportPanel } from "./DebateReportPanel";
import { FactorLabPanel, RagWorkspacePanel } from "./FactorRagSubViews";

const ANALYST_OPTIONS = [
  { key: "market", label: "技术结构 (Market)" },
  { key: "social", label: "社交情绪 (Social)" },
  { key: "news", label: "宏观新闻 (News)" },
  { key: "fundamentals", label: "基本面 (Fundamentals)" },
];

function ratingTone(rating: string | null): string {
  const k = (rating ?? "").toLowerCase();
  if (k === "buy" || k === "overweight") return "var(--bull)";
  if (k === "sell" || k === "underweight") return "var(--bear)";
  return "var(--warn)";
}

function extractSymbolFromPrompt(text: string): string {
  const match = text.toUpperCase().match(/([A-Z]{2,10}(?:\/USDT)?)/);
  if (!match) return "BTC/USDT";
  return match[1].includes("/") ? match[1] : `${match[1]}/USDT`;
}

export default function AIResearchRoomPage() {
  const { notify } = useToast();
  const [searchParams] = useSearchParams();
  const urlSymbol = searchParams.get("symbol");
  const { data: runs } = useAIResearchRuns();
  const { data: providers } = useAdminProviders();
  const createV2 = useCreateResearchRunV2();
  const execV2 = useExecuteResearchRunV2();
  const execV1 = useExecuteResearchRun();

  const [workspaceTab, setWorkspaceTab] = useState<"debate" | "factors" | "rag">("debate");
  const [expandedRunId, setExpandedRunId] = useState<number | null>(null);
  const [showConfig, setShowConfig] = useState(false);

  const [timeframe, setTimeframe] = useState("1d");
  const [debateRounds, setDebateRounds] = useState(2);
  const [analysts, setAnalysts] = useState<string[]>(["market", "social", "news", "fundamentals"]);

  const llmProviders = useMemo(
    () => (providers ?? []).filter((p) => String(p.category) === "llm"),
    [providers]
  );

  const promptModels = useMemo(() => {
    if (llmProviders.length === 0) {
      return [{ key: "openai", name: "7-Agent Debate (默认)", tag: "v2.5" }];
    }
    return llmProviders.map((p) => ({
      key: String(p.provider_name ?? p.name ?? p.id),
      name: String(p.provider_name ?? p.name ?? p.id),
      tag: p.enabled !== false ? "ACTIVE" : "OFF",
    }));
  }, [llmProviders]);

  const busy = createV2.isPending || execV2.isPending;

  const handlePromptSend = (text: string, detail?: { attachments: string[]; model?: { key: string } }) => {
    const trimmed = text.trim();
    if (trimmed.startsWith("/factor")) {
      setWorkspaceTab("factors");
      return;
    }
    if (trimmed.startsWith("/rag")) {
      setWorkspaceTab("rag");
      return;
    }

    const attachedSym = detail?.attachments?.find((a) => a.includes("/"));
    const targetSymbol = attachedSym || extractSymbolFromPrompt(trimmed);
    const today = new Date().toISOString().slice(0, 10);

    createV2.mutate(
      {
        symbol: targetSymbol,
        market: "crypto",
        timeframe,
        analysis_date: today,
        selected_analysts: analysts,
        llm_provider: detail?.model?.key ?? promptModels[0]?.key ?? "openai",
        max_debate_rounds: debateRounds,
        max_risk_rounds: 1,
      },
      {
        onSuccess: (run) => {
          setExpandedRunId(run.id);
          notify("研究已建档", `#${run.id} · ${run.symbol} 正在启动多 Agent 辩论…`, "amber");
          execV2.mutate(run.id, {
            onSuccess: () => notify("多 Agent 研报已生成", `${run.symbol} 四层隔离结论就绪`, "bull"),
            onError: (e) => notify("研究执行受阻", e instanceof Error ? e.message : "请检查 LLM Provider 与数据源", "bear"),
          });
        },
        onError: (e) => notify("创建研究失败", e instanceof Error ? e.message : "请求失败", "bear"),
      }
    );
  };

  return (
    <div className="mx-auto w-full max-w-[1520px] space-y-3.5 px-5 py-3.5">
      <FadeIn index={0}>
        <PageHeader
          eyebrow="MULTI-AGENT RESEARCH STUDIO · AI 投研室"
          title="多 Agent 投研辩论 · 因子与知识库"
          subtitle="强制隔离「客观事实 / 模型解读 / 交易含义 / 风险警示」，直出可校验信号与 JSON DSL 策略草稿。"
          trailing={
            <div className="flex flex-wrap items-center gap-2">
              {urlSymbol && (
                <button
                  type="button"
                  onClick={() => handlePromptSend(`@${urlSymbol} 综合市场结构与操纵风险评估 4H 交易机会`)}
                  className="rounded-lg border border-[#14c878]/40 bg-[#14c878]/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-[#14c878] hover:bg-[#14c878]/20"
                >
                  ⚡ 立即辩论 {urlSymbol}
                </button>
              )}
              <RubberSegment
              items={[
                { value: "debate", label: "多 Agent 辩论" },
                { value: "factors", label: "因子实验室" },
                { value: "rag", label: "RAG 知识库" },
              ]}
              value={workspaceTab}
              onChange={(v) => setWorkspaceTab(v as "debate" | "factors" | "rag")}
              size="sm"
              trackColor="#121620"
              thumbColor="#e5a93c"
              textColor="#949ba6"
              activeTextColor="#08090c"
              />
            </div>
          }
        />
      </FadeIn>

      {workspaceTab === "debate" && (
        <>
          {/* Hero PromptBar Studio */}
          <FadeIn index={1}>
            <VoltCard voltBorder className="space-y-3 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-[#949ba6]">
                  <Brain className="size-4 text-[#e5a93c]" />
                  <span>输入 <code className="rounded bg-white/5 px-1 font-mono text-[#e5a93c]">@</code> 附加标的上下文，或输入 <code className="rounded bg-white/5 px-1 font-mono text-[#e5a93c]">/</code> 切换实验室指令</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowConfig((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#141821] px-2.5 py-1 font-mono text-[11px] text-[#cbd5e1] transition hover:border-[#e5a93c]/50"
                >
                  <SlidersHorizontal className="size-3.5 text-[#e5a93c]" />
                  研究参数 ({timeframe} · {debateRounds}轮 · {analysts.length}席)
                </button>
              </div>

              <PromptBar
                className="!w-full !max-w-full"
                background="#131721"
                color="#eef0f3"
                menuBackground="#181d29"
                placeholder="输入 @ 选择标的（例如 @BTC/USDT 评估 4H 突破持续性与操纵风险）或直接输入交易对回车发起辩论…"
                sources={[
                  { key: "BTC/USDT", name: "BTC/USDT", description: "现货与永续市场结构快照" },
                  { key: "ETH/USDT", name: "ETH/USDT", description: "资金费率与期权 Skew 上下文" },
                  { key: "SOL/USDT", name: "SOL/USDT", description: "高波标的与操纵雷达日志" },
                ]}
                commands={[
                  { key: "debate", name: "/debate BTC/USDT", description: "对 BTC/USDT 发起 7-Agent 结构化研究" },
                  { key: "factor", name: "/factor", description: "切换到量化因子实验室" },
                  { key: "rag", name: "/rag", description: "切换到 RAG 研报知识库" },
                ]}
                models={promptModels}
                busy={busy}
                onSend={handlePromptSend}
              />

              {showConfig && (
                <div className="grid grid-cols-1 gap-4 rounded-xl border border-white/[0.08] bg-[#0a0c11] p-4 md:grid-cols-3">
                  <div>
                    <div className="mb-2 font-mono text-[10px] uppercase tracking-[0.08em] text-[#949ba6]">分析周期</div>
                    <RubberSegment
                      items={["15m", "1h", "4h", "1d"]}
                      value={timeframe}
                      onChange={setTimeframe}
                      size="sm"
                      trackColor="#141821"
                      thumbColor="#e5a93c"
                      textColor="#949ba6"
                      activeTextColor="#08090c"
                    />
                  </div>
                  <div>
                    <div className="mb-2 flex justify-between font-mono text-[10px] uppercase tracking-[0.08em] text-[#949ba6]">
                      <span>对抗辩论轮数</span>
                      <span className="text-[#e5a93c]">{debateRounds} 轮</span>
                    </div>
                    <WakeSlider
                      value={debateRounds}
                      min={1}
                      max={5}
                      step={1}
                      fillColor="#e5a93c"
                      trackColor="#1a1f2b"
                      crestColor="#f5c96e"
                      onChange={setDebateRounds}
                    />
                  </div>
                  <div>
                    <div className="mb-2 font-mono text-[10px] uppercase tracking-[0.08em] text-[#949ba6]">参与分析师席位</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {ANALYST_OPTIONS.map((opt) => {
                        const checked = analysts.includes(opt.key);
                        return (
                          <SpringCheck
                            key={opt.key}
                            label={opt.label}
                            checked={checked}
                            onChange={(next) =>
                              setAnalysts((prev) =>
                                next ? [...new Set([...prev, opt.key])] : prev.filter((x) => x !== opt.key)
                              )
                            }
                            color="#cbd5e1"
                            fillColor="#e5a93c"
                            checkColor="#08090c"
                            strike="none"
                            fontSize={11.5}
                          />
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </VoltCard>
          </FadeIn>

          {/* Research Runs Timeline + Inline V2 Report Accordion */}
          <FadeIn index={2}>
            {(runs ?? []).length === 0 ? (
              <VoltCard>
                <EmptyState
                  icon={<Brain />}
                  title="暂无投研运行记录"
                  description="在上方 PromptBar 输入标的并回车，多位分析师将展开辩论并输出结构化结论。"
                  action={
                    <VoltButton size="sm" icon={<Plus />} onClick={() => handlePromptSend("BTC/USDT")}>
                      一键试跑 BTC/USDT 研究
                    </VoltButton>
                  }
                />
              </VoltCard>
            ) : (
              <div className="space-y-3.5">
                {runs!.map((r) => {
                  const isOpen = expandedRunId === r.id;
                  return (
                    <VoltCard key={r.id} spotlight className="p-5">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="font-mono text-[11px] text-[#6b7280]">#{r.id}</span>
                        <span className="font-display text-[16px] font-bold text-text">{r.symbol}</span>
                        <span className="rounded-md bg-surface px-2 py-0.5 font-mono text-[11px] text-text-2">
                          {r.provider}
                        </span>
                        <span
                          className="rounded-md px-2 py-0.5 text-[11px] font-semibold"
                          style={{
                            color: ratingTone(r.rating),
                            background: `color-mix(in srgb, ${ratingTone(r.rating)} 12%, transparent)`,
                          }}
                        >
                          {r.rating ?? "—"}
                        </span>
                        {r.confidence != null && (
                          <span className="tnum font-mono text-[12px] font-semibold text-accent-text">
                            {(r.confidence * 100).toFixed(0)}%
                          </span>
                        )}

                        {r.status === "pending" && (
                          <VoltButton
                            size="sm"
                            disabled={execV2.isPending || execV1.isPending}
                            onClick={() => {
                              setExpandedRunId(r.id);
                              if (r.provider === "llm_structured") {
                                execV2.mutate(r.id);
                              } else {
                                execV1.mutate(r.id);
                              }
                            }}
                          >
                            <Play className="size-3.5" /> 执行研究
                          </VoltButton>
                        )}

                        <div className="ml-auto flex items-center gap-2">
                          {r.status === "running" && <LatticeLoader pattern="orbit" color="#e5a93c" cellSize={4} gap={2} />}
                          <span
                            className={cn(
                              "rounded-md px-2 py-0.5 text-[11px] font-semibold",
                              r.status === "completed"
                                ? "bg-bull/12 text-bull"
                                : r.status === "failed" || r.status === "degraded"
                                ? "bg-bear/12 text-bear"
                                : "bg-warn/12 text-warn"
                            )}
                          >
                            {r.status}
                          </span>
                          <button
                            type="button"
                            onClick={() => setExpandedRunId(isOpen ? null : r.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#141821] px-2.5 py-1 font-mono text-[11px] text-[#cbd5e1] transition hover:border-[#e5a93c]/40"
                          >
                            {isOpen ? (
                              <>收起研报 <ChevronUp className="size-3.5" /></>
                            ) : (
                              <>展开辩论研报 <ChevronDown className="size-3.5" /></>
                            )}
                          </button>
                        </div>
                      </div>

                      {!isOpen && r.final_decision && (
                        <p className="mt-2.5 line-clamp-2 text-[13px] leading-relaxed text-text-2">{r.final_decision}</p>
                      )}
                      {r.error_message && (
                        <p className="mt-2 font-mono text-[11px] text-bear">{r.error_message}</p>
                      )}

                      {isOpen && <DebateReportPanel runId={r.id} />}
                    </VoltCard>
                  );
                })}
              </div>
            )}
          </FadeIn>

          <FadeIn index={3}>
            <LLMProviderSection />
          </FadeIn>
        </>
      )}

      {workspaceTab === "factors" && (
        <FadeIn index={1}>
          <FactorLabPanel />
        </FadeIn>
      )}

      {workspaceTab === "rag" && (
        <FadeIn index={1}>
          <RagWorkspacePanel />
        </FadeIn>
      )}
    </div>
  );
}

/* ---------------- LLM Provider 管理 ---------------- */

function LLMProviderSection() {
  const { notify } = useToast();
  const { data: providers } = useAdminProviders();
  const toggle = useToggleProvider();
  const test = useTestProvider();

  const llmProviders = (providers ?? []).filter((p) => String(p.category) === "llm");

  if (llmProviders.length === 0) {
    return (
      <GlareHover width="100%" height="auto" borderRadius="12px" background="#0f1218" borderColor="rgba(255,255,255,0.08)" glareColor="#e5a93c" glareOpacity={0.12}>
        <div className="flex w-full items-center gap-3 px-5 py-4">
          <Brain className="size-4 text-accent-text" />
          <span className="text-[13px] text-text-2">尚未配置 LLM Provider，多 Agent 辩论需要至少一个可用的模型服务。</span>
          <Link
            to="/connections?group=model"
            className="ml-auto rounded-lg bg-accent-soft px-3 py-1.5 text-[12px] font-semibold text-accent-text transition-colors hover:bg-accent-soft/80"
          >
            去连接配置 →
          </Link>
        </div>
      </GlareHover>
    );
  }

  return (
    <VoltCard spotlight className="overflow-hidden">
      <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
        <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
          LLM Provider 路由池
        </span>
        <span className="font-mono text-[10px] text-text-3">{llmProviders.length} 个已配置</span>
      </div>
      <div className="divide-y divide-border/50">
        {llmProviders.map((p) => {
          const id = Number(p.id);
          const enabled = p.enabled !== false;
          const active = enabled && String(p.status) === "active";
          return (
            <div key={String(p.id)} className="flex items-center gap-3 px-5 py-3">
              <StatusMark status={active ? "done" : enabled ? "running" : "cancelled"} size={14} color={active ? "#14c878" : "#e5a93c"} />
              <span className="font-semibold text-text">{String(p.provider_name ?? p.name ?? p.id)}</span>
              {p.instance_name != null && (
                <span className="font-mono text-[11px] text-text-3">{String(p.instance_name)}</span>
              )}
              {p.config != null && typeof p.config === "object" && (p.config as Record<string, unknown>).model != null && (
                <span className="rounded-md bg-surface px-2 py-0.5 font-mono text-[10px] text-text-3">
                  {String((p.config as Record<string, unknown>).model)}
                </span>
              )}
              <div className="ml-auto flex items-center gap-2">
                <WarmTooltip content="测试模型连通性">
                  <button
                    type="button"
                    onClick={() =>
                      test.mutate(id, {
                        onSuccess: () => notify("Provider 测试发起", "已返回健康状态", "bull"),
                      })
                    }
                    disabled={test.isPending}
                    className="rounded-lg p-1.5 text-text-3 transition-colors hover:bg-surface-hover hover:text-text"
                  >
                    <TestTube className="size-3.5" />
                  </button>
                </WarmTooltip>
                <WarmTooltip content={enabled ? "停用模型" : "启用模型"}>
                  <button
                    type="button"
                    onClick={() => toggle.mutate({ id, enable: !enabled })}
                    disabled={toggle.isPending}
                    className={cn(
                      "rounded-lg p-1.5 transition-colors",
                      enabled ? "text-bull hover:bg-bull/10" : "text-text-3 hover:bg-surface-hover hover:text-text"
                    )}
                  >
                    {enabled ? <Square className="size-3.5" /> : <Play className="size-3.5" />}
                  </button>
                </WarmTooltip>
                <span
                  className={cn(
                    "rounded-md px-2 py-0.5 text-[11px] font-semibold",
                    !enabled ? "bg-surface text-text-3" : active ? "bg-bull/12 text-bull" : "bg-warn/12 text-warn"
                  )}
                >
                  {!enabled ? "disabled" : String(p.status ?? "unknown")}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </VoltCard>
  );
}
