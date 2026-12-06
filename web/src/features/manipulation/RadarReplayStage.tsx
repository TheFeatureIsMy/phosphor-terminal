import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Eye, Flame, Pause, Play, Radar as RadarIcon, Swords } from "lucide-react";
import BorderGlow from "@/components/BorderGlow";
import DotGrid from "@/components/DotGrid";
import GlareHover from "@/components/GlareHover";
import RubberSegment from "@/components/RubberSegment";
import SloshGauge from "@/components/SloshGauge";
import SpecularButton from "@/components/SpecularButton";
import SplitFlapText from "@/components/SplitFlapText";
import SpotlightCard from "@/components/SpotlightCard";
import { DeskChart, type DeskCandle, type DeskMarker, type DeskPriceLine } from "@/components/desk/DeskChart";
import { EmptyState } from "@/components/shell/EmptyState";
import { api } from "@/lib/api";
import { useTheme } from "@/theme/ThemeProvider";
import type {
  ManipulationCaseDetail,
  ManipulationCaseSummary,
  ManipulationScore,
  ScannerHitItem,
} from "@/lib/types";

interface ReplayStep {
  step: number;
  time: string;
  phase: string;
  title: string;
  detail: string;
  metric: string;
  tone: "warn" | "bear" | "bull";
}

function normPct(val: number | null | undefined): number {
  const num = Number.isFinite(val) ? Number(val) : 0;
  const scaled = num > 1 ? num : num * 100;
  return Math.min(100, Math.max(0, Math.round(scaled)));
}

function fmtTime(iso?: string | null): string {
  if (!iso) return "实时";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "实时";
  return d.toTimeString().slice(0, 5);
}

const STAGE_ZH: Record<string, string> = {
  suspected: "嫌疑初现",
  accumulating: "暗中吸筹",
  markup: "拉升诱多",
  distribute: "高位派发",
  collapse: "砸盘收割",
};

/**
 * 雷达主舞台 A（主力作案过程回放与意图拆解）+ 主舞台 B（盘口深度与资金角力现场）：
 * - 全部绑定真实后端 K 线、五层证据链与扫描命中数据；离线或无数据源时展示清晰待机提示，不捏造虚假数字。
 */
