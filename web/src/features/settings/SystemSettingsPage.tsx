import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Activity,
  Bell,
  Building2,
  Check,
  Database,
  Keyboard,
  Maximize2,
  MonitorSmartphone,
  Palette,
  Plug,
  Plus,
  ScrollText,
  Server,
  Settings2,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Terminal,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { AnimatedNumber, SpringPillTabs } from "@/components/clarity/MotionPrimitives";
import { EmptyState } from "@/components/shell/EmptyState";
import { PageHeader } from "@/components/shell/PageHeader";
import { VoltButton } from "@/components/shell/VoltButton";
import { VoltCard } from "@/components/shell/VoltCard";
import { VoltSelect } from "@/components/shell/VoltSelect";
import {
  useAlertRules,
  useSystemSettings,
  useUpdateSystemSetting,
} from "@/lib/hooks";
import { type MarketScopeId, useMarketScope } from "@/lib/market";
import { useZenMode } from "@/lib/zen";
import { THEME_PALETTE_META, useTheme } from "@/theme/ThemeProvider";
import { api, getAuthToken } from "@/lib/api";
import { cn } from "@/lib/utils";
import { AlertRulesSection } from "./AlertRulesSection";
import { FlatSwitch } from "./FlatSwitch";

const GROUPS = [
  { id: "appearance", label: "外观", icon: Palette, saas: false },
  { id: "execution", label: "执行运行时", icon: Server, saas: false },
  { id: "alerts", label: "告警规则", icon: Bell, saas: false },
  { id: "members", label: "成员", icon: Users, saas: false },
  { id: "advanced", label: "高级", icon: Settings2, saas: false },
  { id: "tenant", label: "租户", icon: Building2, saas: true },
  { id: "sessions", label: "设备会话", icon: MonitorSmartphone, saas: true },
  { id: "audit", label: "审计日志", icon: ScrollText, saas: true },
  { id: "system", label: "系统参数", icon: SlidersHorizontal, saas: true },
] as const;

type GroupId = (typeof GROUPS)[number]["id"];

/* ---------------- 外观与工作站偏好 ---------------- */

