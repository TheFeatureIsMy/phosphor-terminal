import { useEffect, useState } from "react";
import { Shield, ShieldAlert, Zap } from "lucide-react";
import { EmptyState } from "@/components/shell/EmptyState";
import { VoltButton } from "@/components/shell/VoltButton";
import { VoltCard } from "@/components/shell/VoltCard";
import { WorkbenchFrame } from "@/components/shell/WorkbenchSection";
import { FadeIn } from "@/components/effects/FadeIn";
import { AnimatedNumber } from "@/components/clarity/MotionPrimitives";
import {
  useDashboard,
  useRiskOverview,
  useRiskRules,
  useUpdateRiskRules,
} from "@/lib/hooks";
import { formatStatusCn } from "@/lib/format";
import { useToast } from "@/lib/toast";
import { cn } from "@/lib/utils";

const fmt2 = (v: number) =>
  v.toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function guardTone(status: string): string {
  const k = status.toLowerCase();
  if (k === "healthy" || k === "ok" || k === "normal") return "var(--bull)";
  if (k === "warning") return "var(--warn)";
  return "var(--bear)";
}

interface RiskFormState {
  daily_loss_limit: string;
  weekly_loss_limit: string;
  consecutive_losses_limit: string;
  max_drawdown: string;
  correlation_threshold: string;
  kill_switch_active: boolean;
}

const RISK_FIELDS: {
  key: keyof Omit<RiskFormState, "kill_switch_active">;
  label: string;
  unit: string;
  hint: string;
  step: number;
}[] = [
  { key: "daily_loss_limit", label: "日亏损限制", unit: "%", hint: "单日累计亏损达到该百分比即锁定开仓", step: 0.5 },
  { key: "weekly_loss_limit", label: "周亏损限制", unit: "%", hint: "单周累计亏损达到该百分比即锁定开仓", step: 1 },
  { key: "consecutive_losses_limit", label: "连续亏损限制", unit: "次", hint: "连续亏损次数达到该值触发保护", step: 1 },
  { key: "max_drawdown", label: "最大回撤限制", unit: "%", hint: "权益回撤超过该百分比触发熔断", step: 1 },
  { key: "correlation_threshold", label: "相关性阈值", unit: "", hint: "持仓相关性（0.1–1.0）超过该值禁止同向加仓", step: 0.05 },
];

function toDisplayPct(v: number | undefined, isPctField: boolean): string {
  const n = Number(v ?? 0);
  if (!isPctField) return String(n);
  return String(n > 0 && n < 1 ? Number((n * 100).toFixed(2)) : n);
}

