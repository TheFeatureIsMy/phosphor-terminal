import { Activity, ArrowRight, Database, MessageSquare, Newspaper, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import CometDial from "@/components/CometDial";
import SpecularButton from "@/components/SpecularButton";
import { PageHeader } from "@/components/shell/PageHeader";
import { VoltCard } from "@/components/shell/VoltCard";
import { EmptyState } from "@/components/shell/EmptyState";
import { FadeIn } from "@/components/effects/FadeIn";
import { useAnalyzeSentiment, useSentimentMarket, useSentimentNews, useSentimentSocial } from "@/lib/hooks";
import { useMarketScope } from "@/lib/market";
import { useToast } from "@/lib/toast";

const STATE_LABELS: Record<string, { label: string; tone: string; hint: string }> = {
  healthy: { label: "正常", tone: "var(--bull)", hint: "情绪数据实时聚合中" },
  data_source_unavailable: { label: "数据源不可用", tone: "var(--bear)", hint: "情绪数据源未配置或连接失败" },
  degraded: { label: "降级", tone: "var(--warn)", hint: "部分情绪源不可用" },
};

const REASON_LABELS: Record<string, string> = {
  sentiment_records_empty: "暂无情绪记录,聚合器尚未产出数据",
  data_source_unavailable: "情绪数据源不可用",
};

export default function MarketSentimentPage() {
  const { notify } = useToast();
  const { meta } = useMarketScope();
  const { data } = useSentimentMarket();
  const { data: news } = useSentimentNews();
  const { data: social } = useSentimentSocial();
  const analyze = useAnalyzeSentiment();

  const raw = (data ?? {}) as Record<string, unknown>;
  const stateKey = String(raw.state ?? "").toLowerCase();
  const stateInfo = STATE_LABELS[stateKey] ?? { label: "未知", tone: "var(--text-3)", hint: "" };
  const reasonCodes = Array.isArray(raw.reason_codes) ? (raw.reason_codes as string[]) : [];
  const overview = raw.market_overview && typeof raw.market_overview === "object"
    ? (raw.market_overview as Record<string, unknown>)
    : null;
  const overviewEntries = overview ? Object.entries(overview).slice(0, 12) : [];
  const hasData = overviewEntries.length > 0;
  const scoreVal = Number(overview?.fear_greed_index ?? overview?.sentiment_score ?? overview?.score ?? 50);
  const clampedScore = Number.isFinite(scoreVal) ? Math.min(100, Math.max(0, Math.round(scoreVal))) : 50;

  return (
    <div className="w-full space-y-3.5 px-5 py-3.5 xl:px-7 2xl:px-8">
      <FadeIn index={0}>
        <PageHeader
          eyebrow="MARKET SENTIMENT"
          title="市场情绪"
          subtitle="聚合新闻、社交与链上信号的市场情绪视图"
          trailing={
            <div className="flex items-center gap-2.5">
              <span
                className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-semibold"
                style={{
                  color: stateInfo.tone,
                  background: `color-mix(in srgb, ${stateInfo.tone} 12%, transparent)`,
                }}
              >
                <span className="size-1.5 rounded-full" style={{ background: stateInfo.tone }} />
                {stateInfo.label}
              </span>
              <SpecularButton
                size="sm"
                tint="#e5a93c"
                tintOpacity={0.28}
                disabled={analyze.isPending}
                onClick={() =>
                  analyze.mutate(
                    { symbol: meta.defaultSymbol },
                    {
                      onSuccess: () => notify("情绪聚合已触发", `已刷新 ${meta.shortLabel} (${meta.defaultSymbol}) 最新新闻与社交情绪`, "bull"),
                      onError: (e) => notify("分析受阻", e instanceof Error ? e.message : "请检查数据源配置", "bear"),
                    }
                  )
                }
              >
                <Sparkles className="size-3.5" /> {analyze.isPending ? "分析中…" : `刷新${meta.shortLabel}情绪`}
              </SpecularButton>
            </div>
          }
        />
      </FadeIn>

      {(stateKey === "data_source_unavailable" || stateKey === "degraded") && (
        <FadeIn index={1}>
          <div className="flex items-center gap-3 rounded-[12px] border border-warn/20 bg-warn/10 px-4 py-3">
            <Database className="size-4 shrink-0 text-warn" />
            <div className="flex-1">
              <div className="text-[12.5px] font-semibold text-text">{stateInfo.hint}</div>
              {reasonCodes.length > 0 && (
                <div className="mt-0.5 text-[11.5px] text-text-2">
                  {reasonCodes.map((c) => REASON_LABELS[c] ?? c).join("; ")}
                </div>
              )}
            </div>
            <Link
              to="/connections?group=feed"
              className="flex shrink-0 items-center gap-1 rounded-lg border border-warn/25 bg-warn/10 px-2.5 py-1.5 text-[11.5px] font-semibold text-warn transition-colors hover:bg-warn/20"
            >
              连接 <ArrowRight className="size-3" />
            </Link>
          </div>
        </FadeIn>
      )}

      {/* 情绪仪表盘与总览 */}
      <FadeIn index={2}>
        <VoltCard spotlight className="p-[22px]">
          <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-[180px_1fr]">
            <div className="flex justify-center border-b border-border pb-4 md:border-b-0 md:border-r md:pb-0 md:pr-6">
              <CometDial
                value={clampedScore}
                min={0}
                max={100}
                unit="分"
                label="市场温度"
                accent={clampedScore >= 75 ? "#ef455a" : clampedScore >= 45 ? "#14c878" : "#e5a93c"}
                ink="var(--text)"
                trackColor="var(--surface-2)"
                size={130}
                disabled
              />
            </div>
            <div>
              <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
                <Activity className="size-4 text-accent-text" />
                市场总览指标
              </div>
              {hasData ? (
                <div className="mt-4 grid grid-cols-2 gap-x-10 gap-y-3">
                  {overviewEntries.map(([k, v]) => (
                    <div key={k} className="flex items-center justify-between border-b border-border/40 pb-2">
                      <span className="font-mono text-[11px] uppercase tracking-wide text-text-3">{k}</span>
                      <span className="tnum font-mono text-[13px] font-semibold text-text">
                        {typeof v === "number" ? v.toLocaleString() : String(v)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState
                  compact
                  icon={<Activity />}
                  title="暂无情绪指标"
                  description="情绪聚合器产出数据后，市场温度、多空情绪与社交热度会显示在这里。"
                />
              )}
            </div>
          </div>
        </VoltCard>
      </FadeIn>

      {/* 新闻与社交情绪双流 */}
      <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-2">
        <FadeIn index={3} className="h-full">
          <VoltCard spotlight className="h-full p-5">
            <div className="mb-3 flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
              <Newspaper className="size-4 text-accent-text" />
              新闻情报流 ({(news ?? []).length})
            </div>
            {(news ?? []).length === 0 ? (
              <div className="py-6 text-center text-xs text-text-3">暂无最新新闻情绪条目。</div>
            ) : (
              <div className="divide-y divide-border">
                {news!.slice(0, 8).map((n, idx) => (
                  <div key={idx} className="py-2.5 text-xs">
                    <div className="font-medium text-text">{String(n.title ?? n.headline ?? n.content ?? "市场新闻")}</div>
                    <div className="mt-1 flex justify-between font-mono text-[10.5px] text-text-3">
                      <span>{String(n.source ?? "news")}</span>
                      <span className="text-accent-text">{String(n.sentiment ?? n.score ?? "—")}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </VoltCard>
        </FadeIn>

        <FadeIn index={4} className="h-full">
          <VoltCard spotlight className="h-full p-5">
            <div className="mb-3 flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
              <MessageSquare className="size-4 text-accent-text" />
              社交情绪流 ({(social ?? []).length})
            </div>
            {(social ?? []).length === 0 ? (
              <div className="py-6 text-center text-xs text-text-3">暂无最新社交讨论情绪条目。</div>
            ) : (
              <div className="divide-y divide-border">
                {social!.slice(0, 8).map((s, idx) => (
                  <div key={idx} className="py-2.5 text-xs">
                    <div className="font-medium text-text">{String(s.text ?? s.summary ?? s.topic ?? "社交信号")}</div>
                    <div className="mt-1 flex justify-between font-mono text-[10.5px] text-text-3">
                      <span>{String(s.platform ?? s.source ?? "social")}</span>
                      <span className="text-bull">{String(s.sentiment ?? s.score ?? "—")}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </VoltCard>
        </FadeIn>
      </div>
    </div>
  );
}