function AppearanceSection() {
  const navigate = useNavigate();
  const { palette, setPalette, polarity, setPolarity } = useTheme();
  const { zenMode, setZenMode } = useZenMode();
  const { market, setMarket, meta } = useMarketScope();

  const iconByPalette = {
    volt: Sparkles,
    cyber: Terminal,
  } as const;

  const options = THEME_PALETTE_META.map((p) => ({
    id: p.id,
    label: p.name,
    desc: p.desc,
    icon: iconByPalette[p.id],
    previewBg: p.bg,
    previewCard: p.card,
    previewAccent: p.cta,
    previewBull: p.bull,
    previewBorder: p.isDark ? "rgba(255,255,255,0.12)" : "rgba(15,23,42,0.10)",
  }));

  const activeMeta = THEME_PALETTE_META.find((p) => p.id === palette) ?? THEME_PALETTE_META[0];

  const marketChoices: { id: MarketScopeId; label: string }[] = [
    { id: "all", label: "全市场" },
    { id: "crypto", label: "Crypto" },
    { id: "a_share", label: "A股" },
    { id: "us_stock", label: "美股" },
    { id: "hk_stock", label: "港股" },
  ];

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
      {/* 主题材质选择器 */}
      <VoltCard className="p-5 xl:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-text-2">
              外观主题与材质
            </div>
            <div className="mt-1 font-mono text-[11px] font-medium text-accent-text">
              {activeMeta.enName.toUpperCase()} · ACTIVE
            </div>
          </div>
          <span className="rounded-full border border-border bg-surface px-2.5 py-1 font-mono text-[11px] text-text-3">
            左侧栏一键切换或 ⌘K 随时切换
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          {options.map((o) => {
            const active = palette === o.id;
            return (
              <button
                key={o.id}
                type="button"
                onClick={(e) => setPalette(o.id, { clientX: e.clientX, clientY: e.clientY })}
                className={cn(
                  "flex w-full cursor-pointer flex-col gap-3 rounded-[12px] border p-3.5 text-left transition-all",
                  active
                    ? "volt-border-card bg-accent-soft/45"
                    : "border-border bg-surface hover:border-border-hover hover:bg-surface-hover",
                )}
              >
                <div
                  className={cn(
                    "relative h-20 w-full overflow-hidden p-2",
                    o.id === "cyber" ? "rounded-[4px]" : "rounded-lg"
                  )}
                  style={{
                    background:
                      o.id === "cyber"
                        ? "radial-gradient(ellipse at 18% 20%, rgba(0,255,157,0.16), transparent 60%), radial-gradient(ellipse at 85% 80%, rgba(168,85,247,0.14), transparent 55%), #09090b"
                        : "#0a0a0c",
                    border: `1px solid ${o.id === "cyber" ? "rgba(0,255,157,0.22)" : "rgba(255,255,255,0.12)"}`,
                  }}
                >
                  <div
                    className={cn(
                      "flex h-full flex-col justify-between p-2",
                      o.id === "cyber" ? "rounded-[3px]" : "rounded-md"
                    )}
                    style={{
                      background: o.previewCard,
                      border: `1px solid ${o.id === "cyber" ? "rgba(0,255,157,0.18)" : "rgba(255,255,255,0.08)"}`,
                    }}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className="h-2 w-12"
                        style={{
                          background: o.previewAccent,
                          borderRadius: o.id === "cyber" ? "1px" : "9999px",
                        }}
                      />
                      <span
                        className="h-1.5 w-6"
                        style={{
                          background: o.id === "cyber" ? "#a855f7" : o.previewBull,
                          borderRadius: o.id === "cyber" ? "1px" : "9999px",
                        }}
                      />
                    </div>
                    <div className="flex items-end gap-1.5">
                      <span className="h-3 w-1.5 rounded-[1px] opacity-35" style={{ background: o.previewAccent }} />
                      <span className="h-5 w-1.5 rounded-[1px] opacity-65" style={{ background: o.previewAccent }} />
                      <span className="h-3.5 w-1.5 rounded-[1px] opacity-85" style={{ background: o.previewBull }} />
                      <span className="h-6 w-1.5 rounded-[1px]" style={{ background: o.previewAccent }} />
                      <span
                        className="ml-auto h-3 w-10"
                        style={{
                          background: o.previewAccent,
                          borderRadius: o.id === "cyber" ? "1px" : "4px",
                        }}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <span
                    className={cn(
                      "flex size-8 shrink-0 items-center justify-center rounded-lg border",
                      active
                        ? "border-accent bg-accent text-on-accent"
                        : "border-border bg-card text-text-2",
                    )}
                  >
                    <o.icon className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-[13.5px] font-semibold text-text">
                      <span>{o.label}</span>
                      {active && <Check className="size-3.5 text-accent-text" />}
                    </div>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-text-2">{o.desc}</p>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </VoltCard>

      {/* 工作站交互与默认作用域 */}
      <VoltCard className="p-5 xl:col-span-4">
        <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-text-2">
          工作站交互偏好
        </div>
        <div className="mt-4 space-y-4">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface px-3.5 py-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[13px] font-semibold text-text">
                <Maximize2 className="size-3.5 text-accent-text" />
                <span>专注全屏模式（Zen）</span>
              </div>
              <p className="mt-0.5 text-[11px] text-text-3">隐藏非核心信息流，放大图表与操盘区</p>
            </div>
            <FlatSwitch
              checked={zenMode}
              onChange={setZenMode}
              ariaLabel="专注全屏模式"
            />
          </div>

          <div className="rounded-xl border border-border bg-surface p-3.5">
            <div className="mb-2 flex items-center justify-between text-[12px]">
              <span className="font-semibold text-text">涨跌色系极性</span>
              <span className="font-mono text-[11px] text-accent-text">
                {polarity === "cn" ? "A 股红涨绿跌" : "国际绿涨红跌"}
              </span>
            </div>
            <SpringPillTabs
              size="sm"
              items={[
                { id: "intl" as const, label: "国际（绿涨红跌）" },
                { id: "cn" as const, label: "A 股（红涨绿跌）" },
              ]}
              value={polarity}
              onChange={(v) => setPolarity(v)}
            />
          </div>

          <div className="rounded-xl border border-border bg-surface p-3.5">
            <div className="mb-2 flex items-center justify-between text-[12px]">
              <span className="font-semibold text-text">默认全市场焦点</span>
              <span className="font-mono text-[11px] text-accent-text">{meta.label}</span>
            </div>
            <div className="overflow-x-auto">
              <SpringPillTabs
                size="sm"
                items={marketChoices}
                value={market}
                onChange={(v) => setMarket(v)}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <VoltButton size="sm" variant="secondary" icon={<Plug className="size-3.5" />} onClick={() => navigate("/settings?tab=connections")}>
              管理数据源
            </VoltButton>
            <VoltButton size="sm" variant="secondary" icon={<Activity className="size-3.5" />} onClick={() => navigate("/settings?tab=services")}>
              服务健康状态
            </VoltButton>
          </div>
        </div>
      </VoltCard>

      {/* 快捷键与状态矩阵 */}
      <VoltCard className="p-4 xl:col-span-12">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex items-center gap-1.5 font-mono text-[11px] font-semibold text-text-2">
              <Keyboard className="size-3.5 text-accent-text" />
              快捷键指引
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1 font-mono text-[11px] text-text-2">
              <kbd className="rounded bg-card px-1.5 py-0.5 text-[11px] text-accent-text">⌘K</kbd>
              全局命令面板 / 快速跳页
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1 font-mono text-[11px] text-text-2">
              <kbd className="rounded bg-card px-1.5 py-0.5 text-[11px] text-accent-text">⌘J</kbd>
              策略工坊快速切换策略
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1 font-mono text-[11px] text-text-2">
              <kbd className="rounded bg-card px-1.5 py-0.5 text-[11px] text-accent-text">Esc</kbd>
              关闭抽屉弹窗 / 退出专注模式
            </span>
          </div>
          <div className="flex items-center gap-2 font-mono text-[11px] text-text-3">
            <span className="size-2 rounded-full bg-bull" />
            <span>工作站界面配置本地实时同步</span>
          </div>
        </div>
      </VoltCard>
    </div>
  );
}

/* ---------------- 租户 ---------------- */

type TenantInfo = { id: number; name: string; slug: string; role: string; plan: string };
type MeInfo = { is_superuser: boolean };
type SubscriptionInfo = { plan: string; status: string; current_period_end: string | null };
type UsageInfo = {
  plan: string;
  limits: { members: number; strategies: number; audit_days: number };
  usage: { members: number; strategies: number; audit_logs: number; active_sessions: number };
  warnings: { resource: string; used: number; limit: number }[];
};

const PLAN_LIMITS: Record<string, { members: number; strategies: number; auditDays: number }> = {
  free: { members: 5, strategies: 20, auditDays: 90 },
  pro: { members: 25, strategies: 200, auditDays: 365 },
  enterprise: { members: 200, strategies: 2000, auditDays: 1095 },
};

function TenantSection() {
  const [tenant, setTenant] = useState<TenantInfo | null>(null);
  const [isSuperuser, setIsSuperuser] = useState(false);
  const [nextPlan, setNextPlan] = useState("free");
  const [planMessage, setPlanMessage] = useState("");
  const [usage, setUsage] = useState<UsageInfo | null>(null);
  const [subscription, setSubscription] = useState<SubscriptionInfo | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .get<TenantInfo>("/auth/tenant")
      .then((value) => {
        setTenant(value);
        setNextPlan(value.plan);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "无法读取租户信息");
      });
    api.get<MeInfo>("/auth/me").then((me) => setIsSuperuser(me.is_superuser)).catch(() => {});
    api.get<UsageInfo>("/api/admin/tenant-usage").then(setUsage).catch(() => {});
    api.get<SubscriptionInfo>("/api/admin/tenant-subscription").then(setSubscription).catch(() => {});
  }, []);

  async function updatePlan() {
    setPlanMessage("");
    try {
      const updated = await api.put<TenantInfo>("/api/admin/tenant-plan", { plan: nextPlan });
      setTenant((current) => (current ? { ...current, plan: updated.plan } : current));
      setPlanMessage("套餐已更新");
    } catch (err) {
      setPlanMessage(err instanceof Error ? err.message : "更新失败");
    }
  }

  return (
    <VoltCard className="p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-text-2">
          当前租户与资源配额
        </div>
        {tenant && (
          <span className="rounded-full border border-accent/35 bg-accent-soft px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase text-accent-text">
            {tenant.plan}
          </span>
        )}
      </div>
      {error ? (
        <p className="mt-3 text-[12px] text-bear">{error}</p>
      ) : tenant ? (
        <>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-[13px] md:grid-cols-3">
            <div className="rounded-xl border border-border bg-surface p-3.5">
              <dt className="text-[11px] text-text-3">名称</dt>
              <dd className="mt-1 font-semibold text-text">{tenant.name}</dd>
            </div>
            <div className="rounded-xl border border-border bg-surface p-3.5">
              <dt className="text-[11px] text-text-3">标识</dt>
              <dd className="mt-1 font-mono text-[12px] text-text">{tenant.slug}</dd>
            </div>
            <div className="rounded-xl border border-border bg-surface p-3.5">
              <dt className="text-[11px] text-text-3">角色</dt>
              <dd className="mt-1 font-mono uppercase tracking-wide text-accent-text">{tenant.role}</dd>
            </div>
            <div className="rounded-xl border border-border bg-surface p-3.5">
              <dt className="text-[11px] text-text-3">租户 ID</dt>
              <dd className="mt-1 font-mono text-[12px] text-text">{tenant.id}</dd>
            </div>
            <div className="rounded-xl border border-border bg-surface p-3.5">
              <dt className="text-[11px] text-text-3">订阅状态</dt>
              <dd className="mt-1 font-mono text-[12px] text-text">
                {subscription?.status ?? "none"}
                {subscription?.current_period_end ? ` · 至 ${subscription.current_period_end.slice(0, 10)}` : ""}
              </dd>
            </div>
            <div className="rounded-xl border border-border bg-surface p-3.5">
              <dt className="text-[11px] text-text-3">配额上限</dt>
              <dd className="mt-1 font-mono text-[12px] text-text">
                {PLAN_LIMITS[tenant.plan]?.members ?? "—"} 成员 / {PLAN_LIMITS[tenant.plan]?.strategies ?? "—"} 策略 · 审计{" "}
                {PLAN_LIMITS[tenant.plan]?.auditDays ?? "—"} 天
              </dd>
            </div>
          </dl>
          {usage && (
            <div className="mt-4 grid grid-cols-2 gap-3 text-[12px] md:grid-cols-4">
              <div className="rounded-xl border border-border bg-surface p-3">
                <div className="text-[11px] text-text-3">成员用量</div>
                <div className={cn("tnum mt-1 font-mono font-semibold", usage.warnings.some((w) => w.resource === "members") ? "text-bear" : "text-text")}>
                  <AnimatedNumber value={usage.usage.members} decimals={0} duration={400} /> / {usage.limits.members}
                </div>
              </div>
              <div className="rounded-xl border border-border bg-surface p-3">
                <div className="text-[11px] text-text-3">策略用量</div>
                <div className={cn("tnum mt-1 font-mono font-semibold", usage.warnings.some((w) => w.resource === "strategies") ? "text-bear" : "text-text")}>
                  <AnimatedNumber value={usage.usage.strategies} decimals={0} duration={400} /> / {usage.limits.strategies}
                </div>
              </div>
              <div className="rounded-xl border border-border bg-surface p-3">
                <div className="text-[11px] text-text-3">审计条数</div>
                <div className="tnum mt-1 font-mono font-semibold text-text">
                  <AnimatedNumber value={usage.usage.audit_logs} decimals={0} duration={400} />
                </div>
              </div>
              <div className="rounded-xl border border-border bg-surface p-3">
                <div className="text-[11px] text-text-3">活跃会话</div>
                <div className="tnum mt-1 font-mono font-semibold text-text">
                  <AnimatedNumber value={usage.usage.active_sessions} decimals={0} duration={400} />
                </div>
              </div>
            </div>
          )}
          {isSuperuser && (
            <div className="mt-4 flex flex-wrap items-center gap-2.5 border-t border-border pt-4">
              <div className="w-40">
                <VoltSelect
                  label="套餐等级"
                  value={nextPlan}
                  onChange={setNextPlan}
                  options={[
                    { value: "free", label: "free" },
                    { value: "pro", label: "pro" },
                    { value: "enterprise", label: "enterprise" },
                  ]}
                />
              </div>
              <VoltButton size="sm" variant="primary" onClick={updatePlan}>
                更新套餐
              </VoltButton>
              {planMessage && <span className="text-[12px] text-accent-text">{planMessage}</span>}
            </div>
          )}
        </>
      ) : (
        <p className="mt-3 text-[12px] text-text-3">正在加载租户信息…</p>
      )}
    </VoltCard>
  );
}

