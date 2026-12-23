import type { MouseEvent } from "react";
import { Cpu, History, PlayCircle, Rocket, ShieldCheck, Trash2 } from "lucide-react";
import { useStrategyWorkspace } from "@/lib/hooks";
import { statusTone } from "@/lib/statusTone";
import { cn } from "@/lib/utils";

export interface StrategyCardBrief {
  id: string;
  name: string;
  strategy_type: string;
  status: string;
}

export type WorkspaceTab = "studio" | "canvas" | "validation" | "backtest" | "dryrun" | "versions" | "publish";
export type StrategyViewMode = "table" | "cards";

const GRAND_LABEL: Record<string, string> = {
  not_live: "未就绪",
  needs_config: "待配置",
  needs_validation: "待验证",
  paper_passed: "模拟通过",
  ready_for_live: "可实盘",
};

const TYPE_LABEL: Record<string, string> = {
  rule_dsl: "DSL 规则",
  python: "Python",
  freqtrade: "Freqtrade",
};

function useStrategyMetrics(strategyId: string) {
  const { data: ws } = useStrategyWorkspace(strategyId);
  const w = ws as Record<string, unknown> | undefined;
  const versions = (w?.versions as Record<string, unknown>[] | undefined) ?? [];
  const latest = versions[0];
  const readiness = w?.readiness as Record<string, unknown> | undefined;
  const passed = Number(readiness?.passed_count ?? 0);
  const total = Number(readiness?.total ?? 11);
  const grand = String(readiness?.grand_status ?? "");
  const backtests = (w?.recent_backtests as Record<string, unknown>[] | undefined) ?? [];
  const bt = backtests[0];
  const versionNo = latest ? String(latest.version_no ?? "—") : "—";
  const pct = total > 0 ? Math.round((passed / total) * 100) : 0;
  return { versionNo, passed, total, grand, pct, bt, backtests };
}

function MiniReturnSpark({ backtests }: { backtests: Record<string, unknown>[] }) {
  const vals = [...backtests]
    .slice(0, 8)
    .reverse()
    .map((b) => Number(b.total_return ?? 0))
    .filter((n) => Number.isFinite(n));
  if (vals.length === 0) {
    return <span className="font-mono text-[11px] text-text-3">—</span>;
  }
  const series = vals.length === 1 ? [0, vals[0]] : [0, ...vals];
  const min = Math.min(...series, 0);
  const max = Math.max(...series, 0.5);
  const span = Math.max(max - min, 0.5);
  const pts = series.map((v, i) => [
    2 + (i / Math.max(series.length - 1, 1)) * 68,
    22 - ((v - min) / span) * 18,
  ]);
  const d = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  const last = series[series.length - 1];
  const color = last >= 0 ? "var(--bull)" : "var(--bear)";
  return (
    <svg viewBox="0 0 72 24" className="h-6 w-[72px] shrink-0 overflow-visible">
      <path d={d} fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r="2.2" fill={color} />
    </svg>
  );
}

