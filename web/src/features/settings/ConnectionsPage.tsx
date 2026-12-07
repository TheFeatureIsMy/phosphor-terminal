import { useEffect, useMemo, useState, type ComponentType } from "react";
import { useSearchParams } from "react-router-dom";
import { motion } from "motion/react";
import {
  Activity,
  Bell,
  Bot,
  CandlestickChart,
  CheckCircle2,
  Cpu,
  ExternalLink,
  Eye,
  EyeOff,
  FileCode2,
  GitBranch,
  KeyRound,
  Layers,
  Newspaper,
  Search,
  Sparkles,
  Terminal,
  Trash2,
  Zap,
} from "lucide-react";
import BorderGlow from "@/components/BorderGlow";
import CountUp from "@/components/CountUp";
import GlareHover from "@/components/GlareHover";
import RubberSegment from "@/components/RubberSegment";
import SpecularButton from "@/components/SpecularButton";
import SpotlightCard from "@/components/SpotlightCard";
import SquishSwitch from "@/components/SquishSwitch";
import StatusMark from "@/components/StatusMark";
import WakeSlider from "@/components/WakeSlider";
import { ObsidianDrawer } from "@/components/shell/ObsidianDrawer";
import { ObsidianModal } from "@/components/shell/ObsidianModal";
import { PageHeader } from "@/components/shell/PageHeader";
import { VoltButton } from "@/components/shell/VoltButton";
import {
  useAdminProviders,
  useBulkImportProviders,
  useCreateProvider,
  useDeleteProvider,
  useDeployFutuOpenD,
  useDetectLocalRuntimes,
  useOpenRouterOAuthExchange,
  useProviderRoutingSummary,
  useSetPrimaryProvider,
  useTestProvider,
  useToggleProvider,
  useUpdateProvider,
} from "@/lib/hooks";
import {
  ALL_PROVIDER_SCHEMAS,
  CATEGORY_LABELS,
  CONNECTION_GROUPS,
  CONNECTION_META,
  type FieldDef,
  type ProviderSchema,
} from "@/lib/provider-schemas";
import type { AdminProvider, ProviderRoutingItem } from "@/lib/types";
import { useTheme } from "@/theme/ThemeProvider";
import { cn } from "@/lib/utils";

const GROUP_ICONS: Record<string, ComponentType<{ className?: string }>> = {
  trade: Zap,
  market: CandlestickChart,
  feed: Newspaper,
  chain: Layers,
  notify: Bell,
  model: Bot,
};

const FALLBACK_PURPOSE: Record<string, string> = {
  cex: "交易所与券商账户。建议仅开启交易读取权限，切勿开通提现。",
  dex: "链上钱包私钥接入。请严格在受控硬件或独立子钱包中授权。",
  market_data: "公开与专业行情接口，为全市场扫盘和回测引擎提供 K 线。",
  social: "社交舆论信号读取通道，增强情绪因子与热点聚合。",
  news: "财经快讯与宏观公告情报源，支撑事件驱动与 AI 投研。",
  onchain: "大额转账与链上资金流向追踪数据。",
  notification: "策略触发、风险熔断与操纵雷达预警秒级触达通道。",
  llm: "投研分析、Rule DSL 编译与多智能体辩论底层大模型。",
};

const GROUP_BENEFITS: Record<string, string> = {
  trade: "交易执行通道 · 同市场配多家时以显式「主力」路由下单，其余保持备选对账。",
  market: "行情主备链 · 系统按 Priority 权重与健康延迟自动瀑布降级（主源 → 东财/公开兜底）。",
  feed: "多源情报并行 · 财联社、Finnhub、Tiingo 与 X 社交信号并行抓取后去重融合。",
  chain: "链上资金取证 · 巨鲸动向与交易所净流入汇总进入操纵雷达 C 层证据。",
  notify: "全通道并行广播 · 告警和实盘成交通知同步推送至所有已启用的终端群聊。",
  model: "大模型角色分工 · 支持指定快扫、深度推理与故障自动备胎模型。",
};

const DRAFT_PREFIX = "alphaloop:provider-draft:";
const PKCE_VERIFIER_KEY = "alphaloop:openrouter-pkce-verifier";

type DraftPayload = {
  values: Record<string, string>;
  instanceDraft: string | null;
  mode: "demo" | "live" | null;
};

function loadDraft(schemaKey: string): DraftPayload | null {
  try {
    const raw = sessionStorage.getItem(`${DRAFT_PREFIX}${schemaKey}`);
    return raw ? (JSON.parse(raw) as DraftPayload) : null;
  } catch {
    return null;
  }
}

function saveDraft(schemaKey: string, data: DraftPayload) {
  try {
    sessionStorage.setItem(`${DRAFT_PREFIX}${schemaKey}`, JSON.stringify(data));
  } catch {
    // ignore storage errors
  }
}

function clearDraft(schemaKey: string) {
  try {
    sessionStorage.removeItem(`${DRAFT_PREFIX}${schemaKey}`);
  } catch {
    // ignore
  }
}

async function startOpenRouterOAuth() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const b64url = (buf: Uint8Array) =>
    btoa(String.fromCharCode(...buf)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const verifier = b64url(bytes);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const challenge = b64url(new Uint8Array(digest));
  sessionStorage.setItem(PKCE_VERIFIER_KEY, verifier);
  const cbUrl = `${window.location.origin}/settings?tab=connections&group=model&openrouter_oauth=1`;
  const authUrl = `https://openrouter.ai/auth?callback_url=${encodeURIComponent(cbUrl)}&code_challenge=${encodeURIComponent(challenge)}&code_challenge_method=S256`;
  window.location.assign(authUrl);
}

function schemaMonogram(name: string, label: string): string {
  const clean = name.replace(/[^a-zA-Z0-9]/g, "");
  if (clean.length >= 2) return clean.slice(0, 2).toUpperCase();
  return label.slice(0, 2).toUpperCase();
}

