import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Activity,
  Bot,
  Brain,
  CheckCircle2,
  FlaskConical,
  Radar,
  Scale,
  ShieldAlert,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import CallChip from "@/components/CallChip";
import CometDial from "@/components/CometDial";
import StatusMark from "@/components/StatusMark";
import Stepper, { Step } from "@/components/Stepper";
import ThoughtLine from "@/components/ThoughtLine";
import TextType from "@/components/reactbits/TextType/TextType";
import { VoltButton } from "@/components/shell/VoltButton";
import { VoltCard } from "@/components/shell/VoltCard";
import { useResearchReport, useScannerHits } from "@/lib/hooks";
import { useMarketScope } from "@/lib/market";
import type { AIResearchRun } from "@/lib/types";
import { cn } from "@/lib/utils";

interface AIReasoningTheaterProps {
  runs: AIResearchRun[];
  activeRunId: number | null;
  busy: boolean;
  effort: string;
  debateRounds: number;
  analysts: string[];
  onTriggerRun: (symbol: string, promptText?: string) => void;
  onExpandRun: (runId: number) => void;
}

const STAGE_LABELS = [
  { key: 1, title: "行情盘口取证", sub: "L0/L1 结构快照" },
  { key: 2, title: "宏观与情绪检索", sub: "新闻 · 资金费率 · RAG" },
  { key: 3, title: "多头分析师立论", sub: "Bull Case" },
  { key: 4, title: "空头与异动质疑", sub: "Bear & Manipulation" },
  { key: 5, title: "多轮对抗辩论", sub: "Confidence Calibration" },
  { key: 6, title: "风控裁决与策略导出", sub: "JSON DSL / 信号" },
];