function StrategyTableRow({
  strategy,
  onOpen,
  onDelete,
}: {
  strategy: StrategyCardBrief;
  onOpen: (id: string, tab: WorkspaceTab) => void;
  onDelete?: (strategy: StrategyCardBrief) => void;
}) {
  const { versionNo, passed, total, grand, pct, bt, backtests } = useStrategyMetrics(strategy.id);
  const open = (tab: WorkspaceTab) => (e: MouseEvent) => {
    e.stopPropagation();
    onOpen(strategy.id, tab);
  };
  const ret = bt?.total_return != null ? Number(bt.total_return) : null;
  const sharpe = bt?.sharpe_ratio != null ? Number(bt.sharpe_ratio) : null;
  const mdd = bt?.max_drawdown != null ? Number(bt.max_drawdown) : null;
  const tone = statusTone(strategy.status);

  return (
    <tr
      role="button"
      tabIndex={0}
      onClick={() => onOpen(strategy.id, "studio")}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen(strategy.id, "studio");
        }
      }}
      className="group cursor-pointer border-b border-border/60 transition-colors hover:bg-surface-hover/65"
    >
      {/* 策略名称 / 类型 */}
      <td className="py-3.5 pl-4 pr-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent-text transition-transform duration-150 group-hover:scale-105">
            <Cpu className="size-4" />
          </span>
          <div className="min-w-0">
            <div className="truncate text-[13.5px] font-semibold text-text transition-colors group-hover:text-accent-text">
              {strategy.name}
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-text-3">
              {TYPE_LABEL[strategy.strategy_type] ?? strategy.strategy_type}
            </div>
          </div>
        </div>
      </td>

      {/* 版本 & 状态 */}
      <td className="whitespace-nowrap px-3 py-3.5">
        <div className="flex items-center gap-2">
          <span className="rounded bg-surface px-1.5 py-0.5 font-mono text-[11px] font-medium text-text-2">
            v{versionNo}
          </span>
          <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium" style={{ color: tone }}>
            <span className="size-1.5 rounded-full" style={{ background: tone }} />
            {strategy.status}
          </span>
        </div>
      </td>

      {/* 就绪度 */}
      <td className="whitespace-nowrap px-3 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="h-1.5 w-20 overflow-hidden rounded-full bg-surface">
            <div
              className="h-full rounded-full transition-[width] duration-500"
              style={{
                width: `${pct}%`,
                background: pct >= 80 ? "var(--bull)" : "var(--accent)",
              }}
            />
          </div>
          <span className="tnum font-mono text-[11.5px] text-text-2">
            {passed}/{total}
          </span>
          {grand && (
            <span className="hidden text-[11px] text-text-3 2xl:inline">
              {GRAND_LABEL[grand] ?? grand}
            </span>
          )}
        </div>
      </td>

      {/* 走势 Sparkline */}
      <td className="px-3 py-3.5">
        <MiniReturnSpark backtests={backtests} />
      </td>

      {/* 最近回测收益 */}
      <td className="whitespace-nowrap px-3 py-3.5 text-right font-mono text-[13px] font-semibold">
        {ret != null ? (
          <span className={cn("tnum", ret >= 0 ? "text-bull" : "text-bear")}>
            {ret >= 0 ? "+" : ""}
            {ret.toFixed(2)}%
          </span>
        ) : (
          <span className="text-text-3">—</span>
        )}
      </td>

      {/* 夏普 */}
      <td className="whitespace-nowrap px-3 py-3.5 text-right font-mono text-[12.5px]">
        {sharpe != null ? (
          <span className="tnum text-text">{sharpe.toFixed(2)}</span>
        ) : (
          <span className="text-text-3">—</span>
        )}
      </td>

      {/* 最大回撤 */}
      <td className="whitespace-nowrap px-3 py-3.5 text-right font-mono text-[12.5px]">
        {mdd != null ? (
          <span className="tnum text-bear">{mdd.toFixed(1)}%</span>
        ) : (
          <span className="text-text-3">—</span>
        )}
      </td>

      {/* 快捷操作 */}
      <td className="whitespace-nowrap pl-3 pr-4 py-3.5 text-right">
        <div className="inline-flex items-center gap-0.5">
          <button
            type="button"
            onClick={open("canvas")}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] font-medium text-text-2 transition-colors hover:bg-surface hover:text-text"
          >
            <Cpu className="size-3.5" />
            画布
          </button>
          <button
            type="button"
            onClick={open("validation")}
            className="hidden items-center gap-1 rounded-md px-2 py-1 text-[11.5px] font-medium text-text-2 transition-colors hover:bg-surface hover:text-text xl:inline-flex"
          >
            <ShieldCheck className="size-3.5" />
            校验
          </button>
          <button
            type="button"
            onClick={open("backtest")}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] font-medium text-text-2 transition-colors hover:bg-surface hover:text-text"
          >
            <History className="size-3.5" />
            回测
          </button>
          <button
            type="button"
            onClick={open("dryrun")}
            className="hidden items-center gap-1 rounded-md px-2 py-1 text-[11.5px] font-medium text-text-2 transition-colors hover:bg-surface hover:text-text lg:inline-flex"
          >
            <PlayCircle className="size-3.5" />
            模拟
          </button>
          <button
            type="button"
            onClick={open("publish")}
            className="ml-1 inline-flex items-center gap-1 rounded-md bg-accent-soft px-2.5 py-1 text-[11.5px] font-semibold text-accent-text transition-colors hover:bg-accent/25"
          >
            <Rocket className="size-3" />
            发布
          </button>
          {onDelete && (
            <button
              type="button"
              aria-label={`删除策略 ${strategy.name}`}
              title="删除策略"
              onClick={(e) => {
                e.stopPropagation();
                onDelete(strategy);
              }}
              className="ml-0.5 inline-flex size-7 items-center justify-center rounded-md text-text-3 opacity-70 transition-colors hover:bg-bear/10 hover:text-bear group-hover:opacity-100"
            >
              <Trash2 className="size-3.5" />
            </button>
          )}
        </div>
      </td>
    </tr>
  );
}

