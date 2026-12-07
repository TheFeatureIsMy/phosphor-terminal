import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "motion/react";
import {
  Activity,
  Bell,
  Building2,
  Check,
  Database,
  Keyboard,
  Maximize2,
  Monitor,
  MonitorSmartphone,
  Moon,
  Palette,
  Play,
  Plug,
  Plus,
  ScrollText,
  Server,
  Settings2,
  Shield,
  SlidersHorizontal,
  SunMedium,
  Trash2,
  Users,
  X,
} from "lucide-react";
import BorderGlow from "@/components/BorderGlow";
import CountUp from "@/components/CountUp";
import DecryptedText from "@/components/DecryptedText";
import GlareHover from "@/components/GlareHover";
import RubberSegment from "@/components/RubberSegment";
import SpecularButton from "@/components/SpecularButton";
import SpotlightCard from "@/components/SpotlightCard";
import SquishSwitch from "@/components/SquishSwitch";
import StatusMark from "@/components/StatusMark";
import WakeSlider from "@/components/WakeSlider";
import { EmptyState } from "@/components/shell/EmptyState";
import { ObsidianModal } from "@/components/shell/ObsidianModal";
import { PageHeader } from "@/components/shell/PageHeader";
import { VoltButton } from "@/components/shell/VoltButton";
import { VoltSelect } from "@/components/shell/VoltSelect";
import {
  useAlertRules,
  useCreateAlertRule,
  useDeleteAlertRule,
  useEvaluateAlertRules,
  useSystemSettings,
  useUpdateSystemSetting,
} from "@/lib/hooks";
import { type MarketScopeId, useMarketScope } from "@/lib/market";
import { useZenMode } from "@/lib/zen";
import { useTheme } from "@/theme/ThemeProvider";
import { api, getAuthToken } from "@/lib/api";
import { cn } from "@/lib/utils";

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
  const { preference, theme, isDark, setTheme } = useTheme();
  const { zenMode, setZenMode } = useZenMode();
  const { market, setMarket, meta } = useMarketScope();

  const options = [
    {
      id: "dark" as const,
      label: "Obsidian Dark",
      desc: "深邃黑曜石底盘 · 钨金高光 · 适合长时间看盘",
      icon: Moon,
      previewBg: "#07090d",
      previewCard: "#0f1218",
      previewAccent: "#e5a93c",
      previewBull: "#14c878",
      previewBorder: "rgba(255,255,255,0.12)",
    },
    {
      id: "light" as const,
      label: "Editorial Daylight",
      desc: "暖白纸墨阶梯 · 深古铜对比 · 精细框线与日间天光",
      icon: SunMedium,
      previewBg: "#f6f7f9",
      previewCard: "#ffffff",
      previewAccent: "#c26d0b",
      previewBull: "#059669",
      previewBorder: "rgba(15,23,42,0.12)",
    },
    {
      id: "system" as const,
      label: "跟随操作系统",
      desc: `自动匹配 OS 主题（当前解析：${theme === "dark" ? "Obsidian Dark" : "Editorial Daylight"}）`,
      icon: Monitor,
      previewBg: "linear-gradient(135deg, #07090d 50%, #f6f7f9 50%)",
      previewCard: isDark ? "#0f1218" : "#ffffff",
      previewAccent: isDark ? "#e5a93c" : "#c26d0b",
      previewBull: isDark ? "#14c878" : "#059669",
      previewBorder: isDark ? "rgba(255,255,255,0.12)" : "rgba(15,23,42,0.12)",
    },
  ];

  const marketChoices: { value: MarketScopeId; label: string }[] = [
    { value: "all", label: "全市场" },
    { value: "crypto", label: "Crypto" },
    { value: "a_share", label: "A股" },
    { value: "us_stock", label: "美股" },
    { value: "hk_stock", label: "港股" },
  ];

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
      {/* 主题材质选择器 */}
      <SpotlightCard
        theme={isDark ? "dark" : "light"}
        spotlightSize={280}
        intensity={isDark ? 0.12 : 0.06}
        borderGlow={0.42}
        className="!rounded-2xl !border !border-border !bg-card !p-[22px] shadow-card xl:col-span-8"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
              外观主题与材质
            </div>
            <div className="mt-1 font-mono text-[11px] text-accent-text">
              <DecryptedText
                text={theme === "dark" ? "OBSIDIAN DARK // ACTIVE" : "EDITORIAL DAYLIGHT // ACTIVE"}
                animateOn="view"
                speed={32}
              />
            </div>
          </div>
          <span className="rounded-lg border border-border bg-surface px-2.5 py-1 font-mono text-[10.5px] text-text-3">
            顶栏按钮或 ⌘K 随时切换
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
          {options.map((o) => {
            const active = preference === o.id;
            return (
              <GlareHover
                key={o.id}
                width="100%"
                height="auto"
                borderRadius="14px"
                background={active ? "var(--accent-soft)" : "var(--surface)"}
                borderColor={active ? "var(--accent)" : "var(--border)"}
                glareColor={isDark ? "#e5a93c" : "#c26d0b"}
                glareOpacity={0.14}
                rimGlint={active}
              >
                <button
                  type="button"
                  onClick={(e) => setTheme(o.id, { clientX: e.clientX, clientY: e.clientY })}
                  className="flex w-full cursor-pointer flex-col gap-3 p-3.5 text-left"
                >
                  <div
                    className="relative h-20 w-full overflow-hidden rounded-lg p-2"
                    style={{ background: o.previewBg, border: `1px solid ${o.previewBorder}` }}
                  >
                    <div
                      className="flex h-full flex-col justify-between rounded-md p-2"
                      style={{ background: o.previewCard, border: `1px solid ${o.previewBorder}` }}
                    >
                      <div className="flex items-center justify-between">
                        <span className="h-1.5 w-10 rounded-full" style={{ background: o.previewAccent }} />
                        <span className="h-1.5 w-6 rounded-full" style={{ background: o.previewBull }} />
                      </div>
                      <div className="flex items-end gap-1.5">
                        <span className="h-3 w-1.5 rounded-sm opacity-35" style={{ background: o.previewBull }} />
                        <span className="h-5 w-1.5 rounded-sm opacity-70" style={{ background: o.previewBull }} />
                        <span className="h-3.5 w-1.5 rounded-sm opacity-85" style={{ background: o.previewAccent }} />
                        <span className="h-6 w-1.5 rounded-sm" style={{ background: o.previewBull }} />
                        <span className="ml-auto h-2 w-8 rounded-full opacity-25" style={{ background: o.previewAccent }} />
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
              </GlareHover>
            );
          })}
        </div>
      </SpotlightCard>

      {/* 工作站交互与默认作用域 */}
      <SpotlightCard
        theme={isDark ? "dark" : "light"}
        spotlightSize={220}
        intensity={isDark ? 0.12 : 0.06}
        borderGlow={0.38}
        className="!rounded-2xl !border !border-border !bg-card !p-[22px] shadow-card xl:col-span-4"
      >
        <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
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
            <SquishSwitch
              checked={zenMode}
              onChange={setZenMode}
              trackColor="var(--card)"
              trackOnColor="var(--accent)"
              thumbColor="var(--text-3)"
              thumbOnColor="var(--on-accent)"
              ariaLabel="专注全屏模式"
            />
          </div>

          <div className="rounded-xl border border-border bg-surface p-3.5">
            <div className="mb-2 flex items-center justify-between text-[12px]">
              <span className="font-semibold text-text">默认全市场焦点</span>
              <span className="font-mono text-[11px] text-accent-text">{meta.label}</span>
            </div>
            <RubberSegment
              items={marketChoices}
              value={market}
              onChange={(v) => setMarket(v as MarketScopeId)}
              size="sm"
              trackColor="var(--card)"
              thumbColor="var(--accent)"
              textColor="var(--text-2)"
              activeTextColor="var(--on-accent)"
              aria-label="默认市场"
            />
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
      </SpotlightCard>

      {/* 快捷键与状态矩阵 */}
      <SpotlightCard
        theme={isDark ? "dark" : "light"}
        spotlightSize={300}
        intensity={isDark ? 0.09 : 0.05}
        borderGlow={0.32}
        className="!rounded-2xl !border !border-border !bg-card !p-4 shadow-card xl:col-span-12"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex items-center gap-1.5 font-mono text-[11px] font-semibold text-text-2">
              <Keyboard className="size-3.5 text-accent-text" />
              快捷键指引
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1 font-mono text-[11px] text-text-2">
              <kbd className="rounded bg-card px-1.5 py-0.5 text-[10px] text-accent-text">⌘K</kbd>
              全局命令面板 / 快速跳页
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1 font-mono text-[11px] text-text-2">
              <kbd className="rounded bg-card px-1.5 py-0.5 text-[10px] text-accent-text">Esc</kbd>
              关闭抽屉弹窗 / 退出专注模式
            </span>
          </div>
          <div className="flex items-center gap-2 font-mono text-[11px] text-text-3">
            <span className="size-2 rounded-full bg-bull" />
            <span>工作站界面配置本地实时同步</span>
          </div>
        </div>
      </SpotlightCard>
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
    <BorderGlow glowColor="40 76 57" backgroundColor="var(--card)" borderRadius={16} glowIntensity={0.75} fillOpacity={0.22}>
      <div className="obsidian-hairline p-[22px]">
        <div className="flex items-center justify-between gap-2">
          <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
            当前租户与资源配额
          </div>
          {tenant && (
            <span className="rounded-full border border-accent/35 bg-accent-soft px-2.5 py-0.5 font-mono text-[10.5px] font-semibold uppercase text-accent-text">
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
                    <CountUp to={usage.usage.members} from={0} duration={0.5} /> / {usage.limits.members}
                  </div>
                </div>
                <div className="rounded-xl border border-border bg-surface p-3">
                  <div className="text-[11px] text-text-3">策略用量</div>
                  <div className={cn("tnum mt-1 font-mono font-semibold", usage.warnings.some((w) => w.resource === "strategies") ? "text-bear" : "text-text")}>
                    <CountUp to={usage.usage.strategies} from={0} duration={0.5} /> / {usage.limits.strategies}
                  </div>
                </div>
                <div className="rounded-xl border border-border bg-surface p-3">
                  <div className="text-[11px] text-text-3">审计条数</div>
                  <div className="tnum mt-1 font-mono font-semibold text-text">
                    <CountUp to={usage.usage.audit_logs} from={0} duration={0.5} />
                  </div>
                </div>
                <div className="rounded-xl border border-border bg-surface p-3">
                  <div className="text-[11px] text-text-3">活跃会话</div>
                  <div className="tnum mt-1 font-mono font-semibold text-text">
                    <CountUp to={usage.usage.active_sessions} from={0} duration={0.5} />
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
                <SpecularButton size="sm" tint="#e5a93c" tintOpacity={0.28} onClick={updatePlan}>
                  更新套餐
                </SpecularButton>
                {planMessage && <span className="text-[12px] text-accent-text">{planMessage}</span>}
              </div>
            )}
          </>
        ) : (
          <p className="mt-3 text-[12px] text-text-3">正在加载租户信息…</p>
        )}
      </div>
    </BorderGlow>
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
  const { isDark } = useTheme();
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
    <SpotlightCard
      theme={isDark ? "dark" : "light"}
      spotlightSize={280}
      intensity={isDark ? 0.11 : 0.06}
      borderGlow={0.38}
      className="!rounded-2xl !border !border-border !bg-card !p-[22px] shadow-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
            租户隔离执行运行时（Freqtrade Dedicated Engine）
          </div>
          <p className="mt-1 text-[12px] text-text-3">
            未启用独立 Freqtrade 时，系统自动使用本地 Paper 模拟盘及美港 A 股券商网关。
          </p>
        </div>
        {profile && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-1 font-mono text-[10.5px] text-text-2">
            <StatusMark
              status={profile.enabled ? "done" : "running"}
              size={11}
              color={profile.enabled ? "#14c878" : "#e5a93c"}
            />
            {profile.runtime_status}
          </span>
        )}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
        <div>
          <div className="mb-1.5 text-[12px] text-text-2">隔离模式</div>
          <RubberSegment
            items={[
              { value: "disabled", label: "disabled · 共享/沙盒" },
              { value: "dedicated", label: "dedicated · 独立实例" },
            ]}
            value={mode}
            onChange={(v) => setMode(v as "disabled" | "dedicated")}
            size="sm"
            trackColor="var(--surface)"
            thumbColor="var(--accent)"
            textColor="var(--text-2)"
            activeTextColor="var(--on-accent)"
          />
        </div>
        <label className="text-[12px] text-text-2">
          Freqtrade URL
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="http://alphaloop-ft-42:8080"
            className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 font-mono text-[12px] text-text outline-none focus:border-accent/60"
          />
        </label>
        <label className="text-[12px] text-text-2">
          API 用户名
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-[13px] text-text outline-none focus:border-accent/60"
          />
        </label>
        <label className="text-[12px] text-text-2">
          API 密码 {profile?.has_credentials ? "（已配置，留空不修改）" : ""}
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-[13px] text-text outline-none focus:border-accent/60"
          />
        </label>
        <div className="rounded-xl border border-border bg-surface p-3">
          <div className="mb-2 flex items-center justify-between text-[12px] text-text-2">
            <span>最大同时持仓</span>
            <span className="tnum font-mono font-bold text-accent-text">{maxTrades}</span>
          </div>
          <WakeSlider
            value={maxTrades}
            min={1}
            max={20}
            step={1}
            height={24}
            fillColor="var(--accent)"
            trackColor="var(--card)"
            crestColor="var(--accent-text)"
            onChange={setMaxTrades}
          />
        </div>
        <div className="flex items-center justify-between rounded-xl border border-border bg-surface px-3.5 py-3 text-[12px] text-text-2">
          <span>启用独立执行运行时</span>
          <SquishSwitch
            checked={enabled}
            onChange={setEnabled}
            trackColor="var(--card)"
            trackOnColor="var(--accent)"
            thumbColor="var(--text-3)"
            thumbOnColor="var(--on-accent)"
            ariaLabel="启用"
          />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2.5">
        <SpecularButton size="sm" tint="#e5a93c" tintOpacity={0.3} onClick={save}>
          保存配置
        </SpecularButton>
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
    </SpotlightCard>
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
  const { isDark } = useTheme();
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
    <SpotlightCard
      theme={isDark ? "dark" : "light"}
      spotlightSize={280}
      intensity={isDark ? 0.11 : 0.05}
      borderGlow={0.38}
      className="!rounded-2xl !border !border-border !bg-card !p-[22px] shadow-card"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
          租户成员与角色权限
        </div>
        <span className="tnum rounded-md border border-border bg-surface px-2 py-0.5 font-mono text-[10.5px] text-text-3">
          {members.length} 人
        </span>
      </div>

      <div className="mt-4 space-y-2">
        {members.map((m) => (
          <div key={m.user_id} className="flex items-center gap-3 rounded-xl border border-border bg-surface px-3.5 py-2.5">
            <StatusMark status={m.is_active ? "done" : "cancelled"} size={14} color={m.is_active ? "#14c878" : "#6b7280"} />
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-semibold text-text">{m.username}</div>
              <div className="font-mono text-[10.5px] text-text-3">{m.email}</div>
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
          className="rounded-lg border border-border bg-card px-3 py-2 text-[13px] text-text outline-none focus:border-accent/60"
        />
        <input
          placeholder="邮箱"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="rounded-lg border border-border bg-card px-3 py-2 text-[13px] text-text outline-none focus:border-accent/60"
        />
        <input
          placeholder="初始密码"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="rounded-lg border border-border bg-card px-3 py-2 text-[13px] text-text outline-none focus:border-accent/60"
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
        <div className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-text-3">邀请链接</div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input
            placeholder="对方邮箱"
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            className="min-w-0 flex-1 rounded-lg border border-border bg-surface px-3 py-2 text-[13px] text-text outline-none focus:border-accent/60"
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
    </SpotlightCard>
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
  const { isDark } = useTheme();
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
    <SpotlightCard
      theme={isDark ? "dark" : "light"}
      spotlightSize={260}
      intensity={isDark ? 0.1 : 0.05}
      borderGlow={0.35}
      className="!rounded-2xl !border !border-border !bg-card !p-[22px] shadow-card"
    >
      <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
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
                  <span className="rounded bg-accent-soft px-1.5 py-0.5 font-mono text-[10px] text-accent-text">当前</span>
                )}
                {s.revoked && (
                  <span className="rounded bg-bear/10 px-1.5 py-0.5 font-mono text-[10px] text-bear">已撤销</span>
                )}
              </div>
              <div className="font-mono text-[10.5px] text-text-3">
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
    </SpotlightCard>
  );
}