export function AIReasoningTheater({
  runs,
  activeRunId,
  busy,
  effort,
  debateRounds,
  analysts,
  onTriggerRun,
  onExpandRun,
}: AIReasoningTheaterProps) {
  const navigate = useNavigate();
  const { market, meta } = useMarketScope();
  const { data: hitsData } = useScannerHits(undefined, 6);

  const focusedRun = useMemo(() => {
    if (activeRunId != null) {
      const found = runs.find((r) => r.id === activeRunId);
      if (found) return found;
    }
    return runs[0] ?? null;
  }, [runs, activeRunId]);

  const { data: report } = useResearchReport(focusedRun?.id ?? 0);

  const isRunWorking =
    busy || focusedRun?.status === "running" || focusedRun?.status === "pending";

  const [step, setStep] = useState<number>(focusedRun?.status === "completed" ? 6 : 1);

  useEffect(() => {
    if (isRunWorking) {
      setStep(2);
      const timer = window.setInterval(() => {
        setStep((s) => (s < 5 ? s + 1 : 5));
      }, 1500);
      return () => window.clearInterval(timer);
    }
    if (focusedRun?.status === "completed") {
      setStep(6);
    }
  }, [isRunWorking, focusedRun?.status, focusedRun?.id]);

  const topScannerHit = useMemo(() => {
    const items = hitsData?.items ?? [];
    if (market === "all") return items[0] ?? null;
    return items.find((h) => h.market_id === market) ?? items[0] ?? null;
  }, [hitsData?.items, market]);

  const activeSymbol = focusedRun?.symbol || topScannerHit?.symbol || meta.defaultSymbol;
  const opinions = Object.entries(report?.agent_opinions ?? {});

  const bullOp = opinions.find(
    ([role, op]) => role.toLowerCase().includes("bull") || String(op.stance).toLowerCase().includes("bull")
  );
  const bearOp = opinions.find(
    ([role, op]) => role.toLowerCase().includes("bear") || String(op.stance).toLowerCase().includes("bear")
  );

  const traceSteps = useMemo(() => {
    if (isRunWorking) {
      return [
        `[Tool] 拉取 ${activeSymbol} (${meta.shortLabel}) 多周期K线与L0流动性过滤指标…`,
        `[Analysts] 调度 ${analysts.length} 席分析师并行评估（推理深度：${effort} · 对抗 ${debateRounds} 轮）…`,
        `[Debate] 多空双方交叉质询假设前提与最大回撤边界…`,
        `[Risk Guard] 校验 L4 交易所保护止损与单笔风险敞口上限…`,
      ];
    }
    if (report) {
      const list = [
        `[事实基线] ${report.facts?.[0] || `完成 ${report.symbol} ${report.timeframe} 行情结构与成交量检验`}`,
        `[模型解读] ${(report.model_interpretation || report.summary || "多智能体已完成结构化归因").slice(0, 120)}`,
        `[交易含义] ${(report.trading_implication || report.strategy_impact || "生成可验证入场与防守区间").slice(0, 120)}`,
        `[风控裁决] 评级 ${report.rating} · 置信 ${Math.round((report.confidence ?? 0) * 100)}% · 风险等级 ${report.risk_level}`,
      ];
      return list;
    }
    return [
      `当前引擎就绪：选中 ${meta.label} (${meta.settlement})，可对 ${activeSymbol} 发起 7-Agent 结构化辩论`,
      `推理深度「${effort}」将执行 ${debateRounds} 轮多空对抗，并严格隔离客观事实与风控警示`,
      `完成后可一键「转为策略草稿」，直接带入量化工厂进行单标的或全市场回测`,
    ];
  }, [isRunWorking, report, activeSymbol, meta.shortLabel, meta.label, meta.settlement, analysts.length, effort, debateRounds]);

  const toolStatus = (doneAtStep: number) => {
    if (!focusedRun && !isRunWorking) return "idle" as const;
    if (isRunWorking && step < doneAtStep) return "running" as const;
    if (focusedRun?.status === "failed") return "error" as const;
    return "done" as const;
  };

  const confPct = report ? Math.round((report.confidence ?? 0) * 100) : Math.round((focusedRun?.confidence ?? 0) * 100);

  return (
    <VoltCard className="overflow-hidden border-[#e5a93c]/25 bg-[#0d1017] p-5">
      {/* Top Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="relative flex h-2.5 w-2.5 items-center justify-center">
            {isRunWorking && (
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#e5a93c] opacity-75" />
            )}
            <span
              className={cn(
                "relative inline-flex h-2 w-2 rounded-full",
                isRunWorking ? "bg-[#e5a93c]" : focusedRun?.status === "completed" ? "bg-[#14c878]" : "bg-[#60a5fa]"
              )}
            />
          </span>
          <span className="font-mono text-[11px] font-bold uppercase tracking-[0.1em] text-white">
            AI 多智能体推理链路剧场
          </span>
          <span className="rounded-md border border-[#e5a93c]/30 bg-[#e5a93c]/10 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[#f3c368]">
            {meta.shortLabel} · {activeSymbol}
          </span>
          <span className="rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 font-mono text-[10.5px] text-[#949ba6]">
            深度: {effort} · {debateRounds}轮辩论
          </span>
          <StatusMark
            status={isRunWorking ? "running" : focusedRun?.status === "failed" ? "failed" : "done"}
            size={15}
            color={isRunWorking ? "#e5a93c" : focusedRun?.status === "failed" ? "#ef455a" : "#14c878"}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {topScannerHit && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                onTriggerRun(
                  topScannerHit.symbol,
                  `@${topScannerHit.symbol} 雷达发现 ${topScannerHit.tags?.[0] || topScannerHit.preset_id || "全市场异动"} (放量 ${topScannerHit.volume_ratio.toFixed(1)}x)，请评估 4H 突破持续性与回测可行性`
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#14c878]/35 bg-[#14c878]/10 px-3 py-1.5 font-mono text-[11px] font-semibold text-[#14c878] transition hover:bg-[#14c878]/20 disabled:opacity-50"
            >
              <Radar className="size-3.5" />
              辩论雷达Top异动 ({topScannerHit.symbol})
            </button>
          )}
          <VoltButton
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() =>
              onTriggerRun(
                activeSymbol,
                `@${activeSymbol} 基于 ${meta.label} 市场规则与近期结构，完成多空辩论并给出可执行 DSL 方案`
              )
            }
          >
            <Sparkles className="size-3.5 text-[#e5a93c]" />
            立即推演 {activeSymbol}
          </VoltButton>
        </div>
      </div>

      {/* Live ThoughtLine + Evidence CallChips */}
      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="space-y-3 xl:col-span-8">
          <div className="rounded-xl border border-white/[0.07] bg-[#090b10] px-4 py-3">
            <ThoughtLine
              working={isRunWorking}
              label={`正在协同 ${analysts.length} 位分析师推演 ${activeSymbol} 市场结构与风险边界…`}
              doneLabel={focusedRun ? `已完成 #${focusedRun.id} ${focusedRun.symbol} 结构化推理` : "多智能体推理链就绪"}
              steps={traceSteps}
              collapseOnSettle={false}
              color="#eef0f3"
              glyphColor="#e5a93c"
              fontSize={13.5}
              showTimer
            />
          </div>

          {/* Interactive 6-Stage Stepper */}
          <div className="rounded-xl border border-white/[0.07] bg-[#0a0d13] p-3">
            <Stepper
              step={step}
              onStepChange={setStep}
              indicator="bars"
              orientation="horizontal"
              theme="dark"
              accentColor="#e5a93c"
              frame={false}
              linear={false}
              showFooter={false}
              width="100%"
            >
              {STAGE_LABELS.map((st) => (
                <Step key={st.key} title={st.title} description={st.sub}>
                  <div className="mt-1 grid grid-cols-1 gap-3 md:grid-cols-12">
                    <div className="rounded-xl border border-white/[0.06] bg-[#10141d] p-3.5 md:col-span-8">
                      <div className="flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.08em] text-[#e5a93c]">
                        <Bot className="size-3.5" />
                        阶段 {st.key}/6 · {st.title}
                      </div>
                      <div className="mt-2 min-h-[44px] text-[13px] leading-relaxed text-[#cbd5e1]">
                        {st.key === 1 && (
                          <TextType
                            text={
                              report?.facts?.[0] ||
                              `提取 ${activeSymbol} (${meta.label}) 量价结构、波动率分位与 L0 流动性深度校验。`
                            }
                            typingSpeed={18}
                            loop={false}
                            showCursor={false}
                          />
                        )}
                        {st.key === 2 && (
                          <p>
                            {report?.evidence?.[0] ||
                              `检索 ${meta.shortLabel} 板块资金流、宏观事件日历及本地 RAG 历史复盘经验库（${analysts.join(" / ")}）。`}
                          </p>
                        )}
                        {st.key === 3 && (
                          <p className="text-[#86efac]">
                            {bullOp?.[1]?.reasoning ||
                              `多头立论：检验 ${activeSymbol} 动量延续性、突破回踩承接力与顺风盈亏比（目标 >= 2.2:1）。`}
                          </p>
                        )}
                        {st.key === 4 && (
                          <p className="text-[#fda4af]">
                            {bearOp?.[1]?.reasoning ||
                              `空头质疑：核查是否存在插针扫损/流动性诱多、相关性集中及极端滑点风险。`}
                          </p>
                        )}
                        {st.key === 5 && (
                          <p>
                            {report?.model_interpretation ||
                              `经历 ${debateRounds} 轮 Bull vs Bear 对抗质询后，统一裁定信号有效期与失效条件。`}
                          </p>
                        )}
                        {st.key === 6 && (
                          <p>
                            {report?.trading_implication ||
                              focusedRun?.final_decision ||
                              `输出四层隔离研报（客观事实 / 模型解读 / 交易含义 / 风险警示）并生成可校验 Rule DSL 策略草稿。`}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-col justify-between rounded-xl border border-white/[0.06] bg-[#10141d] p-3.5 md:col-span-4">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#949ba6]">
                          裁决状态
                        </span>
                        <span className="font-mono text-[11px] font-bold text-[#e5a93c]">
                          {report?.rating || focusedRun?.rating || "STANDBY"}
                        </span>
                      </div>
                      <div className="my-2 flex items-center gap-3">
                        <CometDial
                          value={confPct || 68}
                          min={0}
                          max={100}
                          size={72}
                          thickness={6}
                          accent="#14c878"
                          ink="#eef0f3"
                          unit="%"
                          label="置信"
                          disabled
                        />
                        <div className="text-[11px] leading-snug text-[#949ba6]">
                          <div>置信度评估</div>
                          <div className="mt-0.5 text-[#eef0f3]">
                            {focusedRun ? `研究 #${focusedRun.id}` : "等待真实触发"}
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {focusedRun && (
                          <button
                            type="button"
                            onClick={() => onExpandRun(focusedRun.id)}
                            className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-[#e5a93c]/15 px-2.5 py-1.5 font-mono text-[10.5px] font-semibold text-[#f3c368] hover:bg-[#e5a93c]/25"
                          >
                            <CheckCircle2 className="size-3" /> 展开研报
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => navigate(`/factory?symbol=${encodeURIComponent(activeSymbol)}`)}
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-white/[0.1] bg-white/[0.04] px-2.5 py-1.5 font-mono text-[10.5px] font-semibold text-[#cbd5e1] hover:border-[#e5a93c]/40"
                        >
                          <FlaskConical className="size-3" /> 去回测策略
                        </button>
                      </div>
                    </div>
                  </div>
                </Step>
              ))}
            </Stepper>
          </div>
        </div>

        {/* Right Side: Live Agent Tool Calls & Bull vs Bear Duel Cards */}
        <div className="flex flex-col justify-between gap-3 xl:col-span-4">
          <div className="space-y-2 rounded-xl border border-white/[0.07] bg-[#090b10] p-3.5">
            <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.1em] text-[#949ba6]">
              <span className="flex items-center gap-1.5">
                <Activity className="size-3.5 text-[#e5a93c]" /> 工具链调用证据 (Tool Evidence)
              </span>
              <span>{focusedRun ? `#${focusedRun.id}` : "READY"}</span>
            </div>
            <div className="flex flex-wrap gap-1.5 pt-1">
              <CallChip
                icon="search"
                name="market_snapshot"
                argument={`${meta.shortLabel}:${activeSymbol}`}
                status={toolStatus(2)}
                expectedMs={900}
                size={28}
                surfaceColor="#141821"
                color="#cbd5e1"
              />
              <CallChip
                icon="terminal"
                name="manipulation_guard"
                argument="L1-spoof-check"
                status={toolStatus(4)}
                expectedMs={1200}
                size={28}
                surfaceColor="#141821"
                color="#cbd5e1"
              />
              <CallChip
                icon="file"
                name="rag_memory"
                argument={`debate:${debateRounds}r`}
                status={toolStatus(5)}
                expectedMs={1400}
                size={28}
                surfaceColor="#141821"
                color="#cbd5e1"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-1">
            <div className="rounded-xl border border-[#14c878]/25 bg-[#09120e] p-3">
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#14c878]">
                <span className="flex items-center gap-1.5">
                  <TrendingUp className="size-3.5" /> 多头视角 (Bull Thesis)
                </span>
                <span className="font-mono text-[10px]">
                  {bullOp ? `${Math.round((bullOp[1].confidence ?? 0.6) * 100)}%` : "WAIT"}
                </span>
              </div>
              <p className="mt-1.5 line-clamp-2 text-[11.5px] leading-relaxed text-[#b8c4be]">
                {bullOp?.[1]?.reasoning || `验证 ${activeSymbol} 放量突破与多周期共振支撑，触发高盈亏比顺势机会。`}
              </p>
            </div>

            <div className="rounded-xl border border-[#ef455a]/25 bg-[#130a0d] p-3">
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#ef455a]">
                <span className="flex items-center gap-1.5">
                  <TrendingDown className="size-3.5" /> 空头/风控反驳 (Bear & Risk)
                </span>
                <span className="font-mono text-[10px]">
                  {bearOp ? `${Math.round((bearOp[1].confidence ?? 0.5) * 100)}%` : "GUARD"}
                </span>
              </div>
              <p className="mt-1.5 line-clamp-2 text-[11.5px] leading-relaxed text-[#cbb6ba]">
                {bearOp?.[1]?.reasoning ||
                  report?.risk_warning ||
                  `监测 ${meta.settlement} 约束下的流动性萎缩、关联资产同步回撤与 L4 保护止损距离。`}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-[#10141d] px-3.5 py-2.5 text-[11px] text-[#949ba6]">
            <span className="flex items-center gap-1.5">
              <Scale className="size-3.5 text-[#e5a93c]" />
              AI 产出需人工确认才能进入量化工厂
            </span>
            <ShieldAlert className="size-3.5 text-[#6b7280]" />
          </div>
        </div>
      </div>
    </VoltCard>
  );
}