function StrategyCard({
  strategy,
  onOpen,
  onDelete,
}: {
  strategy: StrategyCardBrief;
  onOpen: (id: string, tab: WorkspaceTab) => void;
  onDelete?: (strategy: StrategyCardBrief) => void;
}) {
  const { versionNo, passed, total, grand, pct, bt } = useStrategyMetrics(strategy.id);
  const open = (tab: WorkspaceTab) => (e: MouseEvent) => {
    e.stopPropagation();
    onOpen(strategy.id, tab);
  };
  const ret = bt?.total_return != null ? Number(bt.total_return) : null;
  const sharpe = bt?.sharpe_ratio != null ? Number(bt.sharpe_ratio) : null;
  const mdd = bt?.max_drawdown != null ? Number(bt.max_drawdown) : null;
  const tone = statusTone(strategy.status);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpen(strategy.id, "studio")}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen(strategy.id, "studio");
        }
      }}
      className="group flex h-full cursor-pointer flex-col rounded-xl border border-border bg-card p-4 transition-colors hover:border-accent/50 hover:bg-surface-hover/40"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-[14.5px] font-bold text-text group-hover:text-accent-text">
            {strategy.name}
          </div>
          <div className="mt-0.5 flex items-center gap-2 font-mono text-[11px] text-text-3">
            <span>{TYPE_LABEL[strategy.strategy_type] ?? strategy.strategy_type}</span>
            <span>·</span>
            <span>v{versionNo}</span>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium" style={{ color: tone }}>
            <span className="size-1.5 rounded-full" style={{ background: tone }} />
            {strategy.status}
          </span>
          {onDelete && (
            <button
              type="button"
              aria-label={`删除策略 ${strategy.name}`}
              title="删除策略"
              onClick={(e) => {
                e.stopPropagation();
                onDelete(strategy);
              }}
              className="flex size-7 items-center justify-center rounded-md text-text-3 transition-colors hover:bg-bear/10 hover:text-bear"
            >
              <Trash2 className="size-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* 3-metric inline row */}
      <div className="mt-4 grid grid-cols-3 divide-x divide-border border-y border-border/70 py-2.5">
        <div className="pr-2">
          <div className="text-[11px] text-text-3">收益</div>
          <div className={cn("tnum mt-0.5 font-mono text-[14px] font-bold", ret != null ? (ret >= 0 ? "text-bull" : "text-bear") : "text-text-3")}>
            {ret != null ? `${ret >= 0 ? "+" : ""}${ret.toFixed(1)}%` : "—"}
          </div>
        </div>
        <div className="px-3">
          <div className="text-[11px] text-text-3">Sharpe</div>
          <div className="tnum mt-0.5 font-mono text-[14px] font-semibold text-text">
            {sharpe != null ? sharpe.toFixed(2) : "—"}
          </div>
        </div>
        <div className="pl-3">
          <div className="text-[11px] text-text-3">回撤</div>
          <div className="tnum mt-0.5 font-mono text-[14px] font-semibold text-bear">
            {mdd != null ? `${mdd.toFixed(1)}%` : "—"}
          </div>
        </div>
      </div>

      {/* 就绪度 */}
      <div className="mt-3 flex items-center gap-2.5">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface">
          <div
            className="h-full rounded-full transition-[width] duration-500"
            style={{ width: `${pct}%`, background: pct >= 80 ? "var(--bull)" : "var(--accent)" }}
          />
        </div>
        <span className="tnum font-mono text-[11px] text-text-2">
          {passed}/{total}
          {grand ? ` · ${GRAND_LABEL[grand] ?? grand}` : ""}
        </span>
      </div>

      {/* 快捷操作 */}
      <div className="mt-auto flex items-center gap-1 pt-3.5">
        <button
          type="button"
          onClick={open("canvas")}
          className="rounded-md px-2 py-1 text-[11.5px] font-medium text-text-2 transition-colors hover:bg-surface hover:text-text"
        >
          画布
        </button>
        <button
          type="button"
          onClick={open("validation")}
          className="rounded-md px-2 py-1 text-[11.5px] font-medium text-text-2 transition-colors hover:bg-surface hover:text-text"
        >
          校验
        </button>
        <button
          type="button"
          onClick={open("backtest")}
          className="rounded-md px-2 py-1 text-[11.5px] font-medium text-text-2 transition-colors hover:bg-surface hover:text-text"
        >
          回测
        </button>
        <button
          type="button"
          onClick={open("dryrun")}
          className="rounded-md px-2 py-1 text-[11.5px] font-medium text-text-2 transition-colors hover:bg-surface hover:text-text"
        >
          模拟
        </button>
        <button
          type="button"
          onClick={open("publish")}
          className="ml-auto inline-flex items-center gap-1 rounded-md bg-accent-soft px-2.5 py-1 text-[11.5px] font-semibold text-accent-text transition-colors hover:bg-accent/25"
        >
          <Rocket className="size-3" />
          发布
        </button>
      </div>
    </div>
  );
}

