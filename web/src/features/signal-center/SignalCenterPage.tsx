import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, Archive, ArrowRight, Eye, Radio, Send } from "lucide-react";
import CountUp from "@/components/CountUp";
import { ObsidianDrawer } from "@/components/shell/ObsidianDrawer";
import { PageHeader } from "@/components/shell/PageHeader";
import { SymbolIcon } from "@/components/shell/SymbolIcon";
import { VoltButton } from "@/components/shell/VoltButton";
import { VoltCard } from "@/components/shell/VoltCard";
import { FadeIn } from "@/components/effects/FadeIn";
import { formatStatusCn } from "@/lib/format";
import {
  useObservePaper,
  usePublishToStrategy,
  usePushSignalOrderTicket,
  useSignalArchive,
  useSignalDetail,
  useSignalNextActions,
  useSignals,
  useSignalTransition,
} from "@/lib/hooks";
import type { SignalSummary } from "@/lib/types";
import { symbolMatchesMarket, useMarketScope } from "@/lib/market";
import { useToast } from "@/lib/toast";
import { useZenMode } from "@/lib/zen";
import { cn } from "@/lib/utils";

const SOURCES = ["全部", "操纵雷达", "AI研究", "TradingAgents", "手动", "Canvas"];
const SOURCE_MATCHERS: Record<string, string[]> = {
  "操纵雷达": ["manipulation_radar", "manipulation"],
  "AI研究": ["ai_research", "research", "ai_studio"],
  TradingAgents: ["trading_agents", "tradingagents"],
  "手动": ["manual"],
  Canvas: ["canvas"],
};
const SOURCE_DISPLAY: Record<string, string> = {
  manipulation_radar: "反操纵雷达",
  manipulation: "反操纵雷达",
  ai_research: "AI 投研",
  research: "AI 投研",
  trading_agents: "AI 投研代理",
  tradingagents: "AI 投研代理",
  scanner: "全市场扫描",
  market_scanner: "全市场扫描",
  strategy_paper: "策略模拟盘",
  strategy: "策略信号",
  manual_combat: "作战终端自选",
  combat_terminal: "作战终端",
  manual: "手动",
  canvas: "画布",
};
function sourceLabel(src?: string | null): string {
  if (!src) return "未知来源";
  return SOURCE_DISPLAY[src.toLowerCase()] ?? src;
}

const DIRECTIONS = [
  { id: "全部", label: "全部" },
  { id: "long", label: "做多" },
  { id: "short", label: "做空" },
  { id: "hold", label: "观望" },
];

const STATUS_OPTIONS = [
  { id: "全部", label: "全部" },
  { id: "active", label: "活跃" },
  { id: "pending", label: "待裁决" },
  { id: "observed_in_paper", label: "模拟观察中" },
  { id: "used_in_strategy", label: "已入策略" },
  { id: "rejected", label: "已驳回" },
];

const SORTS = ["评分 高→低", "置信度 高→低", "有效期 近→远"];

function directionLabel(d?: string | null): string {
  const k = (d ?? "").toLowerCase();
  if (k === "long" || k === "buy") return "做多";
  if (k === "short" || k === "sell") return "做空";
  return "观望";
}

function directionChip(d?: string | null) {
  const k = (d ?? "").toLowerCase();
  if (k === "long" || k === "buy") return "bg-bull-soft text-bull";
  if (k === "short" || k === "sell") return "bg-bear-soft text-bear";
  return "bg-surface text-text-2";
}

function riskLabel(r?: string | null): string {
  const k = (r ?? "").toLowerCase();
  if (k === "low") return "低风险";
  if (k === "medium") return "中风险";
  if (k === "high") return "高风险";
  if (k === "extreme") return "极高风险";
  return r || "待评估";
}

function riskChip(r?: string | null) {
  const k = (r ?? "").toLowerCase();
  if (k === "low") return "bg-bull-soft text-bull";
  if (k === "medium") return "bg-warn/12 text-warn";
  return "bg-bear-soft text-bear";
}