/* ---------------- 执行运行时 ---------------- */

type ExecutionProfile = {
  mode: "disabled" | "dedicated";
  freqtrade_url: string | null;
  api_username: string | null;
  has_credentials: boolean;
  has_exchange_credentials: boolean;
  enabled: boolean;
  max_open_trades: number;
  runtime_status: string;
  last_health_at: string | null;
  last_error: string | null;
};

function ExecutionRuntimeSection() {
  const [profile, setProfile] = useState<ExecutionProfile | null>(null);
  const [mode, setMode] = useState<"disabled" | "dedicated">("disabled");
  const [url, setUrl] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [maxTrades, setMaxTrades] = useState(2);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [health, setHealth] = useState("");

  useEffect(() => {
    api
      .get<ExecutionProfile>("/api/admin/execution-profile")
      .then((p) => {
        setProfile(p);
        setMode(p.mode);
        setUrl(p.freqtrade_url ?? "");
        setEnabled(p.enabled);
        setMaxTrades(p.max_open_trades);
        setUsername(p.api_username ?? "");
      })
      .catch((err) => setMessage(err instanceof Error ? err.message : "无法读取执行配置"));
  }, []);

  async function save() {
    setMessage("");
    try {
      const body: Record<string, unknown> = {
        mode,
        freqtrade_url: url || null,
        enabled,
        max_open_trades: maxTrades,
        api_username: username || null,
      };
      if (password) body.api_password = password;
      const p = await api.put<ExecutionProfile>("/api/admin/execution-profile", body);
      setProfile(p);
      setPassword("");
      setMessage("执行配置已保存。");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "保存失败");
    }
  }

  async function checkHealth() {
    setHealth("检查中…");
    try {
      const h = await api.get<{ configured: boolean; reachable: boolean }>(
        "/api/admin/execution-profile/health",
      );
      setHealth(h.configured ? (h.reachable ? "运行时可达" : "运行时不可达") : "未配置独立实例（默认走 Paper 沙盒）");
    } catch (err) {
      setHealth(err instanceof Error ? err.message : "健康检查失败");
    }
  }

  return (
    <VoltCard className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-text-2">
            租户隔离执行运行时（Freqtrade Dedicated Engine）
          </div>
          <p className="mt-1 text-[12px] text-text-3">
            未启用独立 Freqtrade 时，系统自动使用本地 Paper 模拟盘及美港 A 股券商网关。
          </p>
        </div>
        {profile && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-1 font-mono text-[11px] text-text-2">
            <span className={cn("size-2 rounded-full", profile.enabled ? "bg-bull" : "bg-warn")} />
            {profile.runtime_status}
          </span>
        )}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
        <div>
          <div className="mb-1.5 text-[12px] text-text-2">隔离模式</div>
          <SpringPillTabs
            size="sm"
            items={[
              { id: "disabled" as const, label: "disabled · 共享/沙盒" },
              { id: "dedicated" as const, label: "dedicated · 独立实例" },
            ]}
            value={mode}
            onChange={(v) => setMode(v)}
          />
        </div>
        <label className="text-[12px] text-text-2">
          Freqtrade URL
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="http://alphaloop-ft-42:8080"
            className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 font-mono text-[12px] text-text focus:border-accent/60"
          />
        </label>
        <label className="text-[12px] text-text-2">
          API 用户名
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-[13px] text-text focus:border-accent/60"
          />
        </label>
        <label className="text-[12px] text-text-2">
          API 密码 {profile?.has_credentials ? "（已配置，留空不修改）" : ""}
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-[13px] text-text focus:border-accent/60"
          />
        </label>
        <div className="rounded-xl border border-border bg-surface p-3">
          <div className="mb-2 flex items-center justify-between text-[12px] text-text-2">
            <span>最大同时持仓</span>
            <span className="tnum font-mono font-bold text-accent-text">{maxTrades}</span>
          </div>
          <input
            type="range"
            min={1}
            max={20}
            step={1}
            value={maxTrades}
            onChange={(e) => setMaxTrades(Number(e.target.value))}
            aria-label="最大同时持仓"
            className="h-1.5 w-full cursor-pointer accent-accent"
          />
        </div>
        <div className="flex items-center justify-between rounded-xl border border-border bg-surface px-3.5 py-3 text-[12px] text-text-2">
          <span>启用独立执行运行时</span>
          <FlatSwitch
            checked={enabled}
            onChange={setEnabled}
            ariaLabel="启用独立执行运行时"
          />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2.5">
        <VoltButton size="sm" variant="primary" onClick={save}>
          保存配置
        </VoltButton>
        <VoltButton size="sm" variant="secondary" icon={<Activity className="size-3.5" />} onClick={checkHealth}>
          健康检查
        </VoltButton>
      </div>
      {message && <p className="mt-3 text-[12px] text-accent-text">{message}</p>}
      {health && <p className="mt-1.5 font-mono text-[12px] text-bull">{health}</p>}
      {profile?.has_exchange_credentials && (
        <p className="mt-2 font-mono text-[11px] text-text-3">交易所 key/secret 已配置。</p>
      )}
      {profile && (
        <div className="mt-3 flex flex-wrap gap-4 border-t border-border/60 pt-3 text-[11px] text-text-3">
          <span>
            最后检查：<span className="font-mono text-text-2">{profile.last_health_at ?? "—"}</span>
          </span>
          {profile.last_error && <span className="text-bear">{profile.last_error}</span>}
        </div>
      )}
    </VoltCard>
  );
}

