import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Activity,
  CheckCircle2,
  ChevronDown,
  Database,
  Scale,
  ShieldAlert,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import type { MarketMeta } from "@/lib/market";
import type { AIResearchRun, ResearchReportResponse } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface LiveMarketSnapshot {
  symbol: string;
  source: string;
  timeframe: string;
  bars: number;
  bar_time: string;
  last_close: number;
  first_close: number;
  change_pct: number;
  win_high: number;
  win_low: number;
  ema7: number;
  ema25: number;
  rsi14: number;
  vol_ratio: number;
  anchors?: Array<{
    symbol: string;
    label: string;
    last_close: number;
    change_pct: number;
    rsi14: number;
  }>;
}

export function extractMarketSnapshot(run: AIResearchRun | null | undefined): LiveMarketSnapshot | null {
  const liveStage = run?.runtime_config?.live_stage;
  if (!liveStage || typeof liveStage !== "object") return null;
  const snap = (liveStage as Record<string, unknown>).market_snapshot;
  if (!snap || typeof snap !== "object") return null;
  return snap as LiveMarketSnapshot;
}

export function MarketSnapshotStrip({ snapshot }: { snapshot: LiveMarketSnapshot }) {
  const isUp = (snapshot.change_pct ?? 0) >= 0;
  const emaBull = (snapshot.ema7 ?? 0) >= (snapshot.ema25 ?? 0);
  const rsiVal = snapshot.rsi14 ?? 50;
  const rsiZone =
    rsiVal >= 70 ? "超买区" : rsiVal <= 30 ? "超卖区" : "中性区间";

  if (snapshot.anchors && snapshot.anchors.length > 0) {
    return (
      <div className="rounded-xl border border-white/[0.08] bg-[#0a0d14] p-3.5">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-[#34d399]">
            <Database className="size-3.5" />
            已锁定跨市场基准事实基线 · {snapshot.source}
          </span>
          <span className="tnum font-mono text-[#94a3b8]">
            {snapshot.anchors.length} 个市场锚点 ({snapshot.bar_time})
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
          {snapshot.anchors.map((a) => {
            const up = (a.change_pct ?? 0) >= 0;
            return (
              <div key={a.symbol} className="rounded-lg border border-white/[0.05] bg-[#0f131d] px-3 py-2">
                <div className="truncate text-[10.5px] text-[#94a3b8]">
                  {a.symbol} · {a.label}
                </div>
                <div className="tnum mt-0.5 flex items-baseline justify-between font-mono text-[13px] font-bold text-[#f1f5f9]">
                  <span>{a.last_close}</span>
                  <span className={up ? "text-[#34d399]" : "text-[#fb7185]"}>
                    {up ? "+" : ""}
                    {a.change_pct}%
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-white/[0.08] bg-[#0a0d14] p-3.5">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-[#34d399]">
          <Database className="size-3.5" />
          已锁定实盘行情事实基线 · {snapshot.source}
        </span>
        <span className="tnum font-mono text-[#94a3b8]">
          {snapshot.symbol} · {snapshot.bars}根 ({snapshot.bar_time})
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
        <div className="rounded-lg border border-white/[0.05] bg-[#0f131d] px-3 py-2">
          <div className="text-[10.5px] text-[#94a3b8]">最新收盘价</div>
          <div className="tnum mt-0.5 font-mono text-[15px] font-bold text-[#f1f5f9]">
            {snapshot.last_close}
          </div>
        </div>

        <div className="rounded-lg border border-white/[0.05] bg-[#0f131d] px-3 py-2">
          <div className="text-[10.5px] text-[#94a3b8]">窗口涨跌幅</div>
          <div
            className={cn(
              "tnum mt-0.5 font-mono text-[15px] font-bold",
              isUp ? "text-[#34d399]" : "text-[#fb7185]"
            )}
          >
            {isUp ? "+" : ""}
            {snapshot.change_pct}%
          </div>
        </div>

        <div className="rounded-lg border border-white/[0.05] bg-[#0f131d] px-3 py-2">
          <div className="text-[10.5px] text-[#94a3b8]">EMA(7 / 25)</div>
          <div className="tnum mt-0.5 font-mono text-[12.5px] font-semibold text-[#e2e8f0]">
            {(snapshot.ema7 ?? 0).toFixed(2)}{" "}
            <span className={emaBull ? "text-[#34d399]" : "text-[#fb7185]"}>
              {emaBull ? ">" : "<"}
            </span>{" "}
            {(snapshot.ema25 ?? 0).toFixed(2)}
          </div>
        </div>

        <div className="rounded-lg border border-white/[0.05] bg-[#0f131d] px-3 py-2">
          <div className="text-[10.5px] text-[#94a3b8]">RSI(14) 动量</div>
          <div className="tnum mt-0.5 font-mono text-[13px] font-semibold text-[#f3c368]">
            {snapshot.rsi14} · <span className="text-[11px] font-normal text-[#cbd5e1]">{rsiZone}</span>
          </div>
        </div>

        <div className="rounded-lg border border-white/[0.05] bg-[#0f131d] px-3 py-2">
          <div className="text-[10.5px] text-[#94a3b8]">量比 / 区间高低</div>
          <div className="tnum mt-0.5 font-mono text-[12.5px] font-semibold text-[#cbd5e1]">
            {snapshot.vol_ratio}x · {snapshot.win_low}–{snapshot.win_high}
          </div>
        </div>
      </div>
    </div>
  );
}

interface LiveReasoningPipelineProps {
  run: AIResearchRun | null;
  symbol: string;
  marketMeta: MarketMeta;
  modelName: string;
  timeframe: string;
  debateRounds: number;
  riskRounds: number;
  analysts: string[];
  promptText: string;
}

function parseUtcMs(raw?: string | null): number {
  if (!raw) return Date.now();
  const s = raw.trim();
  const normalized = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(s) ? s : `${s.replace(" ", "T")}Z`;
  const parsed = Date.parse(normalized);
  return Number.isFinite(parsed) ? parsed : Date.now();
}

export function LiveReasoningPipeline({
  run,
  symbol,
  marketMeta,
  modelName,
  timeframe,
  debateRounds,
  riskRounds,
  analysts,
  promptText,
}: LiveReasoningPipelineProps) {
  const [elapsedSec, setElapsedSec] = useState(0.1);
  const snapshot = extractMarketSnapshot(run);

  useEffect(() => {
    const baseMs = parseUtcMs(run?.started_at);
    const update = () => setElapsedSec(Math.max(0.1, (Date.now() - baseMs) / 1000));
    update();
    const id = window.setInterval(update, 200);
    return () => window.clearInterval(id);
  }, [run?.id, run?.started_at]);

  // Stage transitions grounded in actual snapshot presence + real elapsed progress
  const step1Done = snapshot != null;
  const activeStage = !step1Done ? 1 : elapsedSec < 7.0 ? 2 : elapsedSec < 14.0 ? 3 : 4;

  const stages = [
    {
      num: 1,
      title: "实盘行情与事实基线",
      subtitle: snapshot ? `已锁定 ${snapshot.bars} 根真实 K 线` : `拉取 ${symbol} (${timeframe})…`,
    },
    {
      num: 2,
      title: `${analysts.length} 席分析师并行取证`,
      subtitle: `${marketMeta.shortLabel} 规则与结构核验`,
    },
    {
      num: 3,
      title: `多空 ${debateRounds} 轮交叉辩论`,
      subtitle: "多头逻辑 vs 空头反证",
    },
    {
      num: 4,
      title: `主理裁决与四层合成`,
      subtitle: `风控 ${riskRounds} 轮置信度校准`,
    },
  ];

  const emaHint = snapshot
    ? snapshot.ema7 >= snapshot.ema25
      ? `均线多头排列（EMA7 ${snapshot.ema7} > EMA25 ${snapshot.ema25}）`
      : `均线空头压制（EMA7 ${snapshot.ema7} < EMA25 ${snapshot.ema25}）`
    : "正在比对短中期均线结构与量能斜率";

  const rsiHint = snapshot
    ? `RSI(14)=${snapshot.rsi14}，当前价 ${snapshot.last_close} 距窗口低点 ${snapshot.win_low} / 高点 ${snapshot.win_high}`
    : "正在计算 RSI 动量拥挤度与近期关键支撑压力位";

  return (
    <div className="space-y-4 rounded-2xl border border-[#e5a93c]/25 bg-[#0b0e16] p-5 shadow-[0_14px_40px_rgba(0,0,0,0.35)]">
      {/* Master Header Row: Single Elapsed Clock + Status */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="relative flex h-2.5 w-2.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#e5a93c] opacity-70" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#e5a93c]" />
          </span>
          <span className="font-display text-[15px] font-bold text-[#f1f5f9]">
            多 Agent 实时推演进行中
          </span>
          <span className="rounded-md border border-white/10 bg-[#141824] px-2 py-0.5 font-mono text-[11px] text-[#cbd5e1]">
            {modelName} · {symbol}
          </span>
        </div>
        <div className="tnum font-mono text-[12px] font-semibold text-[#f3c368]">
          已耗时 {elapsedSec.toFixed(1)}s
        </div>
      </div>

      {/* Horizontal 4-Stage Choreography Bar */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        {stages.map((st) => {
          const isDone = st.num < activeStage || (st.num === 1 && step1Done);
          const isCurrent = st.num === activeStage && !(st.num === 1 && step1Done);
          return (
            <div
              key={st.num}
              className={cn(
                "relative overflow-hidden rounded-xl border px-3.5 py-3 transition-colors duration-300",
                isDone
                  ? "border-[#14c878]/35 bg-[#14c878]/[0.06]"
                  : isCurrent
                  ? "border-[#e5a93c]/55 bg-[#e5a93c]/[0.09]"
                  : "border-white/[0.06] bg-[#0f131c]/70 opacity-75"
              )}
            >
              <div className="flex items-center justify-between font-mono text-[11px]">
                <span
                  className={cn(
                    "font-semibold",
                    isDone ? "text-[#34d399]" : isCurrent ? "text-[#f3c368]" : "text-[#94a3b8]"
                  )}
                >
                  {isDone ? "✓" : isCurrent ? "●" : "○"} 阶段 {st.num}
                </span>
                <span className="text-[10px] text-[#94a3b8]">
                  {isDone ? "已完成" : isCurrent ? "进行中" : "等待接力"}
                </span>
              </div>
              <div className="mt-1 font-display text-[13.5px] font-bold text-[#f1f5f9]">
                {st.title}
              </div>
              <div className="mt-0.5 text-[11.5px] text-[#cbd5e1]">{st.subtitle}</div>
              {isCurrent && (
                <motion.div
                  className="absolute inset-x-0 bottom-0 h-[2px] bg-[#e5a93c]"
                  initial={{ scaleX: 0.15, originX: 0 }}
                  animate={{ scaleX: [0.2, 0.88, 0.45, 0.95] }}
                  transition={{ duration: 4.5, repeat: Infinity, ease: "easeInOut" }}
                />
              )}
            </div>
          );
        })}
      </div>

      {/* Live Snapshot Card (appears immediately after 0.5s fetch!) */}
      {snapshot ? (
        <MarketSnapshotStrip snapshot={snapshot} />
      ) : (
        <div className="flex items-center gap-2.5 rounded-xl border border-white/[0.07] bg-[#0a0d14] px-4 py-3 text-xs text-[#cbd5e1]">
          <Activity className="size-4 animate-pulse text-[#e5a93c]" />
          <span>正在连接公开行情源获取 {symbol} 最新价格结构与技术指标基线…</span>
        </div>
      )}

      {/* Live Multi-Agent Dialogue / Focus Preview */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="space-y-2.5 rounded-xl border border-white/[0.07] bg-[#090c12] p-4">
          <div className="flex items-center justify-between font-mono text-[11px] text-[#94a3b8]">
            <span className="flex items-center gap-1.5 font-semibold text-[#e2e8f0]">
              <Sparkles className="size-3.5 text-[#e5a93c]" /> 专职席位核验焦点
            </span>
            <span>{marketMeta.label} · {marketMeta.settlement}</span>
          </div>
          <ul className="space-y-2 text-[12.5px] leading-relaxed text-[#cbd5e1]">
            <li>
              <strong className="text-[#38bdf8]">技术结构席：</strong>
              {emaHint}；{rsiHint}。
            </li>
            <li>
              <strong className="text-[#a78bfa]">催化与情绪席：</strong>
              结合「{promptText || symbol}」校验公开信息边界，无事件数据时自动降权并避免臆测。
            </li>
            <li>
              <strong className="text-[#e5a93c]">基本面风控席：</strong>
              严格套用 {marketMeta.label}（{marketMeta.settlement}）交易约束审计回撤风险。
            </li>
          </ul>
        </div>

        <div className="space-y-2.5 rounded-xl border border-white/[0.07] bg-[#090c12] p-4">
          <div className="flex items-center justify-between font-mono text-[11px] text-[#94a3b8]">
            <span className="flex items-center gap-1.5 font-semibold text-[#e2e8f0]">
              <Scale className="size-3.5 text-[#e5a93c]" /> 多空 {debateRounds} 轮对抗辩题预览
            </span>
            <span>{activeStage >= 3 ? "交锋仲裁中" : "预热待开辩"}</span>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-[12.5px]">
            <div className="rounded-lg border border-[#14c878]/20 bg-[#14c878]/[0.05] p-3">
              <div className="flex items-center gap-1 font-semibold text-[#34d399]">
                <TrendingUp className="size-3.5" /> 多头论证方向
              </div>
              <p className="mt-1 leading-relaxed text-[#cbd5e1]">
                {snapshot
                  ? `检验 ${snapshot.win_low} 低位支撑有效性与超卖反弹（RSI ${snapshot.rsi14}）盈亏比条件。`
                  : "论证趋势延续信号、放量确认位与上行盈亏比空间。"}
              </p>
            </div>
            <div className="rounded-lg border border-[#ef455a]/20 bg-[#ef455a]/[0.05] p-3">
              <div className="flex items-center gap-1 font-semibold text-[#fb7185]">
                <TrendingDown className="size-3.5" /> 空头反证方向
              </div>
              <p className="mt-1 leading-relaxed text-[#cbd5e1]">
                {snapshot
                  ? `质询量能比 ${snapshot.vol_ratio}x 与 EMA7(${snapshot.ema7}) 压制下的破位下杀风险。`
                  : "反证假突破诱多陷阱、流动性折价与极端止损失效点。"}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ReasoningReplayTimeline({
  run,
  report,
  bullScore,
  bearScore,
}: {
  run: AIResearchRun | null;
  report: ResearchReportResponse;
  bullScore: number;
  bearScore: number;
}) {
  const [expanded, setExpanded] = useState(true);
  const snapshot = extractMarketSnapshot(run);
  const opinionsCount = Object.keys(report.agent_opinions ?? {}).length;

  const traceNodes = [
    {
      step: "1. 客观行情取证",
      status: snapshot ? `${snapshot.source} · 最新 ${snapshot.last_close}` : `${report.facts?.length ?? 0} 条客观事实锚点`,
      detail: snapshot
        ? `拉取 ${snapshot.bars} 根 K 线（${snapshot.bar_time}），窗口涨跌 ${snapshot.change_pct >= 0 ? "+" : ""}${snapshot.change_pct}% · EMA7(${snapshot.ema7}) vs EMA25(${snapshot.ema25}) · RSI14=${snapshot.rsi14} · 量比 ${snapshot.vol_ratio}x。`
        : (report.facts ?? []).slice(0, 2).join("；") || "基于可观测盘口与价格结构构建基线。",
      tone: "emerald" as const,
    },
    {
      step: "2. 多维席位核查",
      status: `${opinionsCount} 席专家独立举证`,
      detail: Object.values(report.agent_opinions ?? {})
        .filter((op) => !op.role.includes("多头") && !op.role.includes("空头"))
        .map((op) => `${op.role}(${Math.round((op.confidence ?? 0) * 100)}%)`)
        .join(" · ") || "已完成技术、事件、情绪与基本面风控并行取证。",
      tone: "blue" as const,
    },
    {
      step: "3. 多空辩论收敛",
      status: `多头 ${bullScore}% vs 空头 ${bearScore}%`,
      detail: `正反双方围绕关键位完成交叉质询，收敛分歧点并过滤缺少实证支持的单边臆测。`,
      tone: "amber" as const,
    },
    {
      step: "4. 裁决与风控校准",
      status: `${report.rating} · 置信 ${Math.round((report.confidence ?? 0) * 100)}% / 不确定性 ${Math.round((report.uncertainty ?? 0.5) * 100)}%`,
      detail: report.risk_warning || "已完成四层证据隔离并附带明确风险边界。",
      tone: "crimson" as const,
    },
  ];

  return (
    <section className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0b0e15]">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left transition hover:bg-white/[0.02]"
      >
        <div className="flex items-center gap-2">
          <CheckCircle2 className="size-4 text-[#34d399]" />
          <span className="font-display text-[14.5px] font-bold text-[#f1f5f9]">
            推演过程与证据链路溯源
          </span>
          <span className="rounded border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[10.5px] text-[#94a3b8]">
            4 步推演闭环 · {snapshot ? "含实盘行情锚点" : `${report.facts?.length ?? 0} 条事实`}
          </span>
        </div>
        <ChevronDown
          className={cn(
            "size-4 text-[#949ba6] transition-transform duration-200",
            expanded && "rotate-180"
          )}
        />
      </button>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden border-t border-white/[0.06]"
          >
            <div className="space-y-4 p-5">
              {snapshot && <MarketSnapshotStrip snapshot={snapshot} />}

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
                {traceNodes.map((n) => (
                  <div
                    key={n.step}
                    className="rounded-xl border border-white/[0.07] bg-[#090c12] p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                      <span
                        className={cn(
                          "font-semibold",
                          n.tone === "emerald"
                            ? "text-[#34d399]"
                            : n.tone === "blue"
                            ? "text-[#38bdf8]"
                            : n.tone === "amber"
                            ? "text-[#f3c368]"
                            : "text-[#fb7185]"
                        )}
                      >
                        {n.step}
                      </span>
                    </div>
                    <div className="mt-1 font-mono text-[11px] font-semibold text-[#e2e8f0]">
                      {n.status}
                    </div>
                    <p className="mt-1.5 text-[12px] leading-relaxed text-[#94a3b8]">
                      {n.detail}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

export { ShieldAlert };
