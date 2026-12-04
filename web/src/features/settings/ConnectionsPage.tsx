import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ExternalLink, ShieldCheck } from "lucide-react";
import GlareHover from "@/components/GlareHover";
import RubberSegment from "@/components/RubberSegment";
import SpecularButton from "@/components/SpecularButton";
import SquishSwitch from "@/components/SquishSwitch";
import StatusMark from "@/components/StatusMark";
import { ObsidianModal } from "@/components/shell/ObsidianModal";
import { PageHeader } from "@/components/shell/PageHeader";
import { VoltButton } from "@/components/shell/VoltButton";
import {
  useAdminProviders,
  useCreateProvider,
  useDeleteProvider,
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

export default function ConnectionsPage() {
  const { data: providers, isError } = useAdminProviders();
  const [params, setParams] = useSearchParams();
  const requested = params.get("group");
  const group = CONNECTION_GROUPS.some((g) => g.id === requested)
    ? requested!
    : CONNECTION_GROUPS[0].id;
  const [query, setQuery] = useState("");
  const rows = providers ?? [];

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
        <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-[#e5a93c]/25 bg-[#e5a93c]/[0.07] px-4 py-2.5 text-[12px] text-[#f3c368]">
          <ShieldCheck className="size-4 shrink-0 text-[#e5a93c]" />
          <span>{GROUP_BENEFITS[group]}</span>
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
            setParams({ group: id }, { replace: true });
          }}
          size="sm"
          trackColor="#121620"
          thumbColor="#e5a93c"
          textColor="#949ba6"
          activeTextColor="#08090c"
        />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="筛选名称"
          className="ml-auto w-[190px] rounded-lg border border-white/10 bg-[#121620] px-3 py-1.5 font-mono text-[12px] text-text outline-none focus:border-[#e5a93c]/60"
        />
      </div>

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
        {visible.map((schema) => (
          <ConnectionCard key={`${schema.category}/${schema.name}`} schema={schema} providers={rows} />
        ))}
      </div>
    </div>
  );
}