/* ---------------- 成员 ---------------- */

type Member = {
  user_id: number;
  username: string;
  email: string;
  role: "owner" | "admin" | "trader" | "viewer";
  is_active: boolean;
};

const ROLES: Member["role"][] = ["owner", "admin", "trader", "viewer"];

function MembersSection() {
  const [members, setMembers] = useState<Member[]>([]);
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Member["role"]>("viewer");
  const [message, setMessage] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<Member["role"]>("viewer");
  const [inviteLink, setInviteLink] = useState("");
  const [inviteMessage, setInviteMessage] = useState("");

  async function createInvite() {
    setInviteMessage("");
    setInviteLink("");
    try {
      const res = await api.post<{ invite_link: string; email_sent: boolean }>("/auth/invites", {
        email: inviteEmail,
        role: inviteRole,
      });
      setInviteLink(res.invite_link);
      setInviteEmail("");
      setInviteMessage(res.email_sent ? "邀请已发送（链接仍可复制）。" : "邀请已创建，请把链接发给对方（仅显示一次）。");
    } catch (err) {
      setInviteMessage(err instanceof Error ? err.message : "创建邀请失败");
    }
  }

  async function load() {
    try {
      setMembers(await api.get<Member[]>("/auth/members"));
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "需要租户 owner/admin 权限");
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function add() {
    setMessage("");
    try {
      await api.post("/auth/members", { username, email, password, role });
      setUsername("");
      setEmail("");
      setPassword("");
      setRole("viewer");
      await load();
      setMessage("已添加");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "添加失败");
    }
  }

  async function changeRole(userId: number, next: Member["role"]) {
    try {
      await api.patch(`/auth/members/${userId}`, { role: next });
      await load();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "修改角色失败");
    }
  }

  async function remove(userId: number) {
    try {
      await api.del(`/auth/members/${userId}`);
      await load();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "移除失败");
    }
  }

  return (
    <VoltCard className="p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-text-2">
          租户成员与角色权限
        </div>
        <span className="tnum rounded-full border border-border bg-surface px-2.5 py-0.5 font-mono text-[11px] text-text-3">
          {members.length} 人
        </span>
      </div>

      <div className="mt-4 space-y-2">
        {members.map((m) => (
          <div key={m.user_id} className="flex items-center gap-3 rounded-xl border border-border bg-surface px-3.5 py-2.5">
            <span className={cn("size-2 shrink-0 rounded-full", m.is_active ? "bg-bull" : "bg-text-3")} />
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-semibold text-text">{m.username}</div>
              <div className="font-mono text-[11px] text-text-3">{m.email}</div>
            </div>
            <div className="w-28">
              <VoltSelect
                label="角色"
                value={m.role}
                onChange={(next) => changeRole(m.user_id, next as Member["role"])}
                options={ROLES.map((r) => ({ value: r, label: r }))}
              />
            </div>
            <button
              type="button"
              onClick={() => remove(m.user_id)}
              className="rounded-lg p-1.5 text-bear transition hover:bg-bear/10"
              aria-label={`移除 ${m.username}`}
            >
              <Trash2 className="size-4" />
            </button>
          </div>
        ))}
      </div>

      <div className="mt-5 grid grid-cols-1 gap-2.5 rounded-xl border border-border bg-surface/60 p-3.5 sm:grid-cols-2">
        <input
          placeholder="用户名"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          className="rounded-lg border border-border bg-card px-3 py-2 text-[13px] text-text focus:border-accent/60"
        />
        <input
          placeholder="邮箱"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="rounded-lg border border-border bg-card px-3 py-2 text-[13px] text-text focus:border-accent/60"
        />
        <input
          placeholder="初始密码"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="rounded-lg border border-border bg-card px-3 py-2 text-[13px] text-text focus:border-accent/60"
        />
        <VoltSelect
          label="新成员角色"
          value={role}
          onChange={(v) => setRole(v as Member["role"])}
          options={ROLES.map((r) => ({ value: r, label: r }))}
        />
        <div className="sm:col-span-2">
          <VoltButton onClick={add} icon={<Plus className="size-3.5" />}>
            添加成员
          </VoltButton>
        </div>
      </div>
      {message && <p className="mt-3 text-[12px] text-accent-text">{message}</p>}

      <div className="mt-6 border-t border-border pt-4">
        <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-text-3">邀请链接</div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input
            placeholder="对方邮箱"
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            className="min-w-0 flex-1 rounded-lg border border-border bg-surface px-3 py-2 text-[13px] text-text focus:border-accent/60"
          />
          <div className="w-32">
            <VoltSelect
              label="邀请角色"
              value={inviteRole}
              onChange={(v) => setInviteRole(v as Member["role"])}
              options={ROLES.map((r) => ({ value: r, label: r }))}
            />
          </div>
          <VoltButton variant="secondary" onClick={createInvite} disabled={!inviteEmail}>
            创建邀请
          </VoltButton>
        </div>
        {inviteMessage && <p className="mt-2 text-[12px] text-text-2">{inviteMessage}</p>}
        {inviteLink && (
          <div className="mt-2 flex items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2">
            <code className="min-w-0 flex-1 truncate font-mono text-[11px] text-text-2">{inviteLink}</code>
            <button
              type="button"
              onClick={() => navigator.clipboard?.writeText(inviteLink)}
              className="text-[11px] text-accent-text hover:opacity-70"
            >
              复制链接
            </button>
          </div>
        )}
      </div>
    </VoltCard>
  );
}

