import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, History, PlayCircle, Plus, Radar, RefreshCcw, Search, ShieldCheck, TrendingDown, TrendingUp } from "lucide-react";
import { api } from "@/lib/api";
import { backtestRequestBody } from "@/lib/backtest-request";
import Counter from "@/components/Counter";
import HoldButton from "@/components/HoldButton";
import LatticeLoader from "@/components/LatticeLoader";
import RubberSegment from "@/components/RubberSegment";
import SpecularButton from "@/components/SpecularButton";
import { ObsidianModal } from "@/components/shell/ObsidianModal";
import { VoltCard } from "@/components/shell/VoltCard";
import { EmptyState } from "@/components/shell/EmptyState";
import { VoltButton } from "@/components/shell/VoltButton";
import { VoltSelect } from "@/components/shell/VoltSelect";
import { FadeIn } from "@/components/effects/FadeIn";
import {
  useBacktestDetail,
  useRunUniverseBacktest,
  useStopDryRun,
  useStrategyRuns,
  useSyncDryRun,
} from "@/lib/hooks";
import { MARKET_LIST, sectorsForMarket, useMarketScope } from "@/lib/market";
import { useThesisStore } from "@/lib/thesisStore";
import { useToast } from "@/lib/toast";
import { useZenMode } from "@/lib/zen";
import { cn } from "@/lib/utils";


const TABS = [
  { id: "all", label: "全部" },
  { id: "backtest", label: "回测" },
  { id: "dryrun", label: "模拟" },
] as const;

function statusTone(s: string): string {
  const k = s.toLowerCase();
  if (k === "running") return "var(--bull)";
  if (k === "stopped" || k === "finished" || k === "completed") return "var(--text-3)";
  if (k === "failed" || k === "error") return "var(--bear)";
  return "var(--warn)";
}

interface StrategyBrief {
  id: string;
  name: string;
}

interface BacktestRow {
  id: number;
  status: string;
  symbols: string[];
  start_date: string;
  end_date: string;
  total_trades: number;
  win_rate: number;
  total_return: number;
  created_at: string | null;
  error_message?: string | null;
}

interface DemoProcess {
  reachable: boolean;
  state: string;
  strategy: string | null;
  timeframe: string | null;
  trading_mode: string | null;
  dry_run: boolean | null;
  venue: string;
  stake_currency: string | null;
  stake_amount: string | null;
  max_open_trades: number | null;
  open_trades: number;
  closed_trades: number;
  total: number | null;
  balances: { currency: string; balance: number }[];
}

function asPercent(value: number | null | undefined): string {
  if (value == null || Number.isNaN(Number(value))) return "—";
  const pct = Number(value);
  return `${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%`;
}

function asWinRate(value: number | null | undefined, isRatio = false): string {
  if (value == null || Number.isNaN(Number(value))) return "—";
  const n = Number(value);
  const pct = isRatio ? n * 100 : n;
  return `${pct.toFixed(1)}%`;
}

function asProfitFactor(value: number | null | undefined): string {
  if (value == null) return "∞";
  const n = Number(value);
  if (Number.isNaN(n)) return "—";
  return n.toFixed(2);
}

const RUN_LABEL: Record<string, string> = {
  running: "进行中",
  pending: "排队",
  completed: "完成",
  failed: "失败",
  stopped: "已停止",
};

/** 新建运行弹窗(有策略→表单;无策略→引导) */
function NewRunDialog({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const { market, meta } = useMarketScope();
  const watchSymbols = meta.watchSymbols;
  const { data: strategies } = useQuery({
    queryKey: ["strategies", "list"],
    queryFn: () => api.get<StrategyBrief[]>("/api/v2/strategies"),
    select: (d) => (Array.isArray(d) ? d : []),
  });
  const [strategyId, setStrategyId] = useState("");
  const [symbol, setSymbol] = useState(() => watchSymbols.slice(0, 3).join(", "));
  const [capital, setCapital] = useState("10000");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSymbol(watchSymbols.slice(0, 3).join(", "));
  }, [market, watchSymbols]);

  const hasStrategies = (strategies ?? []).length > 0;

  const submit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const parsedSymbols = symbol
        .split(/[,\s]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const versions = await api.get<Array<{ id: string; version_no?: number; rule_dsl?: Record<string, unknown> }>>(
        `/api/v2/strategies/${strategyId}/versions`
      );
      const list = Array.isArray(versions) ? versions : [];
      if (list.length === 0) {
        throw new Error("该策略还没有可回测的版本,请先在策略工坊保存一个策略规则版本");
      }
      const latest = [...list].sort((a, b) => (b.version_no ?? 0) - (a.version_no ?? 0))[0];
      if (!latest.rule_dsl) {
        throw new Error("该版本没有规则，先在策略工坊保存。");
      }
      await api.post("/api/v2/backtest", backtestRequestBody({
        dsl: latest.rule_dsl,
        strategyVersionId: latest.id,
        symbols: parsedSymbols.length > 0 ? parsedSymbols : watchSymbols.slice(0, 3),
        initialCapital: parseFloat(capital) || 10000,
      }));
      onCreated();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "创建失败");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ObsidianModal
      open
      onClose={onClose}
      tone="amber"
      maxWidth="max-w-[460px]"
      eyebrow="BACKTEST RUNNER"
      title="新建回测运行"
      subtitle="从已创建策略生成样本外历史回测队列。"
    >
      {!hasStrategies ? (
        <EmptyState
          compact
          icon={<PlayCircle />}
          title="暂无可选策略"
          description="先在策略工坊创建策略并保存策略规则版本,然后回到这里发起回测或模拟。"
          action={
            <Link to="/strategy">
              <VoltButton size="md">去策略工坊</VoltButton>
            </Link>
          }
        />
      ) : (
        <div className="space-y-4">
          <div>
            <div className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-text-3">策略</div>
            <VoltSelect
              label="选择策略"
              value={strategyId}
              onChange={setStrategyId}
              options={strategies!.map((s) => ({ value: s.id, label: s.name }))}
            />
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.08em] text-text-3">
              <span>标的 / 多标的篮子 ({meta.shortLabel} · 逗号分隔)</span>
              <span>{meta.settlement}</span>
            </div>
            <input
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
              className="w-full rounded-lg border border-border bg-surface px-3 py-2.5 font-mono text-[13px] font-semibold text-text outline-none focus:border-accent"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setSymbol(watchSymbols.slice(0, 5).join(", "))}
                className="rounded-md border border-accent/45 bg-accent-soft px-2 py-0.5 font-mono text-[10.5px] font-semibold text-accent-text"
              >
                全选代表标的 ({Math.min(5, watchSymbols.length)})
              </button>
              {watchSymbols.slice(0, 5).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSymbol(s)}
                  className={cn(
                    "rounded-md border px-2 py-0.5 font-mono text-[10.5px] transition",
                    symbol === s
                      ? "border-accent bg-accent-soft text-accent-text"
                      : "border-border bg-surface text-text-2 hover:text-text"
                  )}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-text-3">初始资金 (USDT)</div>
            <input
              value={capital}
              onChange={(e) => setCapital(e.target.value)}
              inputMode="decimal"
              className="tnum w-full rounded-lg border border-border bg-surface px-3 py-2.5 font-mono text-[13px] font-semibold text-text outline-none focus:border-accent"
            />
          </div>
          {error && (
            <div className="rounded-lg bg-bear/10 px-3 py-2 font-mono text-[11.5px] text-bear">{error}</div>
          )}
          <SpecularButton
            size="sm"
            tint="#e5a93c"
            tintOpacity={0.32}
            onClick={submit}
            disabled={!strategyId || submitting}
            className="w-full"
          >
            {submitting ? "创建中…" : "创建并运行"}
          </SpecularButton>
        </div>
      )}
    </ObsidianModal>
  );
}