function ConnectionCard({ schema, providers }: { schema: ProviderSchema; providers: AdminProvider[] }) {
  const create = useCreateProvider();
  const update = useUpdateProvider();
  const remove = useDeleteProvider();
  const test = useTestProvider();
  const toggle = useToggleProvider();
  const matches = rowsFor(schema, providers);
  const [open, setOpen] = useState(false);
  const [instanceDraft, setInstanceDraft] = useState<string | null>(null);
  const [mode, setMode] = useState<"demo" | "live" | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  const instanceName = instanceDraft ?? String(matches[0]?.instance_name ?? schema.name);
  const resolvedName = instanceName.trim() || schema.name;
  const existing = schema.category === "llm"
    ? matches.find((row) => String(row.instance_name) === resolvedName)
    : matches[0];
  const prior = configOf(existing);
  const modeValue: "demo" | "live" = mode ?? (prior.mode === "live" ? "live" : "demo");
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
  const busy = create.isPending || update.isPending || remove.isPending || test.isPending || toggle.isPending;

  function openForm() {
    const next: Record<string, string> = {};
    for (const field of schema.configFields) {
      const current = prior[field.key];
      next[field.key] = current != null && current !== "" ? String(current) : (field.defaultValue ?? "");
    }
    setValues(next);
    setOpen(true);
    setMessage("");
    setConfirmDelete(false);
  }

  async function save() {
    const config = buildConfig(schema, values, prior, binance ? modeValue : null);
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
    const body: Record<string, unknown> = {
      category: schema.category,
      provider_name: schema.name,
      enabled: true,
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
      setOpen(false);
      setMessage("已保存。密钥不会再显示。");
    } catch (err) {
      setMessage(explain(err));
    }
  }

  async function runTest() {
    if (existing?.id == null) return;
    try {
      const result = await test.mutateAsync(Number(existing.id)) as {
        success?: boolean;
        error?: string | null;
        status?: string;
        latency_ms?: number | null;
      };
      setMessage(
        result.success
          ? `连接可用${result.latency_ms != null ? `，${result.latency_ms} ms` : ""}。`
          : `测试没通过：${result.error || result.status || "未知原因"}`,
      );
    } catch (err) {
      setMessage(explain(err));
    }
  }

  const configured = badge.text === "已配置";

  return (
    <GlareHover
      width="100%"
      height="100%"
      borderRadius="12px"
      background="#0f1218"
      borderColor={configured ? "rgba(20,200,120,0.28)" : "rgba(255,255,255,0.08)"}
      glareColor="#e5a93c"
      glareOpacity={0.12}
    >
      <article className="obsidian-hairline flex h-full w-full flex-col justify-between gap-3 px-4 py-4">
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
            <span className={cn("ml-auto font-mono text-[10px] tracking-wide", badge.className)}>{badge.text}</span>
          </div>
          {chip && (
            <div className="mt-1.5">
              <span className="inline-block max-w-full truncate rounded border border-white/10 bg-[#141821] px-1.5 py-0.5 font-mono text-[10px] text-text-2">
                {chip}
              </span>
            </div>
          )}
          <p className="mt-2 text-[13px] leading-5 text-text-2">{purpose}</p>
          {existing?.last_error != null && String(existing.last_error) !== "" && (
            <p className="mt-1 font-mono text-[11px] text-bear">{String(existing.last_error)}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
          <div>
            {href && hrefLabel ? (
              <a
                href={href}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#141821] px-2.5 py-1.5 font-mono text-[11.5px] text-text-2 transition hover:border-white/20 hover:text-white"
              >
                {hrefLabel}
                <ExternalLink className="size-3" />
              </a>
            ) : (
              <span className="font-mono text-[10.5px] text-text-3">本地加密凭据托管</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {existing?.id != null && (
              <VoltButton
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={() => void runTest()}
              >
                测试
              </VoltButton>
            )}
            <SpecularButton
              size="sm"
              tint="#e5a93c"
              tintOpacity={0.28}
              onClick={openForm}
            >
              {existing ? "更换" : "填入"}
            </SpecularButton>
          </div>
        </div>

        {open && (
          <ObsidianModal
            open
            onClose={() => {
              setOpen(false);
              setConfirmDelete(false);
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
                          setOpen(false);
                          setConfirmDelete(false);
                          setMessage("已删除。");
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
                  <VoltButton variant="secondary" onClick={() => setOpen(false)}>取消</VoltButton>
                  <SpecularButton
                    size="sm"
                    tint="#e5a93c"
                    tintOpacity={0.32}
                    disabled={busy}
                    onClick={() => void save()}
                  >
                    {busy ? "保存中" : "保存配置"}
                  </SpecularButton>
                </div>
              </div>
            }
          >
            <div className="grid gap-3.5">
              {schema.category === "llm" && (
                <label className="block">
                  <span className="font-mono text-[11px] text-text-3">实例名</span>
                  <input
                    value={instanceName}
                    onChange={(e) => setInstanceDraft(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#141821] px-3 py-2 font-mono text-[13px] text-text outline-none focus:border-[#e5a93c]/60"
                  />
                  {matches.length > 1 && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {matches.map((row) => (
                        <button
                          key={String(row.id)}
                          type="button"
                          onClick={() => setInstanceDraft(String(row.instance_name ?? resolvedName))}
                          className="rounded border border-white/10 px-2 py-1 font-mono text-[11px] text-text-2"
                        >
                          {String(row.instance_name ?? schema.name)}
                        </button>
                      ))}
                    </div>
                  )}
                </label>
              )}
              {binance && (
                <div>
                  <span className="mb-1.5 block font-mono text-[11px] text-text-3">接入环境</span>
                  <RubberSegment
                    items={[
                      { value: "demo", label: "Demo 模拟" },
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
              {existing && schema.credentialFields.length > 0 && (
                <p className="font-mono text-[11px] text-text-3">密钥留空则保持原值。更换时必填项要一起填。</p>
              )}
              {message && <p className="font-mono text-[12px] text-accent-text">{message}</p>}
            </div>
          </ObsidianModal>
        )}
        {message && !open && <p className="mt-3 font-mono text-[12px] text-text-2">{message}</p>}
      </article>
    </GlareHover>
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
      <div className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-[#121620] px-3 py-2">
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
    config.base_url = mode === "demo" ? "https://demo-api.binance.com/api" : "https://api.binance.com/api";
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