/* ---------------- 系统参数(可编辑键值) ---------------- */

function SystemSection() {
  const { isDark } = useTheme();
  const { data: settings } = useSystemSettings();
  const update = useUpdateSystemSetting();
  const [editKey, setEditKey] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");

  return (
    <SpotlightCard
      theme={isDark ? "dark" : "light"}
      spotlightSize={280}
      intensity={isDark ? 0.09 : 0.05}
      borderGlow={0.32}
      className="overflow-hidden !rounded-2xl !border !border-border !bg-card !p-0 shadow-card"
    >
      {(settings ?? []).length === 0 ? (
        <EmptyState compact icon={<SlidersHorizontal />} title="暂无系统设置项" description="后端 /api/admin/system-settings 当前没有已注册的参数。" />
      ) : (
        <table className="w-full text-[13px]">
          <thead>
            <tr className="border-b border-border text-left font-mono text-[10px] uppercase tracking-[0.08em] text-text-3">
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
                        className="w-full rounded-lg border border-accent-text/50 bg-surface px-2.5 py-1.5 font-mono text-[12px] text-text outline-none"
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
                              update.mutate(
                                { key, value, category: String((s as Record<string, unknown>).category ?? "general") },
                                { onSuccess: () => setEditKey(null) },
                              );
                            } catch {
                              /* ignore invalid json */
                            }
                          }}
                          className="rounded-lg bg-accent px-2.5 py-1 text-[11.5px] font-semibold text-on-accent"
                        >
                          保存
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditKey(null)}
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
      )}
    </SpotlightCard>
  );
}