export function RadarReplayStage({
  symbol,
  lead,
  leadScorePct,
  activeCase,
  caseDetail,
  activeHit,
  onOpenCreate,
  onOpenCaseDetail,
}: {
  symbol: string;
  lead?: ManipulationScore;
  leadScorePct: number;
  activeCase?: ManipulationCaseSummary;
  caseDetail?: ManipulationCaseDetail;
  activeHit?: ScannerHitItem;
  onOpenCreate: () => void;
  onOpenCaseDetail?: (caseId: string) => void;
}) {
  const { isDark } = useTheme();
  const [timeframe, setTimeframe] = useState("1h");
  const [stepIdx, setStepIdx] = useState(0);
  const [autoReplay, setAutoReplay] = useState(false);

  const candlesQ = useQuery({
    queryKey: ["radar", "candles", symbol, timeframe],
    queryFn: () =>
      api.get<{ candles: DeskCandle[] }>(
        `/api/v2/trace/candles?symbol=${encodeURIComponent(symbol)}&timeframe=${encodeURIComponent(timeframe)}`
      ),
    retry: false,
    refetchInterval: 30_000,
  });

  const candles = candlesQ.data?.candles ?? [];

  const stageKey = (caseDetail?.lifecycle_stage ?? activeCase?.lifecycle_stage ?? "standby").toLowerCase();
  const isDanger = leadScorePct >= 70;
  const accentHex = leadScorePct >= 70
    ? (isDark ? "#ef455a" : "#d92d20")
    : leadScorePct >= 40
    ? (isDark ? "#e5a93c" : "#c26d0b")
    : (isDark ? "#14c878" : "#059669");

  const whaleIntentText = useMemo(() => {
    if (caseDetail?.trading_signal?.aggressive?.rationale) {
      return caseDetail.trading_signal.aggressive.rationale;
    }
    if (lead?.reasoning) return lead.reasoning;
    if (activeHit?.tags?.length) {
      return `全市场扫盘捕获：${activeHit.tags.join(" · ")}（24h 涨跌 ${activeHit.change_24h_pct.toFixed(2)}%，量比 ${activeHit.volume_ratio.toFixed(2)}x）`;
    }
    return "待命中：点击上方声波标的或右上「扫全市场」开始实时监控主力异常挂单、量价插针与资金流向。";
  }, [caseDetail, lead, activeHit]);

  const replaySteps = useMemo<ReplayStep[]>(() => {
    const timeline = caseDetail?.timeline ?? [];
    if (timeline.length > 0) {
      return timeline.slice(-4).map((ev, i) => {
        const st = ev.stage.toLowerCase();
        const conf = ev.confidence != null ? `${normPct(ev.confidence)}%` : "已记录";
        return {
          step: i + 1,
          time: fmtTime(ev.timestamp ?? ev.entered_at),
          phase: STAGE_ZH[st] ?? ev.stage.toUpperCase(),
          title: `${symbol} 进入「${STAGE_ZH[st] ?? ev.stage}」阶段`,
          detail: caseDetail?.trading_signal?.aggressive?.rationale ?? `阶段转换置信度 ${conf}，五层指纹持续追踪中。`,
          metric: `置信 ${conf}`,
          tone: st === "collapse" || st === "distribute" ? "bear" : st === "accumulating" ? "bull" : "warn",
        };
      });
    }

    const layers = caseDetail?.evidence_layers;
    const stopHunt = normPct(lead?.stop_hunt_score ?? layers?.A_price?.score);
    const liqTrap = normPct(lead?.liquidity_trap_score ?? layers?.B_orderbook?.score);
    const holderConc = normPct(lead?.holder_concentration_score ?? layers?.C_onchain?.score);
    const fundingSq = normPct(lead?.funding_squeeze_score ?? layers?.E_cross_market?.score);

    return [
      {
        step: 1,
        time: fmtTime(lead?.created_at),
        phase: "C 链上备弹",
        title: holderConc > 0 ? `持仓集中 / 链上异动评分 ${holderConc}` : "等待链上巨鲸流向采集",
        detail: layers?.C_onchain?.reason ?? "监测大额持仓集中度与交易所充值/提币异常动向。",
        metric: `C层 ${holderConc}分`,
        tone: holderConc >= 65 ? "warn" : "bull",
      },
      {
        step: 2,
        time: fmtTime(lead?.created_at),
        phase: "B 盘口假墙",
        title: liqTrap > 0 ? `盘口流动性陷阱评分 ${liqTrap}` : "等待盘口挂撤单切片",
        detail: layers?.B_orderbook?.reason ?? "追踪买一/卖一虚假挂单托盘、撤单速度与中间深度骤降。",
        metric: `B层 ${liqTrap}分`,
        tone: liqTrap >= 65 ? "warn" : "bull",
      },
      {
        step: 3,
        time: fmtTime(lead?.created_at),
        phase: "A 量价扫损",
        title: stopHunt > 0 ? `量价插针扫损评分 ${stopHunt}` : "等待 K 线扫损结构检测",
        detail: layers?.A_price?.reason ?? "检测突破前高/前低后的快速插针回收与主动成交流失衡。",
        metric: `A层 ${stopHunt}分`,
        tone: stopHunt >= 65 ? "bear" : "bull",
      },
      {
        step: 4,
        time: "NOW",
        phase: STAGE_ZH[stageKey] ?? "综合裁决",
        title: `综合操纵风险 ${leadScorePct}/100 · 费率挤压 ${fundingSq}`,
        detail: caseDetail?.trading_signal?.conservative?.rationale ?? whaleIntentText,
        metric: `综合 ${leadScorePct}分`,
        tone: leadScorePct >= 70 ? "bear" : leadScorePct >= 40 ? "warn" : "bull",
      },
    ];
  }, [caseDetail, lead, leadScorePct, stageKey, symbol, whaleIntentText]);

  useEffect(() => {
    setStepIdx(Math.max(0, replaySteps.length - 1));
    setAutoReplay(false);
  }, [symbol, replaySteps.length]);

  useEffect(() => {
    if (!autoReplay) return;
    const t = window.setInterval(() => {
      setStepIdx((prev) => {
        if (prev >= replaySteps.length - 1) {
          setAutoReplay(false);
          return prev;
        }
        return prev + 1;
      });
    }, 1400);
    return () => window.clearInterval(t);
  }, [autoReplay, replaySteps.length]);

  const curStep = replaySteps[stepIdx] ?? replaySteps[replaySteps.length - 1];

  const priceLines = useMemo<DeskPriceLine[]>(() => {
    if (candles.length === 0) return [];
    const highs = candles.map((c) => c.high);
    const lows = candles.map((c) => c.low);
    const peak = Math.max(...highs);
    const trough = Math.min(...lows);
    const out: DeskPriceLine[] = [
      { price: peak, color: "#ef455a", title: "区间高点流动性池", dashed: true },
      { price: trough, color: "#14c878", title: "区间低点支撑池", dashed: true },
    ];
    if (activeHit?.price) {
      out.push({ price: activeHit.price, color: "#e5a93c", title: "扫盘捕获触发价", dashed: false });
    }
    return out;
  }, [candles, activeHit]);

  const markers = useMemo<DeskMarker[]>(() => {
    if (candles.length === 0) return [];
    const total = replaySteps.length;
    return replaySteps.slice(0, stepIdx + 1).map((st, idx) => {
      const barPos = Math.min(
        candles.length - 1,
        Math.max(0, Math.round(((idx + 1) / (total + 0.5)) * (candles.length - 1)))
      );
      const bar = candles[barPos];
      return {
        time: bar.time,
        position: st.tone === "bull" ? "belowBar" : "aboveBar",
        color: st.tone === "bear" ? "#ef455a" : st.tone === "bull" ? "#14c878" : "#e5a93c",
        shape: st.tone === "bull" ? "arrowUp" : st.tone === "bear" ? "arrowDown" : "circle",
        text: `${st.time} ${st.phase}`,
      };
    });
  }, [candles, replaySteps, stepIdx]);

  // Real metrics for Stage B Battleground
  const stopHuntPct = normPct(lead?.stop_hunt_score);
  const pumpDumpPct = normPct(lead?.pump_dump_score);
  const liqTrapPct = normPct(lead?.liquidity_trap_score);
  const holderPct = normPct(lead?.holder_concentration_score);
  const fundingSqPct = normPct(lead?.funding_squeeze_score);

  const bFeatures = caseDetail?.evidence_layers?.B_orderbook?.features ?? [];
  const cFeatures = caseDetail?.evidence_layers?.C_onchain?.features ?? [];

  return (
    <div className="flex flex-col gap-3.5">
      {/* 主舞台 A: 主力作案过程「一键回放」与意图拆解 */}
      <BorderGlow
        glowColor={isDanger ? "352 84 60" : "40 76 57"}
        backgroundColor={isDark ? "#0f1218" : "var(--card)"}
        borderRadius={14}
      >
        <div className="flex flex-col gap-3.5 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                <RadarIcon className="size-4 text-accent-text" />
                <span className="text-sm font-bold text-text">{symbol}</span>
                <span
                  className="rounded px-2 py-0.5 font-bold"
                  style={{
                    backgroundColor: isDanger
                      ? isDark ? "rgba(239,69,90,0.16)" : "rgba(217,45,32,0.10)"
                      : isDark ? "rgba(229,169,60,0.14)" : "rgba(194,109,11,0.10)",
                    color: accentHex,
                  }}
                >
                  {caseDetail?.manipulation_type ?? activeCase?.manipulation_type ?? (lead ? `风险评级 ${lead.risk_level.toUpperCase()}` : "实时监测待命")}
                </span>
                {activeCase && (
                  <span className="text-text-2">
                    置信度 {normPct(activeCase.confidence)}%
                  </span>
                )}
                {activeCase && onOpenCaseDetail && (
                  <button
                    type="button"
                    onClick={() => onOpenCaseDetail(activeCase.id)}
                    className="text-accent-text hover:underline"
                  >
                    打开深度裁决卷宗 →
                  </button>
                )}
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-text-2">
                <strong className="text-accent-text">主力意图拆解：</strong>
                {whaleIntentText}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <RubberSegment
                items={["15m", "1h", "4h"]}
                value={timeframe}
                onChange={setTimeframe}
                size="sm"
                trackColor={isDark ? "#141821" : "#f0f2f5"}
                thumbColor={isDark ? "#e5a93c" : "#c26d0b"}
                textColor={isDark ? "#949ba6" : "#475569"}
                activeTextColor={isDark ? "#08090c" : "#ffffff"}
              />
              <SplitFlapText
                words={[(STAGE_ZH[stageKey] ? stageKey : "STANDBY").toUpperCase().slice(0, 7)]}
                fontSize={12}
                tileColor={isDark ? "#141821" : "#f0f2f5"}
                textColor={accentHex}
                gap={3}
                padTo={7}
                intro={false}
                flipsPerChar={2}
                flipDuration={75}
                loop={false}
              />
              <SpecularButton
                size="sm"
                tint="#e5a93c"
                tintOpacity={0.28}
                onClick={() => {
                  if (!autoReplay && stepIdx >= replaySteps.length - 1) setStepIdx(0);
                  setAutoReplay((v) => !v);
                }}
              >
                {autoReplay ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
                {autoReplay ? "暂停回放" : "一键回放作案过程"}
              </SpecularButton>
            </div>
          </div>

          {/* K线实盘回放画布 */}
          <div className="h-[clamp(240px,31vh,380px)] overflow-hidden rounded-xl border border-border bg-card">
            {candles.length > 0 ? (
              <DeskChart
                candles={candles}
                priceLines={priceLines}
                markers={markers}
                volume
                background={isDark ? "#090b0f" : "#ffffff"}
                text={isDark ? "#949ba6" : "#64748b"}
                grid={isDark ? "#171b24" : "#eef2f6"}
                up={isDark ? "#14c878" : "#059669"}
                down={isDark ? "#ef455a" : "#d92d20"}
              />
            ) : (
              <div className="relative flex h-full flex-col items-center justify-center gap-3 overflow-hidden px-6 text-center">
                <div className="pointer-events-none absolute inset-0">
                  <DotGrid
                    dotSize={3.5}
                    gap={20}
                    baseColor={isDark ? "#2d3446" : "#cbd5e1"}
                    activeColor={isDark ? "#e5a93c" : "#c26d0b"}
                    proximity={110}
                    opacity={isDark ? 0.45 : 0.55}
                    mouseInteraction
                  />
                </div>
                <div className="relative z-10 flex flex-col items-center gap-3">
                  <EmptyState
                    compact
                    icon={<RadarIcon />}
                    title={candlesQ.isLoading ? `正在拉取 ${symbol} (${timeframe}) 实时 K 线…` : candlesQ.isError ? `${symbol} 实时行情通道暂不可用` : `暂无 ${symbol} (${timeframe}) 行情 K 线`}
                    description={
                      candlesQ.isError
                        ? "当前免费/交易所公开行情未返回该标的 K 线，可点击上方其他声波峰值切换标的，或前往设置配置数据源。"
                        : "可点击右侧「指定标的精查」发起实时或历史 K 线建案扫描。"
                    }
                  />
                  <div className="flex flex-wrap items-center justify-center gap-2 font-mono text-[11px]">
                    <SpecularButton size="sm" tint="#e5a93c" tintOpacity={0.22} onClick={onOpenCreate}>
                      指定标的精查
                    </SpecularButton>
                    <Link
                      to="/settings?tab=connections"
                      className="rounded-lg border border-border bg-surface px-3 py-1.5 text-text-2 transition hover:border-accent/40 hover:text-text"
                    >
                      配置行情源 →
                    </Link>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 4步作案步骤回放卡 */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {replaySteps.map((st, idx) => {
              const isCur = idx === stepIdx;
              const toneCol = st.tone === "bear"
                ? (isDark ? "#ef455a" : "#d92d20")
                : st.tone === "bull"
                ? (isDark ? "#14c878" : "#059669")
                : (isDark ? "#e5a93c" : "#9a4a06");
              return (
                <GlareHover
                  key={st.step}
                  width="100%"
                  height="100%"
                  borderRadius="12px"
                  background={
                    isCur
                      ? isDark ? "rgba(229,169,60,0.12)" : "rgba(194,109,11,0.08)"
                      : idx < stepIdx
                      ? isDark ? "#141821" : "#f0f2f5"
                      : isDark ? "#0c0f15" : "#ffffff"
                  }
                  borderColor={
                    isCur
                      ? isDark ? "rgba(229,169,60,0.75)" : "rgba(194,109,11,0.55)"
                      : idx < stepIdx
                      ? isDark ? "rgba(255,255,255,0.12)" : "#cbd5e1"
                      : isDark ? "rgba(255,255,255,0.06)" : "#e2e6ed"
                  }
                  glareColor={toneCol}
                  glareOpacity={0.14}
                  rimGlint={isCur}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setAutoReplay(false);
                      setStepIdx(idx);
                    }}
                    className="flex h-full w-full flex-col justify-between gap-1 p-3 text-left"
                  >
                    <div className="flex w-full items-center justify-between font-mono text-[10.5px]">
                      <span style={{ color: toneCol }} className="font-bold">
                        STEP {st.step} · {st.phase}
                      </span>
                      <span className="text-text-3">{st.time}</span>
                    </div>
                    <div className="truncate text-xs font-bold text-text">{st.title}</div>
                    <div className="line-clamp-2 text-[11px] leading-snug text-text-2">{st.detail}</div>
                  </button>
                </GlareHover>
              );
            })}
          </div>

          {/* 当前步进聚焦条 */}
          {curStep && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-accent/25 bg-surface px-3.5 py-2.5 text-xs">
              <div className="flex items-center gap-2">
                <Eye className="size-4 shrink-0 text-accent-text" />
                <span>
                  <strong className="text-text">[{curStep.time} {curStep.phase}]</strong>{" "}
                  <span className="text-text-2">{curStep.detail}</span>
                </span>
              </div>
              <span className="font-mono text-[11px] font-bold text-accent-text">{curStep.metric}</span>
            </div>
          )}
        </div>
      </BorderGlow>

      {/* 主舞台 B: 盘口深度与资金角力现场 */}
      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
        <SpotlightCard
          className="rounded-xl border border-border bg-card p-4 shadow-card"
          spotlightColor={isDark ? "rgba(229, 169, 60, 0.1)" : "rgba(154, 74, 6, 0.05)"}
        >
          <div className="mb-3 flex items-center justify-between font-mono text-[11px]">
            <span className="flex items-center gap-1.5 font-bold text-text">
              <Flame className="size-3.5 text-accent-text" />
              盘口深度与量价异常现场 (A+B)
            </span>
            <span className="text-text-2">
              {activeHit ? `点差 ${activeHit.spread_bps.toFixed(1)} bps · 量比 ${activeHit.volume_ratio.toFixed(2)}x` : "L1–L2 实时监测"}
            </span>
          </div>

          <div className="space-y-2 font-mono text-[11px]">
            {[
              {
                label: "L1 猎杀止损脉冲",
                pct: stopHuntPct,
                note: stopHuntPct >= 65 ? "插针高危" : "正常",
                tone: stopHuntPct >= 65 ? (isDark ? "#ef455a" : "#d92d20") : (isDark ? "#14c878" : "#059669"),
              },
              {
                label: "L1 拉砸洗盘振幅",
                pct: pumpDumpPct,
                note: pumpDumpPct >= 65 ? "洗盘剧烈" : "温和",
                tone: pumpDumpPct >= 65 ? (isDark ? "#e5a93c" : "#c26d0b") : (isDark ? "#14c878" : "#059669"),
              },
              {
                label: "L2 盘口假墙 / 流动性陷阱",
                pct: liqTrapPct,
                note: liqTrapPct >= 65 ? "疑似撤单诱捕" : "承接正常",
                tone: liqTrapPct >= 65 ? (isDark ? "#ef455a" : "#d92d20") : (isDark ? "#14c878" : "#059669"),
              },
            ].map((row) => (
              <div key={row.label} className="relative overflow-hidden rounded-md border border-border bg-surface px-3 py-2">
                <div
                  className="absolute inset-y-0 left-0 transition-all duration-500"
                  style={{ width: `${row.pct}%`, backgroundColor: isDark ? `${row.tone}24` : `${row.tone}18` }}
                />
                <div className="relative z-10 flex items-center justify-between">
                  <span className="text-text-2">{row.label}</span>
                  <span className="tnum font-bold" style={{ color: row.tone }}>
                    {row.pct}分 · {row.note}
                  </span>
                </div>
              </div>
            ))}

            {bFeatures.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1 text-[10px] text-text-2">
                {bFeatures.slice(0, 3).map((f) => (
                  <span key={f.name} className="rounded border border-border bg-surface px-2 py-0.5">
                    {f.name}: {f.value.toFixed(2)}
                  </span>
                ))}
              </div>
            )}
          </div>
        </SpotlightCard>

        <SpotlightCard
          className="flex flex-col justify-between rounded-xl border border-border bg-card p-4 shadow-card"
          spotlightColor={isDark ? "rgba(239, 69, 90, 0.1)" : "rgba(217, 45, 32, 0.05)"}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="mb-2 flex items-center justify-between font-mono text-[11px]">
                <span className="flex items-center gap-1.5 font-bold text-text">
                  <Swords className="size-3.5 text-accent-text" />
                  筹码集中与费率挤压角力 (C+E)
                </span>
                <span className="text-text-2">
                  {activeHit?.funding_rate != null ? `费率 ${(activeHit.funding_rate * 100).toFixed(4)}%` : "合约压力"}
                </span>
              </div>

              <div className="mb-1 flex justify-between font-mono text-[10.5px]">
                <span className="font-bold text-accent-text">大资金筹码集中 ({holderPct}%)</span>
                <span className="text-bull">分散筹码 ({100 - holderPct}%)</span>
              </div>
              <div className="flex h-3 w-full overflow-hidden rounded-full border border-border bg-surface">
                <div
                  className="h-full bg-gradient-to-r from-bear to-accent transition-all duration-500"
                  style={{ width: `${holderPct}%` }}
                />
                <div
                  className="h-full bg-bull/65 transition-all duration-500"
                  style={{ width: `${100 - holderPct}%` }}
                />
              </div>
            </div>

            <SloshGauge
              value={leadScorePct}
              unit="%"
              liquidColor={accentHex}
              glassColor={isDark ? "#141821" : "#f0f2f5"}
              width={64}
              height={70}
            />
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2.5 font-mono text-[11px]">
            <div className="rounded-lg border border-border bg-surface p-2.5">
              <div className="text-[10px] text-text-2">L4 费率 / 合约挤压</div>
              <div className="mt-0.5 font-bold" style={{ color: fundingSqPct >= 65 ? (isDark ? "#ef455a" : "#d92d20") : (isDark ? "#e5a93c" : "#9a4a06") }}>
                {fundingSqPct} / 100
              </div>
            </div>
            <div className="rounded-lg border border-border bg-surface p-2.5">
              <div className="text-[10px] text-text-2">
                {cFeatures.length > 0 ? cFeatures[0].name : "24h 成交额"}
              </div>
              <div className="mt-0.5 font-bold text-text">
                {cFeatures.length > 0
                  ? cFeatures[0].value.toFixed(2)
                  : activeHit
                  ? `$${(activeHit.quote_volume_24h / 1_000_000).toFixed(1)}M`
                  : "待扫盘"}
              </div>
            </div>
          </div>
        </SpotlightCard>
      </div>
    </div>
  );
}
