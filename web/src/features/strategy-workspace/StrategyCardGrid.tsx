import { useId, type MouseEvent } from "react";
import { motion } from "motion/react";
import { Cpu, History, PlayCircle, Rocket, Trash2 } from "lucide-react";
import { CyberDepthCard } from "@/components/shell/CyberDepthCard";
import { useStrategyWorkspace } from "@/lib/hooks";
import { statusTone } from "@/lib/statusTone";
import { useTheme } from "@/theme/ThemeProvider";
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
  rule_dsl: "可视化规则",
  python: "Python 策略",
  freqtrade: "Freqtrade",
};

const STATUS_LABEL: Record<string, string> = {
  draft: "草稿",
  active: "运行中",
  paper: "模拟观察中",
  live: "实盘运行",
  archived: "已归档",
};

function summarizeDslBrief(dsl: Record<string, unknown> | undefined): string {
  if (!dsl) return "点击进入研究台配置规则与回测";
  const meta = dsl.metadata as Record<string, unknown> | undefined;
  if (meta?.description && String(meta.description).trim()) {
    return String(meta.description).trim();
  }
  const univ = dsl.universe as Record<string, unknown> | undefined;
  const tf = String(dsl.timeframe ?? "1d");
  const syms = Array.isArray(dsl.symbols) ? dsl.symbols.length : 0;
  if (univ?.mode === "dynamic_screener") {
    return `动态选股池 Top-${String(univ.top_k ?? 10)}，周期 ${tf}，支持一键历史回测`;
  }
  return syms > 0 ? `覆盖 ${syms} 只标的（${tf} 周期），支持参数微调与历史回测` : "规则已就绪，点击进入研究台运行回测";
}

function useStrategyMetrics(strategyId: string) {
  const { data: ws } = useStrategyWorkspace(strategyId);
  const w = ws as Record<string, unknown> | undefined;
  const versions = (w?.versions as Record<string, unknown>[] | undefined) ?? [];
  const latest = versions[0];
  const dsl = (latest?.rule_dsl as Record<string, unknown> | undefined) ?? undefined;
  const readiness = w?.readiness as Record<string, unknown> | undefined;
  const passed = Number(readiness?.passed_count ?? 0);
  const total = Number(readiness?.total ?? 11);
  const grand = String(readiness?.grand_status ?? "");
  const backtests = (w?.recent_backtests as Record<string, unknown>[] | undefined) ?? [];
  const bt = backtests[0];
  const versionNo = latest ? String(latest.version_no ?? "1") : "1";
  const pct = total > 0 ? Math.round((passed / total) * 100) : 0;
  return { versionNo, passed, total, grand, pct, bt, backtests, dsl };
}