/* ---------------- 高级 ---------------- */

function AdvancedSection() {
  const { isDark } = useTheme();
  const { data: settings } = useSystemSettings();
  const retentionSettings = (settings ?? []).filter(
    (s) => String((s as Record<string, unknown>).category) === "retention",
  );

  return (
    <div className="space-y-4">
      <SpotlightCard
        theme={isDark ? "dark" : "light"}
        spotlightSize={260}
        intensity={isDark ? 0.1 : 0.05}
        borderGlow={0.34}
        className="!rounded-2xl !border !border-border !bg-card !p-[22px] shadow-card"
      >
        <div className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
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
      </SpotlightCard>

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
  const { isDark } = useTheme();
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
    <SpotlightCard
      theme={isDark ? "dark" : "light"}
      spotlightSize={280}
      intensity={isDark ? 0.09 : 0.05}
      borderGlow={0.32}
      className="overflow-hidden !rounded-2xl !border !border-border !bg-card !p-0 shadow-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-3.5">
        <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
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
                <div className="mt-1 font-mono text-[11px] text-text-3">
                  actor #{row.actor_user_id ?? "—"} · {JSON.stringify(row.detail)}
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
        <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-text-3">归档</div>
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
    </SpotlightCard>
  );
}

/* ---------------- 告警规则 ---------------- */