function RiskParamsSection() {
  const { notify } = useToast();
  const { data: rules } = useRiskRules();
  const update = useUpdateRiskRules();
  const [form, setForm] = useState<RiskFormState | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (rules) {
      setForm({
        daily_loss_limit: toDisplayPct(rules.daily_loss_limit, true),
        weekly_loss_limit: toDisplayPct(rules.weekly_loss_limit, true),
        consecutive_losses_limit: String(rules.consecutive_losses_limit ?? 0),
        max_drawdown: toDisplayPct(rules.max_drawdown, true),
        correlation_threshold: String(rules.correlation_threshold ?? 0),
        kill_switch_active: Boolean(rules.kill_switch?.active),
      });
    }
  }, [rules]);

  if (!rules || !form) {
    return (
      <VoltCard className="space-y-3 p-5">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-10 animate-pulse rounded-lg bg-surface" style={{ opacity: 1 - i * 0.15 }} />
        ))}
      </VoltCard>
    );
  }

  const dirty =
    form.daily_loss_limit !== toDisplayPct(rules.daily_loss_limit, true) ||
    form.weekly_loss_limit !== toDisplayPct(rules.weekly_loss_limit, true) ||
    form.consecutive_losses_limit !== String(rules.consecutive_losses_limit ?? 0) ||
    form.max_drawdown !== toDisplayPct(rules.max_drawdown, true) ||
    form.correlation_threshold !== String(rules.correlation_threshold ?? 0) ||
    form.kill_switch_active !== Boolean(rules.kill_switch?.active);

  const save = () => {
    setSaved(false);
    update.mutate(
      {
        daily_loss_limit: parseFloat(form.daily_loss_limit) || 0,
        weekly_loss_limit: parseFloat(form.weekly_loss_limit) || 0,
        consecutive_losses_limit: parseInt(form.consecutive_losses_limit, 10) || 0,
        max_drawdown: parseFloat(form.max_drawdown) || 0,
        correlation_threshold: parseFloat(form.correlation_threshold) || 0,
        kill_switch_active: form.kill_switch_active,
      },
      {
        onSuccess: () => {
          setSaved(true);
          notify("风控阈值已更新", "新门禁规则已实时生效", "bull");
          window.setTimeout(() => setSaved(false), 2000);
        },
        onError: (e) => notify("保存风控规则失败", e instanceof Error ? e.message : "请检查权限或参数", "bear"),
      },
    );
  };

  return (
    <VoltCard className="p-5">
      <div className="flex items-center justify-between border-b border-border pb-3">
        <div className="text-[13px] font-semibold text-text">风控门禁阈值（实时生效）</div>
        <VoltButton size="sm" variant={saved ? "secondary" : "primary"} disabled={!dirty || update.isPending} onClick={save}>
          {update.isPending ? "保存中…" : saved ? "已保存" : "保存修改"}
        </VoltButton>
      </div>
      <div className="mt-4 space-y-3.5">
        {RISK_FIELDS.map((f) => (
          <div key={f.key} className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-medium text-text">{f.label}</div>
              <div className="mt-0.5 text-[11.5px] text-text-3">{f.hint}</div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <input
                type="number"
                step={f.step}
                value={form[f.key]}
                onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                className="tnum w-24 rounded-xl border border-border bg-surface px-3 py-1.5 text-right font-mono text-[13px] font-semibold text-text focus:border-accent focus:bg-card"
              />
              {f.unit && <span className="w-5 text-[12px] text-text-3">{f.unit}</span>}
            </div>
          </div>
        ))}
        <div className="flex items-center justify-between border-t border-border pt-3.5">
          <div>
            <div className="text-[13px] font-medium text-text">Kill Switch</div>
            <div className="mt-0.5 text-[11.5px] text-text-3">激活后立即拦截所有新开仓意图</div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={form.kill_switch_active}
            aria-label="Kill Switch 紧急熔断开关"
            onClick={() => setForm({ ...form, kill_switch_active: !form.kill_switch_active })}
            className={cn(
              "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors",
              form.kill_switch_active
                ? "border-bear bg-bear"
                : "border-border bg-surface"
            )}
          >
            <span
              className={cn(
                "inline-block size-4 rounded-full bg-card shadow-sm transition-transform",
                form.kill_switch_active ? "translate-x-5" : "translate-x-1"
              )}
            />
          </button>
        </div>
      </div>
    </VoltCard>
  );
}