function MiniReturnSpark({
  backtests,
  wide = false,
}: {
  backtests: Record<string, unknown>[];
  wide?: boolean;
}) {
  const uid = useId().replace(/:/g, "");
  const vals = [...backtests]
    .slice(0, 10)
    .reverse()
    .map((b) => Number(b.total_return ?? 0))
    .filter((n) => Number.isFinite(n));
  if (vals.length === 0) {
    return (
      <div className={cn("flex items-center text-[11.5px] text-text-3", wide ? "h-11" : "h-6")}>
        —
      </div>
    );
  }
  const series = vals.length === 1 ? [0, vals[0]] : [0, ...vals];
  const min = Math.min(...series, 0);
  const max = Math.max(...series, 0.5);
  const span = Math.max(max - min, 0.5);
  const w = wide ? 116 : 76;
  const h = wide ? 44 : 24;
  const pts = series.map((v, i) => [
    2 + (i / Math.max(series.length - 1, 1)) * (w - 4),
    h - 4 - ((v - min) / span) * (h - 8),
  ]);
  const line = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  const area = `${line} L ${pts[pts.length - 1][0].toFixed(1)},${h} L ${pts[0][0].toFixed(1)},${h} Z`;
  const last = series[series.length - 1];
  const color = last >= 0 ? "var(--bull)" : "var(--bear)";

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={cn("shrink-0 overflow-visible", wide ? "h-11 w-[116px]" : "h-6 w-[76px]")}>
      <defs>
        <linearGradient id={`spark-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.22" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      {wide && <path d={area} fill={`url(#spark-${uid})`} />}
      <path d={line} fill="none" stroke={color} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r="2.8" fill={color} />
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
      className="group cursor-pointer border-b border-border transition-colors hover:bg-surface/65 last:border-b-0"
    >
      <td className="py-4 pl-5 pr-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-text">
            <Cpu className="size-4" />
          </span>
          <div className="min-w-0">
            <div className="truncate font-display text-[14px] font-semibold text-text group-hover:text-accent-text">
              {strategy.name}
            </div>
            <div className="mt-0.5 text-[12px] text-text-3">
              {TYPE_LABEL[strategy.strategy_type] ?? strategy.strategy_type} · v{versionNo}
            </div>
          </div>
        </div>
      </td>

      <td className="whitespace-nowrap px-3 py-4">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-surface px-2.5 py-1 text-[12px] font-medium text-text-2">
          <span className="size-1.5 rounded-full" style={{ background: tone }} />
          {STATUS_LABEL[strategy.status] ?? strategy.status}
        </span>
      </td>

      <td className="whitespace-nowrap px-3 py-4">
        <div className="flex items-center gap-2.5">
          <div className="h-1.5 w-20 overflow-hidden rounded-full bg-surface-2">
            <div
              className="h-full rounded-full transition-[width] duration-500"
              style={{
                width: `${pct}%`,
                background: pct >= 80 ? "var(--bull)" : "var(--accent)",
              }}
            />
          </div>
          <span className="tnum font-mono text-[12px] font-medium text-text-2">
            {passed}/{total}
          </span>
          {grand && (
            <span className="hidden text-[12px] text-text-3 2xl:inline">
              {GRAND_LABEL[grand] ?? grand}
            </span>
          )}
        </div>
      </td>

      <td className="px-3 py-4">
        <MiniReturnSpark backtests={backtests} />
      </td>

      <td className="whitespace-nowrap px-3 py-4 text-right font-display text-[14.5px] font-bold">
        {ret != null ? (
          <span className={cn("tnum", ret >= 0 ? "text-bull" : "text-bear")}>
            {ret >= 0 ? "+" : ""}
            {ret.toFixed(2)}%
          </span>
        ) : (
          <span className="text-[12.5px] font-medium text-accent-text">去回测</span>
        )}
      </td>

      <td className="whitespace-nowrap px-3 py-4 text-right font-mono text-[13px] font-medium">
        {sharpe != null ? (
          <span className="tnum text-text">{sharpe.toFixed(2)}</span>
        ) : (
          <span className="text-text-3">—</span>
        )}
      </td>

      <td className="whitespace-nowrap px-3 py-4 text-right font-mono text-[13px] font-medium">
        {mdd != null ? (
          <span className="tnum text-bear">{mdd.toFixed(1)}%</span>
        ) : (
          <span className="text-text-3">—</span>
        )}
      </td>

      <td className="whitespace-nowrap py-4 pl-3 pr-5 text-right">
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={open("canvas")}
            className="rounded-full px-2.5 py-1 text-[12px] font-medium text-text-2 hover:bg-surface hover:text-text"
          >
            画布
          </button>
          <button
            type="button"
            onClick={open("backtest")}
            className="rounded-[6px] px-2.5 py-1 font-display text-[11.5px] font-semibold text-text-2 hover:bg-surface hover:text-text"
          >
            回测
          </button>
          <button
            type="button"
            onClick={open("publish")}
            className="rounded-[6px] bg-accent-soft px-2.5 py-1 font-display text-[11.5px] font-bold text-accent-text hover:bg-accent hover:text-on-accent"
          >
            上线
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
              className="ml-0.5 inline-flex size-7 items-center justify-center rounded-full text-text-3 opacity-60 hover:bg-bear-soft hover:text-bear group-hover:opacity-100"
            >
              <Trash2 className="size-3.5" />
            </button>
          )}
        </div>
      </td>
    </tr>
  );
}

