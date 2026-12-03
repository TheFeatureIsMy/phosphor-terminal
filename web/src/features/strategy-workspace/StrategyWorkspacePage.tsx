import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { backtestRequestBody } from "@/lib/backtest-request";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Cpu,
  GitBranch,
  History,
  PlayCircle,
  Plus,
  Rocket,
  Shield,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { EmptyState } from "@/components/shell/EmptyState";
import { ObsidianModal } from "@/components/shell/ObsidianModal";
import { Skeleton } from "@/components/shell/Skeleton";
import { VoltButton } from "@/components/shell/VoltButton";
import { VoltCard } from "@/components/shell/VoltCard";
import RubberSegment from "@/components/RubberSegment";
import SpecularButton from "@/components/SpecularButton";
import { useCreateVersion, useStrategyWorkspace, useValidateDSL } from "@/lib/hooks";
import { useMarketScope } from "@/lib/market";
import { cn } from "@/lib/utils";
import { statusTone } from "@/lib/statusTone";

import { CanvasEditor } from "@/canvas/CanvasEditor";
import { PageHeader } from "@/components/shell/PageHeader";
import { StrategyCardGrid, type WorkspaceTab } from "./StrategyCardGrid";
import { VersionTimeline, type VersionItem } from "./VersionTimeline";
import { PublishFlow } from "./PublishFlow";

interface StrategyBrief {
  id: string;
  name: string;
  strategy_type: string;
  status: string;
}

/** 三套可直接在画布编辑的 Composable DSL v2.5 初始骨架 */
const STARTER_TEMPLATES: { id: "rsi" | "smc_radar" | "hotspot_x"; name: string; desc: string; dsl: Record<string, unknown> }[] = [
  {
    id: "rsi",
    name: "RSI 超卖反转",
    desc: "RSI < 30 抄底 · > 70 止盈（默认经典）",
    dsl: {
      schema_version: "2.5",
      timeframe: "1h",
      symbols: ["BTC/USDT"],
      entry: {
        logic: "AND",
        rules: [{ type: "indicator_threshold", indicator: "rsi", params: { period: 14 }, operator: "<", value: 30 }],
      },
      exit: {
        logic: "OR",
        rules: [{ type: "indicator_threshold", indicator: "rsi", params: { period: 14 }, operator: ">", value: 70 }],
      },
      filters: [],
      position_sizing: { type: "fixed_pct", position_pct: 0.02 },
      risk: { stoploss: -0.05, max_open_trades: 3 },
      metadata: { name: "RSI 超卖反弹模板", description: "RSI < 30 超卖买入,RSI > 70 超买卖出" },
    },
  },
  {
    id: "smc_radar",
    name: "操纵雷达护盾 + EMA",
    desc: "结合反庄分过滤(<0.5)防被砸盘收割",
    dsl: {
      schema_version: "2.5",
      timeframe: "1h",
      symbols: ["BTC/USDT", "SOL/USDT"],
      entry: {
        logic: "AND",
        rules: [{ type: "indicator_threshold", indicator: "rsi", params: { period: 14 }, operator: "<", value: 42 }],
      },
      exit: {
        logic: "OR",
        rules: [{ type: "indicator_threshold", indicator: "rsi", params: { period: 14 }, operator: ">", value: 68 }],
      },
      filters: [{ type: "manipulation_score", max_score: 0.5, missing_data_policy: "degrade_to_paper_only" }],
      position_sizing: { type: "fixed_pct", position_pct: 0.03 },
      risk: { stoploss: -0.04, max_open_trades: 2 },
      metadata: { name: "操纵雷达防割趋势", description: "叠加 5 层操纵雷达风险门槛" },
    },
  },
  {
    id: "hotspot_x",
    name: "突发热点 & X 共振",
    desc: "热点热度 ≥ 55 + 情绪正偏驱动介入",
    dsl: {
      schema_version: "2.5",
      timeframe: "15m",
      symbols: ["SOL/USDT"],
      entry: {
        logic: "AND",
        rules: [{ type: "news_heat_filter", indicator: "news_heat", params: { keywords: ["ETF", "SOL"] }, operator: ">=", value: 55, missing_data_policy: "degrade_to_paper_only" }],
      },
      exit: {
        logic: "OR",
        rules: [{ type: "indicator_threshold", indicator: "rsi", params: { period: 14 }, operator: ">", value: 75 }],
      },
      filters: [{ type: "sentiment_filter", indicator: "sentiment_score", params: { source: "combined", requirePositive: false }, operator: ">=", value: 0.1, missing_data_policy: "degrade_to_paper_only" }],
      position_sizing: { type: "fixed_pct", position_pct: 0.02 },
      risk: { stoploss: -0.04, max_open_trades: 2 },
      metadata: { name: "突发热点 & X 催化策略", description: "热点热度 + X 舆情过滤入场" },
    },
  },
];