/** 全市场动态选币 & 扫描事件回放回测弹窗 */
function UniverseBacktestDialog({
  onClose,
  onCompleted,
  initialMarket,
  initialSector,
  initialSymbols,
}: {
  onClose: () => void;
  onCompleted: (backtestId: number | null) => void;
  initialMarket?: string;
  initialSector?: string;
  initialSymbols?: string[];
}) {
  const { notify } = useToast();
  const { market } = useMarketScope();
  const { demoMode, excludedSymbols } = useThesisStore();
  const { data: strategies } = useQuery({
    queryKey: ["strategies", "list"],
    queryFn: () => api.get<StrategyBrief[]>("/api/v2/strategies"),
    select: (d) => (Array.isArray(d) ? d : []),
  });
  const universeMut = useRunUniverseBacktest();
  const [strategyId, setStrategyId] = useState("");
  const [targetMarket, setTargetMarket] = useState(initialMarket || market || "crypto");
  const [targetSector, setTargetSector] = useState(initialSector || "all");
  const [mode, setMode] = useState<"dynamic_screener" | "scanner_replay">("dynamic_screener");
  const [rankBy, setRankBy] = useState("volume_surge");
  const [topK, setTopK] = useState("8");
  const [rebalance, setRebalance] = useState("4h");
  const [maxOpenTrades, setMaxOpenTrades] = useState("5");
  const [capital, setCapital] = useState("10000");
  const [allowOffline, setAllowOffline] = useState(() => demoMode);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Auto-fill market / mode / factor / rebalance defaults when binding a strategy DSL
  useEffect(() => {
    if (!strategyId) return;
    let cancelled = false;
    api
      .get<Array<{ id: string; version_no?: number; rule_dsl?: Record<string, unknown> }>>(
        `/api/v2/strategies/${strategyId}/versions`,
      )
      .then((versions) => {
        if (cancelled) return;
        const latest = [...(Array.isArray(versions) ? versions : [])].sort(
          (a, b) => (b.version_no ?? 0) - (a.version_no ?? 0),
        )[0];
        const u = (latest?.rule_dsl?.universe ?? {}) as Record<string, unknown>;
        if (u.market_id) setTargetMarket(String(u.market_id));
        if (u.sector_id) setTargetSector(String(u.sector_id));
        if (u.mode === "dynamic_screener" || u.mode === "scanner_replay") setMode(u.mode);
        if (u.rank_by) setRankBy(String(u.rank_by));
        if (u.top_k != null) setTopK(String(u.top_k));
        if (u.rebalance_interval) setRebalance(String(u.rebalance_interval));
        if (u.max_open_trades != null) setMaxOpenTrades(String(u.max_open_trades));
      })
      .catch(() => {
        // Keep current form values if lookup fails
      });
    return () => {
      cancelled = true;
    };
  }, [strategyId]);

  const sectorChoices = useMemo(
    () => sectorsForMarket(targetMarket as import("@/lib/market").MarketScopeId),
    [targetMarket]
  );

  const submit = async () => {
    setError(null);
    try {
      let dsl: Record<string, unknown> | undefined;
      let versionId: string | undefined;
      if (strategyId) {
        const versions = await api.get<Array<{ id: string; version_no?: number; rule_dsl?: Record<string, unknown> }>>(
          `/api/v2/strategies/${strategyId}/versions`,
        );
        const latest = [...(Array.isArray(versions) ? versions : [])].sort(
          (a, b) => (b.version_no ?? 0) - (a.version_no ?? 0),
        )[0];
        if (latest?.rule_dsl) {
          dsl = {
            ...latest.rule_dsl,
            universe: {
              ...((latest.rule_dsl.universe as Record<string, unknown> | undefined) ?? {}),
              filters: {
                ...(((latest.rule_dsl.universe as Record<string, unknown> | undefined)?.filters as Record<string, unknown> | undefined) ?? {}),
                quote_asset: ({ all: "*", crypto: "USDT", a_share: "CNY", us_stock: "USD", hk_stock: "HKD" }[targetMarket] ?? "*"),
              },
              mode,
              market_id: targetMarket,
              sector_id: targetSector,
              rank_by: rankBy,
              top_k: Math.max(1, parseInt(topK, 10) || 8),
              rebalance_interval: rebalance,
              max_open_trades: Math.max(1, parseInt(maxOpenTrades, 10) || 5),
            },
          };
          versionId = latest.id;
        }
      }
      const quoteByMarket: Record<string, string> = {
        all: "*",
        crypto: "USDT",
        a_share: "CNY",
        us_stock: "USD",
        hk_stock: "HKD",
      };
      const filteredInitial =
        initialSymbols &&
        initialSymbols.length >= 2 &&
        targetMarket === (initialMarket || market || "crypto") &&
        targetSector === (initialSector || "all")
          ? initialSymbols.filter((s) => !excludedSymbols.includes(s))
          : undefined;
      const effCapital = Math.max(100, parseFloat(capital) || 100000);
      const effSlots = Math.max(1, parseInt(maxOpenTrades, 10) || 5);
      const effStake = Math.round(((effCapital * 0.99) / effSlots) * 100) / 100;
      const res = await universeMut.mutateAsync({
        strategy_version_id: versionId,
        dsl,
        mode,
        market_id: targetMarket,
        sector_id: targetSector,
        quote_asset: quoteByMarket[targetMarket] ?? "*",
        symbols: filteredInitial && filteredInitial.length >= 2 ? filteredInitial : undefined,
        rank_by: rankBy,
        top_k: Math.max(1, parseInt(topK, 10) || 8),
        rebalance_interval: rebalance,
        max_open_trades: effSlots,
        initial_capital: effCapital,
        stake_amount: effStake,
        allow_offline_benchmark: allowOffline,
        persist: true,
      });
      notify(
        res.data_source_mode === "offline_benchmark"
          ? "全市场回测完成（离线合成基准）"
          : "全市场 / 行业组合回测完成",
        `数据源: ${res.data_source_mode} · 扫描 ${res.universe_symbols.length} 标的 · 总交易 ${String(res.metrics.total_trades ?? 0)} 笔 · 收益 ${Number(res.metrics.total_return ?? 0).toFixed(2)}%`,
        res.data_source_mode === "offline_benchmark" ? "amber" : "bull",
      );
      onCompleted(res.backtest_run_id);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "全市场回测运行失败");
    }
  };

  return (
    <ObsidianModal
      open
      onClose={onClose}
      tone="amber"
      maxWidth="max-w-[580px]"
      eyebrow="UNIVERSE & SECTOR PORTFOLIO BACKTEST"
      title="全市场 & 行业板块组合回测"
      subtitle="按市场/行业截面因子周期轮动 Top-K 标的，在共享资金池与并发持仓上限下验证策略整体表现。"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <div className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-text-3">目标市场</div>
            <select
              aria-label="目标市场"
              value={targetMarket}
              onChange={(e) => {
                setTargetMarket(e.target.value);
                setTargetSector("all");
              }}
              className="h-[39px] w-full rounded-lg border border-border bg-surface px-2.5 font-mono text-[12.5px] font-semibold text-text outline-none focus:border-accent"
            >
              {MARKET_LIST.map((m) => (
                <option key={m.id} value={m.id} className="bg-card text-text">
                  {m.label} ({m.shortLabel})
                </option>
              ))}
            </select>
          </div>
          <div>
            <div className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-text-3">行业 / 赛道范围</div>
            <select
              aria-label="行业赛道范围"
              value={targetSector}
              onChange={(e) => setTargetSector(e.target.value)}
              className="h-[39px] w-full rounded-lg border border-border bg-surface px-2.5 font-mono text-[12.5px] font-semibold text-text outline-none focus:border-accent"
            >
              <option value="all" className="bg-card text-text">
                全部行业 ({sectorChoices.length} 个赛道)
              </option>
              {sectorChoices.map((s) => (
                <option key={s.id} value={s.id} className="bg-card text-text">
                  {s.name} ({s.tickers.length} 标的)
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <div className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-text-3">测试模式</div>
          <RubberSegment
            items={[
              { value: "dynamic_screener", label: "动态标的池 Walk-Forward" },
              { value: "scanner_replay", label: "扫描事件触发回放" },
            ]}
            value={mode}
            onChange={(v) => setMode(v as "dynamic_screener" | "scanner_replay")}
            size="sm"
            trackColor="var(--surface)"
            thumbColor="var(--accent)"
            textColor="var(--text-2)"
            activeTextColor="var(--on-accent)"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <div className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-text-3">选币排序因子</div>
            <VoltSelect
              label="选币因子"
              value={rankBy}
              onChange={setRankBy}
              options={[
                { value: "low_vol_quality_momentum", label: "低波质量动量 (Q-Mom)" },
                { value: "momentum", label: "动量趋势 (Momentum)" },
                { value: "volume_surge", label: "放量突破 (Volume Surge)" },
                { value: "rs_leaders", label: "相对强弱 (RS Leaders)" },
                { value: "oversold_reversal", label: "超卖插针反抽" },
                { value: "composite", label: "全市场多因子共振" },
              ]}
            />
          </div>
          <div>
            <div className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-text-3">绑定策略 DSL (可选)</div>
            <VoltSelect
              label="使用内置通用规则"
              value={strategyId}
              onChange={setStrategyId}
              options={[
                { value: "", label: "内置全市场扫描验证规则" },
                ...(strategies ?? []).map((s) => ({ value: s.id, label: s.name })),
              ]}
            />
          </div>
        </div>

        <div className="rounded-lg border border-border bg-surface/50 px-3 py-2">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="flex w-full items-center justify-between text-left font-mono text-[11px] font-semibold text-text-2 hover:text-text"
          >
            <span>
              高级参数 · Top-{topK} / {rebalance} / 持仓≤{maxOpenTrades} / 资金 {capital}
            </span>
            <span className="text-accent-text">{showAdvanced ? "收起 ▲" : "展开调整 ▼"}</span>
          </button>
          {showAdvanced && (
            <div className="mt-3 space-y-3 border-t border-border pt-3">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <div className="mb-1 font-mono text-[10px] text-text-3">窗口池 Top-K</div>
                  <input
                    value={topK}
                    onChange={(e) => setTopK(e.target.value)}
                    className="tnum w-full rounded-lg border border-border bg-surface px-2.5 py-2 font-mono text-[12.5px] font-semibold text-text outline-none focus:border-accent/60"
                  />
                </div>
                <div>
                  <div className="mb-1 font-mono text-[10px] text-text-3">换仓周期</div>
                  <select
                    value={rebalance}
                    onChange={(e) => setRebalance(e.target.value)}
                    aria-label="换仓周期"
                    className="h-[39px] w-full rounded-lg border border-border bg-surface px-2.5 font-mono text-[12.5px] font-semibold text-text outline-none focus:border-accent/60"
                  >
                    <option value="1h">1h</option>
                    <option value="4h">4h</option>
                    <option value="12h">12h</option>
                    <option value="1d">1d</option>
                    <option value="1w">1w</option>
                    <option value="1M">1M</option>
                  </select>
                </div>
                <div>
                  <div className="mb-1 font-mono text-[10px] text-text-3">并发持仓上限</div>
                  <input
                    value={maxOpenTrades}
                    onChange={(e) => setMaxOpenTrades(e.target.value)}
                    className="tnum w-full rounded-lg border border-border bg-surface px-2.5 py-2 font-mono text-[12.5px] font-semibold text-text outline-none focus:border-accent/60"
                  />
                </div>
                <div>
                  <div className="mb-1 font-mono text-[10px] text-text-3">组合资金 (U)</div>
                  <input
                    value={capital}
                    onChange={(e) => setCapital(e.target.value)}
                    className="tnum w-full rounded-lg border border-border bg-surface px-2.5 py-2 font-mono text-[12.5px] font-semibold text-text outline-none focus:border-accent/60"
                  />
                </div>
              </div>
              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-xs text-text-2">
                <input
                  type="checkbox"
                  checked={allowOffline}
                  onChange={(e) => setAllowOffline(e.target.checked)}
                  className="accent-[#e5a93c]"
                />
                <span>当交易所 K 线未联通时允许使用多体制离线验证集（结果显式标注来源）</span>
              </label>
            </div>
          )}
        </div>

        {error && (
          <div className="rounded-lg bg-bear/10 px-3 py-2 font-mono text-[11.5px] text-bear">{error}</div>
        )}

        <SpecularButton
          size="sm"
          tint="#e5a93c"
          tintOpacity={0.32}
          onClick={submit}
          disabled={universeMut.isPending}
          className="w-full"
        >
          {universeMut.isPending ? "全市场回测计算中…" : "运行全市场组合回测"}
        </SpecularButton>
      </div>
    </ObsidianModal>
  );
}

function ProcessStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border bg-surface px-3 py-2">
      <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-text-3">{label}</div>
      <div className="mt-1 font-mono text-[13px] font-semibold text-text">{value}</div>
    </div>
  );
}

