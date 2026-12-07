import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Cpu, ExternalLink, FileCode2, GitBranch, KeyRound, ShieldCheck } from "lucide-react";
import RubberSegment from "@/components/RubberSegment";
import SquishSwitch from "@/components/SquishSwitch";
import StatusMark from "@/components/StatusMark";
import { ObsidianModal } from "@/components/shell/ObsidianModal";
import { PageHeader } from "@/components/shell/PageHeader";
import { VoltButton } from "@/components/shell/VoltButton";
import {
  useAdminProviders,
  useBulkImportProviders,
  useCreateProvider,
  useDeleteProvider,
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
import type { AdminProvider } from "@/lib/types";
import { cn } from "@/lib/utils";

const FALLBACK_PURPOSE: Record<string, string> = {
  cex: "交易所账户。只开交易，不要开提现。",
  dex: "链上钱包私钥。拿到私钥就能动这笔钱。",
  market_data: "公开行情，不需要密钥。",
  social: "社交数据的读取权限。",
  news: "新闻接口密钥。",
  onchain: "链上数据接口密钥。",
  notification: "告警发到这里。",
  llm: "研究用的模型。密钥只在保存时提交。",
};

const GROUP_BENEFITS: Record<string, string> = {
  trade: "配置后解锁：实盘/模拟盘自动下单、持仓同步与 L4 交易所硬止损护盾。",
  market: "配置后解锁：Crypto / 沪深 A 股 / 美股 / 港股全市场扫描与多周期 K 线回测行情。",
  feed: "配置后解锁：AI 投研宏观情绪检索、X/Twitter 突发热点流与舆情联动信号。",
  chain: "配置后解锁：巨鲸异动追踪与链上主力资金净流入预警。",
  notify: "配置后解锁：策略命中、风控熔断与雷达异动的秒级推送。",
  model: "配置后解锁：多 Agent 辩论引擎、自然语言转 Rule DSL 策略与 AI 研报生成。",
};

const DRAFT_PREFIX = "alphaloop:provider-draft:";
const PKCE_VERIFIER_KEY = "alphaloop:openrouter-pkce-verifier";

function loadDraft(schemaKey: string): { values?: Record<string, string>; instanceDraft?: string | null; mode?: "demo" | "live" | null } | null {
  try {
    const raw = sessionStorage.getItem(`${DRAFT_PREFIX}${schemaKey}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveDraft(schemaKey: string, data: { values: Record<string, string>; instanceDraft: string | null; mode: "demo" | "live" | null }) {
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

export default function ConnectionsPage() {
  const { data: providers, isError } = useAdminProviders();
  const [params, setParams] = useSearchParams();
  const requested = params.get("group");
  const group = CONNECTION_GROUPS.some((g) => g.id === requested)
    ? requested!
    : CONNECTION_GROUPS[0].id;
  const [query, setQuery] = useState("");
  const [editingSchema, setEditingSchema] = useState<ProviderSchema | null>(null);
  const [cardNotice, setCardNotice] = useState<Record<string, string>>({});
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [bannerMsg, setBannerMsg] = useState("");
  const detectLocal = useDetectLocalRuntimes();
  const createProvider = useCreateProvider();
  const oauthExchange = useOpenRouterOAuthExchange();
  const routingQ = useProviderRoutingSummary();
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

  const visible = useMemo(() => {
    const spec = CONNECTION_GROUPS.find((g) => g.id === group)!;
    const q = query.trim().toLowerCase();
    return ALL_PROVIDER_SCHEMAS.filter((schema) => {
      if (!spec.categories.includes(schema.category)) return false;
      if (!q) return true;
      return `${schema.label} ${schema.name}`.toLowerCase().includes(q);
    }).sort(
      (a, b) => spec.categories.indexOf(a.category) - spec.categories.indexOf(b.category),
    );
  }, [group, query]);

  return (
    <div className="w-full px-5 py-6 xl:px-7 2xl:px-8">
      <PageHeader
        eyebrow="CONNECTIONS · 多市场连接中心"
        title="连接与多资产数据源"
        subtitle="统一接入 Crypto 交易所、沪深 A 股 / 美股 / 港股行情源、AI 大模型与告警通道。密钥加密存储，保存后不再回显。"
      />

      {GROUP_BENEFITS[group] && (
        <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-accent/25 bg-accent-soft/60 px-4 py-2.5 text-[12px] text-accent-text">
          <ShieldCheck className="size-4 shrink-0 text-accent-text" />
          <span>{GROUP_BENEFITS[group]}</span>
        </div>
      )}

      {routingQ.data && (
        <div className="mt-3 rounded-xl border border-border bg-surface/80 px-4 py-3 text-[11.5px]">
          <div className="mb-2 flex flex-wrap items-center gap-2 font-mono text-[11px] font-semibold text-text">
            <GitBranch className="size-3.5 text-accent-text" />
            <span>多源智能路由与分配总览</span>
            <span className="font-normal text-text-3">· 多接口按角色分工与优先级自动故障转移</span>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-5">
            <div className="rounded-lg border border-border bg-card px-2.5 py-1.5">
              <div className="font-mono text-[10px] text-text-3">交易执行 (主力路由)</div>
              <div className="mt-0.5 truncate font-mono text-[11.5px] text-text">
                {routingQ.data.execution.primary
                  ? `${routingQ.data.execution.primary.provider_name} (P${routingQ.data.execution.primary.priority})`
                  : "未配实盘/模拟交易所"}
                {routingQ.data.execution.backups.length > 0 && ` · +${routingQ.data.execution.backups.length} 备选`}
              </div>
            </div>
            <div className="rounded-lg border border-border bg-card px-2.5 py-1.5">
              <div className="font-mono text-[10px] text-text-3">行情主备链</div>
              <div className="mt-0.5 truncate font-mono text-[11.5px] text-text">
                {routingQ.data.market_data.chain.length > 0
                  ? routingQ.data.market_data.chain.slice(0, 3).map((i) => i.provider_name).join(" → ")
                  : "内置 K 线 + 东方财富兜底"}
              </div>
            </div>
            <div className="rounded-lg border border-border bg-card px-2.5 py-1.5">
              <div className="font-mono text-[10px] text-text-3">AI 模型分工路由</div>
              <div className="mt-0.5 truncate font-mono text-[11.5px] text-text">
                {routingQ.data.llm.routes.primary
                  ? `主力 ${routingQ.data.llm.routes.primary.instance_name} · 备选 ${routingQ.data.llm.routes.fallback?.instance_name ?? "无"}`
                  : "尚未配置可用模型"}
              </div>
            </div>
            <div className="rounded-lg border border-border bg-card px-2.5 py-1.5">
              <div className="font-mono text-[10px] text-text-3">新闻/舆情并行合并</div>
              <div className="mt-0.5 truncate font-mono text-[11.5px] text-text">
                {routingQ.data.intelligence.sources.length > 0
                  ? `${routingQ.data.intelligence.sources.length} 路并行 (${routingQ.data.intelligence.sources.slice(0, 2).map((i) => i.provider_name).join(", ")})`
                  : "默认财联社/Crypto公开源"}
              </div>
            </div>
            <div className="rounded-lg border border-border bg-card px-2.5 py-1.5">
              <div className="font-mono text-[10px] text-text-3">通知广播通道</div>
              <div className="mt-0.5 truncate font-mono text-[11.5px] text-text">
                {routingQ.data.notification.channels.length > 0
                  ? `${routingQ.data.notification.channels.length} 路推送 (${routingQ.data.notification.channels.slice(0, 2).map((i) => i.provider_name).join(", ")})`
                  : "暂未绑定告警群"}
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <RubberSegment
          items={CONNECTION_GROUPS.map((item) => {
            const count = ALL_PROVIDER_SCHEMAS.filter(
              (schema) => item.categories.includes(schema.category) && rowsFor(schema, rows).length > 0,
            ).length;
            const total = ALL_PROVIDER_SCHEMAS.filter((schema) => item.categories.includes(schema.category)).length;
            return {
              value: item.id,
              label: `${item.label} ${count}/${total}`,
            };
          })}
          value={group}
          onChange={(id) => {
            setQuery("");
            const next = new URLSearchParams(params);
            next.set("group", id);
            setParams(next, { replace: true });
          }}
          size="sm"
          trackColor="#121620"
          thumbColor="#e5a93c"
          textColor="#949ba6"
          activeTextColor="#08090c"
        />
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <VoltButton
            size="sm"
            variant="secondary"
            icon={<Cpu />}
            disabled={detectLocal.isPending}
            onClick={() => {
              detectLocal.mutate(undefined, {
                onSuccess: (res) => {
                  if (res.total === 0) {
                    setBannerMsg("未检测到本机运行中的 Ollama / 本地 AI 网关 / Freqtrade 服务。");
                  } else {
                    setBannerMsg(`检测到 ${res.total} 个本机运行服务，可直接点击绑定。`);
                  }
                },
                onError: (err) => setBannerMsg(explain(err)),
              });
            }}
          >
            {detectLocal.isPending ? "探测中…" : "探测本机服务"}
          </VoltButton>
          <VoltButton
            size="sm"
            variant="secondary"
            icon={<FileCode2 />}
            onClick={() => setShowBulkModal(true)}
          >
            批量导入 .env
          </VoltButton>
          <input
            type="search"
            name="provider-filter"
            autoComplete="off"
            data-lpignore="true"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="筛选名称"
            className="w-[170px] rounded-lg border border-border bg-surface px-3 py-1.5 font-mono text-[12px] text-text outline-none focus:border-accent/60"
          />
        </div>
      </div>

      {(bannerMsg || (detectLocal.data?.detected?.length ?? 0) > 0) && (
        <div className="mt-4 rounded-xl border border-border bg-surface px-4 py-3 text-[12px]">
          {bannerMsg && <p className="font-mono text-text-2">{bannerMsg}</p>}
          {(detectLocal.data?.detected?.length ?? 0) > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {detectLocal.data!.detected.map((item) => (
                <div
                  key={`${item.provider_name}:${item.endpoint}`}
                  className="flex items-center gap-2.5 rounded-lg border border-border bg-card px-3 py-1.5"
                >
                  <span className="size-1.5 rounded-full bg-bull" />
                  <span className="font-mono text-[11.5px] font-semibold text-text">{item.label}</span>
                  <span className="font-mono text-[11px] text-text-3">{item.endpoint}</span>
                  {(item.category === "llm" || item.provider_name === "qmt_bridge") && (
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
              ))}
            </div>
          )}
        </div>
      )}

      {group === "dex" && (
        <p className="mt-4 rounded border border-warn/40 bg-warn/10 px-3 py-2 font-mono text-[12px] text-warn">
          实验占位：当前工作站优先专注 Crypto CEX (Spot + Perp) 实盘与操纵监测，DEX 协议适配器尚未接通实盘签名下单。
        </p>
      )}

      {isError && (
        <p className="mt-4 font-mono text-[12px] text-text-2">
          已保存的连接没读到。目录仍可查看，保存需要后端在跑。
        </p>
      )}

      <div className="mt-4 grid grid-cols-1 items-stretch gap-3.5 xl:grid-cols-2 2xl:grid-cols-3">
        {visible.length === 0 && (
          <p className="font-mono text-[12px] text-text-3">这一组没有匹配的连接。</p>
        )}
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

      {editingSchema && (
        <ProviderConfigModal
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
      ? "去模拟盘 API 管理"
      : "去主站创建密钥"
    : meta?.hrefLabel;
  const purpose = meta?.purpose ?? FALLBACK_PURPOSE[schema.category] ?? "保存后供对应模块读取。";
  const badge = statusBadge(schema, existing, matches.length);
  const chip = summaryChip(schema, existing);
  const configured = badge.text === "已配置";

  async function runTest() {
    if (existing?.id == null) return;
    try {
      const result = await test.mutateAsync(Number(existing.id)) as {
        success?: boolean;
        error?: string | null;
        status?: string;
        latency_ms?: number | null;
      };
      onNotice(
        result.success
          ? `连接可用${result.latency_ms != null ? `，${result.latency_ms} ms` : ""}。`
          : `测试没通过：${result.error || result.status || "未知原因"}`,
      );
    } catch (err) {
      onNotice(explain(err));
    }
  }

  return (
    <article
      className={cn(
        "obsidian-hairline flex h-full w-full flex-col justify-between gap-3 rounded-[12px] border bg-card px-4 py-4 shadow-card transition hover:border-border-hover",
        configured ? "border-bull/35" : "border-border",
      )}
    >
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <StatusMark
            status={configured ? "done" : existing?.enabled === false ? "cancelled" : "running"}
            size={14}
            color={configured ? "#14c878" : "#e5a93c"}
          />
          <h3 className="text-[15px] font-semibold text-text">{schema.label}</h3>
          <span className="font-mono text-[10px] tracking-wide text-text-3">
            {CATEGORY_LABELS[schema.category] ?? schema.category}
          </span>
          {existing?.is_active && (
            <span className="rounded border border-accent/40 bg-accent-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold text-accent-text">
              主力
            </span>
          )}
          {existing != null && Number(existing.priority ?? 0) > 0 && (
            <span className="rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] text-text-2">
              P{Number(existing.priority)}
            </span>
          )}
          <span className={cn("ml-auto font-mono text-[10px] tracking-wide", badge.className)}>{badge.text}</span>
        </div>
        {chip && (
          <div className="mt-1.5">
            <span className="inline-block max-w-full truncate rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] text-text-2">
              {chip}
            </span>
          </div>
        )}
        <p className="mt-2 text-[13px] leading-5 text-text-2">{purpose}</p>
        {existing?.last_error != null && String(existing.last_error) !== "" && (
          <p className="mt-1 font-mono text-[11px] text-bear">{String(existing.last_error)}</p>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        <div>
          {href && hrefLabel ? (
            <a
              href={href}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 font-mono text-[11.5px] text-text-2 transition hover:border-border-hover hover:text-text"
            >
              {hrefLabel}
              <ExternalLink className="size-3" />
            </a>
          ) : (
            <span className="font-mono text-[10.5px] text-text-3">本地加密凭据托管</span>
          )}
        </div>
        <div className="flex items-center gap-2">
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
              测试
            </VoltButton>
          )}
          <VoltButton size="sm" variant="primary" onClick={onOpen}>
            {existing ? "更换" : "填入"}
          </VoltButton>
        </div>
      </div>
      {notice && <p className="mt-1 font-mono text-[12px] text-text-2">{notice}</p>}
    </article>
  );
}

function ProviderConfigModal({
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
  const schemaKey = `${schema.category}/${schema.name}`;
  const matches = rowsFor(schema, providers);
  const initialDraft = loadDraft(schemaKey);
  const [instanceDraft, setInstanceDraft] = useState<string | null>(() => initialDraft?.instanceDraft ?? null);
  const [mode, setMode] = useState<"demo" | "live" | null>(() => initialDraft?.mode ?? null);
  const [message, setMessage] = useState(() => (initialDraft ? "已恢复上次未保存的输入草稿（不含密钥原文）。" : ""));
  const [confirmDelete, setConfirmDelete] = useState(false);

  const defaultInstance = String(matches[0]?.instance_name ?? schema.name);
  const instanceName = instanceDraft ?? defaultInstance;
  const resolvedName = instanceName.trim() || schema.name;
  const existing = schema.category === "llm"
    ? matches.find((row) => String(row.instance_name) === resolvedName)
    : matches[0];
  const prior = configOf(existing);
  const [priorityDraft, setPriorityDraft] = useState<string>(() =>
    existing?.priority != null ? String(existing.priority) : "0",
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

  const modeValue: "demo" | "live" = mode ?? (prior.mode === "live" ? "live" : "demo");
  const binance = schema.category === "cex" && schema.name === "binance";
  const alpaca = schema.category === "cex" && schema.name === "alpaca";
  const busy = create.isPending || update.isPending || remove.isPending || toggle.isPending;

  async function save() {
    const modeArg = binance ? modeValue : alpaca ? (modeValue === "live" ? "live" : "demo") : null;
    const config = buildConfig(schema, values, prior, modeArg);
    if (alpaca) {
      config.mode = modeValue === "live" ? "live" : "paper";
    }
    const creds = buildCredentials(schema, values);
    const missingCreds = schema.credentialFields.filter((field) => field.required && !creds?.[field.key]);
    const missingConfig = schema.configFields.filter(
      (field) => field.required && field.type !== "boolean" && (config[field.key] == null || config[field.key] === ""),
    );
    if (missingConfig.length > 0) {
      setMessage(`先填写${missingConfig.map((field) => field.label).join("、")}。`);
      return;
    }
    if (!existing && missingCreds.length > 0) {
      setMessage(`先填写${missingCreds.map((field) => field.label).join("、")}。`);
      return;
    }
    if (existing && creds && missingCreds.length > 0) {
      setMessage("更换密钥时，必填项要一起填。留空则保持原密钥。");
      return;
    }
    if (schema.category === "llm") {
      config.routing_role = routingRole;
    }
    const parsedPriority = Number.parseInt(priorityDraft, 10);
    const body: Record<string, unknown> = {
      category: schema.category,
      provider_name: schema.name,
      enabled: true,
      priority: Number.isFinite(parsedPriority) ? Math.min(Math.max(parsedPriority, 0), 10000) : 0,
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
    <ObsidianModal
      open
      onClose={() => {
        setConfirmDelete(false);
        onClose();
      }}
      tone="amber"
      maxWidth="max-w-[500px]"
      eyebrow={`PROVIDER CONFIG · ${CATEGORY_LABELS[schema.category] ?? schema.category}`}
      title={`${schema.label} 凭据与接入参数`}
      subtitle="密钥仅在保存时提交后端加密落盘，页面不再回显原文。"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {existing?.id != null && (
              <VoltButton
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={() => toggle.mutate({ id: Number(existing.id), enable: existing.enabled === false })}
              >
                {existing.enabled === false ? "启用" : "停用"}
              </VoltButton>
            )}
            {existing?.id != null && !confirmDelete && (
              <VoltButton size="sm" variant="ghost" onClick={() => setConfirmDelete(true)}>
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
                    onNotice(schemaKey, "已删除。");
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
          </div>
          <div className="flex items-center gap-2">
            <VoltButton size="sm" variant="secondary" onClick={onClose}>
              取消
            </VoltButton>
            <VoltButton size="sm" variant="primary" disabled={busy} onClick={() => void save()}>
              {busy ? "保存中" : "保存配置"}
            </VoltButton>
          </div>
        </div>
      }
    >
      <div className="grid gap-3.5">
        {schema.category === "llm" && schema.name === "openrouter" && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-accent/30 bg-accent-soft/50 px-3 py-2.5">
            <span className="text-[12px] text-accent-text">免手动复制 Key：直接跳转 OpenRouter 授权并自动回填</span>
            <VoltButton size="sm" variant="primary" icon={<KeyRound />} onClick={() => void startOpenRouterOAuth()}>
              一键授权登录 OpenRouter
            </VoltButton>
          </div>
        )}
        {schema.category === "llm" && (
          <label className="block">
            <span className="font-mono text-[11px] text-text-3">实例名</span>
            <input
              value={instanceName}
              onChange={(e) => setInstanceDraft(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 font-mono text-[13px] text-text outline-none focus:border-accent/60"
            />
            {matches.length > 1 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {matches.map((row) => (
                  <button
                    key={String(row.id)}
                    type="button"
                    onClick={() => setInstanceDraft(String(row.instance_name ?? resolvedName))}
                    className="rounded border border-border px-2 py-1 font-mono text-[11px] text-text-2"
                  >
                    {String(row.instance_name ?? schema.name)}
                  </button>
                ))}
              </div>
            )}
          </label>
        )}
        {(binance || alpaca) && (
          <div>
            <span className="mb-1.5 block font-mono text-[11px] text-text-3">接入环境</span>
            <RubberSegment
              items={[
                { value: "demo", label: alpaca ? "Paper 美股模拟" : "Demo 模拟" },
                { value: "live", label: "主站实盘" },
              ]}
              value={modeValue}
              onChange={(v) => setMode(v as "demo" | "live")}
              size="sm"
              trackColor="#141821"
              thumbColor="#e5a93c"
              textColor="#949ba6"
              activeTextColor="#08090c"
            />
          </div>
        )}
        {schema.configFields.filter((field) => !(binance && field.key === "base_url")).map((field) => (
          <FieldInput
            key={field.key}
            field={field}
            value={values[field.key] ?? ""}
            onChange={(value) => setValues((prev) => ({ ...prev, [field.key]: value }))}
          />
        ))}
        {schema.credentialFields.map((field) => (
          <FieldInput
            key={field.key}
            field={field}
            value={values[field.key] ?? ""}
            onChange={(value) => setValues((prev) => ({ ...prev, [field.key]: value }))}
          />
        ))}
        <div className="grid grid-cols-1 gap-3 border-t border-border/70 pt-3 sm:grid-cols-2">
          <label className="block">
            <span className="font-mono text-[11px] text-text-3">路由权重 Priority（越高越优先，0~10000）</span>
            <input
              type="number"
              min={0}
              max={10000}
              value={priorityDraft}
              onChange={(e) => setPriorityDraft(e.target.value)}
              className="mt-1 w-full rounded border border-border bg-bg px-3 py-2 font-mono text-[13px] text-text outline-none focus:border-accent-text"
            />
          </label>
          {schema.category === "llm" && (
            <label className="block">
              <span className="font-mono text-[11px] text-text-3">模型调度角色</span>
              <select
                value={routingRole}
                onChange={(e) => setRoutingRole(e.target.value)}
                className="mt-1 w-full rounded border border-border bg-bg px-3 py-2 font-mono text-[13px] text-text outline-none focus:border-accent-text"
              >
                <option value="default">default · 主力默认</option>
                <option value="fast">fast · 快扫 / 舆情摘要</option>
                <option value="reasoning">reasoning · 深度辩论推理</option>
                <option value="fallback">fallback · 自动故障备胎</option>
              </select>
            </label>
          )}
        </div>
        {existing && schema.credentialFields.length > 0 && (
          <p className="font-mono text-[11px] text-text-3">密钥留空则保持原值。更换时必填项要一起填。</p>
        )}
        {message && <p className="font-mono text-[12px] text-accent-text">{message}</p>}
      </div>
    </ObsidianModal>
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
        `批量导入完成：成功配置 ${res.imported_count} 个连接（${res.imported.map((i) => i.provider_name).join(" / ") || "无"}）` +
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
      maxWidth="max-w-[540px]"
      eyebrow="BULK IMPORT · 批量导入"
      title="粘贴 .env 或 JSON 一次配齐数据源"
      subtitle="支持 DEEPSEEK_API_KEY、OPENAI_API_KEY、XAI_API_KEY、OPENROUTER_API_KEY、DINGTALK_WEBHOOK、WECOM_WEBHOOK、BINANCE_API_KEY 等环境变量，提交后按加密规范落库。"
      footer={
        <>
          <VoltButton size="sm" variant="secondary" onClick={onClose}>取消</VoltButton>
          <VoltButton size="sm" variant="primary" disabled={bulkMut.isPending || !rawText.trim()} onClick={() => void submit()}>
            {bulkMut.isPending ? "导入中…" : "解析并批量导入"}
          </VoltButton>
        </>
      }
    >
      <div className="space-y-3">
        <textarea
          rows={8}
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          placeholder={"DEEPSEEK_API_KEY=sk-...\nXAI_API_KEY=xai-...\nWECOM_WEBHOOK=https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=..."}
          className="w-full rounded-lg border border-border bg-surface px-3 py-2 font-mono text-[12px] text-text outline-none focus:border-accent/60"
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
}: {
  field: FieldDef;
  value: string;
  onChange: (value: string) => void;
  secret?: boolean;
}) {
  if (field.type === "boolean") {
    const on = value !== "false";
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface px-3 py-2">
        <span className="font-mono text-[11px] text-text-2">{field.label}</span>
        <SquishSwitch
          checked={on}
          onChange={(checked) => onChange(checked ? "true" : "false")}
          trackColor="#1d222e"
          trackOnColor="#e5a93c"
          thumbColor="#949ba6"
          thumbOnColor="#08090c"
          ariaLabel={field.label}
        />
      </div>
    );
  }
  return (
    <label className="block">
      <span className="font-mono text-[11px] text-text-3">{field.label}</span>
      <input
        type={secret || field.type === "password" ? "password" : field.type === "number" ? "number" : "text"}
        autoComplete="off"
        value={value}
        placeholder={field.placeholder ?? field.hint}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 w-full rounded border border-border bg-bg px-3 py-2 font-mono text-[13px] text-text outline-none focus:border-accent-text"
      />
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
  const raw = config.model ?? config.deployment ?? config.symbols ?? config.host;
  if (typeof raw !== "string" || raw.trim() === "") return null;
  return raw.length > 48 ? `${raw.slice(0, 48)}…` : raw;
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
    if (detail?.code === "unknown_provider") return "后端还没有这个连接。";
    if (detail?.code === "duplicate") return "已经有一份相同配置。";
    if (detail?.code) return detail.code;
  } catch {
    /* 后端返回的不是 JSON */
  }
  return err.message.slice(0, 180) || "保存失败";
}