const CONDITION_TYPES = [
  { value: "price_above", label: "价格高于" },
  { value: "price_below", label: "价格低于" },
  { value: "drawdown_exceeds", label: "回撤超过" },
  { value: "risk_event", label: "风险事件" },
];

const SEVERITIES = [
  { value: "low", label: "低" },
  { value: "medium", label: "中" },
  { value: "high", label: "高" },
  { value: "critical", label: "紧急" },
];

function severityTone(s: string): string {
  if (s === "critical" || s === "high") return "var(--bear)";
  if (s === "medium") return "var(--warn)";
  return "var(--text-3)";
}

function AlertRulesSection() {
  const { isDark } = useTheme();
  const { market, meta } = useMarketScope();
  const { data } = useAlertRules();
  const createRule = useCreateAlertRule();
  const deleteRule = useDeleteAlertRule();
  const evaluate = useEvaluateAlertRules();
  const [showNew, setShowNew] = useState(false);
  const [msg, setMsg] = useState("");

  const [name, setName] = useState("");
  const [condType, setCondType] = useState("price_above");
  const [symbol, setSymbol] = useState(meta.defaultSymbol);
  const [threshold, setThreshold] = useState("");
  const [severity, setSeverity] = useState("medium");

  useEffect(() => {
    setSymbol(meta.defaultSymbol);
  }, [market, meta.defaultSymbol]);

  const rules = (data?.rules ?? []) as Record<string, unknown>[];

  const handleCreate = () => {
    setMsg("");
    createRule.mutate(
      {
        name,
        enabled: true,
        condition_type: condType,
        symbol,
        threshold: parseFloat(threshold) || 0,
        severity,
        message: "",
      },
      {
        onSuccess: () => {
          setShowNew(false);
          setName("");
          setThreshold("");
          setMsg("规则已创建");
        },
        onError: (e) => setMsg(e instanceof Error ? e.message : "创建失败"),
      },
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <SpecularButton size="sm" tint="#e5a93c" tintOpacity={0.28} onClick={() => setShowNew(true)}>
          <Plus className="size-3.5" />
          新建规则
        </SpecularButton>
        <VoltButton
          size="sm"
          variant="secondary"
          icon={<Play className="size-3.5" />}
          disabled={evaluate.isPending}
          onClick={() => {
            setMsg("");
            evaluate.mutate(undefined, {
              onSuccess: (res) => {
                const r = res as Record<string, unknown>;
                setMsg(`评估完成: ${r.evaluated ?? 0} 条规则, ${r.triggered ?? 0} 条触发`);
              },
              onError: (e) => setMsg(e instanceof Error ? e.message : "评估失败"),
            });
          }}
        >
          {evaluate.isPending ? "评估中…" : "立即评估"}
        </VoltButton>
      </div>

      {msg && (
        <div className="rounded-xl border border-accent/25 bg-accent-soft px-3.5 py-2 text-[12px] font-medium text-accent-text">
          {msg}
        </div>
      )}

      {showNew && (
        <ObsidianModal
          open
          onClose={() => setShowNew(false)}
          tone="amber"
          maxWidth="max-w-[520px]"
          eyebrow="ALERT ENGINE"
          title="新建告警规则"
          subtitle="系统按条件定期评估并在触发时推送至通知流与已绑定机器人。"
          footer={
            <>
              <VoltButton variant="secondary" onClick={() => setShowNew(false)}>
                取消
              </VoltButton>
              <SpecularButton
                size="sm"
                tint="#e5a93c"
                tintOpacity={0.32}
                onClick={handleCreate}
                disabled={!name || createRule.isPending}
              >
                {createRule.isPending ? "创建中…" : "创建规则"}
              </SpecularButton>
            </>
          }
        >
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <div className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-text-3">规则名称</div>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="如: BTC 突破 95000"
                className="w-full rounded-lg border border-border bg-surface px-3 py-2.5 text-[13px] text-text outline-none focus:border-accent/60"
              />
            </div>
            <div>
              <div className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-text-3">严重度</div>
              <VoltSelect label="严重度" value={severity} onChange={setSeverity} options={SEVERITIES} />
            </div>
            <div>
              <div className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-text-3">条件类型</div>
              <VoltSelect label="条件类型" value={condType} onChange={setCondType} options={CONDITION_TYPES} />
            </div>
            <div>
              <div className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-text-3">标的</div>
              <input
                value={symbol}
                onChange={(e) => setSymbol(e.target.value)}
                className="w-full rounded-lg border border-border bg-surface px-3 py-2.5 font-mono text-[13px] text-text outline-none focus:border-accent/60"
              />
            </div>
            {(condType === "price_above" || condType === "price_below" || condType === "drawdown_exceeds") && (
              <div className="sm:col-span-2">
                <div className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-text-3">阈值</div>
                <input
                  value={threshold}
                  onChange={(e) => setThreshold(e.target.value)}
                  inputMode="decimal"
                  placeholder={condType === "drawdown_exceeds" ? "如: 15" : "如: 95000"}
                  className="tnum w-full rounded-lg border border-border bg-surface px-3 py-2.5 font-mono text-[13px] text-text outline-none focus:border-accent/60"
                />
              </div>
            )}
          </div>
        </ObsidianModal>
      )}

      <SpotlightCard
        theme={isDark ? "dark" : "light"}
        spotlightSize={280}
        intensity={isDark ? 0.09 : 0.05}
        borderGlow={0.32}
        className="overflow-hidden !rounded-2xl !border !border-border !bg-card !p-0 shadow-card"
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-2">
            告警规则 · {rules.length}
          </span>
        </div>
        {rules.length === 0 ? (
          <EmptyState compact icon={<Bell />} title="暂无告警规则" description="创建规则后，系统会按条件自动检测并发送告警通知。" />
        ) : (
          <div className="divide-y divide-border/50">
            {rules.map((r) => {
              const enabled = r.enabled !== false;
              return (
                <div key={String(r.id)} className="flex items-center gap-3 px-5 py-3">
                  <span className={cn("size-2 rounded-full", enabled ? "bg-bull" : "bg-text-3")} />
                  <span className="font-semibold text-text">{String(r.name ?? "未命名")}</span>
                  <span className="rounded-md bg-surface px-2 py-0.5 font-mono text-[10px] text-text-3">
                    {CONDITION_TYPES.find((c) => c.value === r.condition_type)?.label ?? String(r.condition_type)}
                  </span>
                  {r.symbol != null && String(r.symbol) !== "" && (
                    <span className="font-mono text-[11px] text-text-3">{String(r.symbol)}</span>
                  )}
                  {r.threshold != null && Number(r.threshold) !== 0 && (
                    <span className="tnum font-mono text-[11px] text-text-2">{String(r.threshold)}</span>
                  )}
                  <span
                    className="rounded-md px-2 py-0.5 text-[11px] font-semibold"
                    style={{
                      color: severityTone(String(r.severity ?? "medium")),
                      background: `color-mix(in srgb, ${severityTone(String(r.severity ?? "medium"))} 12%, transparent)`,
                    }}
                  >
                    {SEVERITIES.find((s) => s.value === r.severity)?.label ?? String(r.severity)}
                  </span>
                  <div className="ml-auto flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => deleteRule.mutate(String(r.id))}
                      disabled={deleteRule.isPending}
                      className="rounded-lg p-1.5 text-text-3 transition-colors hover:bg-bear/10 hover:text-bear"
                      title="删除"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </SpotlightCard>
    </div>
  );
}

/* ---------------- 页面主入口 ---------------- */

export default function SystemSettingsPage() {
  const { zenMode } = useZenMode();
  const { data: alertData } = useAlertRules();
  const [group, setGroup] = useState<GroupId>("appearance");
  const [showSaasAdmin, setShowSaasAdmin] = useState(false);

  const personalGroups = GROUPS.filter((g) => !g.saas);
  const saasGroups = GROUPS.filter((g) => g.saas);
  const alertCount = (alertData?.rules ?? []).length;

  const renderNavItem = (g: (typeof GROUPS)[number]) => {
    const active = group === g.id;
    return (
      <button
        key={g.id}
        type="button"
        role="tab"
        aria-selected={active}
        onClick={() => setGroup(g.id)}
        className={cn(
          "relative flex shrink-0 items-center justify-between rounded-xl border px-3 py-2.5 text-[13px] font-medium transition-colors",
          zenMode ? "gap-1.5" : "lg:w-full",
          active
            ? "border-accent/45 text-on-accent"
            : "border-transparent text-text-2 hover:border-border hover:bg-surface-hover hover:text-text",
        )}
      >
        {active && (
          <motion.span
            layoutId="settings-group-pill"
            transition={{ type: "spring", stiffness: 460, damping: 36 }}
            className="absolute inset-0 rounded-xl bg-accent shadow-card"
          />
        )}
        <span className="relative z-10 flex items-center gap-2.5">
          <g.icon className="size-4" />
          <span className="font-semibold">{g.label}</span>
        </span>
        {g.id === "alerts" && alertCount > 0 && (
          <span
            className={cn(
              "tnum relative z-10 rounded-md px-1.5 py-0.5 font-mono text-[10px]",
              active ? "bg-black/20 text-on-accent" : "bg-surface text-text-3",
            )}
          >
            {alertCount}
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="w-full space-y-5 px-5 py-5 pb-28 xl:px-7 2xl:px-8">
      <PageHeader
        eyebrow="WORKSTATION CONTROL · 偏好与系统控制室"
        title="工作站设置"
        subtitle="外观材质、交易默认市场、隔离执行引擎、告警条件与多租户权限管理。"
        trailing={
          zenMode ? undefined : (
            <button
              type="button"
              onClick={() => setShowSaasAdmin((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-1.5 font-mono text-[11px] text-text-2 transition-colors hover:border-accent-text/40 hover:text-text"
            >
              <Shield className="size-3.5 text-accent-text" />
              {showSaasAdmin ? "隐藏平台 SaaS 管理" : "显示平台 SaaS 管理"}
            </button>
          )
        }
      />

      <div className={cn("grid grid-cols-1 gap-5", zenMode ? "" : "lg:grid-cols-[224px_minmax(0,1fr)]")}>
        <aside className={zenMode ? "flex flex-wrap gap-1.5 rounded-xl border border-border bg-card/60 p-1.5" : "space-y-3"}>
          <div role="tablist" aria-label="工作站设置分类" className={zenMode ? "flex flex-wrap gap-1.5" : "flex gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible"}>
            {personalGroups.map(renderNavItem)}
          </div>
          {showSaasAdmin && (
            <div className={zenMode ? "flex flex-wrap gap-1.5 border-l border-border pl-2" : "border-t border-border pt-3"}>
              {!zenMode && (
                <div className="mb-1.5 px-3 font-mono text-[10px] font-semibold uppercase tracking-wider text-text-3">
                  平台 SaaS 管理
                </div>
              )}
              <div role="tablist" aria-label="平台管理分类" className="flex gap-1.5 overflow-x-auto lg:flex-col lg:overflow-visible">
                {saasGroups.map(renderNavItem)}
              </div>
            </div>
          )}
        </aside>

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
    </div>
  );
}