/* ---------------- 设备会话 ---------------- */

type DeviceSession = {
  id: string;
  device_name: string | null;
  ip_address: string | null;
  created_at: string;
  last_seen_at: string;
  revoked: boolean;
};

function currentSessionId(): string | null {
  const token = getAuthToken();
  if (!token) return null;
  try {
    const part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(part));
    return payload.sid ?? null;
  } catch {
    return null;
  }
}

function SessionsSection() {
  const [sessions, setSessions] = useState<DeviceSession[]>([]);
  const [current, setCurrent] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  async function load() {
    setCurrent(currentSessionId());
    try {
      setSessions(await api.get<DeviceSession[]>("/auth/sessions"));
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "无法读取会话");
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function revoke(id: string) {
    try {
      await api.post(`/auth/sessions/${id}/revoke`);
      await load();
      setMessage("已撤销");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "撤销失败");
    }
  }

  return (
    <VoltCard className="p-5">
      <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-text-2">
        登录设备与安全会话
      </div>
      <div className="mt-4 space-y-2">
        {sessions.length === 0 && <p className="text-[12px] text-text-3">暂无活跃设备会话</p>}
        {sessions.map((s) => (
          <div key={s.id} className="flex items-center gap-3 rounded-xl border border-border bg-surface px-3.5 py-2.5">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-[13px] font-medium text-text">
                {s.device_name || "未知设备"}
                {s.id === current && (
                  <span className="rounded bg-accent-soft px-1.5 py-0.5 font-mono text-[11px] text-accent-text">当前</span>
                )}
                {s.revoked && (
                  <span className="rounded bg-bear/10 px-1.5 py-0.5 font-mono text-[11px] text-bear">已撤销</span>
                )}
              </div>
              <div className="font-mono text-[11px] text-text-3">
                {s.ip_address || "—"} · {new Date(s.created_at).toLocaleString()}
              </div>
            </div>
            {!s.revoked && (
              <button
                type="button"
                onClick={() => revoke(s.id)}
                className="rounded-lg p-1.5 text-bear transition hover:bg-bear/10"
                aria-label="撤销会话"
              >
                <X className="size-4" />
              </button>
            )}
          </div>
        ))}
      </div>
      {message && <p className="mt-3 text-[12px] text-accent-text">{message}</p>}
    </VoltCard>
  );
}