/**
 * Coinbase Consumer × Wealthfront Pure-White Strategy Card
 * 20px radius, Plus Jakarta Sans display return, gradient sparkline, friendly zero-backtest state.
 */
function StrategyCard({
  strategy,
  onOpen,
  onDelete,
}: {
  strategy: StrategyCardBrief;
  onOpen: (id: string, tab: WorkspaceTab) => void;
  onDelete?: (strategy: StrategyCardBrief) => void;
}) {
  const { isCyber } = useTheme();
  const { versionNo, passed, total, grand, pct, bt, backtests, dsl } = useStrategyMetrics(strategy.id);
  const open = (tab: WorkspaceTab) => (e: MouseEvent) => {
    e.stopPropagation();
    onOpen(strategy.id, tab);
  };
  const ret = bt?.total_return != null ? Number(bt.total_return) : null;
  const sharpe = bt?.sharpe_ratio != null ? Number(bt.sharpe_ratio) : null;
  const mdd = bt?.max_drawdown != null ? Number(bt.max_drawdown) : null;
  const tone = statusTone(strategy.status);

  const cardInner = (
    <>
      {/* Card Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="truncate font-display text-[16px] font-extrabold tracking-tight text-text transition-colors group-hover:text-accent-text">
            {strategy.name}
          </div>
          <div className="mt-1 flex items-center gap-2 font-mono text-[11px] text-text-3">
            <span>{TYPE_LABEL[strategy.strategy_type] ?? strategy.strategy_type}</span>
            <span className="rounded-[5px] border border-border bg-surface px-1.5 py-0.5 text-[10.5px] font-semibold text-text-2">
              v{versionNo}
            </span>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <span className="inline-flex items-center gap-1.5 rounded-[6px] border border-border bg-surface px-2 py-0.5 font-mono text-[10.5px] font-semibold text-text-2">
            <span className="size-1.5 rounded-full" style={{ background: tone }} />
            {STATUS_LABEL[strategy.status] ?? strategy.status}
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
              className="flex size-7 items-center justify-center rounded-[6px] text-text-3 opacity-0 transition-opacity hover:bg-bear-soft hover:text-bear group-hover:opacity-100"
            >
              <Trash2 className="size-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Main Performance Body OR Friendly Cold-Start Preview */}
      {ret != null ? (
        <>
          <div className="mt-5 flex items-end justify-between gap-3">
            <div>
              <div className="volt-eyebrow">最近历史回测收益</div>
              <div
                className={cn(
                  "tnum mt-1.5 font-display text-[34px] font-extrabold leading-none tracking-[-0.04em]",
                  ret >= 0 ? "text-bull" : "text-bear"
                )}
              >
                {ret >= 0 ? "+" : ""}
                {ret.toFixed(2)}%
              </div>
            </div>
            <MiniReturnSpark backtests={backtests} wide />
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 rounded-[10px] border border-border bg-surface px-3.5 py-2.5">
            <div>
              <div className="volt-eyebrow">夏普比率</div>
              <div className="tnum mt-1 font-display text-[15px] font-extrabold text-accent-text">
                {sharpe != null ? sharpe.toFixed(2) : "—"}
              </div>
            </div>
            <div>
              <div className="volt-eyebrow">最大回撤</div>
              <div className="tnum mt-1 font-display text-[15px] font-extrabold text-bear">
                {mdd != null ? `${mdd.toFixed(1)}%` : "—"}
              </div>
            </div>
          </div>
        </>
      ) : (
        <div className="mt-5 flex flex-1 flex-col justify-between rounded-[10px] border border-dashed border-border bg-surface p-4">
          <div className="text-[12.5px] leading-relaxed text-text-2 line-clamp-2">
            {summarizeDslBrief(dsl)}
          </div>
          <div className="mt-3 flex items-center justify-between">
            <span className="font-mono text-[11px] font-medium text-text-3">尚未生成收益曲线</span>
            <span
              onClick={open("backtest")}
              className="inline-flex items-center gap-1 rounded-[8px] bg-accent px-3 py-1 font-display text-[11.5px] font-bold text-on-accent transition hover:bg-accent-light"
            >
              <History className="size-3.5" />
              立即试跑
            </span>
          </div>
        </div>
      )}

      {/* VOLT Electric Readiness Bar */}
      <div className="mt-4 flex items-center gap-3">
        <div className="volt-bar flex-1">
          <i className="volt-bar-fill" style={{ width: `${Math.max(4, pct)}%` }} />
        </div>
        <span className="tnum font-mono text-[11px] font-semibold text-text-2">
          {passed}/{total}
          {grand ? ` · ${GRAND_LABEL[grand] ?? grand}` : ""}
        </span>
      </div>

      {/* VOLT Sharp Footer Actions */}
      <div className="mt-4 flex items-center justify-between border-t border-border pt-3.5">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={open("canvas")}
            className="inline-flex items-center gap-1 rounded-[7px] px-2.5 py-1 font-display text-[12px] font-semibold text-text-2 hover:bg-surface hover:text-text"
          >
            <Cpu className="size-3.5" />
            画布
          </button>
          <button
            type="button"
            onClick={open("dryrun")}
            className="inline-flex items-center gap-1 rounded-[7px] px-2.5 py-1 font-display text-[12px] font-semibold text-text-2 hover:bg-surface hover:text-text"
          >
            <PlayCircle className="size-3.5" />
            模拟
          </button>
        </div>
        <button
          type="button"
          onClick={open("publish")}
          className="cyber-ghost-btn inline-flex items-center gap-1 rounded-[8px] border border-border bg-surface px-3 py-1 font-display text-[11.5px] font-bold text-text transition hover:border-accent hover:bg-accent hover:text-on-accent"
        >
          <Rocket className="size-3" />
          上线中心
        </button>
      </div>
    </>
  );

  if (isCyber) {
    return (
      <CyberDepthCard
        role="button"
        tabIndex={0}
        tilt
        maxRotation={2.8}
        sheen
        onClick={() => onOpen(strategy.id, "studio")}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onOpen(strategy.id, "studio");
          }
        }}
        className="quant-card quant-card-interactive group flex h-full cursor-pointer flex-col rounded-[8px] p-5 font-sans"
      >
        {cardInner}
      </CyberDepthCard>
    );
  }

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
      className="quant-card quant-card-interactive group flex h-full cursor-pointer flex-col rounded-[14px] p-5 font-sans"
    >
      {cardInner}
    </div>
  );
}

export function StrategyCardGrid({
  strategies,
  viewMode = "cards",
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
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {strategies.map((s, idx) => (
          <motion.div
            key={s.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, delay: Math.min(idx, 8) * 0.025, ease: [0.22, 1, 0.36, 1] }}
            className="h-full"
          >
            <StrategyCard strategy={s} onOpen={onOpen} onDelete={onDelete} />
          </motion.div>
        ))}
      </div>
    );
  }

  return (
    <div className="quant-card overflow-x-auto rounded-2xl">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="border-b border-border bg-surface/65 text-[12px] font-medium text-text-3">
            <th className="py-3.5 pl-5 pr-3 font-medium">策略名称</th>
            <th className="px-3 py-3.5 font-medium">状态</th>
            <th className="px-3 py-3.5 font-medium">实盘准入</th>
            <th className="px-3 py-3.5 font-medium">历史走势</th>
            <th className="px-3 py-3.5 text-right font-medium">最近回测收益</th>
            <th className="px-3 py-3.5 text-right font-medium">夏普比率</th>
            <th className="px-3 py-3.5 text-right font-medium">最大回撤</th>
            <th className="py-3.5 pl-3 pr-5 text-right font-medium">操作</th>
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