export function StrategyCardGrid({
  strategies,
  viewMode = "table",
  onOpen,
  onDelete,
}: {
  strategies: StrategyCardBrief[];
  viewMode?: StrategyViewMode;
  onOpen: (id: string, tab: WorkspaceTab) => void;
  onDelete?: (strategy: StrategyCardBrief) => void;
}) {
  if (viewMode === "cards") {
    return (
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
        {strategies.map((s) => (
          <StrategyCard key={s.id} strategy={s} onOpen={onOpen} onDelete={onDelete} />
        ))}
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="border-b border-border bg-surface/50 text-[11px] font-medium text-text-3">
            <th className="py-2.5 pl-4 pr-3 font-medium">策略名称</th>
            <th className="px-3 py-2.5 font-medium">版本 / 状态</th>
            <th className="px-3 py-2.5 font-medium">准入就绪度</th>
            <th className="px-3 py-2.5 font-medium">回测走势</th>
            <th className="px-3 py-2.5 text-right font-medium">最近回测收益</th>
            <th className="px-3 py-2.5 text-right font-medium">Sharpe</th>
            <th className="px-3 py-2.5 text-right font-medium">最大回撤</th>
            <th className="pl-3 pr-4 py-2.5 text-right font-medium">快捷操作</th>
          </tr>
        </thead>
        <tbody>
          {strategies.map((s) => (
            <StrategyTableRow key={s.id} strategy={s} onOpen={onOpen} onDelete={onDelete} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