/* ---------------- 系统参数(可编辑键值) ---------------- */

function SystemSection() {
  const { data: settings } = useSystemSettings();
  const update = useUpdateSystemSetting();
  const [editKey, setEditKey] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [jsonErr, setJsonErr] = useState("");

  return (
    <VoltCard className="overflow-hidden p-0">
      {(settings ?? []).length === 0 ? (
        <EmptyState compact icon={<SlidersHorizontal />} title="暂无系统设置项" description="后端 /api/admin/system-settings 当前没有已注册的参数。" />
      ) : (
        <div className="overflow-x-auto [scroll-padding-top:44px]">
        <table className="w-full text-[13px]">
          <thead>
            <tr className="border-b border-border text-left font-mono text-[11px] uppercase tracking-[0.06em] text-text-3">
              <th className="px-5 py-3 font-medium">键</th>
              <th className="px-3 py-3 font-medium">分类</th>
              <th className="px-3 py-3 font-medium">值</th>
              <th className="px-3 py-3 font-medium">更新</th>
              <th className="px-5 py-3 font-medium" />
            </tr>
          </thead>
          <tbody>
            {settings!.map((s) => {
              const key = String((s as Record<string, unknown>).key);
              const editing = editKey === key;
              return (
                <tr key={key} className="border-b border-border/50 transition-colors last:border-0 hover:bg-surface-hover">
                  <td className="px-5 py-3 font-mono font-semibold text-text">{key}</td>
                  <td className="px-3 py-3">
                    <span className="rounded-md bg-surface px-2 py-0.5 font-mono text-[11px] text-text-2">
                      {String((s as Record<string, unknown>).category ?? "general")}
                    </span>
                  </td>
                  <td className="max-w-[260px] px-3 py-3">
                    {editing ? (
                      <textarea
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        rows={2}
                        className="w-full rounded-lg border border-accent-text/50 bg-surface px-2.5 py-1.5 font-mono text-[12px] text-text focus:border-accent"
                      />
                    ) : (
                      <span className="block truncate font-mono text-[12px] text-text-2">
                        {typeof (s as Record<string, unknown>).value === "string"
                          ? String((s as Record<string, unknown>).value)
                          : JSON.stringify((s as Record<string, unknown>).value)}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-3 font-mono text-[11px] text-text-3">
                    {(s as Record<string, unknown>).updated_at
                      ? new Date(String((s as Record<string, unknown>).updated_at)).toLocaleDateString("zh-CN")
                      : "—"}
                  </td>
                  <td className="px-5 py-3 text-right">
                    {editing ? (
                      <span className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            try {
                              const value = JSON.parse(editValue);
                              setJsonErr("");
                              update.mutate(
                                { key, value, category: String((s as Record<string, unknown>).category ?? "general") },
                                {
                                  onSuccess: () => setEditKey(null),
                                  onError: (e) => setJsonErr(e instanceof Error ? e.message : "保存失败"),
                                },
                              );
                            } catch {
                              setJsonErr(`参数 ${key} 的值不是合法 JSON（字符串请用双引号包裹）`);
                            }
                          }}
                          className="rounded-lg bg-accent px-2.5 py-1 text-[11.5px] font-semibold text-on-accent"
                        >
                          保存
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditKey(null);
                            setJsonErr("");
                          }}
                          className="rounded-lg border border-border px-2.5 py-1 text-[11.5px] text-text-2"
                        >
                          取消
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setEditKey(key);
                          setEditValue(JSON.stringify((s as Record<string, unknown>).value, null, 2));
                        }}
                        className="rounded-lg border border-border px-2.5 py-1 text-[11.5px] font-medium text-text-2 hover:border-border-hover hover:text-text"
                      >
                        编辑
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
      )}
      {jsonErr && (
        <div className="border-t border-bear/25 bg-bear-soft px-5 py-2.5 font-mono text-[11.5px] text-bear">
          {jsonErr}
        </div>
      )}
    </VoltCard>
  );
}

/* ---------------- 高级 ---------------- */

function AdvancedSection() {
  const { data: settings } = useSystemSettings();
  const retentionSettings = (settings ?? []).filter(
    (s) => String((s as Record<string, unknown>).category) === "retention",
  );

  return (
    <div className="space-y-4">
      <VoltCard className="p-5">
        <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-text-2">
          <Database className="size-4 text-accent-text" />
          数据保留策略
        </div>
        {retentionSettings.length > 0 ? (
          <div className="mt-4 space-y-2.5">
            {retentionSettings.map((s) => (
              <div key={String((s as Record<string, unknown>).key)} className="flex items-center justify-between rounded-xl border border-border bg-surface px-3.5 py-2.5">
                <span className="font-mono text-[12.5px] text-text">{String((s as Record<string, unknown>).key)}</span>
                <span className="font-mono text-[12px] text-text-2">
                  {typeof (s as Record<string, unknown>).value === "string"
                    ? String((s as Record<string, unknown>).value)
                    : JSON.stringify((s as Record<string, unknown>).value)}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-3 text-[12.5px] text-text-2">暂无 retention 类设置项，系统按默认策略定期清理归档。</div>
        )}
      </VoltCard>

      <div className="rounded-2xl border border-bear/25 bg-card p-[22px] shadow-card">
        <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-bear">
          <Trash2 className="size-4" />
          危险操作保护区
        </div>
        <div className="mt-2 text-[12.5px] leading-relaxed text-text-2">
          清除全部历史数据与底层库导出需经服务端维护权限签发，防止在终端页面误操作造成账本不可逆丢失。
        </div>
        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            disabled
            className="flex items-center justify-between rounded-xl border border-bear/20 bg-bear/5 px-3.5 py-2.5 text-left opacity-55"
          >
            <span className="text-[12.5px] font-medium text-bear">清除全部历史数据</span>
            <span className="font-mono text-[11px] text-text-3">服务端受控</span>
          </button>
          <button
            type="button"
            disabled
            className="flex items-center justify-between rounded-xl border border-bear/20 bg-bear/5 px-3.5 py-2.5 text-left opacity-55"
          >
            <span className="text-[12.5px] font-medium text-bear">导出全部底层数据</span>
            <span className="font-mono text-[11px] text-text-3">服务端受控</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- 审计日志 ---------------- */

type AuditEntry = {
  id: number;
  action: string;
  actor_user_id: number | null;
  detail: Record<string, unknown>;
  created_at: string | null;
};

const AUDIT_LABELS: Record<string, string> = {
  "plan.update": "套餐变更",
  "member.add": "添加成员",
  "member.role": "修改角色",
  "member.remove": "移除成员",
  "invite.create": "创建邀请",
  "invite.accept": "接受邀请",
  "profile.update": "执行配置",
  "runtime.provision": "启动运行时",
  "runtime.stop": "停止运行时",
  "quota.warning": "配额预警",
};

function AuditSection() {
  const [rows, setRows] = useState<AuditEntry[]>([]);
  const [error, setError] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [archives, setArchives] = useState<{ name: string; size: number }[]>([]);

  async function load() {
    setError("");
    try {
      const query = actionFilter ? `&action=${encodeURIComponent(actionFilter)}` : "";
      setRows(await api.get<AuditEntry[]>(`/api/admin/tenant-audit?limit=50${query}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : "无法读取审计日志");
    }
  }

  useEffect(() => {
    void load();
  }, [actionFilter]);

  useEffect(() => {
    api
      .get<{ name: string; size: number }[]>("/api/admin/tenant-audit/archives")
      .then(setArchives)
      .catch(() => setArchives([]));
  }, []);

  async function downloadArchive(name: string) {
    const token = getAuthToken();
    const res = await fetch(`/api/admin/tenant-audit/archives/${encodeURIComponent(name)}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      setError("下载归档失败");
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = name;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  async function exportCsv() {
    const query = actionFilter ? `&action=${encodeURIComponent(actionFilter)}` : "";
    const token = getAuthToken();
    const res = await fetch(`/api/admin/tenant-audit/export?limit=50${query}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      setError("导出失败");
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "tenant-audit.csv";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <VoltCard className="overflow-hidden p-0">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-3.5">
        <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-text-2">
          审计日志 · {rows.length}
        </div>
        <div className="flex items-center gap-3">
          <div className="w-40">
            <VoltSelect
              label="动作筛选"
              value={actionFilter}
              onChange={setActionFilter}
              options={[
                { value: "", label: "全部动作" },
                ...Object.entries(AUDIT_LABELS).map(([action, label]) => ({ value: action, label })),
              ]}
            />
          </div>
          <button type="button" onClick={() => void load()} className="text-[12px] text-accent-text hover:underline">
            刷新
          </button>
          <button type="button" onClick={() => void exportCsv()} className="text-[12px] text-accent-text hover:underline">
            导出 CSV
          </button>
        </div>
      </div>
      {error ? (
        <p className="p-5 text-[12px] text-bear">{error}</p>
      ) : rows.length === 0 ? (
        <EmptyState compact icon={<ScrollText />} title="暂无审计记录" description="租户管理动作会记录在这里。" />
      ) : (
        <div className="divide-y divide-border/50">
          {rows.map((row) => (
            <div key={row.id} className="flex items-start gap-4 px-5 py-3">
              <div className="min-w-0 flex-1">
                <div className="text-[13px] text-text">{AUDIT_LABELS[row.action] ?? row.action}</div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-text-3">
                  <span>操作者 #{row.actor_user_id ?? "—"}</span>
                  {row.detail &&
                    Object.entries(row.detail).map(([dk, dv]) => (
                      <span
                        key={dk}
                        className="rounded border border-border bg-surface px-1.5 py-0.5 text-[11px] text-text-2"
                      >
                        {dk}: {typeof dv === "string" || typeof dv === "number" || typeof dv === "boolean" ? String(dv) : JSON.stringify(dv)}
                      </span>
                    ))}
                </div>
              </div>
              <div className="shrink-0 font-mono text-[11px] text-text-3">
                {row.created_at ? row.created_at.replace("T", " ").slice(0, 19) : "—"}
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="border-t border-border px-5 py-3">
        <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-text-3">归档</div>
        {archives.length === 0 ? (
          <div className="mt-2 text-[12px] text-text-3">暂无归档</div>
        ) : (
          <div className="mt-2 flex flex-wrap gap-2">
            {archives.map((item) => (
              <button
                key={item.name}
                type="button"
                onClick={() => void downloadArchive(item.name)}
                className="rounded-md border border-border bg-surface px-2.5 py-1 font-mono text-[11px] text-accent-text hover:border-border-hover"
              >
                {item.name} · {Math.round(item.size / 1024)} KB
              </button>
            ))}
          </div>
        )}
      </div>
    </VoltCard>
  );
}

/* ---------------- 页面主入口 ---------------- */

export default function SystemSettingsPage() {
  const { data: alertData } = useAlertRules();
  const [group, setGroup] = useState<GroupId>("appearance");
  const [showSaasAdmin, setShowSaasAdmin] = useState(false);

  const personalGroups = GROUPS.filter((g) => !g.saas);
  const saasGroups = GROUPS.filter((g) => g.saas);
  const alertCount = (alertData?.rules ?? []).length;

  const visibleGroups = showSaasAdmin ? [...personalGroups, ...saasGroups] : personalGroups;

  return (
    <div className="w-full space-y-5 px-5 py-5 pb-28 xl:px-7 2xl:px-8">
      <PageHeader
        eyebrow="WORKSTATION CONTROL · 偏好与系统控制室"
        title="工作站设置"
        subtitle="外观材质、交易默认市场、隔离执行引擎、告警条件与多租户权限管理。"
        trailing={
          <VoltButton
            size="sm"
            variant="secondary"
            icon={<Shield className="size-3.5 text-accent-text" />}
            onClick={() => setShowSaasAdmin((v) => !v)}
          >
            {showSaasAdmin ? "隐藏平台 SaaS 管理" : "显示平台 SaaS 管理"}
          </VoltButton>
        }
      />

      {/* Horizontal Settings Sub-Navigation (Calm segmented strip matching TopBar) */}
      <div
        role="tablist"
        aria-label="工作站设置分类"
        className="inline-flex flex-wrap items-center gap-1 rounded-[10px] border border-border bg-card p-1 shadow-card"
      >
        {visibleGroups.map((g) => {
          const active = group === g.id;
          return (
            <button
              key={g.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setGroup(g.id)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-[7px] px-3 py-1.5 text-[12.5px] font-medium transition-all",
                active
                  ? "volt-nav-active bg-nav-sel font-semibold text-on-nav-sel shadow-card"
                  : "text-text-2 hover:bg-surface hover:text-text",
              )}
            >
              <g.icon className={cn("size-3.5", active && "text-accent-text")} />
              <span>{g.label}</span>
              {g.id === "alerts" && alertCount > 0 && (
                <span
                  className={cn(
                    "tnum rounded-[5px] px-1.5 py-0.5 font-mono text-[11px] leading-none",
                    active ? "bg-accent-soft text-accent-text" : "bg-surface text-text-3",
                  )}
                >
                  {alertCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <section className="min-w-0">
        {group === "appearance" && <AppearanceSection />}
        {group === "tenant" && <TenantSection />}
        {group === "execution" && <ExecutionRuntimeSection />}
        {group === "members" && <MembersSection />}
        {group === "sessions" && <SessionsSection />}
        {group === "audit" && <AuditSection />}
        {group === "alerts" && <AlertRulesSection />}
        {group === "system" && <SystemSection />}
        {group === "advanced" && <AdvancedSection />}
      </section>
    </div>
  );
}
