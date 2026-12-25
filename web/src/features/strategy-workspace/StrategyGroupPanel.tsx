import { useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import {
  Activity,
  BarChart3,
  ChevronDown,
  GitMerge,
  Layers,
  Plus,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { EquityChartV5, type EquityChartHover } from "@/components/charts/EquityChartV5";
import { SmoothCollapse } from "@/components/clarity/MotionPrimitives";
import { EmptyState } from "@/components/shell/EmptyState";
import { ObsidianModal } from "@/components/shell/ObsidianModal";
import { VoltButton } from "@/components/shell/VoltButton";
import { VoltCard } from "@/components/shell/VoltCard";
import {
  useAddStrategyGroupMember,
  useCompareStrategyGroup,
  useCompareStrategyGroupEquity,
  useCreateStrategyGroup,
  useDeleteStrategyGroup,
  useDeleteStrategyGroupMember,
  useDispatchStrategyGroupRebalance,
  useRebalancePreview,
  useStrategyGroupRuns,
  useStrategyGroups,
  useUpdateStrategyGroup,
  useUpdateStrategyGroupMember,
} from "@/lib/hooks";
import { useToast } from "@/lib/toast";
import type {
  CompareModesResponse,
  EquityCompareResponse,
  EquityCurvePoint,
  RebalancePreviewResponse,
  StrategyGroup,
  StrategyGroupAllocationMode,
  StrategyGroupDispatchResponse,
  StrategyGroupRegime,
  StrategyGroupRoleKey,
} from "@/lib/types";
import { cn } from "@/lib/utils";

interface StrategyOption {
  id: string;
  name: string;
  strategy_type: string;
  status: string;
}

const MODE_OPTIONS: Array<{ value: StrategyGroupAllocationMode; label: string; badge: string }> = [
  { value: "shared_slot", label: "共享槽位（推荐）", badge: "SHARED SLOT" },
  { value: "equal_weight", label: "等权对照", badge: "EQUAL WEIGHT" },
  { value: "soft_router", label: "宏观软路由（可选）", badge: "META ROUTER" },
  { value: "custom_weight", label: "自定义权重", badge: "CUSTOM" },
];

const ROLE_OPTIONS: Array<{ value: StrategyGroupRoleKey; label: string }> = [
  { value: "core", label: "Core 主核" },
  { value: "bull", label: "Bull 趋势滚仓" },
  { value: "range", label: "Range 箱体震荡" },
  { value: "bear", label: "Bear 抄底反弹" },
  { value: "satellite", label: "Satellite 卫星" },
  { value: "custom", label: "Custom" },
];

const pct = (v: number) => `${(v * 100).toFixed(1)}%`;

const CURVE_SERIES: Array<{ key: keyof Pick<EquityCurvePoint, "shared_slot" | "equal_weight" | "soft_router" | "custom_weight" | "benchmark">; label: string; color: string; dashed?: boolean }> = [
  { key: "shared_slot", label: "共享槽位", color: "#00a859" },
  { key: "equal_weight", label: "等权对照", color: "#d97706" },
  { key: "soft_router", label: "宏观软路由", color: "#0052ff" },
  { key: "custom_weight", label: "自定义权重", color: "#6366f1" },
  { key: "benchmark", label: "基准", color: "#94a3b8", dashed: true },
];

function GroupEquityChart({ series }: { series: EquityCurvePoint[] }) {
  const [hover, setHover] = useState<EquityChartHover | null>(null);

  const multiSeries = useMemo(
    () =>
      CURVE_SERIES.map((s) => ({
        id: s.key,
        label: s.label,
        color: s.color,
        dashed: s.dashed,
        data: series
          .filter((pt) => typeof pt[s.key] === "number" && Number.isFinite(pt[s.key]))
          .map((pt) => ({
            date: pt.date,
            value: ((pt[s.key] as number) - 1) * 100,
          })),
      })).filter((s) => s.data.length >= 2),
    [series]
  );

  if (series.length < 2) return null;
  const lastPt = series[series.length - 1];

  return (
    <div className="space-y-3 rounded-2xl border border-border bg-card p-5 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-text-2">
        <div className="flex flex-wrap items-center gap-4">
          {CURVE_SERIES.map((s) => {
            const hoveredVal = hover?.values[s.key];
            const fallbackRaw = lastPt?.[s.key];
            const pctVal =
              hoveredVal != null
                ? hoveredVal
                : typeof fallbackRaw === "number" && Number.isFinite(fallbackRaw)
                ? (fallbackRaw - 1) * 100
                : null;
            return (
              <span key={s.key} className="tnum inline-flex items-center gap-1.5">
                <span
                  className="inline-block h-[2.5px] w-4 rounded"
                  style={{
                    backgroundColor: s.dashed ? "transparent" : s.color,
                    borderTop: s.dashed ? `2px dashed ${s.color}` : undefined,
                  }}
                />
                <span>{s.label}</span>
                {pctVal != null && (
                  <strong className={cn("font-mono", pctVal >= 0 ? "text-text" : "text-bear")}>
                    {pctVal >= 0 ? "+" : ""}
                    {pctVal.toFixed(1)}%
                  </strong>
                )}
              </span>
            );
          })}
        </div>
        <span className="tnum font-mono text-[11.5px] text-text-3">
          {hover ? `切片 ${hover.date}` : `${series[0].date} 至 ${lastPt.date}`}
        </span>
      </div>
      <EquityChartV5 mode="multi" multiSeries={multiSeries} height={268} onHover={setHover} />
    </div>
  );
}

export function StrategyGroupPanel({ strategies }: { strategies: StrategyOption[] }) {
  const { notify } = useToast();
  const { data: groups = [], isLoading } = useStrategyGroups();
  const createGroup = useCreateStrategyGroup();
  const deleteGroup = useDeleteStrategyGroup();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newMode, setNewMode] = useState<StrategyGroupAllocationMode>("shared_slot");
  const [newBenchmark, setNewBenchmark] = useState("510300.SH");

  const [addStrategyId, setAddStrategyId] = useState("");
  const [addRole, setAddRole] = useState<StrategyGroupRoleKey>("core");
  const [previewRegime, setPreviewRegime] = useState<StrategyGroupRegime>("RANGE");
  const [previewResult, setPreviewResult] = useState<RebalancePreviewResponse | null>(null);
  const [compareResult, setCompareResult] = useState<CompareModesResponse | null>(null);
  const [equityResult, setEquityResult] = useState<EquityCompareResponse | null>(null);
  const [dispatchResult, setDispatchResult] = useState<StrategyGroupDispatchResponse | null>(null);
  const [showMemberConfig, setShowMemberConfig] = useState(false);

  useEffect(() => {
    if (!selectedId && groups.length > 0) {
      setSelectedId(groups[0].id);
    } else if (selectedId && !groups.some((g) => g.id === selectedId)) {
      setSelectedId(groups[0]?.id ?? null);
    }
  }, [groups, selectedId]);

  const active: StrategyGroup | null = groups.find((g) => g.id === selectedId) ?? null;

  const updateGroup = useUpdateStrategyGroup(active?.id ?? null);
  const addMember = useAddStrategyGroupMember(active?.id ?? null);
  const updateMember = useUpdateStrategyGroupMember(active?.id ?? null);
  const deleteMember = useDeleteStrategyGroupMember(active?.id ?? null);
  const runPreview = useRebalancePreview(active?.id ?? null);
  const runCompare = useCompareStrategyGroup(active?.id ?? null);
  const runEquityCompare = useCompareStrategyGroupEquity(active?.id ?? null);
  const dispatchRebalance = useDispatchStrategyGroupRebalance(active?.id ?? null);
  const { data: recentRuns = [] } = useStrategyGroupRuns(active?.id ?? null);

  const [benchInput, setBenchInput] = useState("");
  const [confirmDeleteGroup, setConfirmDeleteGroup] = useState(false);
  const [confirmDispatch, setConfirmDispatch] = useState(false);

  useEffect(() => {
    setPreviewResult(null);
    setCompareResult(null);
    setEquityResult(null);
    setDispatchResult(null);
    setAddStrategyId("");
    setAddRole("core");
    setConfirmDeleteGroup(false);
    setConfirmDispatch(false);
  }, [selectedId]);

  useEffect(() => {
    setBenchInput(active?.benchmark_symbol ?? "");
  }, [active?.id, active?.benchmark_symbol]);

  const availableStrategies = strategies.filter(
    (s) => !active?.members.some((m) => m.strategy_id === s.id),
  );

  const handleCreate = () => {
    if (!newName.trim()) return;
    createGroup.mutate(
      {
        name: newName.trim(),
        allocation_mode: newMode,
        benchmark_symbol: newBenchmark.trim() || null,
        max_gross_exposure: 1.0,
        max_symbol_weight: 0.25,
        min_rebalance_delta: 0.005,
      },
      {
        onSuccess: (created) => {
          setShowCreate(false);
          setNewName("");
          setSelectedId(created.id);
          notify("组合已创建", created.name, "bull");
        },
        onError: (e) =>
          notify("创建失败", e instanceof Error ? e.message : "未知错误", "bear"),
      },
    );
  };

  const handleAddMember = () => {
    if (!active || !addStrategyId) return;
    addMember.mutate(
      {
        strategy_id: addStrategyId,
        role_key: addRole,
        enabled: addRole !== "bear",
        base_weight: addRole === "bear" ? 0 : 0.5,
        max_weight_cap: addRole === "bear" ? 0.5 : 1.0,
      },
      {
        onSuccess: () => {
          setAddStrategyId("");
          notify("已加入子策略腿", undefined, "bull");
        },
        onError: (e) =>
          notify("添加失败", e instanceof Error ? e.message : "未知错误", "bear"),
      },
    );
  };

  const handlePreview = () => {
    if (!active) return;
    runPreview.mutate(
      { macro_regime: previewRegime, persist: true },
      {
        onSuccess: (res) => setPreviewResult(res),
        onError: (e) =>
          notify("轧差预览失败", e instanceof Error ? e.message : "未知错误", "bear"),
      },
    );
  };

  const handleCompare = () => {
    if (!active) return;
    runCompare.mutate(
      { macro_regime: previewRegime, persist: true },
      {
        onSuccess: (res) => setCompareResult(res),
        onError: (e) =>
          notify("模式对比失败", e instanceof Error ? e.message : "未知错误", "bear"),
      },
    );
  };

  const handleEquityCompare = () => {
    if (!active) return;
    runEquityCompare.mutate(
      { bars: 260, fee_per_side: 0.0015, allow_offline_benchmark: true, persist: true },
      {
        onSuccess: (res) => setEquityResult(res),
        onError: (e) =>
          notify("净值曲线对比失败", e instanceof Error ? e.message : "未知错误", "bear"),
      },
    );
  };

  const handleDispatchPaper = () => {
    if (!active) return;
    dispatchRebalance.mutate(
      { mode: "paper", allocation_mode: active.allocation_mode, macro_regime: previewRegime, slot_scale: 1.0 },
      {
        onSuccess: (res) => {
          setDispatchResult(res);
          notify(
            res.deduplicated ? "已命中幂等调仓任务" : "已派发 Paper 调仓命令",
            `Command: ${res.command_id.slice(0, 8)}`,
            "bull",
          );
        },
        onError: (e) =>
          notify("派发被安全门禁拦截", e instanceof Error ? e.message : "未知错误", "bear"),
      },
    );
  };

  return (
    <div className="space-y-5">
      {/* Clean Universal Portfolio Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] border border-border bg-card px-5 py-4 shadow-card">
        <div>
          <h3 className="font-display text-[17px] font-bold text-text">多策略组合工作台</h3>
          <p className="mt-0.5 text-[13px] text-text-2">
            将任意多个独立策略自由编组，支持权重配比可视化、不同分配模式对比与组内反向单自动净额轧差省费。
          </p>
        </div>
        <VoltButton size="md" variant="primary" icon={<Plus />} onClick={() => setShowCreate(true)}>
          新建策略组合
        </VoltButton>
      </div>

      {isLoading ? (
        <div className="rounded-[20px] border border-border bg-card p-10 text-center text-[13px] text-text-2 shadow-card">
          正在加载策略组合…
        </div>
      ) : groups.length === 0 ? (
        <EmptyState
          icon={<Layers />}
          title="还没有多策略组合"
          description="将任意几个策略组合到一起，对比共享槽位、等权与自定义权重表现，并自动抵消组内反向交易节省手续费。"
          action={
            <VoltButton size="md" variant="primary" icon={<Plus />} onClick={() => setShowCreate(true)}>
              创建第一个策略组合
            </VoltButton>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          {/* 左侧：组合列表 */}
          <div className="space-y-3 xl:col-span-4">
            {groups.map((g) => {
              const selected = active?.id === g.id;
              const modeMeta = MODE_OPTIONS.find((m) => m.value === g.allocation_mode);
              const savedPct = Number(g.latest_run?.metrics_summary?.netting_saved_pct ?? 0);
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setSelectedId(g.id)}
                  className={cn(
                    "w-full rounded-[20px] border p-5 text-left transition-all",
                    selected
                      ? "border-accent/55 bg-card shadow-elevated ring-2 ring-accent/15"
                      : "border-border bg-card shadow-card hover:border-border-hover hover:shadow-elevated",
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate font-display text-[15.5px] font-bold text-text">{g.name}</div>
                      <div className="mt-1 flex items-center gap-2 text-[12px] text-text-2">
                        <span className="font-medium text-accent-text">{modeMeta?.label ?? g.allocation_mode}</span>
                        {g.resolved_benchmark_symbol && (
                          <span className="font-mono text-[11.5px] text-text-3">{g.resolved_benchmark_symbol}</span>
                        )}
                      </div>
                    </div>
                    <span className="tnum shrink-0 rounded-full bg-surface px-2.5 py-0.5 text-[11.5px] font-semibold text-text-2">
                      {g.enabled_member_count}/{g.member_count} 启用
                    </span>
                  </div>
                  <div className="tnum mt-4 grid grid-cols-3 gap-2 rounded-xl bg-surface px-3 py-2 text-[11.5px]">
                    <div>
                      <div className="text-text-3">敞口上限</div>
                      <div className="mt-0.5 font-display font-bold text-text">{pct(g.max_gross_exposure)}</div>
                    </div>
                    <div>
                      <div className="text-text-3">单票上限</div>
                      <div className="mt-0.5 font-display font-bold text-text">{pct(g.max_symbol_weight)}</div>
                    </div>
                    <div>
                      <div className="text-text-3">轧差省费</div>
                      <div className="mt-0.5 font-display font-bold text-bull">{savedPct.toFixed(1)}%</div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* 右侧：组合详情 + 动态权重可视化 + 轧差预览 + 对比 */}
          {active && (
            <div className="space-y-4 xl:col-span-8">
              <VoltCard className="space-y-5 rounded-[20px] p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-[19px] font-bold tracking-tight text-text">{active.name}</h3>
                    {active.description && (
                      <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-text-2">{active.description}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowMemberConfig((v) => !v)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 py-1.5 text-[12px] font-semibold text-text hover:border-border-hover"
                    >
                      <SlidersHorizontal className="size-3.5 text-accent-text" />
                      <span>编辑成员与权重 ({active.members.length})</span>
                      <ChevronDown className={cn("size-3.5 text-text-3 transition-transform duration-200", (showMemberConfig || active.members.length === 0) && "rotate-180")} />
                    </button>
                    <button
                      type="button"
                      disabled={deleteGroup.isPending}
                      onClick={() => setConfirmDeleteGroup(true)}
                      className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1.5 text-[12px] font-medium text-text-3 hover:border-bear/35 hover:bg-bear-soft hover:text-bear disabled:opacity-50"
                    >
                      <Trash2 className="size-3.5" />
                      删除
                    </button>
                  </div>
                </div>

                {/* Wealthfront-Style Fluid Colored Member Allocation Bar */}
                {active.members.length > 0 && (() => {
                  const enabledMembers = active.members.filter((m) => m.enabled);
                  const sumW = enabledMembers.reduce((acc, m) => acc + Math.max(0, m.base_weight), 0);
                  const palette = ["#0052ff", "#00a859", "#6366f1", "#d97706", "#0ea5e9"];
                  return (
                    <div className="space-y-3 rounded-2xl border border-border bg-surface/65 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                        <span className="font-semibold text-text">子策略权重配比</span>
                        <span className="tnum text-text-2">
                          已启用 {enabledMembers.length}/{active.members.length} 个策略 · 权重合计 {Math.round(sumW * 100)}%
                        </span>
                      </div>
                      <div className="flex h-3.5 w-full gap-1 overflow-hidden rounded-full bg-card p-0.5 shadow-card">
                        {enabledMembers.map((m, idx) => {
                          const pctW = sumW > 0 ? (m.base_weight / sumW) * 100 : 100 / Math.max(1, enabledMembers.length);
                          return (
                            <motion.div
                              key={m.id}
                              initial={false}
                              animate={{ width: `${pctW}%` }}
                              transition={{ type: "spring", stiffness: 320, damping: 32 }}
                              title={`${m.strategy_name}: ${Math.round(m.base_weight * 100)}%`}
                              className="h-full rounded-full"
                              style={{ background: palette[idx % palette.length] }}
                            />
                          );
                        })}
                      </div>
                      <div className="flex flex-wrap gap-x-5 gap-y-2 text-[12.5px] text-text-2">
                        {enabledMembers.map((m, idx) => (
                          <span key={m.id} className="tnum inline-flex items-center gap-2">
                            <span
                              className="size-2.5 rounded-full"
                              style={{ background: palette[idx % palette.length] }}
                            />
                            <span className="font-medium text-text">{m.strategy_name}</span>
                            <span className="font-display font-bold text-text">{Math.round(m.base_weight * 100)}%</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })()}

                {/* Clean Collapsible Member & Mode Configuration */}
                <SmoothCollapse open={showMemberConfig || active.members.length === 0}>
                <div className="space-y-4 border-t border-border pt-4">
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  <div>
                    <label className="mb-1.5 block text-[12px] font-medium text-text-2">资金分配模式</label>
                    <select
                      value={active.allocation_mode}
                      onChange={(e) =>
                        updateGroup.mutate({ allocation_mode: e.target.value as StrategyGroupAllocationMode })
                      }
                      className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-[12.5px] text-text focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                    >
                      {MODE_OPTIONS.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1.5 block text-[12px] font-medium text-text-2">对照基准标的（可选）</label>
                    <input
                      key={active.id}
                      value={benchInput}
                      onChange={(e) => setBenchInput(e.target.value)}
                      placeholder={active.resolved_benchmark_symbol ?? "自动推断"}
                      onBlur={() => {
                        const val = benchInput.trim();
                        if (val !== (active.benchmark_symbol ?? "")) {
                          updateGroup.mutate(
                            { benchmark_symbol: val || null },
                            {
                              onSuccess: () => notify("基准标的已更新", val || "恢复自动推断", "bull"),
                              onError: (e) => {
                                setBenchInput(active.benchmark_symbol ?? "");
                                notify("更新基准失败", e instanceof Error ? e.message : "未知错误", "bear");
                              },
                            },
                          );
                        }
                      }}
                      className="w-full rounded-xl border border-border bg-surface px-3 py-2 font-mono text-[12.5px] text-text focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-[12px] font-medium text-text-2">条件路由试算档位</label>
                    <select
                      value={previewRegime}
                      onChange={(e) => setPreviewRegime(e.target.value as StrategyGroupRegime)}
                      className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-[12.5px] text-text focus:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                    >
                      <option value="BULL">进攻档 (BULL)</option>
                      <option value="RANGE">均衡档 (RANGE)</option>
                      <option value="BEAR">防御档 (BEAR)</option>
                    </select>
                  </div>
                </div>

                {/* 成员表 */}
                <div className="space-y-3 border-t border-border pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold text-text">
                      成员策略管理 ({active.members.length})
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={addStrategyId}
                        onChange={(e) => setAddStrategyId(e.target.value)}
                        className="max-w-[200px] rounded-xl border border-border bg-surface px-2.5 py-1.5 text-[12.5px] text-text"
                      >
                        <option value="">选择已有策略...</option>
                        {availableStrategies.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                      <select
                        value={addRole}
                        onChange={(e) => setAddRole(e.target.value as StrategyGroupRoleKey)}
                        className="rounded-xl border border-border bg-surface px-2.5 py-1.5 text-[12.5px] text-text"
                      >
                        {ROLE_OPTIONS.map((r) => (
                          <option key={r.value} value={r.value}>
                            {r.label}
                          </option>
                        ))}
                      </select>
                      <VoltButton size="sm" variant="secondary" icon={<Plus />} onClick={handleAddMember} disabled={!addStrategyId}>
                        加入组合
                      </VoltButton>
                    </div>
                  </div>

                  {active.members.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-border p-5 text-center text-[12.5px] text-text-3">
                      暂无成员策略，从上方选择已有策略加入组合。
                    </div>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-border">
                      <table className="w-full text-left text-[12.5px]">
                        <thead className="bg-surface text-[11.5px] font-medium text-text-3">
                          <tr>
                            <th className="px-3 py-2.5">启用</th>
                            <th className="px-3 py-2.5">子策略</th>
                            <th className="px-3 py-2.5">角色</th>
                            <th className="px-3 py-2.5">基础权重</th>
                            <th className="px-3 py-2.5">上限</th>
                            <th className="px-3 py-2.5 text-right">操作</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {active.members.map((m) => (
                            <tr key={m.id} className="hover:bg-surface/60">
                              <td className="px-3 py-2.5">
                                <input
                                  type="checkbox"
                                  checked={m.enabled}
                                  disabled={updateMember.isPending}
                                  onChange={(e) =>
                                    updateMember.mutate(
                                      { memberId: m.id, body: { enabled: e.target.checked } },
                                      {
                                        onError: (err) =>
                                          notify("切换启用状态失败", err instanceof Error ? err.message : "未知错误", "bear"),
                                      },
                                    )
                                  }
                                  className="size-3.5 accent-[var(--accent)]"
                                />
                              </td>
                              <td className="px-3 py-2.5">
                                <div className="font-semibold text-text">{m.strategy_name}</div>
                                <div className="font-mono text-[11px] text-text-3">
                                  v{m.version_no ?? "—"} · {m.symbols.length} 标的
                                </div>
                              </td>
                              <td className="px-3 py-2.5">
                                <select
                                  value={m.role_key}
                                  onChange={(e) =>
                                    updateMember.mutate({ memberId: m.id, body: { role_key: e.target.value } })
                                  }
                                  className="rounded-lg border border-border bg-surface px-2 py-1 text-[12px] text-text"
                                >
                                  {ROLE_OPTIONS.map((r) => (
                                    <option key={r.value} value={r.value}>
                                      {r.label}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="px-3 py-2.5">
                                <input
                                  key={`${m.id}-bw-${m.base_weight}`}
                                  type="number"
                                  min={0}
                                  max={100}
                                  step={5}
                                  defaultValue={Math.round(m.base_weight * 100)}
                                  aria-label="基础权重百分比"
                                  onBlur={(e) => {
                                    const num = parseFloat(e.target.value);
                                    if (!Number.isFinite(num)) return;
                                    const clamped = Math.min(100, Math.max(0, num)) / 100;
                                    if (Math.abs(clamped - m.base_weight) > 1e-4) {
                                      updateMember.mutate(
                                        { memberId: m.id, body: { base_weight: clamped } },
                                        { onError: (err) => notify("更新权重失败", err instanceof Error ? err.message : "未知错误", "bear") },
                                      );
                                    }
                                  }}
                                  className="tnum w-16 rounded-lg border border-border bg-surface px-2 py-1 text-right font-mono text-[12px] text-text"
                                />
                                <span className="ml-1 text-[11.5px] text-text-3">%</span>
                              </td>
                              <td className="px-3 py-2.5">
                                <input
                                  key={`${m.id}-cap-${m.max_weight_cap}`}
                                  type="number"
                                  min={0}
                                  max={100}
                                  step={5}
                                  defaultValue={Math.round(m.max_weight_cap * 100)}
                                  aria-label="权重上限百分比"
                                  onBlur={(e) => {
                                    const num = parseFloat(e.target.value);
                                    if (!Number.isFinite(num)) return;
                                    const clamped = Math.min(100, Math.max(0, num)) / 100;
                                    if (Math.abs(clamped - m.max_weight_cap) > 1e-4) {
                                      updateMember.mutate(
                                        { memberId: m.id, body: { max_weight_cap: clamped } },
                                        { onError: (err) => notify("更新上限失败", err instanceof Error ? err.message : "未知错误", "bear") },
                                      );
                                    }
                                  }}
                                  className="tnum w-16 rounded-lg border border-border bg-surface px-2 py-1 text-right font-mono text-[12px] text-text"
                                />
                                <span className="ml-1 text-[11.5px] text-text-3">%</span>
                              </td>
                              <td className="px-3 py-2.5 text-right">
                                <button
                                  type="button"
                                  disabled={deleteMember.isPending}
                                  onClick={() =>
                                    deleteMember.mutate(m.id, {
                                      onSuccess: () => notify("已移除成员策略", m.strategy_name, "amber"),
                                      onError: (err) =>
                                        notify("移除成员失败", err instanceof Error ? err.message : "未知错误", "bear"),
                                    })
                                  }
                                  className="inline-grid size-7 place-items-center rounded-md text-text-3 hover:bg-bear-soft hover:text-bear disabled:opacity-40"
                                  title="移除成员"
                                  aria-label={`移除成员策略 ${m.strategy_name}`}
                                >
                                  <Trash2 className="inline size-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
                </div>
                </SmoothCollapse>

                <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
                  <VoltButton
                    size="sm"
                    variant="primary"
                    icon={<GitMerge />}
                    onClick={handlePreview}
                    disabled={runPreview.isPending}
                  >
                    {runPreview.isPending ? "计算中..." : "运行轧差预览 (Dry-Run)"}
                  </VoltButton>
                  <VoltButton
                    size="sm"
                    variant="secondary"
                    icon={<BarChart3 />}
                    onClick={handleCompare}
                    disabled={runCompare.isPending}
                  >
                    {runCompare.isPending ? "对比中..." : "一键对比 4 种分配模式"}
                  </VoltButton>
                  <VoltButton
                    size="sm"
                    variant="secondary"
                    icon={<Activity />}
                    onClick={handleEquityCompare}
                    disabled={runEquityCompare.isPending}
                  >
                    {runEquityCompare.isPending ? "回放中..." : "历史净值曲线对比"}
                  </VoltButton>
                  <VoltButton
                    size="sm"
                    variant="secondary"
                    icon={<Send />}
                    onClick={() => setConfirmDispatch(true)}
                    disabled={dispatchRebalance.isPending}
                  >
                    {dispatchRebalance.isPending ? "派发中..." : "派发 Paper 调仓"}
                  </VoltButton>
                </div>
              </VoltCard>

              {dispatchResult && (
                <VoltCard className="space-y-2 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-bull">
                      <ShieldCheck className="size-3.5" />
                      Command Bus 已入队 · {dispatchResult.mode}
                    </span>
                    <span className="font-mono text-[11px] text-text-2">
                      {dispatchResult.deduplicated ? "幂等去重命中" : "新建任务"} · {dispatchResult.status}
                    </span>
                  </div>
                  <div className="font-mono text-[11px] text-text-2">
                    command_id: {dispatchResult.command_id} · 新开仓许可: {dispatchResult.safety.new_entries_allowed ? "允许" : "阻断"} · 活跃成员 Run: {dispatchResult.safety.active_member_runs}
                  </div>
                  {dispatchResult.safety.reasons.map((r, idx) => (
                    <div key={idx} className="rounded bg-accent-soft/40 px-2.5 py-1 text-[11px] text-accent-text">
                      {r}
                    </div>
                  ))}
                </VoltCard>
              )}

              {equityResult && (
                <VoltCard className="space-y-3 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-accent-text">
                      4 模式因果净值对比 · {equityResult.start_date} ~ {equityResult.end_date}
                    </span>
                    <span
                      className={cn(
                        "rounded border px-2 py-0.5 font-mono text-[11px] font-semibold",
                        equityResult.data_source_mode === "live_cached"
                          ? "border-bull/40 bg-bull/10 text-bull"
                          : "border-accent/40 bg-accent-soft/40 text-accent-text",
                      )}
                    >
                      {equityResult.data_source_mode === "live_cached" ? "LIVE / CACHED" : "OFFLINE BENCHMARK"}
                    </span>
                  </div>
                  {equityResult.warnings.map((w, i) => (
                    <div key={i} className="rounded-lg border border-accent/30 bg-accent-soft/40 px-3 py-1.5 text-[11px] text-accent-text">
                      {w}
                    </div>
                  ))}
                  <GroupEquityChart series={equityResult.series} />
                  <div className="overflow-x-auto rounded-lg border border-border">
                    <table className="w-full text-left font-mono text-[11px]">
                      <thead className="bg-surface text-[11px] uppercase text-text-3">
                        <tr>
                          <th className="px-3 py-2">模式</th>
                          <th className="px-3 py-2">总收益</th>
                          <th className="px-3 py-2">年化</th>
                          <th className="px-3 py-2">最大回撤</th>
                          <th className="px-3 py-2">夏普</th>
                          <th className="px-3 py-2">均仓位</th>
                          <th className="px-3 py-2">换手/年</th>
                          <th className="px-3 py-2">轧差省费</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {equityResult.mode_metrics.map((m) => (
                          <tr key={m.allocation_mode}>
                            <td className="px-3 py-1.5 text-text">{m.label}</td>
                            <td className={cn("px-3 py-1.5 font-semibold", m.total_return_pct >= 0 ? "text-bull" : "text-bear")}>
                              {m.total_return_pct >= 0 ? "+" : ""}{m.total_return_pct.toFixed(2)}%
                            </td>
                            <td className="px-3 py-1.5 text-text-2">{m.cagr_pct.toFixed(2)}%</td>
                            <td className="px-3 py-1.5 text-bear">{m.max_drawdown_pct.toFixed(2)}%</td>
                            <td className="px-3 py-1.5 text-text">{m.sharpe.toFixed(2)}</td>
                            <td className="px-3 py-1.5 text-text-2">{m.avg_exposure_pct.toFixed(1)}%</td>
                            <td className="px-3 py-1.5 text-text-2">{m.turnover_x_per_year.toFixed(1)}x</td>
                            <td className="px-3 py-1.5 text-bull">{m.netting_saved_pct.toFixed(1)}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </VoltCard>
              )}

              {previewResult && (
                <VoltCard className="space-y-3 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-accent-text">
                      轧差预览 · {previewResult.allocation_mode}
                    </span>
                    <span className="font-mono text-[11px] text-text-2">
                      净敞口 {pct(previewResult.net_exposure_total)} · 现金保留 {pct(previewResult.cash_reserve)} · 省费 {previewResult.netting_saved_pct.toFixed(1)}%
                    </span>
                  </div>
                  {previewResult.warnings.map((w, i) => (
                    <div key={i} className="rounded-lg border border-accent/30 bg-accent-soft/40 px-3 py-1.5 text-[11px] text-accent-text">
                      {w}
                    </div>
                  ))}
                  <div className="overflow-x-auto rounded-lg border border-border">
                    <table className="w-full text-left font-mono text-[11px]">
                      <thead className="bg-surface text-[11px] uppercase text-text-3">
                        <tr>
                          <th className="px-3 py-2">标的</th>
                          <th className="px-3 py-2">动作</th>
                          <th className="px-3 py-2">原始汇总</th>
                          <th className="px-3 py-2">净目标</th>
                          <th className="px-3 py-2">抵消权重</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {previewResult.orders.map((o) => (
                          <tr key={o.symbol}>
                            <td className="px-3 py-1.5 text-text">{o.symbol}</td>
                            <td className="px-3 py-1.5 font-semibold text-accent-text">{o.action}</td>
                            <td className="px-3 py-1.5 text-text-2">{pct(o.gross_intent_weight)}</td>
                            <td className="px-3 py-1.5 text-text">{pct(o.net_target_weight)}</td>
                            <td className="px-3 py-1.5 text-bull">{pct(o.netting_saved_weight)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </VoltCard>
              )}

              {compareResult && (
                <VoltCard className="space-y-3 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
                      4 模式对比 · 宏观态 {compareResult.macro_regime}
                    </span>
                    <span className="font-mono text-[11px] text-text-3">
                      基准 {compareResult.resolved_benchmark_symbol ?? "—"}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                    {compareResult.modes.map((m) => (
                      <div key={m.allocation_mode} className="rounded-lg border border-border bg-surface/60 p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-text">{m.label}</span>
                          <span className="font-mono text-[11px] text-accent-text">
                            敞口 {pct(m.net_exposure_total)}
                          </span>
                        </div>
                        <div className="mt-1.5 flex items-center gap-3 font-mono text-[11px] text-text-2">
                          <span>现金 {pct(m.cash_reserve)}</span>
                          <span>BUY {m.action_counts.BUY ?? 0}</span>
                          <span>缩放 {(m.scaling_applied * 100).toFixed(0)}%</span>
                        </div>
                        <p className="mt-1.5 text-[11px] leading-relaxed text-text-3">{m.note}</p>
                      </div>
                    ))}
                  </div>
                </VoltCard>
              )}
              {recentRuns.length > 0 && (
                <VoltCard className="space-y-2.5 p-5">
                  <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
                    最近审计记录 · {recentRuns.length}
                  </div>
                  <div className="overflow-x-auto rounded-lg border border-border">
                    <table className="w-full text-left font-mono text-[11px]">
                      <thead className="bg-surface text-[11px] uppercase text-text-3">
                        <tr>
                          <th className="px-3 py-2">日期</th>
                          <th className="px-3 py-2">类型</th>
                          <th className="px-3 py-2">模式</th>
                          <th className="px-3 py-2">状态</th>
                          <th className="px-3 py-2">操作人</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {recentRuns.map((r) => (
                          <tr key={r.id}>
                            <td className="px-3 py-1.5 text-text-2">{r.as_of}</td>
                            <td className="px-3 py-1.5 text-accent-text">{r.mode}</td>
                            <td className="px-3 py-1.5 text-text">{r.allocation_mode}</td>
                            <td className={cn("px-3 py-1.5 font-semibold", r.status === "blocked" ? "text-bear" : "text-bull")}>
                              {r.status}
                            </td>
                            <td className="px-3 py-1.5 text-text-3">{r.created_by}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </VoltCard>
              )}
            </div>
          )}
        </div>
      )}

      <ObsidianModal open={showCreate} onClose={() => { setShowCreate(false); setNewName(""); }} title="新建多策略组合">
        <div className="space-y-3">
          <div>
            <label className="mb-1 block font-mono text-[11px] uppercase text-text-3">组合名称</label>
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="例如：A股核心组合 (Q-Mom + 三态参考)"
              className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text"
            />
          </div>
          <div>
            <label className="mb-1 block font-mono text-[11px] uppercase text-text-3">默认分配模式</label>
            <select
              value={newMode}
              onChange={(e) => setNewMode(e.target.value as StrategyGroupAllocationMode)}
              className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text"
            >
              {MODE_OPTIONS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block font-mono text-[11px] uppercase text-text-3">宏观基准标的（可选，留空自动推断）</label>
            <input
              value={newBenchmark}
              onChange={(e) => setNewBenchmark(e.target.value)}
              placeholder="510300.SH / BTC/USDT / SPY"
              className="w-full rounded-lg border border-border bg-surface px-3 py-2 font-mono text-sm text-text"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <VoltButton size="sm" variant="secondary" onClick={() => setShowCreate(false)}>
              取消
            </VoltButton>
            <VoltButton size="sm" variant="primary" onClick={handleCreate} disabled={!newName.trim() || createGroup.isPending}>
              创建组合
            </VoltButton>
          </div>
        </div>
      </ObsidianModal>
      {active && (
        <ObsidianModal
          open={confirmDeleteGroup}
          onClose={() => setConfirmDeleteGroup(false)}
          tone="danger"
          title="确认删除多策略组合"
          subtitle={`将删除「${active.name}」及其成员关联（已有 paper/live 运行记录的组合将被后端保护禁止删除）。`}
        >
          <div className="flex justify-end gap-2 pt-2">
            <VoltButton size="sm" variant="secondary" onClick={() => setConfirmDeleteGroup(false)}>
              取消
            </VoltButton>
            <VoltButton
              size="sm"
              variant="primary"
              disabled={deleteGroup.isPending}
              onClick={() => {
                deleteGroup.mutate(active.id, {
                  onSuccess: () => {
                    setConfirmDeleteGroup(false);
                    notify("组合已删除", active.name, "bull");
                  },
                  onError: (e) => {
                    setConfirmDeleteGroup(false);
                    notify("无法删除", e instanceof Error ? e.message : "存在运行记录", "bear");
                  },
                });
              }}
            >
              {deleteGroup.isPending ? "删除中…" : "确认删除"}
            </VoltButton>
          </div>
        </ObsidianModal>
      )}
      {active && (
        <ObsidianModal
          open={confirmDispatch}
          onClose={() => setConfirmDispatch(false)}
          tone="amber"
          title="确认派发 Paper 组合调仓"
          subtitle={`将通过 Command Bus 为「${active.name}」派发当前模式 (${active.allocation_mode}) 下的净额调仓命令。`}
        >
          <div className="space-y-3">
            <div className="rounded-xl border border-border bg-surface p-3.5 font-mono text-[12px] text-text-2">
              调度模式：<span className="font-semibold text-text">{active.allocation_mode}</span>
              <br />
              宏观状态：<span className="font-semibold text-text">{previewRegime}</span>
              <br />
              启用成员：<span className="font-semibold text-text">{active.members.filter((m) => m.enabled).length} / {active.members.length} 腿</span>
            </div>
            <div className="flex justify-end gap-2">
              <VoltButton size="sm" variant="secondary" onClick={() => setConfirmDispatch(false)}>
                取消
              </VoltButton>
              <VoltButton
                size="sm"
                variant="primary"
                disabled={dispatchRebalance.isPending}
                onClick={() => {
                  setConfirmDispatch(false);
                  handleDispatchPaper();
                }}
              >
                {dispatchRebalance.isPending ? "派发中…" : "确认派发 Paper 调仓"}
              </VoltButton>
            </div>
          </div>
        </ObsidianModal>
      )}
    </div>
  );
}