type TabId = WorkspaceTab;

const TABS: { id: TabId; label: string; icon: typeof Cpu }[] = [
  { id: "canvas", label: "画布", icon: Cpu },
  { id: "validation", label: "校验", icon: ShieldCheck },
  { id: "backtest", label: "回测", icon: History },
  { id: "dryrun", label: "Dry-run", icon: PlayCircle },
  { id: "versions", label: "版本", icon: GitBranch },
  { id: "publish", label: "发布", icon: Rocket },
];

export default function StrategyWorkspacePage() {
  const [searchParams] = useSearchParams();
  const keywordHint = searchParams.get("keyword");
  const { meta } = useMarketScope();
  const { data: strategiesRaw } = useQuery({
    queryKey: ["strategies", "list"],
    queryFn: () => api.get<StrategyBrief[]>("/api/v2/strategies"),
  });
  const strategies = Array.isArray(strategiesRaw) ? strategiesRaw : [];
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab] = useState<TabId>("canvas");
  const [view, setView] = useState<"grid" | "detail">("grid");
  // grid 视图不预选策略;进入详情才确定 activeId
  const activeId = view === "detail" ? (selectedId ?? strategies[0]?.id ?? null) : null;

  const { data: workspace, isLoading } = useStrategyWorkspace(activeId);
  const validate = useValidateDSL();
  const createVersion = useCreateVersion(activeId);
  const [saveMsg, setSaveMsg] = useState("");

  const qc = useQueryClient();
  const [showNew, setShowNew] = useState(false);
  const [newName, setNewName] = useState("");
  const [templateId, setTemplateId] = useState<"rsi" | "smc_radar" | "hotspot_x">(
    keywordHint ? "hotspot_x" : "rsi"
  );
  const createStrategy = useMutation({
    mutationFn: async (name: string) => {
      const tpl = STARTER_TEMPLATES.find((t) => t.id === templateId) ?? STARTER_TEMPLATES[0];
      const dsl = structuredClone(tpl.dsl);
      const targetSymbols =
        keywordHint
          ? [
              keywordHint.includes("/") || keywordHint.includes(".") || /^[A-Z]{2,6}$/.test(keywordHint.trim())
                ? keywordHint.trim()
                : `${keywordHint.trim()}/USDT`,
            ]
          : templateId === "smc_radar"
          ? meta.watchSymbols.slice(0, 2)
          : [meta.defaultSymbol];
      (dsl as { symbols?: string[] }).symbols = targetSymbols;
      const created = await api.post<{ id: string }>("/api/v2/strategies", { name, strategy_type: "rule_dsl", source_type: "manual" });
      await api.post(`/api/v2/strategies/${created.id}/versions`, { rule_dsl: dsl, created_by: "web" });
      return created;
    },
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: ["strategies"] });
      setShowNew(false);
      setNewName("");
      const id = (created as { id?: string } | undefined)?.id;
      if (id) {
        setSelectedId(id);
        setView("detail");
        setTab("canvas");
      }
    },
  });

  const active = strategies?.find((s) => s.id === activeId);
  const ws = workspace as Record<string, unknown> | undefined;
  const versions = (ws?.versions ?? []) as Record<string, unknown>[];
  const latest = versions[0];
  const latestVersionId = String(ws?.latest_version_id ?? latest?.id ?? "");



  // Auto-validate on version load
  useEffect(() => {
    if (latest?.rule_dsl && tab === "validation" && !validate.data && !validate.isPending) {
      validate.mutate(latest.rule_dsl as Record<string, unknown>);
    }
  }, [latest, tab, validate]);

  const recentBacktests = (ws?.recent_backtests ?? []) as Record<string, unknown>[];
  const recentDryruns = (ws?.recent_dryruns ?? []) as Record<string, unknown>[];
  const readiness = ws?.readiness as Record<string, unknown> | undefined;

  const openStrategy = (id: string, targetTab: TabId) => {
    setSelectedId(id);
    setTab(targetTab);
    setView("detail");
  };

  return (
    <div className="flex h-full flex-col">
      {view === "grid" ? (
        /* 卡片网格视图(整页) */
        <div className="mx-auto min-h-0 w-full max-w-[1520px] flex-1 overflow-y-auto px-5 py-4">
          <PageHeader
            eyebrow="STRATEGY WORKBENCH"
            title="策略工作台"
            subtitle="每个策略一张卡 · 点卡片进入画布 / 校验 / 回测 / 版本 / 发布"
            trailing={
              <VoltButton size="md" icon={<Plus />} onClick={() => setShowNew(true)}>新建策略</VoltButton>
            }
          />
          {(strategies ?? []).length === 0 ? (
            <div className="mt-4 space-y-4">
              <EmptyState
                icon={<Cpu />}
                title="尚无策略，可从下方任一架构模板起步"
                description="所有积木均接入真实 DSL 校验与回测引擎，创建后可在可视化画布自由增删修改。"
              />
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                {STARTER_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => {
                      setTemplateId(tpl.id);
                      setNewName(tpl.name);
                      setShowNew(true);
                    }}
                    className="obsidian-hairline rounded-xl border border-white/[0.08] bg-[#0f1218] p-4 text-left transition hover:border-[#e5a93c]/50 hover:bg-[#131822]"
                  >
                    <div className="font-mono text-[10px] uppercase tracking-wider text-[#e5a93c]">STARTER TEMPLATE</div>
                    <div className="mt-1 font-display text-[14px] font-bold text-white">{tpl.name}</div>
                    <div className="mt-1 text-xs text-[#949ba6]">{tpl.desc}</div>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mt-4">
              <StrategyCardGrid strategies={strategies ?? []} onOpen={openStrategy} />
            </div>
          )}
        </div>
      ) : (
      <>
      {/* 顶部 HUD */}
      <div className="flex items-center gap-3 border-b border-border px-7 py-3">
        <button onClick={() => setView("grid")} className="flex items-center gap-1 rounded-lg px-2 py-1 text-[12.5px] font-semibold text-text-2 transition-colors hover:bg-surface-hover hover:text-text">
          <ArrowLeft className="size-3.5" />返回
        </button>
        <div className="flex-1" />
        {active && (
          <>
            <span className="font-display text-[15px] font-bold text-text">{active.name}</span>
            <span className="rounded-md bg-accent-soft px-2 py-0.5 font-mono text-[11px] font-semibold text-accent-text">
              v{String(latest?.version_no ?? "—")}
            </span>
            <span
              className="rounded-md px-2 py-0.5 text-[11px] font-semibold"
              style={{
                color: statusTone(active.status),
                background: `color-mix(in srgb, ${statusTone(active.status)} 12%, transparent)`,
              }}
            >
              {active.status}
            </span>
          </>
        )}
      </div>

      {/* Tab 栏 */}
      <div className="border-b border-border px-7 py-2.5">
        <RubberSegment
          items={TABS.map((t) => ({
            value: t.id,
            label: (
              <span className="inline-flex items-center gap-1.5">
                <t.icon className="size-3.5" />
                {t.label}
              </span>
            ),
          }))}
          value={tab}
          onChange={(v) => setTab(v as TabId)}
          size="sm"
          trackColor="#121620"
          thumbColor="#e5a93c"
          textColor="#949ba6"
          activeTextColor="#08090c"
        />
      </div>

      <div className="flex min-h-0 flex-1">

        {/* 内容区 */}
        <div className="min-w-0 flex-1 overflow-y-auto">
          {isLoading ? (
            <div className="space-y-3 p-6">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-20" style={{ opacity: 1 - i * 0.2 } as React.CSSProperties} />
              ))}
            </div>
          ) : !activeId ? (
            <EmptyState icon={<Cpu />} title="选择策略" description="从左侧选择一个策略查看工作区。" />
          ) : (
            <>
              {/* 画布 Tab：可编辑 + AI 生成 */}
              {tab === "canvas" && (
                <div className="h-full">
                  {saveMsg && (
                    <div className="absolute left-1/2 top-16 z-20 -translate-x-1/2 rounded-lg bg-accent-soft px-3 py-1.5 text-[12px] font-medium text-accent-text shadow-modal">
                      {saveMsg}
                    </div>
                  )}
                  <CanvasEditor
                    initialDsl={(latest?.rule_dsl as Record<string, unknown>) ?? null}
                    keywordHint={keywordHint}
                    onSave={(dsl) => {
                      setSaveMsg("");
                      createVersion.mutate(
                        { rule_dsl: dsl, created_by: "web-canvas" },
                        {
                          onSuccess: () => setSaveMsg("已保存为新版本"),
                          onError: (e) => setSaveMsg(e instanceof Error ? e.message : "保存失败"),
                        }
                      );
                    }}
                  />
                </div>
              )}

              {/* 校验 Tab */}
              {tab === "validation" && (
                <div className="space-y-4 p-6">
                  <ValidationPanel
                    validate={validate}
                    latest={latest}
                    latestVersionId={latestVersionId}
                  />
                </div>
              )}

              {/* 回测 Tab */}
              {tab === "backtest" && (
                <div className="space-y-4 p-6">
                  <BacktestPanel
                    backtests={recentBacktests}
                    latestVersionId={latestVersionId}
                    dsl={(latest?.rule_dsl as Record<string, unknown> | undefined) ?? null}
                  />
                </div>
              )}

              {/* Dry-run Tab */}
              {tab === "dryrun" && (
                <div className="space-y-4 p-6">
                  <DryrunPanel
                    dryruns={recentDryruns}
                    latestVersionId={latestVersionId}
                    readiness={readiness}
                  />
                </div>
              )}

              {/* 版本 Tab */}
              {tab === "versions" && (
                <div className="p-6">
                  <VoltCard className="p-[22px]">
                    <div className="mb-4 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
                      版本时间线 · {versions.length}
                    </div>
                    <VersionTimeline strategyId={activeId ?? ""} versions={versions as unknown as VersionItem[]} latestVersionId={latestVersionId} />
                  </VoltCard>
                </div>
              )}

              {/* 发布 Tab */}
              {tab === "publish" && (
                <div className="p-6">
                  <VoltCard className="p-[22px]">
                    <div className="mb-4 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
                      发布上线(目标 dry-run)
                    </div>
                    <PublishFlow
                      version={latest ? { id: latestVersionId, version_no: Number(latest.version_no ?? 0), status: String(latest.status ?? "draft") } : null}
                      onGoto={(t) => setTab(t)}
                    />
                  </VoltCard>
                </div>
              )}
            </>
          )}
        </div>
      </div>
      </>
      )}

      {/* 新建策略弹窗(grid / detail 共用) */}
      {showNew && (
        <ObsidianModal
          open
          onClose={() => setShowNew(false)}
          tone="amber"
          maxWidth="max-w-[480px]"
          eyebrow="STRATEGY WORKBENCH"
          title="新建策略"
          subtitle="挑选一套可自由修改的 Rule DSL v2.5 初始骨架："
          footer={
            <>
              <VoltButton variant="secondary" onClick={() => setShowNew(false)}>取消</VoltButton>
              <SpecularButton
                size="sm"
                tint="#e5a93c"
                tintOpacity={0.32}
                disabled={!newName.trim() || createStrategy.isPending}
                onClick={() => createStrategy.mutate(newName.trim())}
              >
                {createStrategy.isPending ? "创建中…" : "创建"}
              </SpecularButton>
            </>
          }
        >
          <div className="space-y-3">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="策略名称"
              autoFocus
              className="w-full rounded-lg border border-white/10 bg-[#141821] px-3 py-2.5 text-[13px] text-text outline-none focus:border-[#e5a93c]/60"
            />
            <div className="grid grid-cols-1 gap-2">
              {STARTER_TEMPLATES.map((tpl) => {
                const active = templateId === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setTemplateId(tpl.id)}
                    className={cn(
                      "rounded-lg border px-3 py-2 text-left transition",
                      active
                        ? "border-[#e5a93c]/60 bg-[#e5a93c]/12"
                        : "border-white/[0.07] bg-[#121620] hover:border-white/20"
                    )}
                  >
                    <div className="text-xs font-semibold text-white">{tpl.name}</div>
                    <div className="mt-0.5 text-[11px] text-[#949ba6]">{tpl.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>
          {createStrategy.isError && (
            <div className="mt-2 rounded-lg bg-bear/10 px-3 py-2 text-[12px] text-bear">创建失败,请重试</div>
          )}
        </ObsidianModal>
      )}
    </div>
  );
}

/* ================= 校验面板 ================= */

function ValidationPanel({
  validate,
  latest,
  latestVersionId,
}: {
  validate: ReturnType<typeof useValidateDSL>;
  latest: Record<string, unknown> | undefined;
  latestVersionId: string;
}) {
  const result = validate.data;

  if (!latest) {
    return <EmptyState icon={<ShieldCheck />} title="无版本" description="该策略暂无版本可校验。" />;
  }

  return (
    <div className="space-y-4">
      {/* 校验操作 */}
      <VoltCard className="p-[22px]">
        <div className="flex items-center justify-between">
          <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
            DSL 校验
          </div>
          <VoltButton
            size="sm"
            onClick={() => validate.mutate(latest.rule_dsl as Record<string, unknown>)}
            disabled={validate.isPending}
          >
            {validate.isPending ? "校验中…" : "重新校验"}
          </VoltButton>
        </div>
        {result && (
          <div className="mt-4 space-y-3">
            {/* 总状态 */}
            <div className={cn(
              "flex items-center gap-2.5 rounded-lg px-3.5 py-2.5 text-[13px] font-semibold",
              result.valid ? "bg-bull/10 text-bull" : "bg-bear/10 text-bear"
            )}>
              {result.valid ? <CheckCircle2 className="size-4" /> : <XCircle className="size-4" />}
              {result.valid ? "校验通过" : `校验失败 (${result.error_count} 个错误)`}
              {result.warning_count > 0 && (
                <span className="ml-2 text-warn">
                  <AlertTriangle className="mr-1 inline size-3.5" />
                  {result.warning_count} 个警告
                </span>
              )}
            </div>

            {/* 错误列表 */}
            {result.errors.length > 0 && (
              <div className="space-y-1.5">
                <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-bear">错误</div>
                {result.errors.map((e, i) => (
                  <div key={i} className="rounded-lg border border-bear/20 bg-bear/5 px-3 py-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-bear/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-bear">{e.code}</span>
                      <span className="font-mono text-[11px] text-text-3">{e.path}</span>
                    </div>
                    <div className="mt-1 text-[12px] text-text">{e.message}</div>
                  </div>
                ))}
              </div>
            )}

            {/* 警告列表 */}
            {result.warnings.length > 0 && (
              <div className="space-y-1.5">
                <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-warn">警告</div>
                {result.warnings.map((w, i) => (
                  <div key={i} className="rounded-lg border border-warn/20 bg-warn/5 px-3 py-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-warn/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-warn">{w.code}</span>
                      <span className="font-mono text-[11px] text-text-3">{w.path}</span>
                    </div>
                    <div className="mt-1 text-[12px] text-text">{w.message}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        {!result && !validate.isPending && (
          <div className="mt-3 text-[12.5px] text-text-2">
            点击「重新校验」对当前版本 DSL 进行完整规则校验。
          </div>
        )}
      </VoltCard>

      {/* 版本信息 */}
      <VoltCard className="p-[22px]">
        <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
          版本信息
        </div>
        <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2">
          {[
            ["版本号", String(latest.version_no ?? "—")],
            ["状态", String(latest.status ?? "—")],
            ["DSL Hash", String(latest.dsl_hash ?? "—").slice(0, 16) + "…"],
            ["版本 ID", latestVersionId.slice(0, 8) + "…"],
          ].map(([k, v]) => (
            <div key={k}>
              <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-text-3">{k}</div>
              <div className="tnum mt-0.5 font-mono text-[13px] font-semibold text-text">{v}</div>
            </div>
          ))}
        </div>
      </VoltCard>
    </div>
  );
}

/* ================= 回测面板 ================= */

function BacktestPanel({
  backtests,
  latestVersionId,
  dsl,
}: {
  backtests: Record<string, unknown>[];
  latestVersionId: string;
  dsl: Record<string, unknown> | null;
}) {
  const { meta } = useMarketScope();
  const [starting, setStarting] = useState(false);
  const [message, setMessage] = useState("");
  const symbols = Array.isArray(dsl?.symbols)
    ? (dsl.symbols as unknown[]).map(String)
    : [meta.defaultSymbol];

  const start = async () => {
    if (!latestVersionId || !dsl) return;
    setStarting(true);
    setMessage("");
    try {
      await api.post("/api/v2/backtest", backtestRequestBody({
        dsl,
        strategyVersionId: latestVersionId,
        symbols,
      }));
      setMessage("回测已提交。完成后记录会出现在下面。");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "提交失败");
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* 启动回测 */}
      <VoltCard className="p-[22px]">
        <div className="flex items-center justify-between">
          <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
            回测
          </div>
          <VoltButton
            size="sm"
            icon={<History />}
            disabled={starting || !latestVersionId || !dsl}
            onClick={() => void start()}
          >
            {starting ? "提交中…" : "启动回测"}
          </VoltButton>
        </div>
        <div className="mt-2 text-[12.5px] text-text-2">
          对当前版本运行历史回测,验证策略在过去行情中的表现。
        </div>
        {message && <div className="mt-3 font-mono text-[12px] text-text-2">{message}</div>}
      </VoltCard>

      {/* 回测记录 */}
      <VoltCard className="overflow-hidden">
        <div className="border-b border-border px-5 py-3.5 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
          回测记录 · {backtests.length}
        </div>
        {backtests.length === 0 ? (
          <EmptyState compact icon={<History />} title="暂无回测记录" description="启动一次回测后,结果会显示在这里。" />
        ) : (
          <div className="divide-y divide-border/50">
            {backtests.map((bt) => (
              <div key={String(bt.id)} className="flex items-center gap-4 px-5 py-3">
                <span className="font-mono text-[12px] font-semibold text-text">#{String(bt.id)}</span>
                <span
                  className="rounded-md px-2 py-0.5 text-[11px] font-semibold"
                  style={{
                    color: statusTone(String(bt.status ?? "")),
                    background: `color-mix(in srgb, ${statusTone(String(bt.status ?? ""))} 12%, transparent)`,
                  }}
                >
                  {String(bt.status ?? "—")}
                </span>
                <div className="ml-auto flex items-center gap-4 font-mono text-[12px]">
                  {bt.total_return != null && (
                    <span className={Number(bt.total_return) >= 0 ? "text-bull" : "text-bear"}>
                      {Number(bt.total_return) >= 0 ? "+" : ""}{Number(bt.total_return).toFixed(2)}%
                    </span>
                  )}
                  {bt.sharpe_ratio != null && (
                    <span className="text-text-2">Sharpe {Number(bt.sharpe_ratio).toFixed(2)}</span>
                  )}
                  {bt.max_drawdown != null && (
                    <span className="text-bear">MDD {Number(bt.max_drawdown).toFixed(1)}%</span>
                  )}
                  {bt.win_rate != null && (
                    <span className="text-text-2">胜率 {Number(bt.win_rate).toFixed(0)}%</span>
                  )}
                </div>
                <span className="font-mono text-[11px] text-text-3">
                  {bt.started_at ? new Date(String(bt.started_at)).toLocaleDateString("zh-CN") : "—"}
                </span>
              </div>
            ))}
          </div>
        )}
      </VoltCard>
    </div>
  );
}

/* ================= Dry-run 面板 ================= */

function DryrunPanel({
  dryruns,
  latestVersionId,
  readiness,
}: {
  dryruns: Record<string, unknown>[];
  latestVersionId: string;
  readiness: Record<string, unknown> | undefined;
}) {
  const readinessChecks = (readiness?.checks ?? []) as Record<string, unknown>[];

  return (
    <div className="space-y-4">
      {/* 就绪状态 */}
      {readiness && (
        <VoltCard className="p-[22px]">
          <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
            <Shield className="size-4 text-accent-text" />
            策略就绪检查
          </div>
          <div className="mt-3 space-y-1.5">
            {readinessChecks.map((c) => {
              const ok = ["pass", "ok", "healthy"].includes(String(c.status ?? "").toLowerCase());
              return (
                <div key={String(c.key)} className="flex items-center gap-2.5 py-1">
                  <span className={cn("size-1.5 rounded-full", ok ? "bg-bull" : "bg-bear")} />
                  <span className="flex-1 text-[12.5px] text-text-2">{String(c.label ?? c.key)}</span>
                  <span className={cn("font-mono text-[11px] font-semibold", ok ? "text-bull" : "text-bear")}>
                    {String(c.value ?? c.status ?? "—")}
                  </span>
                </div>
              );
            })}
          </div>
        </VoltCard>
      )}

      {/* Dry-run 记录 */}
      <VoltCard className="overflow-hidden">
        <div className="border-b border-border px-5 py-3.5 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
          Dry-run 记录 · {dryruns.length}
        </div>
        {dryruns.length === 0 ? (
          <EmptyState compact icon={<PlayCircle />} title="暂无 Dry-run 记录" description="启动模拟运行后,状态会显示在这里。" />
        ) : (
          <div className="divide-y divide-border/50">
            {dryruns.map((dr) => (
              <div key={String(dr.id)} className="flex items-center gap-4 px-5 py-3">
                <span className="font-mono text-[12px] font-semibold text-text">#{String(dr.id).slice(0, 8)}</span>
                <span className="rounded-md bg-accent-soft px-2 py-0.5 font-mono text-[11px] font-semibold text-accent-text">
                  {String(dr.mode ?? "—")}
                </span>
                <span
                  className="rounded-md px-2 py-0.5 text-[11px] font-semibold"
                  style={{
                    color: statusTone(String(dr.status ?? "")),
                    background: `color-mix(in srgb, ${statusTone(String(dr.status ?? ""))} 12%, transparent)`,
                  }}
                >
                  {String(dr.status ?? "—")}
                </span>
                <span className="ml-auto font-mono text-[11px] text-text-3">
                  {dr.started_at ? new Date(String(dr.started_at)).toLocaleString("zh-CN", { hour12: false }) : "—"}
                </span>
              </div>
            ))}
          </div>
        )}
      </VoltCard>
    </div>
  );
}