export default function RiskCenterPage() {
  const { data } = useRiskOverview();
  const { data: dash } = useDashboard();

  const normal = data?.state?.toLowerCase() === "normal";
  const blocked = Boolean(
    data?.emergency_locked ||
      (data?.account_state && data.account_state.toLowerCase() !== "allow" && data.account_state.toLowerCase() !== "normal") ||
      (data?.reason_codes ?? []).some((c) => c.includes("block") || c.includes("kill_switch")) ||
      (data?.active_locks ?? []).length > 0,
  );

  const exposure =
    Math.max(
      0,
      ...(data?.guards ?? []).map((g) => (g.limit_value > 0 ? g.current_value / g.limit_value : 0)),
    ) * 100;
  const exposureTone = exposure >= 85 ? "var(--bear)" : exposure >= 50 ? "var(--warn)" : "var(--bull)";

  return (
    <WorkbenchFrame>
      {/* 风险水位 + 纵深防线矩阵 */}
      <FadeIn index={1}>
        <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-2">
          <VoltCard className="flex h-full flex-col justify-between p-5">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1 text-[11.5px] font-semibold text-text-2">
                <span className="size-1.5 rounded-full" style={{ background: exposureTone }} />
                全局风险水位
              </span>
              <div className="mt-4 flex items-baseline gap-1.5">
                <AnimatedNumber
                  value={exposure}
                  decimals={0}
                  className="font-display text-[42px] font-bold leading-none tracking-[-0.03em] text-text"
                />
                <span className="font-display text-[18px] font-semibold text-text-3">%</span>
              </div>
            </div>
            <div className="mt-5">
              <div className="h-2.5 overflow-hidden rounded-full bg-surface">
                <div
                  className="h-full rounded-full transition-[width] duration-500"
                  style={{ width: `${Math.min(exposure, 100)}%`, background: exposureTone }}
                />
              </div>
              <div className="mt-1.5 flex font-mono text-[11px] text-text-3">
                <span className="w-1/3">0% 安全</span>
                <span className="w-1/3 text-center">50% 关注</span>
                <span className="w-1/3 text-right font-semibold text-warn">85% 触发</span>
              </div>
            </div>
          </VoltCard>

          <VoltCard className="h-full p-5">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-text">
              <Shield className="size-4 text-accent-text" />
              L1–L4 纵深防线与核心水位
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                { lv: "L1", name: "单笔止损", active: normal },
                { lv: "L2", name: "日/周熔断", active: (dash?.risk.daily_loss_remaining_pct ?? 100) > 10 },
                { lv: "L3", name: "相关性互斥", active: normal },
                { lv: "L4", name: "总闸门", active: !blocked },
              ].map((tier) => (
                <div
                  key={tier.lv}
                  className={cn(
                    "flex flex-col gap-0.5 rounded-xl border px-3 py-2",
                    tier.active
                      ? "border-bull/30 bg-bull-soft/60 text-bull"
                      : "border-bear/35 bg-bear-soft text-bear",
                  )}
                >
                  <div className="flex items-center justify-between font-mono text-[11px] font-bold">
                    <span>{tier.lv}</span>
                    <span className={cn("size-1.5 rounded-full", tier.active ? "bg-bull" : "bg-bear")} />
                  </div>
                  <span className="truncate text-[11px] text-text-2">{tier.name}</span>
                </div>
              ))}
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-4 sm:grid-cols-4">
              {[
                { k: "组合回撤", v: `-${fmt2(Math.abs(dash?.account.max_drawdown_pct ?? 0))}%`, c: "var(--bear)" },
                { k: "距日损熔断", v: `${fmt2(dash?.risk.daily_loss_remaining_pct ?? 100)}%`, c: "var(--warn)" },
                { k: "活跃锁 / 拦截", v: `${data?.active_locks.length ?? 0}`, c: "var(--text)" },
                { k: "守卫告警", v: `${(data?.guards ?? []).filter((g) => g.status !== "healthy" && g.status !== "normal").length}`, c: "var(--warn)" },
              ].map((it) => (
                <div key={it.k}>
                  <div className="text-[11px] text-text-3">{it.k}</div>
                  <div className="tnum mt-0.5 font-display text-[18px] font-bold" style={{ color: it.c }}>
                    {it.v}
                  </div>
                </div>
              ))}
            </div>
          </VoltCard>
        </div>
      </FadeIn>

      {/* 风控守卫网格 */}
      <FadeIn index={2}>
        <VoltCard className="p-5">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-text">
            <ShieldAlert className="size-4 text-accent-text" />
            风控守卫维度 ({data?.guards.length ?? 0})
          </div>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(data?.guards ?? []).map((g) => {
              const used = g.limit_value > 0 ? Math.min(g.current_value / g.limit_value, 1) : 0;
              const tone = guardTone(g.status);
              return (
                <div key={g.key} className="rounded-xl border border-border bg-surface/60 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold text-text">
                      {g.label || (g as unknown as { name?: string }).name || g.key}
                    </span>
                    <span
                      className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                      style={{ color: tone, background: `color-mix(in srgb, ${tone} 12%, transparent)` }}
                    >
                      {formatStatusCn(g.status)}
                    </span>
                  </div>
                  <div className="tnum mt-2 font-mono text-[13px] text-text-2">
                    {g.current_value} / {g.limit_value}
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-card">
                    <div
                      className="h-full rounded-full transition-[width] duration-500"
                      style={{ width: `${used * 100}%`, background: tone }}
                    />
                  </div>
                </div>
              );
            })}
            {(data?.guards ?? []).length === 0 && (
              <div className="col-span-full">
                <EmptyState compact icon={<Shield />} title="暂无守卫数据" description="风控引擎加载守卫配置后，各维度水位会显示在这里。" />
              </div>
            )}
          </div>
        </VoltCard>
      </FadeIn>

      {/* 拦截事件流 + 门禁参数微调 */}
      <FadeIn index={3}>
        <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-2">
          <VoltCard className="h-full p-5">
            <div className="flex items-center gap-2 border-b border-border pb-3 text-[13px] font-semibold text-text">
              <Zap className="size-4 text-accent-text" />
              活跃风控拦截 ({data?.active_locks.length ?? 0})
            </div>
            {(data?.active_locks ?? []).length === 0 ? (
              <EmptyState compact icon={<Shield />} title="当前无拦截事件" description="风控引擎正常运行，暂无活跃锁定。" />
            ) : (
              <div className="mt-3 space-y-2">
                {data!.active_locks.map((l, i) => {
                  const rec = l as Record<string, unknown>;
                  const name = rec.strategy ?? rec.rule ?? rec.type ?? `拦截 #${i + 1}`;
                  const reason = rec.reason ?? rec.message ?? "触发风控限制";
                  return (
                    <div key={i} className="rounded-xl border border-bear/25 bg-bear-soft px-3.5 py-2.5">
                      <div className="text-[12.5px] font-semibold text-bear">{String(name)}</div>
                      <div className="mt-0.5 text-[11.5px] text-text-2">{String(reason)}</div>
                    </div>
                  );
                })}
              </div>
            )}
          </VoltCard>

          <RiskParamsSection />
        </div>
      </FadeIn>
    </WorkbenchFrame>
  );
}