export default function ConnectionsPage() {
  const { isDark } = useTheme();
  const { data: providers, isError } = useAdminProviders();
  const routingQ = useProviderRoutingSummary();
  const [params, setParams] = useSearchParams();
  const requested = params.get("group");
  const group = CONNECTION_GROUPS.some((g) => g.id === requested) ? requested! : CONNECTION_GROUPS[0].id;

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "configured" | "unconfigured">("all");
  const [editingSchema, setEditingSchema] = useState<ProviderSchema | null>(null);
  const [cardNotice, setCardNotice] = useState<Record<string, string>>({});
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [bannerMsg, setBannerMsg] = useState("");

  const detectLocal = useDetectLocalRuntimes();
  const createProvider = useCreateProvider();
  const oauthExchange = useOpenRouterOAuthExchange();
  const rows = providers ?? [];

  useEffect(() => {
    const code = params.get("code");
    const oauthFlag = params.get("openrouter_oauth");
    if (!code || !oauthFlag) return;
    const verifier = sessionStorage.getItem(PKCE_VERIFIER_KEY);
    if (!verifier) return;
    sessionStorage.removeItem(PKCE_VERIFIER_KEY);
    oauthExchange.mutate(
      { code, code_verifier: verifier },
      {
        onSuccess: () => {
          setBannerMsg("OpenRouter OAuth 一键授权成功，已自动加密保存。");
          const next = new URLSearchParams(params);
          next.delete("code");
          next.delete("openrouter_oauth");
          next.set("group", "model");
          setParams(next, { replace: true });
        },
        onError: (err) => setBannerMsg(`OpenRouter 授权换取失败：${explain(err)}`),
      },
    );
  }, [params, setParams, oauthExchange]);

  const totalConfigured = useMemo(
    () =>
      ALL_PROVIDER_SCHEMAS.filter((schema) => {
        const match = rowsFor(schema, rows)[0];
        return isConfiguredRow(schema, match);
      }).length,
    [rows],
  );

  const visible = useMemo(() => {
    const spec = CONNECTION_GROUPS.find((g) => g.id === group)!;
    const q = query.trim().toLowerCase();
    return ALL_PROVIDER_SCHEMAS.filter((schema) => {
      if (!spec.categories.includes(schema.category)) return false;
      const existing = rowsFor(schema, rows)[0];
      const configured = isConfiguredRow(schema, existing);
      if (statusFilter === "configured" && !configured) return false;
      if (statusFilter === "unconfigured" && configured) return false;
      if (!q) return true;
      return `${schema.label} ${schema.name}`.toLowerCase().includes(q);
    }).sort((a, b) => {
      const ra = rowsFor(a, rows)[0];
      const rb = rowsFor(b, rows)[0];
      const actA = ra?.is_active ? 2 : isConfiguredRow(a, ra) ? 1 : 0;
      const actB = rb?.is_active ? 2 : isConfiguredRow(b, rb) ? 1 : 0;
      if (actA !== actB) return actB - actA;
      return spec.categories.indexOf(a.category) - spec.categories.indexOf(b.category);
    });
  }, [group, query, statusFilter, rows]);

  const switchGroup = (id: string) => {
    setQuery("");
    const next = new URLSearchParams(params);
    next.set("group", id);
    setParams(next, { replace: true });
  };

  const groupRouteHint = (groupId: string): string => {
    const r = routingQ.data;
    if (!r) return "加载路由中…";
    switch (groupId) {
      case "trade":
        return r.execution.primary ? `主力: ${r.execution.primary.provider_name}` : "未设主力通道";
      case "market":
        return r.market_data.chain[0] ? `主源: ${r.market_data.chain[0].provider_name}` : "内置 K线 + 东财";
      case "feed":
        return r.intelligence.sources.length > 0
          ? `${r.intelligence.sources.length} 路并行 (${r.intelligence.sources[0].provider_name})`
          : "默认公开热点";
      case "notify":
        return r.notification.channels.length > 0 ? `${r.notification.channels.length} 通道已激活` : "未绑告警群";
      case "model":
        return r.llm.routes.primary ? `主力: ${r.llm.routes.primary.instance_name}` : "未配置模型";
      default:
        return "按优先级调度";
    }
  };

  const openRouteTarget = (targetGroup: string, item?: ProviderRoutingItem | null) => {
    switchGroup(targetGroup);
    if (item) {
      const schema = ALL_PROVIDER_SCHEMAS.find(
        (s) => s.category === item.category && s.name === item.provider_name,
      );
      if (schema) setEditingSchema(schema);
    }
  };

  return (
    <div className="w-full space-y-5 px-5 py-5 pb-28 xl:px-7 2xl:px-8">
      <PageHeader
        eyebrow="CONNECTIONS STUDIO · 多市场数据源中心"
        title="连接与多资产数据源"
        subtitle="统一托管多市场券商、行情、情报与 AI 模型凭据，按租户加密落盘。"
        trailing={
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2 rounded-xl border border-border bg-surface px-3 py-1.5 font-mono text-[11.5px]">
              <span className="size-2 rounded-full bg-bull" />
              <span className="text-text-2">已激活</span>
              <span className="tnum font-bold text-text">
                <CountUp to={totalConfigured} from={0} duration={0.6} />
              </span>
              <span className="text-text-3">/ {ALL_PROVIDER_SCHEMAS.length}</span>
            </div>
            <VoltButton
              size="sm"
              variant="secondary"
              icon={<Cpu className="size-3.5" />}
              disabled={detectLocal.isPending}
              onClick={() => {
                detectLocal.mutate(undefined, {
                  onSuccess: (res) => {
                    setBannerMsg(
                      res.total === 0
                        ? "未检测到本机运行中的 Ollama / 本地 AI 网关 / Freqtrade / miniQMT 服务。"
                        : `发现 ${res.total} 个本机运行服务，可直接一键绑定。`,
                    );
                  },
                  onError: (err) => setBannerMsg(explain(err)),
                });
              }}
            >
              {detectLocal.isPending ? "探测中…" : "探测本机服务"}
            </VoltButton>
            <SpecularButton
              size="sm"
              tint="#e5a93c"
              tintOpacity={0.28}
              onClick={() => setShowBulkModal(true)}
            >
              <FileCode2 className="size-3.5" />
              批量导入 .env
            </SpecularButton>
          </div>
        }
      />

      {/* Interactive Live Routing Strip */}
      {routingQ.data && (
        <SpotlightCard
          theme={isDark ? "dark" : "light"}
          spotlightSize={360}
          intensity={isDark ? 0.1 : 0.05}
          borderGlow={0.35}
          className="!rounded-2xl !border !border-border !bg-card !p-3.5 shadow-card"
        >
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2 font-mono text-[11px] font-semibold text-text">
              <GitBranch className="size-3.5 text-accent-text" />
              <span>多源智能路由与分配总览</span>
            </div>
            <span className="font-mono text-[10.5px] text-text-3">点击任意槽位直达对应分组配置</span>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
            <RouteSlotButton
              label="交易主力路由"
              value={
                routingQ.data.execution.primary
                  ? `${routingQ.data.execution.primary.provider_name} · P${routingQ.data.execution.primary.priority}`
                  : "未绑定实盘/模拟"
              }
              active={Boolean(routingQ.data.execution.primary)}
              onClick={() => openRouteTarget("trade", routingQ.data.execution.primary)}
            />
            <RouteSlotButton
              label="行情瀑布主备"
              value={
                routingQ.data.market_data.chain.length > 0
                  ? routingQ.data.market_data.chain.slice(0, 2).map((i) => i.provider_name).join(" → ")
                  : "内置 K 线 + 东财"
              }
              active={routingQ.data.market_data.chain.length > 0}
              onClick={() => openRouteTarget("market", routingQ.data.market_data.chain[0])}
            />
            <RouteSlotButton
              label="AI 大模型分工"
              value={
                routingQ.data.llm.routes.primary
                  ? `${routingQ.data.llm.routes.primary.instance_name}${routingQ.data.llm.routes.fallback ? ` / 备:${routingQ.data.llm.routes.fallback.instance_name}` : ""}`
                  : "尚未绑定模型"
              }
              active={Boolean(routingQ.data.llm.routes.primary)}
              onClick={() => openRouteTarget("model", routingQ.data.llm.routes.primary)}
            />
            <RouteSlotButton
              label="情报并行聚合"
              value={
                routingQ.data.intelligence.sources.length > 0
                  ? `${routingQ.data.intelligence.sources.length} 路 (${routingQ.data.intelligence.sources.slice(0, 2).map((i) => i.provider_name).join(", ")})`
                  : "财联社 / 公开热点"
              }
              active={routingQ.data.intelligence.sources.length > 0}
              onClick={() => openRouteTarget("feed", routingQ.data.intelligence.sources[0])}
            />
            <RouteSlotButton
              label="告警并发广播"
              value={
                routingQ.data.notification.channels.length > 0
                  ? `${routingQ.data.notification.channels.length} 通道 (${routingQ.data.notification.channels.slice(0, 2).map((i) => i.provider_name).join(", ")})`
                  : "暂未绑定告警群"
              }
              active={routingQ.data.notification.channels.length > 0}
              onClick={() => openRouteTarget("notify", routingQ.data.notification.channels[0])}
            />
          </div>
        </SpotlightCard>
      )}

      {(bannerMsg || (detectLocal.data?.detected?.length ?? 0) > 0) && (
        <div className="rounded-2xl border border-accent/25 bg-accent-soft/45 px-4 py-3 text-[12px]">
          {bannerMsg && <p className="font-mono text-text">{bannerMsg}</p>}
          {(detectLocal.data?.detected?.length ?? 0) > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-2.5">
              {detectLocal.data!.detected.map((item) => (
                <GlareHover
                  key={`${item.provider_name}:${item.endpoint}`}
                  width="auto"
                  height="auto"
                  borderRadius="10px"
                  background="var(--card)"
                  borderColor="var(--border)"
                  glareColor={isDark ? "#e5a93c" : "#c26d0b"}
                  glareOpacity={0.12}
                >
                  <div className="flex items-center gap-2.5 px-3 py-2">
                    <span className="size-2 rounded-full bg-bull" />
                    <span className="font-mono text-[11.5px] font-semibold text-text">{item.label}</span>
                    <span className="font-mono text-[11px] text-text-3">{item.endpoint}</span>
                    {(item.category === "llm" || item.provider_name === "qmt_bridge" || item.provider_name === "futu") && (
                      <VoltButton
                        size="sm"
                        variant="primary"
                        disabled={createProvider.isPending}
                        onClick={() => {
                          createProvider.mutate(
                            {
                              category: item.category,
                              provider_name: item.provider_name,
                              ...(item.category === "llm" ? { instance_name: item.provider_name } : {}),
                              enabled: true,
                              config:
                                item.category === "llm"
                                  ? { base_url: item.endpoint, model: item.suggested_model || "default" }
                                  : item.provider_name === "futu"
                                  ? { mode: "simulate", opend_host: "127.0.0.1", opend_port: 11111 }
                                  : { base_url: item.endpoint },
                            },
                            {
                              onSuccess: () =>
                                setBannerMsg(
                                  item.category === "llm"
                                    ? `已自动绑定 ${item.label} (${item.suggested_model || "default"})。`
                                    : `已自动绑定 ${item.label} (${item.endpoint})。`,
                                ),
                              onError: (err) => setBannerMsg(explain(err)),
                            },
                          );
                        }}
                      >
                        一键绑定
                      </VoltButton>
                    )}
                  </div>
                </GlareHover>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Main 2-Column Studio Split */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[248px_minmax(0,1fr)]">
        {/* Left Category Rail */}
        <aside className="space-y-2">
          <div
            role="tablist"
            aria-label="连接分组"
            className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:gap-1.5 lg:overflow-visible"
          >
            {CONNECTION_GROUPS.map((item) => {
              const Icon = GROUP_ICONS[item.id] ?? Zap;
              const active = item.id === group;
              const schemasInGroup = ALL_PROVIDER_SCHEMAS.filter((s) => item.categories.includes(s.category));
              const count = schemasInGroup.filter((s) => isConfiguredRow(s, rowsFor(s, rows)[0])).length;
              const total = schemasInGroup.length;
              const pct = total > 0 ? Math.round((count / total) * 100) : 0;

              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => switchGroup(item.id)}
                  className={cn(
                    "relative flex shrink-0 flex-col gap-1.5 rounded-xl border px-3.5 py-2.5 text-left transition-colors lg:w-full",
                    active
                      ? "border-accent/45 bg-accent-soft/70 text-text shadow-card"
                      : "border-border bg-card/70 text-text-2 hover:border-border-hover hover:bg-surface",
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="connections-rail-indicator"
                      transition={{ type: "spring", stiffness: 460, damping: 36 }}
                      className="absolute inset-y-2 left-0 w-1 rounded-r-full bg-accent"
                    />
                  )}
                  <div className="flex items-center justify-between gap-2 pl-1">
                    <span className="flex items-center gap-2 text-[13.5px] font-semibold">
                      <Icon className={cn("size-4", active ? "text-accent-text" : "text-text-3")} />
                      <span>{item.label}</span>
                    </span>
                    <span
                      className={cn(
                        "tnum rounded-md px-1.5 py-0.5 font-mono text-[10.5px]",
                        count > 0 ? "bg-bull/12 font-semibold text-bull" : "bg-surface text-text-3",
                      )}
                    >
                      {count}/{total}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pl-1">
                    <span className="truncate font-mono text-[10px] text-text-3">{groupRouteHint(item.id)}</span>
                  </div>
                  <div className="ml-1 h-0.5 w-full overflow-hidden rounded-full bg-surface">
                    <div
                      className="h-full rounded-full bg-accent transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Right Workspace Grid */}
        <section className="min-w-0 space-y-4">
          {/* Sub-header Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card/75 px-4 py-3">
            <p className="min-w-0 flex-1 text-[12.5px] leading-5 text-text-2">
              {GROUP_BENEFITS[group] ?? "按类别统一接入对应外部数据源。"}
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <RubberSegment
                items={[
                  { value: "all", label: "全部" },
                  { value: "configured", label: "已配置" },
                  { value: "unconfigured", label: "未配置" },
                ]}
                value={statusFilter}
                onChange={(v) => setStatusFilter(v as "all" | "configured" | "unconfigured")}
                size="sm"
                trackColor="var(--surface)"
                thumbColor="var(--accent)"
                textColor="var(--text-2)"
                activeTextColor="var(--on-accent)"
                aria-label="连接状态筛选"
              />
              <label className="relative flex items-center">
                <Search className="pointer-events-none absolute left-2.5 size-3.5 text-text-3" />
                <input
                  type="search"
                  name="provider-filter"
                  autoComplete="off"
                  data-lpignore="true"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="筛选名称…"
                  className="w-[170px] rounded-lg border border-border bg-surface py-1.5 pl-8 pr-3 font-mono text-[12px] text-text outline-none transition focus:border-accent/60"
                />
              </label>
            </div>
          </div>

          {group === "dex" && (
            <p className="rounded-xl border border-warn/40 bg-warn/10 px-4 py-2.5 font-mono text-[12px] text-warn">
              实验占位：DEX 链上协议适配器尚未接通自动签名执行，请优先使用 CEX / 美港 A 股券商通道。
            </p>
          )}

          {isError && (
            <p className="rounded-xl border border-bear/30 bg-bear/10 px-4 py-2.5 font-mono text-[12px] text-bear">
              已保存的连接列表暂时未能读取，请确认后端服务正在运行。
            </p>
          )}

          {visible.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card/40 py-14 text-center">
              <Sparkles className="size-6 text-text-3" />
              <p className="mt-2 font-mono text-[12.5px] text-text-2">当前筛选条件下没有匹配的连接项。</p>
              {(query || statusFilter !== "all") && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setStatusFilter("all");
                  }}
                  className="mt-2 font-mono text-[11.5px] text-accent-text hover:underline"
                >
                  重置筛选条件
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 2xl:grid-cols-3">
              {visible.map((schema) => {
                const key = `${schema.category}/${schema.name}`;
                return (
                  <ConnectionCard
                    key={key}
                    schema={schema}
                    providers={rows}
                    notice={cardNotice[key] ?? ""}
                    onNotice={(msg) => setCardNotice((prev) => ({ ...prev, [key]: msg }))}
                    onOpen={() => setEditingSchema(schema)}
                  />
                );
              })}
            </div>
          )}
        </section>
      </div>

      {editingSchema && (
        <ProviderConfigDrawer
          key={`${editingSchema.category}/${editingSchema.name}`}
          schema={editingSchema}
          providers={rows}
          onClose={() => setEditingSchema(null)}
          onNotice={(key, msg) => setCardNotice((prev) => ({ ...prev, [key]: msg }))}
        />
      )}

      {showBulkModal && (
        <BulkImportModal
          onClose={() => setShowBulkModal(false)}
          onImported={(msg) => setBannerMsg(msg)}
        />
      )}
    </div>
  );
}

function RouteSlotButton({
  label,
  value,
  active,
  onClick,
}: {
  label: string;
  value: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "group flex flex-col justify-between rounded-xl border px-3 py-2 text-left transition",
        active
          ? "border-accent/30 bg-surface hover:border-accent/60"
          : "border-border/80 bg-surface/60 hover:border-border-hover",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] text-text-3">{label}</span>
        <span className={cn("size-1.5 rounded-full", active ? "bg-bull" : "bg-text-3/40")} />
      </div>
      <div className="mt-1 truncate font-mono text-[11.5px] font-medium text-text group-hover:text-accent-text">
        {value}
      </div>
    </button>
  );
}

function ConnectionCard({
  schema,
  providers,
  notice,
  onNotice,
  onOpen,
}: {
  schema: ProviderSchema;
  providers: AdminProvider[];
  notice: string;
  onNotice: (msg: string) => void;
  onOpen: () => void;
}) {
  const { isDark } = useTheme();
  const test = useTestProvider();
  const setPrimary = useSetPrimaryProvider();
  const matches = rowsFor(schema, providers);
  const existing = matches[0];
  const prior = configOf(existing);
  const modeValue: "demo" | "live" = prior.mode === "live" ? "live" : "demo";
  const binance = schema.category === "cex" && schema.name === "binance";
  const meta = CONNECTION_META[`${schema.category}/${schema.name}`];
  const href = binance
    ? modeValue === "demo"
      ? "https://demo.binance.com/en/my/settings/api-management"
      : "https://www.binance.com/zh-CN/my/settings/api-management"
    : meta?.href;
  const hrefLabel = binance
    ? modeValue === "demo"
      ? "模拟盘密钥"
      : "主站密钥"
    : meta?.hrefLabel;
  const purpose = meta?.purpose ?? FALLBACK_PURPOSE[schema.category] ?? "保存后供对应模块读取。";
  const badge = statusBadge(schema, existing, matches.length);
  const chip = summaryChip(schema, existing);
  const configured = badge.text === "已配置";
  const isPrimary = Boolean(existing?.is_active);
  const latency = existing?.latency_ms != null ? Number(existing.latency_ms) : null;

  async function runTest() {
    if (existing?.id == null) return;
    try {
      const result = (await test.mutateAsync(Number(existing.id))) as {
        success?: boolean;
        error?: string | null;
        status?: string;
        latency_ms?: number | null;
      };
      onNotice(
        result.success
          ? `连接可用${result.latency_ms != null ? ` · ${result.latency_ms} ms` : ""}`
          : `测试未通过：${result.error || result.status || "未知原因"}`,
      );
    } catch (err) {
      onNotice(explain(err));
    }
  }

  const cardInner = (
    <SpotlightCard
      theme={isDark ? "dark" : "light"}
      spotlightSize={210}
      intensity={isDark ? 0.13 : 0.07}
      borderGlow={configured ? 0.55 : 0.32}
      spotlightColor={configured ? "#14c878" : "#e5a93c"}
      className={cn(
        "!h-full !rounded-[14px] !border !bg-card !p-4 shadow-card transition",
        configured ? "!border-bull/35" : "!border-border",
      )}
    >
      <article
        onClick={onOpen}
        className="flex h-full cursor-pointer flex-col justify-between gap-3.5"
      >
        <div className="min-w-0">
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <div
                className={cn(
                  "flex size-9 shrink-0 items-center justify-center rounded-xl border font-mono text-[11px] font-bold tracking-wider",
                  isPrimary
                    ? "border-accent/50 bg-accent-soft text-accent-text"
                    : configured
                    ? "border-bull/40 bg-bull/12 text-bull"
                    : "border-border bg-surface text-text-2",
                )}
              >
                {schemaMonogram(schema.name, schema.label)}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h3 className="truncate text-[14.5px] font-semibold text-text">{schema.label}</h3>
                  <span className="rounded bg-surface px-1.5 py-0.5 font-mono text-[9.5px] text-text-3">
                    {CATEGORY_LABELS[schema.category] ?? schema.category}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  {isPrimary && (
                    <span className="rounded border border-accent/45 bg-accent-soft px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-accent-text">
                      主力
                    </span>
                  )}
                  {existing != null && Number(existing.priority ?? 0) > 0 && (
                    <span className="tnum rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[9.5px] text-text-2">
                      P{Number(existing.priority)}
                    </span>
                  )}
                  {chip && (
                    <span className="max-w-[140px] truncate rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[9.5px] text-text-2">
                      {chip}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 flex-col items-end gap-1">
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px]",
                  configured
                    ? "border-bull/30 bg-bull/10 text-bull"
                    : "border-border bg-surface text-text-3",
                )}
              >
                <StatusMark
                  status={configured ? "done" : existing?.enabled === false ? "cancelled" : "running"}
                  size={10}
                  color={configured ? "#14c878" : "#e5a93c"}
                />
                {badge.text}
              </span>
              {latency != null && latency >= 0 && (
                <span className="tnum font-mono text-[10px] text-text-3">{latency}ms</span>
              )}
            </div>
          </div>

          <p className="mt-3 line-clamp-2 text-[12.5px] leading-5 text-text-2">{purpose}</p>

          {existing?.last_error != null && String(existing.last_error) !== "" && (
            <p className="mt-1.5 line-clamp-1 font-mono text-[11px] text-bear">
              {String(existing.last_error)}
            </p>
          )}
        </div>

        <div
          onClick={(e) => e.stopPropagation()}
          className="flex flex-wrap items-center justify-between gap-2 border-t border-border/80 pt-3"
        >
          <div className="min-w-0">
            {href && hrefLabel ? (
              <a
                href={href}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1 font-mono text-[11px] text-text-2 transition hover:border-accent/40 hover:text-text"
              >
                <span className="truncate">{hrefLabel}</span>
                <ExternalLink className="size-3 shrink-0" />
              </a>
            ) : (
              <span className="font-mono text-[10.5px] text-text-3">本地密钥加密托管</span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {existing?.id != null && existing.enabled !== false && !existing.is_active && (
              <VoltButton
                size="sm"
                variant="secondary"
                disabled={setPrimary.isPending}
                onClick={() => {
                  setPrimary.mutate(Number(existing.id), {
                    onSuccess: () => onNotice("已设为该类别主力通道。"),
                    onError: (err) => onNotice(explain(err)),
                  });
                }}
              >
                设为主力
              </VoltButton>
            )}
            {existing?.id != null && (
              <VoltButton
                size="sm"
                variant="secondary"
                disabled={test.isPending}
                onClick={() => void runTest()}
              >
                {test.isPending ? "测速…" : "测试"}
              </VoltButton>
            )}
            <VoltButton size="sm" variant={existing ? "secondary" : "primary"} onClick={onOpen}>
              {existing ? "更换" : "填入"}
            </VoltButton>
          </div>
        </div>
        {notice && <p className="font-mono text-[11px] text-accent-text">{notice}</p>}
      </article>
    </SpotlightCard>
  );

  if (isPrimary) {
    return (
      <BorderGlow
        glowColor="40 80 58"
        backgroundColor="var(--card)"
        borderRadius={14}
        glowIntensity={0.8}
        fillOpacity={0.22}
        className="h-full"
      >
        {cardInner}
      </BorderGlow>
    );
  }
  return cardInner;
}

function ProviderConfigDrawer({
  schema,
  providers,
  onClose,
  onNotice,
}: {
  schema: ProviderSchema;
  providers: AdminProvider[];
  onClose: () => void;
  onNotice: (key: string, msg: string) => void;
}) {
  const create = useCreateProvider();
  const update = useUpdateProvider();
  const remove = useDeleteProvider();
  const toggle = useToggleProvider();
  const test = useTestProvider();
  const setPrimary = useSetPrimaryProvider();
  const deployOpenD = useDeployFutuOpenD();
  const [opendStatusMsg, setOpendStatusMsg] = useState("");

  const schemaKey = `${schema.category}/${schema.name}`;
  const matches = rowsFor(schema, providers);
  const initialDraft = loadDraft(schemaKey);
  const [instanceDraft, setInstanceDraft] = useState<string | null>(() => initialDraft?.instanceDraft ?? null);
  const [mode, setMode] = useState<"demo" | "live" | null>(() => initialDraft?.mode ?? null);
  const [message, setMessage] = useState(() => (initialDraft ? "已恢复上次未保存的草稿（不含密钥原文）。" : ""));
  const [confirmDelete, setConfirmDelete] = useState(false);

  const defaultInstance = String(matches[0]?.instance_name ?? schema.name);
  const instanceName = instanceDraft ?? defaultInstance;
  const resolvedName = instanceName.trim() || schema.name;
  const existing =
    schema.category === "llm"
      ? matches.find((row) => String(row.instance_name) === resolvedName)
      : matches[0];
  const prior = configOf(existing);

  const [priorityVal, setPriorityVal] = useState<number>(() =>
    existing?.priority != null ? Number(existing.priority) : 0,
  );
  const [routingRole, setRoutingRole] = useState<string>(() =>
    typeof prior.routing_role === "string" && prior.routing_role ? prior.routing_role : "default",
  );

  const initialDefaults = useMemo(() => {
    const d: Record<string, string> = {};
    for (const field of schema.configFields) {
      const current = prior[field.key];
      d[field.key] = current != null && current !== "" ? String(current) : (field.defaultValue ?? "");
    }
    return d;
  }, [schema.configFields, prior]);

  const [values, setValues] = useState<Record<string, string>>(() => {
    const next: Record<string, string> = {};
    for (const field of schema.configFields) {
      const drafted = initialDraft?.values?.[field.key];
      next[field.key] = drafted != null && drafted !== "" ? drafted : (initialDefaults[field.key] ?? "");
    }
    return next;
  });

  useEffect(() => {
    const changed =
      instanceDraft !== null ||
      mode !== null ||
      schema.configFields.some((f) => (values[f.key] ?? "") !== (initialDefaults[f.key] ?? ""));
    if (!changed) return;
    const nonSecret: Record<string, string> = {};
    for (const field of schema.configFields) {
      if (values[field.key] != null) nonSecret[field.key] = values[field.key];
    }
    saveDraft(schemaKey, { values: nonSecret, instanceDraft, mode });
  }, [schemaKey, schema.configFields, values, instanceDraft, mode, initialDefaults]);

  const modeValue: "demo" | "live" = mode ?? (prior.mode === "live" || prior.mode === "real" ? "live" : "demo");
  const binance = schema.category === "cex" && schema.name === "binance";
  const alpaca = schema.category === "cex" && schema.name === "alpaca";
  const futu = schema.category === "cex" && schema.name === "futu";
  const busy = create.isPending || update.isPending || remove.isPending || toggle.isPending || test.isPending;

  async function save() {
    const modeArg = binance ? modeValue : alpaca || futu ? (modeValue === "live" ? "live" : "demo") : null;
    const config = buildConfig(schema, values, prior, modeArg);
    if (alpaca) config.mode = modeValue === "live" ? "live" : "paper";
    if (futu) config.mode = modeValue === "live" ? "real" : "simulate";
    if (schema.category === "llm") config.routing_role = routingRole;

    const creds = buildCredentials(schema, values);
    const missingCreds = schema.credentialFields.filter((field) => field.required && !creds?.[field.key]);
    const missingConfig = schema.configFields.filter(
      (field) => field.required && field.type !== "boolean" && (config[field.key] == null || config[field.key] === ""),
    );
    if (missingConfig.length > 0) {
      setMessage(`请先填写${missingConfig.map((field) => field.label).join("、")}。`);
      return;
    }
    if (!existing && missingCreds.length > 0) {
      setMessage(`请先填写${missingCreds.map((field) => field.label).join("、")}。`);
      return;
    }
    if (existing && creds && missingCreds.length > 0) {
      setMessage("更换密钥时，必填项需一并填写；若不改密钥请全部留空。");
      return;
    }

    const body: Record<string, unknown> = {
      category: schema.category,
      provider_name: schema.name,
      enabled: true,
      priority: Math.min(Math.max(Math.round(priorityVal), 0), 10000),
      config,
    };
    if (schema.category === "llm") body.instance_name = resolvedName;
    if (creds) body.credentials = creds;

    try {
      if (existing?.id != null) {
        await update.mutateAsync({ id: Number(existing.id), ...body });
      } else {
        await create.mutateAsync(body);
      }
      setValues((prev) => {
        const cleared = { ...prev };
        for (const field of schema.credentialFields) delete cleared[field.key];
        return cleared;
      });
      clearDraft(schemaKey);
      onNotice(schemaKey, "已保存。密钥不会再显示。");
      onClose();
    } catch (err) {
      setMessage(explain(err));
    }
  }

  return (
    <ObsidianDrawer
      open
      onClose={() => {
        setConfirmDelete(false);
        onClose();
      }}
      maxWidth="max-w-[560px]"
      eyebrow={`CONNECTION STUDIO · ${CATEGORY_LABELS[schema.category] ?? schema.category}`}
      title={`${schema.label} 接入与路由配置`}
      subtitle="密钥仅在保存时使用 Per-Tenant Fernet 加密入库，后续不再回显明文。"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {existing?.id != null && !confirmDelete && (
              <VoltButton size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={() => setConfirmDelete(true)}>
                删除
              </VoltButton>
            )}
            {existing?.id != null && confirmDelete && (
              <VoltButton
                size="sm"
                variant="danger"
                disabled={busy}
                onClick={async () => {
                  try {
                    await remove.mutateAsync(Number(existing.id));
                    clearDraft(schemaKey);
                    onNotice(schemaKey, "已移除配置。");
                    setConfirmDelete(false);
                    onClose();
                  } catch (err) {
                    setMessage(explain(err));
                  }
                }}
              >
                确认删除
              </VoltButton>
            )}
            {existing?.id != null && (
              <VoltButton
                size="sm"
                variant="secondary"
                icon={<Activity className="size-3.5" />}
                disabled={busy}
                onClick={async () => {
                  try {
                    const res = (await test.mutateAsync(Number(existing.id))) as {
                      success?: boolean;
                      error?: string | null;
                      latency_ms?: number | null;
                    };
                    setMessage(
                      res.success
                        ? `连通测试通过${res.latency_ms != null ? `（延迟 ${res.latency_ms} ms）` : ""}`
                        : `测试失败：${res.error || "未知错误"}`,
                    );
                  } catch (err) {
                    setMessage(explain(err));
                  }
                }}
              >
                测速
              </VoltButton>
            )}
          </div>
          <div className="flex items-center gap-2">
            <VoltButton size="sm" variant="secondary" onClick={onClose}>
              取消
            </VoltButton>
            <SpecularButton size="sm" tint="#e5a93c" tintOpacity={0.3} disabled={busy} onClick={() => void save()}>
              {busy ? "处理中…" : "保存配置"}
            </SpecularButton>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Status & Controls Capsule */}
        {existing?.id != null && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className={cn("size-4", existing.enabled !== false ? "text-bull" : "text-text-3")} />
              <div>
                <div className="font-mono text-[12px] font-semibold text-text">
                  {existing.enabled === false ? "已停用" : existing.is_active ? "当前主力通道" : "已启用 · 备选通道"}
                </div>
                <div className="font-mono text-[10.5px] text-text-3">
                  状态 {String(existing.status ?? "unknown")}
                  {existing.latency_ms != null ? ` · 延迟 ${Number(existing.latency_ms)} ms` : ""}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-3">
              {existing.enabled !== false && !existing.is_active && (
                <VoltButton
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    setPrimary.mutate(Number(existing.id), {
                      onSuccess: () => setMessage("已设为该类别主力通道。"),
                      onError: (err) => setMessage(explain(err)),
                    })
                  }
                >
                  设为主力
                </VoltButton>
              )}
              <SquishSwitch
                checked={existing.enabled !== false}
                onChange={() => toggle.mutate({ id: Number(existing.id), enable: existing.enabled === false })}
                trackColor="var(--card)"
                trackOnColor="var(--accent)"
                thumbColor="var(--text-3)"
                thumbOnColor="var(--on-accent)"
                ariaLabel="启用该连接"
              />
            </div>
          </div>
        )}

        {schema.category === "llm" && schema.name === "openrouter" && (
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-accent/35 bg-accent-soft/60 px-4 py-3">
            <span className="text-[12.5px] text-accent-text">免手动复制 Key：授权 OpenRouter 后自动回填</span>
            <VoltButton size="sm" variant="primary" icon={<KeyRound className="size-3.5" />} onClick={() => void startOpenRouterOAuth()}>
              一键授权登录 OpenRouter
            </VoltButton>
          </div>
        )}

        {schema.category === "llm" && (
          <label className="block">
            <span className="font-mono text-[11px] text-text-3">实例名（可建多个隔离实例）</span>
            <input
              value={instanceName}
              onChange={(e) => setInstanceDraft(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 font-mono text-[13px] text-text outline-none focus:border-accent/60"
            />
            {matches.length > 1 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {matches.map((row) => (
                  <button
                    key={String(row.id)}
                    type="button"
                    onClick={() => setInstanceDraft(String(row.instance_name ?? resolvedName))}
                    className={cn(
                      "rounded-md border px-2 py-1 font-mono text-[11px] transition",
                      String(row.instance_name) === resolvedName
                        ? "border-accent bg-accent-soft text-accent-text"
                        : "border-border text-text-2 hover:text-text",
                    )}
                  >
                    {String(row.instance_name ?? schema.name)}
                  </button>
                ))}
              </div>
            )}
          </label>
        )}

        {(binance || alpaca || futu) && (
          <div>
            <span className="mb-1.5 block font-mono text-[11px] text-text-3">接入环境</span>
            <RubberSegment
              items={[
                {
                  value: "demo",
                  label: alpaca ? "Paper 美股模拟" : futu ? "模拟盘 (SIMULATE)" : "Demo 模拟",
                },
                { value: "live", label: futu ? "实盘 (REAL)" : "主站实盘" },
              ]}
              value={modeValue}
              onChange={(v) => setMode(v as "demo" | "live")}
              size="sm"
              trackColor="var(--surface)"
              thumbColor="var(--accent)"
              textColor="var(--text-2)"
              activeTextColor="var(--on-accent)"
            />
          </div>
        )}

        {futu && (
          <div className="space-y-2.5 rounded-xl border border-accent/35 bg-accent-soft/45 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5 font-mono text-[11.5px] font-semibold text-accent-text">
                  <Terminal className="size-3.5" />
                  <span>FutuOpenD 网关一键部署与探测</span>
                </div>
                <p className="mt-0.5 text-[11.5px] text-text-2">
                  富途 OpenAPI 需在本地或 Docker 运行 FutuOpenD 守护进程（默认端口 11111）。
                </p>
              </div>
              <VoltButton
                size="sm"
                variant="primary"
                disabled={deployOpenD.isPending}
                onClick={() => {
                  setOpendStatusMsg("");
                  deployOpenD.mutate(
                    {
                      login_account: values.login_account || "",
                      login_pwd_md5: values.trd_pwd_md5 || "",
                      port: Number(values.opend_port) || 11111,
                    },
                    {
                      onSuccess: (res) => setOpendStatusMsg(res.message),
                      onError: (err) => setOpendStatusMsg(explain(err)),
                    },
                  );
                }}
              >
                {deployOpenD.isPending ? "检测/部署中…" : "一键部署 / 检测 OpenD"}
              </VoltButton>
            </div>
            <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-2.5 py-1.5 font-mono text-[10.5px] text-text-2">
              <code className="truncate">docker compose -f docker-compose.futu.yml up -d futu-opend</code>
              <button
                type="button"
                onClick={() => navigator.clipboard?.writeText("docker compose -f docker-compose.futu.yml up -d futu-opend")}
                className="shrink-0 text-accent-text hover:underline"
              >
                复制命令
              </button>
            </div>
            {opendStatusMsg && <p className="font-mono text-[11px] text-accent-text">{opendStatusMsg}</p>}
          </div>
        )}

        <div className="space-y-3 rounded-xl border border-border bg-surface/55 p-4">
          <div className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-text-3">
            连接参数与凭据
          </div>
          {schema.configFields
            .filter((field) => !(binance && field.key === "base_url"))
            .map((field, idx) => (
              <FieldInput
                key={field.key}
                field={field}
                autoFocus={schema.category !== "llm" && idx === 0}
                value={values[field.key] ?? ""}
                onChange={(value) => setValues((prev) => ({ ...prev, [field.key]: value }))}
              />
            ))}
          {schema.credentialFields.map((field, idx) => (
            <FieldInput
              key={field.key}
              field={field}
              autoFocus={
                schema.category !== "llm" &&
                schema.configFields.filter((f) => !(binance && f.key === "base_url")).length === 0 &&
                idx === 0
              }
              value={values[field.key] ?? ""}
              onChange={(value) => setValues((prev) => ({ ...prev, [field.key]: value }))}
            />
          ))}
          {existing && schema.credentialFields.length > 0 && (
            <p className="font-mono text-[11px] text-text-3">密钥留空则保持原加密值；更换时需填写完整必填凭据。</p>
          )}
        </div>

        {/* Routing Weight & LLM Role */}
        <div className="space-y-3.5 rounded-xl border border-border bg-surface/55 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-text-3">
              路由权重 Priority（越高越优先，0~10000）
            </span>
            <input
              type="number"
              min={0}
              max={10000}
              value={priorityVal}
              onChange={(e) => {
                const n = Number.parseInt(e.target.value, 10);
                setPriorityVal(Number.isFinite(n) ? Math.min(Math.max(n, 0), 10000) : 0);
              }}
              aria-label="路由权重 Priority"
              className="tnum w-24 rounded-md border border-border bg-card px-2 py-1 text-right font-mono text-[12px] text-accent-text outline-none focus:border-accent"
            />
          </div>
          <WakeSlider
            value={Math.min(priorityVal, 1000)}
            min={0}
            max={1000}
            step={10}
            height={26}
            fillColor="var(--accent)"
            trackColor="var(--card)"
            crestColor="var(--accent-text)"
            ariaLabel="路由优先级滑块"
            onChange={(v) => setPriorityVal(v)}
          />
          {schema.category === "llm" && (
            <div>
              <span className="mb-1.5 block font-mono text-[11px] text-text-3">模型调度角色</span>
              <RubberSegment
                items={[
                  { value: "default", label: "主力" },
                  { value: "fast", label: "快扫" },
                  { value: "reasoning", label: "深度推理" },
                  { value: "fallback", label: "故障备胎" },
                ]}
                value={routingRole}
                onChange={setRoutingRole}
                size="sm"
                trackColor="var(--card)"
                thumbColor="var(--accent)"
                textColor="var(--text-2)"
                activeTextColor="var(--on-accent)"
              />
            </div>
          )}
        </div>

        {message && (
          <div className="rounded-xl border border-accent/30 bg-accent-soft/50 px-3.5 py-2.5 font-mono text-[12px] text-accent-text">
            {message}
          </div>
        )}
      </div>
    </ObsidianDrawer>
  );
}

function BulkImportModal({
  onClose,
  onImported,
}: {
  onClose: () => void;
  onImported: (msg: string) => void;
}) {
  const bulkMut = useBulkImportProviders();
  const [rawText, setRawText] = useState("");
  const [err, setErr] = useState("");

  const submit = async () => {
    if (!rawText.trim()) return;
    setErr("");
    try {
      const res = await bulkMut.mutateAsync(rawText);
      onImported(
        `批量导入完成：成功写入 ${res.imported_count} 个连接（${res.imported.map((i) => i.provider_name).join(" / ") || "无"}）` +
          (res.skipped_keys.length ? `；跳过未识别键 ${res.skipped_keys.join(", ")}` : ""),
      );
      onClose();
    } catch (e) {
      setErr(explain(e));
    }
  };

  return (
    <ObsidianModal
      open
      onClose={onClose}
      tone="amber"
      maxWidth="max-w-[560px]"
      eyebrow="BULK IMPORT · 批量导入"
      title="粘贴 .env 或 JSON 一次配齐数据源"
      subtitle="支持大模型、美港股券商（ALPACA_API_KEY / LONGPORT_*）、新闻（FINNHUB_API_KEY / TIINGO_API_KEY）及钉钉/企微 Webhook。"
      footer={
        <>
          <VoltButton size="sm" variant="secondary" onClick={onClose}>
            取消
          </VoltButton>
          <SpecularButton
            size="sm"
            tint="#e5a93c"
            tintOpacity={0.3}
            disabled={bulkMut.isPending || !rawText.trim()}
            onClick={() => void submit()}
          >
            {bulkMut.isPending ? "导入中…" : "解析并批量导入"}
          </SpecularButton>
        </>
      }
    >
      <div className="space-y-3">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() =>
              setRawText(
                "DEEPSEEK_API_KEY=sk-...\nXAI_API_KEY=xai-...\nALPACA_API_KEY=PK...\nALPACA_API_SECRET=...\nFINNHUB_API_KEY=...\nDINGTALK_WEBHOOK=https://oapi.dingtalk.com/robot/send?access_token=...",
              )
            }
            className="rounded-md border border-border bg-surface px-2.5 py-1 font-mono text-[11px] text-text-2 hover:border-accent/50 hover:text-text"
          >
            填入 .env 示例模板
          </button>
        </div>
        <textarea
          rows={8}
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          placeholder={"DEEPSEEK_API_KEY=sk-...\nALPACA_API_KEY=PK...\nALPACA_API_SECRET=...\nDINGTALK_WEBHOOK=https://..."}
          className="w-full rounded-xl border border-border bg-surface p-3 font-mono text-[12px] text-text outline-none focus:border-accent/60"
        />
        {err && <p className="font-mono text-[12px] text-bear">{err}</p>}
      </div>
    </ObsidianModal>
  );
}

function FieldInput({
  field,
  value,
  onChange,
  secret,
  autoFocus,
}: {
  field: FieldDef;
  value: string;
  onChange: (value: string) => void;
  secret?: boolean;
  autoFocus?: boolean;
}) {
  const [revealed, setRevealed] = useState(false);
  if (field.type === "boolean") {
    const on = value !== "false";
    return (
      <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-3.5 py-2.5">
        <span className="font-mono text-[11.5px] text-text-2">{field.label}</span>
        <SquishSwitch
          checked={on}
          onChange={(checked) => onChange(checked ? "true" : "false")}
          trackColor="var(--surface)"
          trackOnColor="var(--accent)"
          thumbColor="var(--text-3)"
          thumbOnColor="var(--on-accent)"
          ariaLabel={field.label}
        />
      </div>
    );
  }
  const isPassword = secret || field.type === "password";
  return (
    <label className="block">
      <span className="font-mono text-[11px] text-text-3">{field.label}</span>
      <div className="relative mt-1 flex items-center">
        <input
          type={isPassword && !revealed ? "password" : field.type === "number" ? "number" : "text"}
          autoFocus={autoFocus}
          autoComplete="off"
          value={value}
          placeholder={field.placeholder ?? field.hint}
          onChange={(e) => onChange(e.target.value)}
          className={cn(
            "w-full rounded-lg border border-border bg-card px-3 py-2 font-mono text-[12.5px] text-text outline-none transition focus:border-accent",
            isPassword && "pr-9",
          )}
        />
        {isPassword && (
          <button
            type="button"
            tabIndex={-1}
            onClick={() => setRevealed((v) => !v)}
            aria-label={revealed ? "隐藏密钥" : "显示密钥"}
            className="absolute right-2.5 text-text-3 transition hover:text-text"
          >
            {revealed ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
          </button>
        )}
      </div>
    </label>
  );
}

function rowsFor(schema: ProviderSchema, providers: AdminProvider[]): AdminProvider[] {
  return providers.filter(
    (row) => String(row.category) === schema.category && String(row.provider_name) === schema.name,
  );
}

function configOf(row?: AdminProvider): Record<string, unknown> {
  return row?.config != null && typeof row.config === "object" ? (row.config as Record<string, unknown>) : {};
}

function isConfiguredRow(schema: ProviderSchema, row?: AdminProvider): boolean {
  if (!row || row.enabled === false) return false;
  return schema.credentialFields.length === 0 || row.credential_status === "configured";
}

function statusBadge(schema: ProviderSchema, row: AdminProvider | undefined, matchCount: number) {
  if (!row) {
    return matchCount > 0
      ? { text: "新实例", className: "text-text-3" }
      : { text: "未配置", className: "text-text-3" };
  }
  if (row.enabled === false) return { text: "已停用", className: "text-text-3" };
  if (schema.credentialFields.length === 0 || row.credential_status === "configured") {
    return { text: "已配置", className: "text-bull" };
  }
  return { text: "未填密钥", className: "text-text-3" };
}

function summaryChip(schema: ProviderSchema, row?: AdminProvider): string | null {
  const config = configOf(row);
  if (schema.category === "cex" && schema.name === "binance" && row) {
    return config.mode === "live" ? "主站" : "Demo";
  }
  if (schema.category === "cex" && schema.name === "alpaca" && row) {
    return config.mode === "live" ? "实盘" : "Paper 模拟";
  }
  if (schema.category === "cex" && schema.name === "futu" && row) {
    return config.mode === "real" || config.mode === "live" ? "实盘" : "模拟盘";
  }
  const raw = config.model ?? config.deployment ?? config.symbols ?? config.host;
  if (typeof raw !== "string" || raw.trim() === "") return null;
  return raw.length > 32 ? `${raw.slice(0, 32)}…` : raw;
}

function buildConfig(
  schema: ProviderSchema,
  values: Record<string, string>,
  prior: Record<string, unknown>,
  mode: "demo" | "live" | null,
): Record<string, unknown> {
  const config: Record<string, unknown> = {};
  for (const field of schema.configFields) {
    const raw = values[field.key];
    if (field.type === "boolean") {
      const source = raw != null && raw !== "" ? raw : field.defaultValue;
      config[field.key] = source !== "false";
      continue;
    }
    if (field.type === "number") {
      const text = raw?.trim();
      if (text) config[field.key] = Number(text);
      else if (typeof prior[field.key] === "number") config[field.key] = prior[field.key];
      else if (field.defaultValue) config[field.key] = Number(field.defaultValue);
      continue;
    }
    const text = raw?.trim();
    if (text) config[field.key] = text;
    else if (prior[field.key] != null && prior[field.key] !== "") config[field.key] = prior[field.key];
    else if (field.defaultValue) config[field.key] = field.defaultValue;
  }
  if (mode) {
    config.mode = mode;
    if (schema.name === "binance") {
      config.base_url = mode === "demo" ? "https://demo-api.binance.com/api" : "https://api.binance.com/api";
    }
  }
  return config;
}

function buildCredentials(schema: ProviderSchema, values: Record<string, string>): Record<string, string> | null {
  const credentials: Record<string, string> = {};
  for (const field of schema.credentialFields) {
    const text = values[field.key]?.trim();
    if (text) credentials[field.key] = text;
  }
  return Object.keys(credentials).length > 0 ? credentials : null;
}

function explain(err: unknown): string {
  if (!(err instanceof Error)) return "保存失败";
  try {
    const body = JSON.parse(err.message) as { detail?: { code?: string; message?: string } | string };
    const detail = body.detail;
    if (typeof detail === "string") return detail;
    if (detail?.message) return detail.message;
    if (detail?.code === "unknown_provider") return "后端尚未注册此连接适配器。";
    if (detail?.code === "duplicate") return "已存在同名配置实例。";
    if (detail?.code) return detail.code;
  } catch {
    /* non-JSON response */
  }
  return err.message.slice(0, 180) || "保存失败";
}