export default function BacktestSimulationPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { notify } = useToast();
  const { zenMode } = useZenMode();
  const { market } = useMarketScope();
  const queryClient = useQueryClient();
  const { data: runs } = useStrategyRuns();
  const syncDryRun = useSyncDryRun();
  const stopDryRun = useStopDryRun();
  const { data: backtests } = useQuery({
    queryKey: ["backtest", "list"],
    queryFn: () => api.get<BacktestRow[]>("/api/v2/backtest?summary=true&limit=50"),
    refetchInterval: (query) => {
      const rows = query.state.data ?? [];
      return rows.some((row) => row.status === "running" || row.status === "pending") ? 4000 : 15000;
    },
  });
  const { data: process } = useQuery({
    queryKey: ["trading", "demo-process"],
    queryFn: () => api.get<DemoProcess>("/api/trading/demo-process"),
    refetchInterval: 5000,
  });
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("all");
  const [showNew, setShowNew] = useState(false);
  const [showUniverseNew, setShowUniverseNew] = useState(() => searchParams.get("universe") === "1");
  const [universeInitMarket, setUniverseInitMarket] = useState<string | undefined>(() => searchParams.get("market") || undefined);
  const [universeInitSector, setUniverseInitSector] = useState<string | undefined>(() => searchParams.get("sector") || undefined);
  const [universeInitSymbols, setUniverseInitSymbols] = useState<string[] | undefined>(() => {
    const raw = searchParams.get("symbols");
    return raw ? raw.split(",").map((s) => s.trim()).filter(Boolean) : undefined;
  });
  const runParam = searchParams.get("run");
  const [selectedRunId, setSelectedRunId] = useState<number | null>(() => {
    const parsed = runParam ? Number(runParam) : NaN;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  });
  const [railSearch, setRailSearch] = useState("");
  const [railStatus, setRailStatus] = useState<"all" | "completed" | "running" | "failed">("all");

  useEffect(() => {
    const parsed = runParam ? Number(runParam) : NaN;
    if (Number.isFinite(parsed) && parsed > 0) {
      setSelectedRunId(parsed);
    }
  }, [runParam]);

  const selectRun = (id: number) => {
    setSelectedRunId(id);
    const next = new URLSearchParams(searchParams);
    next.set("run", String(id));
    setSearchParams(next, { replace: true });
  };

  useEffect(() => {
    if (searchParams.get("universe") === "1") {
      setUniverseInitMarket(searchParams.get("market") || market);
      setUniverseInitSector(searchParams.get("sector") || "all");
      const raw = searchParams.get("symbols");
      setUniverseInitSymbols(raw ? raw.split(",").map((s) => s.trim()).filter(Boolean) : undefined);
      setShowUniverseNew(true);
      const next = new URLSearchParams(searchParams);
      next.delete("universe");
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams, market]);

  const backtestRows = backtests ?? [];
  const simRuns = useMemo(
    () => (runs ?? []).filter((run) => /dry.?run|paper/i.test(run.mode)),
    [runs],
  );
  const visibleBacktests = useMemo(() => {
    if (tab === "dryrun") return [];
    const q = railSearch.trim().toLowerCase();
    return backtestRows.filter((row) => {
      if (railStatus === "completed" && !["completed", "finished"].includes(row.status)) return false;
      if (railStatus === "running" && !["running", "pending"].includes(row.status)) return false;
      if (railStatus === "failed" && !["failed", "error"].includes(row.status)) return false;
      if (!q) return true;
      return String(row.id).includes(q) || row.symbols.some((s) => s.toLowerCase().includes(q));
    });
  }, [tab, backtestRows, railSearch, railStatus]);
  const showProcess = tab === "dryrun" || (tab === "all" && (process?.reachable || simRuns.length > 0));
  const activeRunId = selectedRunId ?? visibleBacktests[0]?.id ?? backtestRows[0]?.id ?? null;

  useEffect(() => {
    if (backtestRows.length > 0 && selectedRunId == null) {
      setSelectedRunId(backtestRows[0].id);
    }
  }, [backtestRows, selectedRunId]);

  return (
    <div className="w-full space-y-4 px-5 py-5 xl:px-7 2xl:px-8">
      <FadeIn index={0}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <h1 className="font-display text-[20px] font-bold tracking-tight text-text">
              回测与模拟
            </h1>
            <span className="tnum rounded-md bg-surface px-2 py-0.5 font-mono text-[11px] font-medium text-text-2">
              {backtestRows.length} 次回测
            </span>
            <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-text-2">
              <span
                className="size-1.5 rounded-full"
                style={{ background: process?.reachable ? "var(--bull)" : "var(--text-3)" }}
              />
              {process?.reachable ? "模拟进程在线" : "模拟进程未连接"}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <RubberSegment
              items={TABS.map((t) => ({ value: t.id, label: t.label }))}
              value={tab}
              onChange={(v) => setTab(v as (typeof TABS)[number]["id"])}
              size="sm"
              trackColor="var(--surface)"
              thumbColor="var(--accent)"
              textColor="var(--text-2)"
              activeTextColor="var(--on-accent)"
            />
            <VoltButton size="sm" variant="secondary" icon={<Radar />} onClick={() => setShowUniverseNew(true)}>
              全市场回测
            </VoltButton>
            <VoltButton size="sm" variant="primary" icon={<Plus />} onClick={() => setShowNew(true)}>
              新建运行
            </VoltButton>
          </div>
        </div>
      </FadeIn>

      {showProcess && (
        <FadeIn index={2}>
          <VoltCard spotlight className="p-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-text-3">模拟进程</div>
                <div className="mt-1 text-[16px] font-bold text-text">
                  {process?.strategy ?? "Freqtrade"}
                  <span className="ml-2 font-mono text-[12px] font-semibold text-text-2">
                    {process?.timeframe ?? "—"} · {process?.venue === "binance_demo" ? "币安 Demo" : "本地执行"}
                  </span>
                </div>
              </div>
              <span
                className="rounded-md px-2 py-0.5 text-[11px] font-semibold"
                style={{
                  color: statusTone(process?.reachable ? process.state : "failed"),
                  background: `color-mix(in srgb, ${statusTone(process?.reachable ? process.state : "failed")} 12%, transparent)`,
                }}
              >
                {process?.reachable ? (process.state === "running" ? "运行中" : process.state) : "未连接"}
              </span>
            </div>
            {!zenMode && (
              <>
                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <ProcessStat label="持仓" value={String(process?.open_trades ?? 0)} />
                  <ProcessStat label="已平仓" value={String(process?.closed_trades ?? 0)} />
                  <ProcessStat label="单笔" value={process?.stake_amount ? `${process.stake_amount} ${process.stake_currency ?? ""}` : "—"} />
                  <ProcessStat label="最多开仓" value={process?.max_open_trades != null ? String(process.max_open_trades) : "—"} />
                </div>
                <div className="mt-3 font-mono text-[12px] text-text-2">
                  {(process?.balances ?? []).map((row) => `${row.currency} ${row.balance}`).join(" · ") || "暂无余额"}
                  {process?.total != null ? ` · 合计 ${process.total.toFixed(2)}` : ""}
                </div>
                <div className="mt-2 text-[12px] text-text-3">
                  {process?.reachable
                    ? process.open_trades === 0 && process.closed_trades === 0
                      ? "进程在跑。这一档还没有成交，要等 15 分钟信号出现才会下单。"
                      : `${process.trading_mode ?? "spot"} · 开仓 ${process.open_trades} · 已平 ${process.closed_trades}`
                    : "8080 上的模拟进程没有连上。"}
                </div>
              </>
            )}
            {simRuns.length > 0 && (
              <div className="mt-4 space-y-2 border-t border-border pt-3">
                <div className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-text-3">
                  应用内模拟运行 ({simRuns.length})
                </div>
                {simRuns.slice(0, 5).map((sr) => {
                  const idNum = Number(sr.id);
                  const active = sr.status === "running" || sr.status === "pending";
                  return (
                    <div key={String(sr.id)} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-xs">
                      <span className="font-mono text-text">DryRun #{sr.id}</span>
                      <span className="font-mono text-text-3">{sr.mode} · {sr.status}</span>
                      <div className="flex items-center gap-2">
                        {active && Number.isFinite(idNum) && (
                          <VoltButton
                            size="sm"
                            variant="secondary"
                            icon={<RefreshCcw />}
                            disabled={syncDryRun.isPending}
                            onClick={() =>
                              syncDryRun.mutate(idNum, {
                                onSuccess: () => notify("Dry-run 已同步", `#${sr.id} 状态已刷新`, "bull"),
                                onError: (e) => notify("同步失败", e instanceof Error ? e.message : "请重试", "bear"),
                              })
                            }
                          >
                            同步
                          </VoltButton>
                        )}
                        {active && Number.isFinite(idNum) && (
                          <HoldButton
                            size="sm"
                            holdTime={650}
                            backgroundColor="var(--bear-soft)"
                            fillColor="var(--bear)"
                            textColor="var(--bear)"
                            fillTextColor="var(--on-bear)"
                            doneLabel="已停止"
                            disabled={stopDryRun.isPending}
                            onHold={() =>
                              stopDryRun.mutate(idNum, {
                                onSuccess: () => notify("Dry-run 已停止", `#${sr.id} 模拟运行已中止`, "amber"),
                              })
                            }
                          >
                            长按停止
                          </HoldButton>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </VoltCard>
        </FadeIn>
      )}

      {tab !== "dryrun" && (
        <FadeIn index={3}>
          {backtestRows.length === 0 ? (
            <div className="rounded-xl border border-border bg-card">
              <EmptyState
                icon={<History />}
                title="暂无回测记录"
                description="可点击右上角「全市场回测」按行业赛道与当前净池一键检验，或「新建运行」单组策略。"
                action={
                  <div className="flex flex-wrap justify-center gap-2">
                    <VoltButton variant="primary" icon={<Radar />} onClick={() => setShowUniverseNew(true)}>
                      发起全市场 / 行业回测
                    </VoltButton>
                    <VoltButton variant="secondary" onClick={() => setShowNew(true)}>
                      新建第一次运行
                    </VoltButton>
                  </div>
                }
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[320px_minmax(0,1fr)]">
              {/* Left Rail: Searchable & Filterable Run List */}
              <div className="overflow-hidden rounded-xl border border-border bg-card">
                <div className="space-y-2.5 border-b border-border p-3">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="font-semibold text-text">历史记录</span>
                    <span className="tnum font-mono text-[11px] text-text-3">
                      {visibleBacktests.length} / {backtestRows.length}
                    </span>
                  </div>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-text-3" />
                    <input
                      value={railSearch}
                      onChange={(e) => setRailSearch(e.target.value)}
                      placeholder="搜索标的或 #ID…"
                      className="h-8 w-full rounded-lg border border-border bg-surface pl-8 pr-2.5 text-[12px] text-text placeholder:text-text-3 outline-none focus:border-accent"
                    />
                  </div>
                  <div className="flex items-center gap-1">
                    {(
                      [
                        { id: "all", label: "全部" },
                        { id: "completed", label: "完成" },
                        { id: "running", label: "进行中" },
                        { id: "failed", label: "失败" },
                      ] as const
                    ).map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setRailStatus(st.id)}
                        className={cn(
                          "rounded-md px-2 py-1 text-[11px] font-medium transition-colors",
                          railStatus === st.id
                            ? "bg-accent-soft text-accent-text"
                            : "text-text-3 hover:bg-surface hover:text-text"
                        )}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="max-h-[680px] divide-y divide-border/50 overflow-y-auto">
                  {visibleBacktests.length === 0 ? (
                    <div className="px-4 py-8 text-center text-[12px] text-text-3">
                      无匹配筛选条件的回测
                    </div>
                  ) : (
                    visibleBacktests.map((row) => {
                      const isActive = activeRunId === row.id;
                      const tone = statusTone(row.status);
                      return (
                        <button
                          key={row.id}
                          type="button"
                          onClick={() => selectRun(row.id)}
                          className={cn(
                            "flex w-full items-center justify-between gap-2.5 border-l-2 px-3.5 py-3 text-left transition-colors",
                            isActive
                              ? "border-accent bg-accent-soft/50"
                              : "border-transparent hover:bg-surface-hover/70"
                          )}
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-1.5">
                              <span className="size-1.5 shrink-0 rounded-full" style={{ background: tone }} />
                              <span className="font-mono text-[12px] font-bold text-text">#{row.id}</span>
                              <span className="truncate font-mono text-[11.5px] font-medium text-text-2">
                                {row.symbols.length > 2
                                  ? `${row.symbols[0]} 等 ${row.symbols.length} 只`
                                  : row.symbols.join(", ") || "—"}
                              </span>
                            </div>
                            <div className="tnum font-mono text-[11px] text-text-3">
                              {row.start_date} – {row.end_date} · {row.total_trades} 笔
                            </div>
                          </div>
                          <span
                            className={cn(
                              "tnum shrink-0 font-mono text-[12.5px] font-bold",
                              Number(row.total_return ?? 0) >= 0 ? "text-bull" : "text-bear"
                            )}
                          >
                            {asPercent(row.total_return)}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Right Hero Stage: Institutional Portfolio Tearsheet */}
              {activeRunId != null && (
                <BacktestTearsheetPanel
                  backtestId={activeRunId}
                  onProceedReadiness={() => navigate("/factory?tab=readiness")}
                />
              )}
            </div>
          )}
        </FadeIn>
      )}

      {showNew && (
        <NewRunDialog
          onClose={() => setShowNew(false)}
          onCreated={() => queryClient.invalidateQueries({ queryKey: ["backtest", "list"] })}
        />
      )}

      {showUniverseNew && (
        <UniverseBacktestDialog
          initialMarket={universeInitMarket}
          initialSector={universeInitSector}
          initialSymbols={universeInitSymbols}
          onClose={() => setShowUniverseNew(false)}
          onCompleted={(id) => {
            queryClient.invalidateQueries({ queryKey: ["backtest", "list"] });
            if (id != null) setSelectedRunId(id);
          }}
        />
      )}
    </div>
  );
}

/* ================= 机构级内嵌回测 Tearsheet ================= */

function BacktestTearsheetPanel({
  backtestId,
  onProceedReadiness,
}: {
  backtestId: number;
  onProceedReadiness: () => void;
}) {
  const { data: detail, isLoading } = useBacktestDetail(backtestId);
  const [diagTab, setDiagTab] = useState<"attribution" | "windows" | "trades">("attribution");
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [showAllTrades, setShowAllTrades] = useState(false);
  const d = detail as Record<string, unknown> | undefined;

  const metrics = useMemo(() => {
    if (!d) return [];
    const resObj = (d.result ?? {}) as Record<string, unknown>;
    const isUniverseRun = Boolean(resObj.universe_mode);
    return [
      { label: "总收益", value: asPercent(d.total_return as number | null), color: Number(d.total_return ?? 0) >= 0 ? "var(--bull)" : "var(--bear)" },
      { label: "Sharpe", value: d.sharpe_ratio != null ? Number(d.sharpe_ratio).toFixed(2) : "—" },
      { label: "最大回撤", value: d.max_drawdown != null ? `${Number(d.max_drawdown).toFixed(1)}%` : "—", color: "var(--bear)" },
      { label: "胜率", value: asWinRate(d.win_rate as number | null, !isUniverseRun) },
      { label: "盈亏比", value: asProfitFactor(d.profit_factor as number | null) },
      { label: "总交易", value: String(d.total_trades ?? "—") },
    ];
  }, [d]);

  const equityCurve = ((d?.equity_curve ?? []) as Array<Record<string, unknown>>)
    .map((point) => ({
      date: String(point.date ?? point.timestamp ?? ""),
      value: Number(point.value ?? point.equity ?? 0),
    }))
    .filter((point) => point.date && Number.isFinite(point.value));
  const trades = (d?.trades ?? []) as Record<string, unknown>[];

  // SVG equity curve + synchronized underwater drawdown curve
  const W = 600, H = 135, DH = 56, PAD = 4;
  const { line, area, ddLine, ddArea, maxUnderwaterPct, eqMin, eqSpan, ddVals } = useMemo(() => {
    if (equityCurve.length < 2) {
      return { line: "", area: "", ddLine: "", ddArea: "", maxUnderwaterPct: 0, eqMin: 0, eqSpan: 1, ddVals: [] as number[] };
    }
    const vals = equityCurve.map((p) => p.value);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const span = Math.max(max - min, 0.0001);
    const pts = vals.map((v, i) => [
      (W * i) / Math.max(vals.length - 1, 1),
      H - PAD - ((v - min) / span) * (H - PAD * 2),
    ] as [number, number]);
    let eqLine = `M ${pts[0][0]},${pts[0][1]}`;
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      const cx = (x0 + x1) / 2;
      eqLine += ` C ${cx},${y0} ${cx},${y1} ${x1},${y1}`;
    }
    const eqArea = eqLine + ` L ${pts[pts.length - 1][0]},${H} L ${pts[0][0]},${H} Z`;

    let peak = vals[0];
    const dds = vals.map((v) => {
      if (v > peak) peak = v;
      return peak > 0 ? ((v - peak) / peak) * 100 : 0;
    });
    const actualMaxDD = Math.min(...dds, 0);
    const scaleMinDD = Math.min(...dds, -0.5);
    const ddPts = dds.map((dd, i) => [
      (W * i) / Math.max(dds.length - 1, 1),
      2 + (dd / scaleMinDD) * (DH - 6),
    ] as [number, number]);
    const uLine = ddPts.map((pt, i) => `${i === 0 ? "M" : "L"} ${pt[0]},${pt[1]}`).join(" ");
    const uArea = `M 0,2 ${ddPts.map((pt) => `L ${pt[0]},${pt[1]}`).join(" ")} L ${ddPts[ddPts.length - 1][0]},2 Z`;
    return { line: eqLine, area: eqArea, ddLine: uLine, ddArea: uArea, maxUnderwaterPct: actualMaxDD, eqMin: min, eqSpan: span, ddVals: dds };
  }, [equityCurve]);

  const exportTradesCsv = () => {
    if (trades.length === 0) return;
    const headers = ["pair", "side", "open_time", "close_time", "open_price", "close_price", "quantity", "profit", "profit_pct", "exit_reason"];
    const rows = trades.map((t) =>
      headers.map((h) => JSON.stringify(t[h] ?? "")).join(","),
    );
    const blob = new Blob([[headers.join(","), ...rows].join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `alphaloop-backtest-${backtestId}-trades.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const resultObj = (d?.result ?? {}) as Record<string, unknown>;
  const sectorBreakdown = (Array.isArray(resultObj.sector_breakdown) ? resultObj.sector_breakdown : []) as Array<{
    sector_id: string;
    sector_name: string;
    symbol_count: number;
    symbols: string[];
    trades: number;
    wins: number;
    win_rate: number;
    total_profit: number;
    contribution_pct: number;
  }>;
  const symbolBreakdown = (Array.isArray(resultObj.symbol_breakdown) ? resultObj.symbol_breakdown : []) as Array<{
    symbol: string;
    trades: number;
    wins: number;
    win_rate: number;
    total_profit: number;
    avg_return_pct: number;
    contribution_pct: number;
  }>;
  const universeWindows = (Array.isArray(resultObj.universe_windows) ? resultObj.universe_windows : []) as Array<{
    timestamp: string;
    selected_symbols: string[];
    eligible_count: number;
  }>;
  const eventsSummary = (resultObj.scanner_events_summary ?? null) as {
    signals_triggered?: number;
    executed_trades?: number;
    skipped_slot_cap?: number;
    avg_mfe_pct?: number;
    avg_mae_pct?: number;
    rebalance_windows?: number;
  } | null;
  const alphaPct = resultObj.alpha_pct as number | undefined;
  const benchmarkPct = resultObj.benchmark_return_pct as number | undefined;
  const universeMode = resultObj.universe_mode as string | undefined;
  const dsMode = resultObj.data_source_mode as string | undefined;
  const symbolsList = (Array.isArray(d?.symbols) ? d.symbols : []) as string[];

  return (
    <div className="space-y-5 rounded-xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
            <span className="rounded bg-accent-soft px-2 py-0.5 font-semibold text-accent-text">
              {universeMode ? `组合回测 · ${universeMode}` : "回测报告"}
            </span>
            {dsMode === "offline_benchmark" && (
              <span className="rounded bg-warn/15 px-2 py-0.5 text-warn">离线多体制基准集</span>
            )}
            {(benchmarkPct != null || alphaPct != null) && (
              <span className="tnum text-text-2">
                {benchmarkPct != null ? `基准 ${benchmarkPct >= 0 ? "+" : ""}${benchmarkPct.toFixed(2)}%` : ""}
                {benchmarkPct != null && alphaPct != null ? " · " : ""}
                {alphaPct != null ? (
                  <span className={alphaPct >= 0 ? "font-semibold text-bull" : "font-semibold text-bear"}>
                    Alpha {alphaPct >= 0 ? "+" : ""}{alphaPct.toFixed(2)}%
                  </span>
                ) : null}
              </span>
            )}
          </div>
          <h2 className="font-display text-[19px] font-bold tracking-tight text-text">
            回测 #{backtestId}
            <span className="ml-2 font-mono text-[13px] font-normal text-text-2">
              {symbolsList.length > 4
                ? `${symbolsList.slice(0, 3).join(", ")} 等 ${symbolsList.length} 只标的`
                : symbolsList.join(", ") || "—"}
            </span>
          </h2>
        </div>
        <VoltButton size="sm" variant="secondary" icon={<ShieldCheck />} onClick={onProceedReadiness}>
          前往实盘准入检查
          <ArrowRight className="size-3.5" />
        </VoltButton>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16">
          <LatticeLoader pattern="spiral" color="var(--accent)" label="LOADING TEARSHEET" />
        </div>
      ) : !d ? (
        <EmptyState compact icon={<History />} title="加载失败" description="无法获取回测报告详情。" />
      ) : (
        <div className="space-y-5">
          {/* Zone A: Single Hairline-Divided Metric Strip */}
          <div className="grid grid-cols-2 divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface/40 sm:grid-cols-3 lg:grid-cols-6 lg:divide-x lg:divide-y-0">
            {metrics.map((m) => (
              <div key={m.label} className="px-4 py-3.5">
                <div className="text-[11px] font-medium text-text-3">{m.label}</div>
                <div className="tnum mt-1.5 font-display text-[20px] font-bold leading-none" style={{ color: m.color ?? "var(--text)" }}>
                  {m.label === "总交易" && d.total_trades != null ? (
                    <Counter value={Number(d.total_trades)} fontSize={20} fontWeight={700} textColor="var(--text)" tabular />
                  ) : (
                    m.value
                  )}
                </div>
              </div>
            ))}
          </div>

          {sectorBreakdown.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-[11.5px]">
              <span className="text-text-3">板块贡献</span>
              <div className="flex flex-1 flex-wrap items-center gap-1.5">
                {sectorBreakdown.slice(0, 5).map((sb) => {
                  const pos = sb.total_profit >= 0;
                  return (
                    <span
                      key={sb.sector_id}
                      className={cn(
                        "tnum inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 font-mono text-[11px]",
                        pos ? "bg-bull-soft/70 text-bull" : "bg-bear-soft/70 text-bear"
                      )}
                    >
                      <span className="font-semibold text-text">{sb.sector_name}</span>
                      <span>{pos ? "+" : ""}{sb.contribution_pct.toFixed(1)}%</span>
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          {/* Zone B: Enlarged Equity + Underwater Drawdown Chart with Floating Tooltip */}
          {equityCurve.length >= 2 && (
            <div className="space-y-2 border-y border-border/70 py-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                <span className="font-semibold text-text">净值曲线与水下回撤</span>
                <span className="tnum font-mono text-[11.5px] text-bear">
                  峰值最大回撤 {maxUnderwaterPct.toFixed(2)}%
                </span>
              </div>
              <div
                className="relative select-none"
                onMouseMove={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / Math.max(rect.width, 1)));
                  setHoverIdx(Math.round(ratio * (equityCurve.length - 1)));
                }}
                onMouseLeave={() => setHoverIdx(null)}
              >
                {hoverIdx != null && equityCurve[hoverIdx] && (() => {
                  const pctX = (hoverIdx / Math.max(equityCurve.length - 1, 1)) * 100;
                  const baseVal = equityCurve[0].value;
                  const curVal = equityCurve[hoverIdx].value;
                  const relPct = baseVal > 0 ? ((curVal - baseVal) / baseVal) * 100 : 0;
                  const dd = ddVals[hoverIdx] ?? 0;
                  return (
                    <div
                      className="pointer-events-none absolute top-2 z-10 w-44 rounded-lg border border-border bg-card/95 px-3 py-2 font-mono text-[11px] shadow-elevated backdrop-blur"
                      style={{
                        left: pctX > 72 ? undefined : `calc(${pctX}% + 12px)`,
                        right: pctX > 72 ? `calc(${100 - pctX}% + 12px)` : undefined,
                      }}
                    >
                      <div className="text-text-3">{equityCurve[hoverIdx].date.slice(0, 10)}</div>
                      <div className="tnum mt-1 flex items-center justify-between">
                        <span className="text-text-2">净值</span>
                        <span className="font-bold text-text">{curVal.toFixed(2)}</span>
                      </div>
                      <div className="tnum mt-0.5 flex items-center justify-between">
                        <span className="text-text-2">累计</span>
                        <span className={relPct >= 0 ? "font-semibold text-bull" : "font-semibold text-bear"}>
                          {relPct >= 0 ? "+" : ""}{relPct.toFixed(2)}%
                        </span>
                      </div>
                      <div className="tnum mt-0.5 flex items-center justify-between">
                        <span className="text-text-2">回撤</span>
                        <span className="font-semibold text-bear">{dd.toFixed(2)}%</span>
                      </div>
                    </div>
                  );
                })()}
                <svg viewBox={`0 0 ${W} ${H}`} className="h-52 w-full cursor-crosshair" preserveAspectRatio="none">
                  <defs>
                    <linearGradient id={`btEqFill-${backtestId}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.22" />
                      <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  {[0.25, 0.5, 0.75].map((g) => (
                    <line
                      key={g}
                      x1="0"
                      y1={H * g}
                      x2={W}
                      y2={H * g}
                      stroke="var(--border)"
                      strokeWidth="0.75"
                      vectorEffect="non-scaling-stroke"
                    />
                  ))}
                  <line
                    x1="0"
                    y1={H - PAD - ((equityCurve[0].value - eqMin) / eqSpan) * (H - PAD * 2)}
                    x2={W}
                    y2={H - PAD - ((equityCurve[0].value - eqMin) / eqSpan) * (H - PAD * 2)}
                    stroke="var(--text-3)"
                    strokeWidth="1"
                    strokeDasharray="4 3"
                    opacity="0.5"
                    vectorEffect="non-scaling-stroke"
                  />
                  <path d={area} fill={`url(#btEqFill-${backtestId})`} />
                  <path d={line} fill="none" stroke="var(--accent-text)" strokeWidth="2.2" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                  {hoverIdx != null && (
                    <line
                      x1={(W * hoverIdx) / Math.max(equityCurve.length - 1, 1)}
                      x2={(W * hoverIdx) / Math.max(equityCurve.length - 1, 1)}
                      y1="0"
                      y2={H}
                      stroke="var(--accent-text)"
                      strokeWidth="1"
                      strokeDasharray="3 2"
                      vectorEffect="non-scaling-stroke"
                    />
                  )}
                </svg>
                <svg viewBox={`0 0 ${W} ${DH}`} className="h-16 w-full cursor-crosshair border-t border-border/60 pt-1" preserveAspectRatio="none">
                  <path d={ddArea} fill="color-mix(in srgb, var(--bear) 22%, transparent)" />
                  <path d={ddLine} fill="none" stroke="var(--bear)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
                  {hoverIdx != null && (
                    <line
                      x1={(W * hoverIdx) / Math.max(equityCurve.length - 1, 1)}
                      x2={(W * hoverIdx) / Math.max(equityCurve.length - 1, 1)}
                      y1="0"
                      y2={DH}
                      stroke="var(--bear)"
                      strokeWidth="1"
                      strokeDasharray="3 2"
                      vectorEffect="non-scaling-stroke"
                    />
                  )}
                </svg>
              </div>
              <div className="tnum flex justify-between font-mono text-[11px] text-text-3">
                <span>{equityCurve[0]?.date.slice(0, 10) ?? ""} · 期初 {equityCurve[0]?.value.toFixed(0)}</span>
                <span>{equityCurve[equityCurve.length - 1]?.date.slice(0, 10) ?? ""} · 期末 {equityCurve[equityCurve.length - 1]?.value.toFixed(0)}</span>
              </div>
            </div>
          )}

          {/* Zone C: Clean Underline Diagnostic Tabs */}
          <div className="flex flex-wrap gap-5 border-b border-border text-[12.5px]">
            {(
              [
                { id: "attribution", label: `行业与标的归因 (${sectorBreakdown.length + symbolBreakdown.length})` },
                { id: "windows", label: `换仓与月度热力 (${universeWindows.length})` },
                { id: "trades", label: `成交明细 (${trades.length})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setDiagTab(t.id)}
                className={cn(
                  "-mb-px border-b-2 pb-2.5 font-medium transition-colors",
                  diagTab === t.id
                    ? "border-accent font-semibold text-text"
                    : "border-transparent text-text-3 hover:text-text"
                )}
              >
                {t.label}
              </button>
            ))}
          </div>

          {diagTab === "attribution" && (
            <div className="space-y-4">
              {!eventsSummary && sectorBreakdown.length === 0 && symbolBreakdown.length === 0 && (
                <div className="rounded-lg border border-dashed border-border bg-surface/40 px-4 py-8 text-center text-xs text-text-3">
                  当前为单策略回测，暂未生成行业/赛道归因明细；可在「成交明细」查看逐笔结果或发起「全市场/行业组合回测」。
                </div>
              )}
              {eventsSummary && (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <ProcessStat label="扫描触发" value={`${eventsSummary.signals_triggered ?? 0} 次`} />
                  <ProcessStat label="实际开仓" value={`${eventsSummary.executed_trades ?? 0} 笔`} />
                  <ProcessStat label="槽位跳过" value={`${eventsSummary.skipped_slot_cap ?? 0} 次`} />
                  <ProcessStat
                    label="MFE / MAE"
                    value={`+${(eventsSummary.avg_mfe_pct ?? 0).toFixed(1)}% / ${(eventsSummary.avg_mae_pct ?? 0).toFixed(1)}%`}
                  />
                </div>
              )}

              {sectorBreakdown.length > 0 && (
                <div>
                  <div className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-text-3">
                    行业 / 赛道归因分布 ({sectorBreakdown.length})
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {sectorBreakdown.map((sec) => (
                      <div key={sec.sector_id} className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-xs">
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-text">{sec.sector_name}</div>
                          <div className="font-mono text-[10px] text-text-3">
                            {sec.symbol_count} 标的 · {sec.trades} 笔 · 胜率 {sec.win_rate.toFixed(0)}%
                          </div>
                        </div>
                        <span className={cn("tnum shrink-0 font-mono font-bold", sec.total_profit >= 0 ? "text-bull" : "text-bear")}>
                          {sec.total_profit >= 0 ? "+" : ""}{sec.total_profit.toFixed(2)} U
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {symbolBreakdown.length > 0 && (
                <div>
                  <div className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-text-3">
                    个股 / 币种盈亏贡献榜 ({symbolBreakdown.length})
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {symbolBreakdown.slice(0, 12).map((row) => (
                      <div key={row.symbol} className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-xs">
                        <div className="min-w-0">
                          <div className="font-mono font-semibold text-text">{row.symbol}</div>
                          <div className="font-mono text-[10px] text-text-3">
                            {row.trades} 笔 · 胜率 {row.win_rate.toFixed(0)}%
                          </div>
                        </div>
                        <span className={cn("tnum shrink-0 font-mono font-bold", row.total_profit >= 0 ? "text-bull" : "text-bear")}>
                          {row.total_profit >= 0 ? "+" : ""}{row.total_profit.toFixed(2)} U ({row.avg_return_pct >= 0 ? "+" : ""}{row.avg_return_pct.toFixed(1)}%)
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {diagTab === "windows" && (
            <div className="space-y-4">
              {universeWindows.length > 0 && (
                <div>
                  <div className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-text-3">
                    Walk-Forward 换仓标的池切片 (最近 {Math.min(6, universeWindows.length)} 期)
                  </div>
                  <div className="space-y-1.5">
                    {universeWindows.slice(-6).reverse().map((w, idx) => (
                      <div key={idx} className="rounded-lg border border-border bg-surface px-3 py-2 font-mono text-[11px]">
                        <div className="flex items-center justify-between text-text-3">
                          <span>{new Date(w.timestamp).toLocaleString("zh-CN", { hour12: false })}</span>
                          <span>入围 {w.eligible_count} → 精选 {w.selected_symbols.length}</span>
                        </div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {w.selected_symbols.map((sym) => (
                            <span key={sym} className="rounded bg-card px-1.5 py-0.5 text-[10px] text-accent-text">
                              {sym}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {equityCurve.length >= 30 && <MonthlyHeatmap equityCurve={equityCurve} />}
              {equityCurve.length >= 10 && <DrawdownTable equityCurve={equityCurve} />}
            </div>
          )}

          {diagTab === "trades" && (
            <div className="space-y-2">
              {trades.length === 0 ? (
                <div className="py-6 text-center font-mono text-xs text-text-3">暂无成交明细记录</div>
              ) : (
                <>
                  <div className="flex items-center justify-between font-mono text-[11px] text-text-3">
                    <span>共 {trades.length} 笔成交{!showAllTrades && trades.length > 30 ? "（默认展示前 30 笔）" : ""}</span>
                    <div className="flex items-center gap-2">
                      {trades.length > 30 && (
                        <button
                          type="button"
                          onClick={() => setShowAllTrades((v) => !v)}
                          className="rounded border border-border bg-surface px-2 py-0.5 text-text-2 hover:text-text"
                        >
                          {showAllTrades ? "收起至 30 笔" : `展开全部 ${trades.length} 笔`}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={exportTradesCsv}
                        className="rounded border border-border bg-surface px-2 py-0.5 text-accent-text hover:border-accent/50"
                      >
                        导出 CSV
                      </button>
                    </div>
                  </div>
                  <div className="max-h-[400px] overflow-auto rounded-lg border border-border">
                    <table className="w-full border-collapse text-left">
                      <thead className="sticky top-0 bg-surface">
                        <tr className="border-b border-border text-[11px] font-medium text-text-3">
                          <th className="py-2 pl-3 pr-2 font-medium">标的</th>
                          <th className="px-2 py-2 font-medium">退出原因</th>
                          <th className="px-2 py-2 text-right font-medium">收益率</th>
                          <th className="pl-2 pr-3 py-2 text-right font-medium">平仓日期</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/50">
                        {(showAllTrades ? trades : trades.slice(0, 30)).map((t, i) => {
                          const hasPct = t.profit_pct != null;
                          const profit = Number(t.profit_pct ?? t.profit ?? 0);
                          const isWin = profit >= 0;
                          const rawClose = t.close_time ?? t.close_date;
                          const closeStr = rawClose ? new Date(String(rawClose)) : null;
                          return (
                            <tr key={i} className="transition-colors hover:bg-surface-hover/60">
                              <td className="py-2 pl-3 pr-2">
                                <span className="inline-flex items-center gap-1.5 font-mono text-[12px] font-semibold text-text">
                                  {isWin ? (
                                    <TrendingUp className="size-3.5 shrink-0 text-bull" />
                                  ) : (
                                    <TrendingDown className="size-3.5 shrink-0 text-bear" />
                                  )}
                                  {String(t.symbol ?? t.pair ?? "—")}
                                </span>
                              </td>
                              <td className="px-2 py-2">
                                {t.exit_reason != null && String(t.exit_reason) !== "" ? (
                                  <span className="rounded bg-surface px-1.5 py-0.5 font-mono text-[11px] text-text-3">
                                    {String(t.exit_reason)}
                                  </span>
                                ) : (
                                  <span className="text-[11px] text-text-3">—</span>
                                )}
                              </td>
                              <td className={cn("tnum px-2 py-2 text-right font-mono text-[12px] font-bold", isWin ? "text-bull" : "text-bear")}>
                                {isWin ? "+" : ""}{profit.toFixed(2)}{hasPct ? "%" : ""}
                              </td>
                              <td className="tnum pl-2 pr-3 py-2 text-right font-mono text-[11.5px] text-text-3">
                                {closeStr && !Number.isNaN(closeStr.getTime()) ? closeStr.toLocaleDateString("zh-CN") : "—"}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ================= 月度收益热力图 ================= */

function MonthlyHeatmap({ equityCurve }: { equityCurve: { date: string; value: number }[] }) {
  const monthlyReturns = useMemo(() => {
    const byMonth = new Map<string, { start: number; end: number }>();
    let prevEnd: number | null = null;
    for (const p of equityCurve) {
      const ym = p.date.slice(0, 7); // "2026-07"
      if (!byMonth.has(ym)) {
        byMonth.set(ym, { start: prevEnd ?? p.value, end: p.value });
      }
      byMonth.get(ym)!.end = p.value;
      prevEnd = p.value;
    }
    return [...byMonth.entries()].map(([ym, { start, end }]) => ({
      month: ym,
      returnPct: start > 0 ? ((end - start) / start) * 100 : 0,
    }));
  }, [equityCurve]);

  if (monthlyReturns.length === 0) return null;

  const years = [...new Set(monthlyReturns.map((m) => m.month.slice(0, 4)))];
  const months = ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"];
  const monthLabels = ["1月", "2月", "3月", "4月", "5月", "6月", "7月", "8月", "9月", "10月", "11月", "12月"];

  const returnMap = new Map(monthlyReturns.map((m) => [m.month, m.returnPct]));

  function cellColor(ret: number | undefined): string {
    if (ret == null || Math.abs(ret) < 1e-6) return "var(--surface)";
    if (ret > 5) return "color-mix(in srgb, var(--bull) 60%, transparent)";
    if (ret > 2) return "color-mix(in srgb, var(--bull) 35%, transparent)";
    if (ret > 0) return "color-mix(in srgb, var(--bull) 15%, transparent)";
    if (ret > -2) return "color-mix(in srgb, var(--bear) 15%, transparent)";
    if (ret > -5) return "color-mix(in srgb, var(--bear) 35%, transparent)";
    return "color-mix(in srgb, var(--bear) 60%, transparent)";
  }

  return (
    <div>
      <div className="mb-2 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-3">
        月度收益热力图
      </div>
      <div className="rounded-lg border border-border bg-surface p-3">
        {years.map((year) => (
          <div key={year} className="mb-2 last:mb-0">
            <div className="mb-1 font-mono text-[11px] text-text-3">{year}</div>
            <div className="grid grid-cols-12 gap-1">
              {months.map((m, i) => {
                const key = `${year}-${m}`;
                const ret = returnMap.get(key);
                const rounded = ret != null ? Math.round(ret) : 0;
                const cleanRounded = Object.is(rounded, -0) ? 0 : rounded;
                return (
                  <div
                    key={m}
                    className="tnum flex aspect-square items-center justify-center rounded-sm text-[11px] font-mono font-semibold"
                    style={{ background: cellColor(ret), color: ret != null ? "var(--text)" : "var(--text-3)" }}
                    title={ret != null ? `${monthLabels[i]}: ${ret >= 0 ? "+" : ""}${ret.toFixed(1)}%` : monthLabels[i]}
                  >
                    {ret != null ? `${cleanRounded > 0 ? "+" : ""}${cleanRounded}` : ""}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
        <div className="mt-2 flex items-center gap-3 font-mono text-[11px] text-text-3">
          <span>亏损</span>
          <div className="flex gap-0.5">
            {[-5, -2, 0, 2, 5].map((v) => (
              <div key={v} className="size-3 rounded-sm" style={{ background: cellColor(v) }} />
            ))}
          </div>
          <span>盈利</span>
        </div>
      </div>
    </div>
  );
}

/* ================= 回撤区间表 ================= */

interface DrawdownPeriod {
  start: string;
  end: string;
  depth: number;
  recoveryDays: number | null;
}

function DrawdownTable({ equityCurve }: { equityCurve: { date: string; value: number }[] }) {
  const periods = useMemo(() => {
    const result: DrawdownPeriod[] = [];
    let peak = -Infinity;
    let peakDate = "";
    let trough = Infinity;
    let troughDate = "";
    let inDrawdown = false;

    for (const p of equityCurve) {
      if (p.value > peak) {
        if (inDrawdown && trough < Infinity) {
          // Recovered
          const recoveryDate = p.date;
          const startDate = new Date(peakDate);
          const endDate = new Date(recoveryDate);
          const recoveryDays = Math.round((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24));
          result.push({
            start: peakDate,
            end: recoveryDate,
            depth: peak > 0 ? ((trough - peak) / peak) * 100 : 0,
            recoveryDays,
          });
        }
        peak = p.value;
        peakDate = p.date;
        trough = Infinity;
        inDrawdown = false;
      } else if (p.value < peak) {
        if (!inDrawdown) {
          inDrawdown = true;
          trough = p.value;
          troughDate = p.date;
        } else if (p.value < trough) {
          trough = p.value;
          troughDate = p.date;
        }
      }
    }

    // If still in drawdown at the end
    if (inDrawdown && trough < Infinity) {
      result.push({
        start: peakDate,
        end: equityCurve[equityCurve.length - 1]?.date ?? "",
        depth: peak > 0 ? ((trough - peak) / peak) * 100 : 0,
        recoveryDays: null,
      });
    }

    return result.sort((a, b) => a.depth - b.depth).slice(0, 5);
  }, [equityCurve]);

  if (periods.length === 0) return null;

  return (
    <div>
      <div className="mb-2 text-[11.5px] font-semibold text-text-2">
        回撤区间 · Top {periods.length}
      </div>
      <div className="overflow-hidden rounded-lg border border-border">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-border bg-surface/50 text-[11px] font-medium text-text-3">
              <th className="py-2 pl-3 pr-2 font-medium">深度</th>
              <th className="px-2 py-2 font-medium">区间</th>
              <th className="pl-2 pr-3 py-2 text-right font-medium">恢复周期</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/50">
            {periods.map((p, i) => (
              <tr key={i} className="transition-colors hover:bg-surface-hover/60">
                <td className="tnum py-2 pl-3 pr-2 font-mono text-[12px] font-bold text-bear">
                  {p.depth.toFixed(1)}%
                </td>
                <td className="px-2 py-2 font-mono text-[11.5px] text-text-2">
                  {p.start} → {p.end}
                </td>
                <td className="tnum pl-2 pr-3 py-2 text-right font-mono text-[11.5px] text-text-3">
                  {p.recoveryDays != null ? `${p.recoveryDays} 天恢复` : "未恢复"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