function signalStatusLabel(s?: string | null): string {
  const k = (s ?? "").toLowerCase();
  const map: Record<string, string> = {
    active: "活跃",
    pending: "待裁决",
    observed_in_paper: "模拟观察中",
    used_in_strategy: "已入策略",
    executed: "已执行",
    expired: "已过期",
    rejected: "已驳回",
    archived: "已归档",
  };
  return map[k] ?? formatStatusCn(s);
}

function statusChip(s?: string | null) {
  const k = (s ?? "").toLowerCase();
  if (k === "active" || k === "executed") return "bg-bull-soft text-bull";
  if (k === "observed_in_paper" || k === "used_in_strategy") return "bg-accent-soft text-accent-text";
  if (k === "pending") return "bg-warn/12 text-warn";
  if (k === "expired" || k === "archived") return "bg-surface text-text-3";
  return "bg-bear-soft text-bear";
}

function FilterRow({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Array<{ id: string; label: string }>;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <span className="w-9 font-mono text-[11px] uppercase tracking-[0.06em] text-text-3">{label}</span>
      <div className="inline-flex flex-wrap items-center gap-0.5 rounded-full border border-border bg-surface p-0.5">
        {options.map((opt) => (
          <button
            key={opt.id}
            type="button"
            aria-pressed={value === opt.id}
            onClick={() => onChange(opt.id)}
            className={cn(
              "rounded-full px-2.5 py-0.5 text-[11.5px] font-medium transition",
              value === opt.id
                ? "bg-card font-semibold text-text shadow-card"
                : "text-text-2 hover:text-text"
            )}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function SignalCenterPage() {
  const { market, meta } = useMarketScope();
  const { zenMode } = useZenMode();
  const { data: signals } = useSignals();
  const [source, setSource] = useState("全部");
  const [symbol, setSymbol] = useState("全部");
  const [direction, setDirection] = useState("全部");
  const [status, setStatus] = useState("全部");
  const [sort, setSort] = useState(SORTS[0]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    setSymbol("全部");
  }, [market]);

  const symbolOptions = useMemo(
    () =>
      ["全部", ...new Set(meta.watchSymbols.map((s) => s.split("/")[0].replace(/\.(SH|SZ|HK)$/, "")))].map(
        (id) => ({ id, label: id })
      ),
    [meta.watchSymbols]
  );

  const all = useMemo(
    () => (signals ?? []).filter((s) => market === "all" || symbolMatchesMarket(s.symbol, market)),
    [signals, market]
  );
  const stats = useMemo(() => {
    const count = (pred: (s: SignalSummary) => boolean) => all.filter(pred).length;
    return {
      total: all.length,
      active: count((s) => s.status === "active"),
      pending: count((s) => s.status === "pending"),
      expired: count((s) => s.status === "expired"),
      rejected: count((s) => s.status === "rejected"),
    };
  }, [all]);

  const conflicts = useMemo(() => {
    const bySymbol = new Map<string, Set<string>>();
    all
      .filter((s) => s.status === "active")
      .forEach((s) => {
        const set = bySymbol.get(s.symbol) ?? new Set<string>();
        set.add(s.direction.toLowerCase());
        bySymbol.set(s.symbol, set);
      });
    return [...bySymbol.entries()].filter(([, dirs]) => dirs.has("long") && dirs.has("short")).length;
  }, [all]);

  const filtered = useMemo(() => {
    let list = [...all];
    if (source !== "全部") {
      const tokens = SOURCE_MATCHERS[source] ?? [source.toLowerCase()];
      list = list.filter((s) => {
        const st = s.source_type.toLowerCase();
        return tokens.some((tok) => st.includes(tok));
      });
    }
    if (symbol !== "全部") list = list.filter((s) => s.symbol.includes(symbol));
    if (direction !== "全部") list = list.filter((s) => s.direction.toLowerCase() === direction.toLowerCase());
    if (status !== "全部") list = list.filter((s) => s.status === status);
    if (sort === SORTS[0]) list.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
    else if (sort === SORTS[1]) list.sort((a, b) => b.confidence - a.confidence);
    else list.sort((a, b) => new Date(a.expires_at).getTime() - new Date(b.expires_at).getTime());
    return list;
  }, [all, source, symbol, direction, status, sort]);

  const statCards: { label: string; value: number; color?: string }[] = [
    { label: "在场信号", value: stats.total, color: "var(--accent-text)" },
    { label: "活跃中", value: stats.active, color: "var(--bull)" },
    { label: "待裁决", value: stats.pending, color: "var(--warn)" },
    { label: "已过期", value: stats.expired },
    { label: "已驳回", value: stats.rejected, color: "var(--bear)" },
    { label: "多空冲突", value: conflicts, color: conflicts > 0 ? "var(--bear)" : "var(--accent-text)" },
  ];

  return (
    <div className="w-full space-y-3.5 px-4 py-3.5 lg:px-6">
      <FadeIn index={0}>
        <PageHeader
          eyebrow="SIGNAL CENTER · 信号中枢"
          title="所有交易观点，汇聚一处裁决"
          subtitle="AI、模型、研究、情绪、因子与反操纵雷达的结果统一生成信号，在此核验可信度、冲突与生命周期。"
        />
      </FadeIn>

      {!zenMode && (
        <FadeIn index={1}>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {statCards.map((c) => (
              <VoltCard key={c.label} className="px-4 py-3">
                <div className="font-mono text-[11px] font-medium text-text-2">{c.label}</div>
                <div
                  className="tnum mt-1 font-display text-[24px] font-bold leading-none"
                  style={{ color: c.color ?? "var(--text)" }}
                >
                  <CountUp to={c.value} from={0} />
                </div>
              </VoltCard>
            ))}
          </div>
        </FadeIn>
      )}

      {zenMode ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-2.5">
          <FilterRow label="状态" options={STATUS_OPTIONS} value={status} onChange={setStatus} />
          <FilterRow label="方向" options={DIRECTIONS} value={direction} onChange={setDirection} />
        </div>
      ) : (
        <FadeIn index={2}>
          <VoltCard className="grid grid-cols-1 gap-x-6 gap-y-3 p-4 xl:grid-cols-2">
            <FilterRow
              label="来源"
              options={SOURCES.map((id) => ({ id, label: id }))}
              value={source}
              onChange={setSource}
            />
            <FilterRow label="标的" options={symbolOptions} value={symbol} onChange={setSymbol} />
            <FilterRow label="方向" options={DIRECTIONS} value={direction} onChange={setDirection} />
            <FilterRow label="状态" options={STATUS_OPTIONS} value={status} onChange={setStatus} />
            <div className="xl:col-span-2">
              <FilterRow
                label="排序"
                options={SORTS.map((id) => ({ id, label: id }))}
                value={sort}
                onChange={setSort}
              />
            </div>
          </VoltCard>
        </FadeIn>
      )}

      {(!zenMode || conflicts > 0) && (
        <FadeIn index={3}>
          <VoltCard
            className={cn(
              "flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-[13px]",
              conflicts > 0 && "border-bear/35 bg-bear-soft/30"
            )}
          >
            <div className="flex items-center gap-2.5">
              <AlertTriangle className={cn("size-4", conflicts > 0 ? "text-bear" : "text-bull")} />
              <span className="font-semibold text-text">多空冲突裁决监控</span>
              <span className="tnum font-mono text-[12px] text-text-3">{conflicts} 组待裁决</span>
            </div>
            <span className={cn("font-mono text-[12px] font-medium", conflicts > 0 ? "text-bear" : "text-bull")}>
              {conflicts > 0 ? "存在同标的相反方向活跃信号，请点开详情人工裁定" : "当前活跃信号无多空冲突"}
            </span>
          </VoltCard>
        </FadeIn>
      )}

      <FadeIn index={4}>
        <VoltCard className="overflow-hidden">
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-16">
              <Radio className="size-8 text-accent-text" />
              <div className="text-[15px] font-semibold text-text">暂无匹配信号</div>
              <div className="text-[13px] text-text-2">AI 研究、扫描器与反操纵雷达产出的交易观点会在这里汇聚。</div>
            </div>
          ) : (
            <div className="overflow-x-auto [scroll-padding-top:44px]">
              <table className="w-full min-w-[720px] text-[13px]">
                <thead>
                  <tr className="border-b border-border text-left font-mono text-[11px] uppercase tracking-[0.06em] text-text-3">
                    <th className="px-5 py-3 font-medium">标的</th>
                    <th className="px-3 py-3 font-medium">方向</th>
                    <th className="px-3 py-3 font-medium">评分</th>
                    <th className="px-3 py-3 font-medium">置信度</th>
                    <th className="px-3 py-3 font-medium">风险</th>
                    <th className="px-3 py-3 font-medium">状态</th>
                    <th className="px-3 py-3 font-medium">来源</th>
                    <th className="px-5 py-3 font-medium">有效期</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((s) => (
                    <tr
                      key={s.id}
                      tabIndex={0}
                      onClick={() => setSelectedId(s.id)}
                      onKeyDown={(e) => {
                        if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                          e.preventDefault();
                          setSelectedId(s.id);
                        }
                      }}
                      className="cursor-pointer border-b border-border/50 transition-colors last:border-0 hover:bg-surface-hover focus-visible:bg-surface-hover"
                    >
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2.5">
                          <SymbolIcon symbol={s.symbol} size="md" />
                          <span className="font-semibold text-text">{s.symbol}</span>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <span className={cn("rounded-md px-2 py-0.5 text-[11.5px] font-semibold", directionChip(s.direction))}>
                          {directionLabel(s.direction)}
                        </span>
                      </td>
                      <td className="tnum px-3 py-3 font-mono font-semibold text-text">
                        {s.score != null ? s.score.toFixed(1) : "—"}
                      </td>
                      <td className="tnum px-3 py-3 font-mono text-text-2">
                        {Math.round(s.confidence * 100)}%
                      </td>
                      <td className="px-3 py-3">
                        <span className={cn("rounded-md px-2 py-0.5 text-[11.5px] font-semibold", riskChip(s.risk_level))}>
                          {riskLabel(s.risk_level)}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <span className={cn("rounded-md px-2 py-0.5 text-[11.5px] font-semibold", statusChip(s.status))}>
                          {signalStatusLabel(s.status)}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-text-2">{sourceLabel(s.source_type)}</td>
                      <td className="tnum px-5 py-3 font-mono text-[12px] text-text-3">
                        {new Date(s.expires_at).toLocaleDateString("zh-CN")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </VoltCard>
      </FadeIn>

      {selectedId && <SignalDetailDrawer signalId={selectedId} onClose={() => setSelectedId(null)} />}
    </div>
  );
}

/* ---------- 信号详情抽屉 ---------- */

function SignalDetailDrawer({ signalId, onClose }: { signalId: string; onClose: () => void }) {
  const navigate = useNavigate();
  const { notify } = useToast();
  const { data: detail } = useSignalDetail(signalId);
  const { data: actions } = useSignalNextActions(signalId);
  const transition = useSignalTransition();
  const archive = useSignalArchive();
  const publish = usePublishToStrategy();
  const observe = useObservePaper();
  const pushTicket = usePushSignalOrderTicket();
  const [msg, setMsg] = useState("");

  const d = detail as Record<string, unknown> | undefined;
  const status = String(d?.status ?? "");

  const rawScore = d?.score != null ? Number(d.score) : null;
  const isFiveScale = rawScore != null && rawScore <= 5;
  const scorePct =
    rawScore != null
      ? Math.min(100, Math.max(0, Math.round(isFiveScale ? (rawScore / 5) * 100 : rawScore)))
      : 0;
  const confPct = Math.min(100, Math.max(0, Math.round(Number(d?.confidence ?? 0) * 100)));

  const evidenceObj =
    d?.evidence && typeof d.evidence === "object" ? (d.evidence as Record<string, unknown>) : null;
  const lifecycleEvents = Array.isArray(d?.lifecycle_events)
    ? (d.lifecycle_events as Array<Record<string, unknown>>)
    : [];

  const doAction = (type: string) => {
    setMsg("");
    const onSuccess = () => {
      setMsg("操作成功");
      notify("信号状态已更新", `${String(d?.symbol ?? "")} 操作执行完成`, "bull");
    };
    const onError = (e: unknown) => {
      const text = e instanceof Error ? e.message : "操作失败";
      setMsg(text);
      notify("操作失败", text, "bear");
    };
    switch (type) {
      case "transition_active":
        transition.mutate({ id: signalId, target_status: "active" }, { onSuccess, onError });
        break;
      case "reject":
        transition.mutate({ id: signalId, target_status: "rejected", reason: "manual_reject" }, { onSuccess, onError });
        break;
      case "publish_to_strategy":
        publish.mutate(signalId, { onSuccess, onError });
        break;
      case "create_strategy_draft":
        onClose();
        navigate(`/factory?keyword=${encodeURIComponent(String(d?.symbol ?? ""))}`);
        break;
      case "observe_in_dryrun":
        observe.mutate(signalId, { onSuccess, onError });
        break;
      case "archive":
        archive.mutate(signalId, { onSuccess, onError });
        break;
      default:
        setMsg(`暂不支持动作: ${type}`);
    }
  };

  const pending =
    transition.isPending ||
    archive.isPending ||
    publish.isPending ||
    observe.isPending ||
    pushTicket.isPending;

  return (
    <ObsidianDrawer
      open
      onClose={onClose}
      maxWidth="max-w-[480px]"
      eyebrow="SIGNAL VERDICT"
      title={d ? `${String(d.symbol ?? "—")} · ${directionLabel(String(d.direction ?? ""))}` : "信号详情"}
      subtitle={d ? `状态：${signalStatusLabel(status)} · 来源：${sourceLabel(String(d.source_type ?? "—"))}` : undefined}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <VoltButton
            size="sm"
            variant="secondary"
            disabled={pending}
            icon={<Send className="size-3.5" />}
            onClick={() => {
              setMsg("");
              pushTicket.mutate(
                { signalId },
                {
                  onSuccess: (res) => {
                    const t = res.ticket;
                    const px = t.limit_price != null ? `${t.currency_symbol}${t.limit_price}` : "参考现价";
                    const summary = `${t.symbol} ${t.side_label} · 挂单 ${px} × ${t.qty_label}`;
                    setMsg(
                      res.sent
                        ? `已推送挂单指令：${summary}`
                        : `已生成站内挂单指令（未绑定外部推送渠道）：${summary}`
                    );
                    notify(
                      res.sent ? "挂单指令已推送" : "挂单指令已写入站内通知",
                      summary,
                      res.sent ? "bull" : "amber"
                    );
                  },
                  onError: (e) => {
                    const text = e instanceof Error ? e.message : "推送失败";
                    setMsg(text);
                    notify("挂单指令推送失败", text, "bear");
                  },
                }
              );
            }}
          >
            {pushTicket.isPending ? "推送中…" : "推送挂单指令"}
          </VoltButton>
          {actions && actions.next_actions.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {actions.next_actions.map((a) => (
                <VoltButton
                  key={a.type}
                  size="sm"
                  variant={a.type === "reject" ? "danger" : a.type === "archive" ? "secondary" : "primary"}
                  disabled={!a.enabled || pending}
                  onClick={() => doAction(a.type)}
                  icon={a.type === "archive" ? <Archive /> : a.type === "observe_in_dryrun" ? <Eye /> : <ArrowRight />}
                >
                  {a.label}
                </VoltButton>
              ))}
            </div>
          )}
        </div>
      }
    >
      <div className="space-y-4">
        {!d ? (
          <div className="flex justify-center py-12">
            <div className="flex items-center gap-2 rounded-full border border-border bg-surface px-4 py-2 text-[12px] text-text-2">
              <span className="size-2 animate-pulse rounded-full bg-accent" />
              <span>加载信号详情…</span>
            </div>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-border bg-surface p-3.5">
                <div className="font-mono text-[11px] uppercase tracking-wider text-text-3">信号评分</div>
                <div className="tnum mt-1 font-display text-2xl font-bold text-accent-text">
                  {rawScore != null ? rawScore.toFixed(1) : "—"}
                  {isFiveScale && <span className="ml-1 font-mono text-xs font-normal text-text-3">/ 5.0</span>}
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                  <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${scorePct}%` }} />
                </div>
              </div>
              <div className="rounded-xl border border-border bg-surface p-3.5">
                <div className="font-mono text-[11px] uppercase tracking-wider text-text-3">模型置信度</div>
                <div className="tnum mt-1 font-display text-2xl font-bold text-bull">{confPct}%</div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                  <div className="h-full rounded-full bg-bull transition-all" style={{ width: `${confPct}%` }} />
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center gap-2.5">
                <span className="font-display text-[18px] font-bold text-text">{String(d.symbol ?? "—")}</span>
                <span className={cn("rounded-md px-2 py-0.5 text-[11.5px] font-semibold", directionChip(String(d.direction ?? "")))}>
                  {directionLabel(String(d.direction ?? ""))}
                </span>
                <span className={cn("rounded-md px-2 py-0.5 text-[11.5px] font-semibold", statusChip(status))}>
                  {signalStatusLabel(status)}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-x-6 gap-y-2.5 rounded-xl border border-border bg-surface p-3.5">
                {[
                  ["评分", rawScore != null ? rawScore.toFixed(1) : "—"],
                  ["置信度", d.confidence != null ? `${confPct}%` : "—"],
                  ["风险等级", riskLabel(String(d.risk_level ?? "—"))],
                  ["来源", sourceLabel(String(d.source_type ?? "—"))],
                  ["创建时间", d.created_at ? new Date(String(d.created_at)).toLocaleString("zh-CN", { hour12: false }) : "—"],
                  ["有效期", d.expires_at ? new Date(String(d.expires_at)).toLocaleString("zh-CN", { hour12: false }) : "—"],
                ].map(([k, v]) => (
                  <div key={String(k)}>
                    <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-text-3">{k}</div>
                    <div className="tnum mt-0.5 font-mono text-[12.5px] font-semibold text-text">{v}</div>
                  </div>
                ))}
              </div>
            </div>

            {d.reasoning != null && (
              <div>
                <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-text-3">核心依据</div>
                <div className="mt-1.5 rounded-xl border border-border bg-surface p-3.5 text-[12.5px] leading-relaxed text-text-2">
                  {String(d.reasoning)}
                </div>
              </div>
            )}

            {evidenceObj && Object.keys(evidenceObj).length > 0 && (
              <div>
                <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-text-3">支持证据</div>
                <div className="mt-1.5 grid grid-cols-2 gap-2 rounded-xl border border-border bg-surface p-3 font-mono text-[11px]">
                  {Object.entries(evidenceObj)
                    .slice(0, 8)
                    .map(([k, v]) => (
                      <div key={k} className="truncate">
                        <span className="text-text-3">{k}: </span>
                        <span className="font-semibold text-text">
                          {typeof v === "object" ? JSON.stringify(v) : String(v)}
                        </span>
                      </div>
                    ))}
                </div>
              </div>
            )}

            {lifecycleEvents.length > 0 && (
              <div>
                <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-text-3">
                  生命周期记录 ({lifecycleEvents.length})
                </div>
                <div className="mt-1.5 divide-y divide-border rounded-xl border border-border bg-surface font-mono text-[11px]">
                  {lifecycleEvents.slice(0, 6).map((ev, idx) => (
                    <div key={idx} className="flex items-center justify-between gap-2 px-3 py-2">
                      <span className="font-semibold text-text">
                        {signalStatusLabel(String(ev.from_status ?? "—"))} →{" "}
                        {signalStatusLabel(String(ev.to_status ?? ev.event ?? "—"))}
                      </span>
                      <span className="tnum text-[11px] text-text-3">
                        {ev.created_at ? new Date(String(ev.created_at)).toLocaleString("zh-CN", { hour12: false }) : ""}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {msg && (
              <div role="status" className="rounded-xl bg-accent-soft px-3.5 py-2 text-[12px] font-medium text-accent-text">
                {msg}
              </div>
            )}
          </>
        )}
      </div>
    </ObsidianDrawer>
  );
}
