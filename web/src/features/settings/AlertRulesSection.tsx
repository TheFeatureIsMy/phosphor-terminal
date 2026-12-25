import { useEffect, useState } from "react";
import { Bell, Play, Plus, Trash2 } from "lucide-react";
import { EmptyState } from "@/components/shell/EmptyState";
import { ObsidianModal } from "@/components/shell/ObsidianModal";
import { SymbolIcon } from "@/components/shell/SymbolIcon";
import { VoltButton } from "@/components/shell/VoltButton";
import { VoltCard } from "@/components/shell/VoltCard";
import { VoltSelect } from "@/components/shell/VoltSelect";
import {
  useAlertRules,
  useCreateAlertRule,
  useDeleteAlertRule,
  useEvaluateAlertRules,
  useUpdateAlertRule,
} from "@/lib/hooks";
import { useMarketScope } from "@/lib/market";
import { cn } from "@/lib/utils";
import { FlatSwitch } from "./FlatSwitch";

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

export function AlertRulesSection() {
  const { market, meta } = useMarketScope();
  const { data } = useAlertRules();
  const createRule = useCreateAlertRule();
  const updateRule = useUpdateAlertRule();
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
      }
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <VoltButton size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={() => setShowNew(true)}>
          新建规则
        </VoltButton>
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
              <VoltButton
                size="sm"
                variant="primary"
                onClick={handleCreate}
                disabled={!name || createRule.isPending}
              >
                {createRule.isPending ? "创建中…" : "创建规则"}
              </VoltButton>
            </>
          }
        >
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <div className="mb-1.5 font-mono text-[11px] uppercase tracking-[0.06em] text-text-3">规则名称</div>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="如: BTC 突破 95000"
                className="w-full rounded-lg border border-border bg-surface px-3 py-2.5 text-[13px] text-text focus:border-accent/60"
              />
            </div>
            <div>
              <div className="mb-1.5 font-mono text-[11px] uppercase tracking-[0.06em] text-text-3">严重度</div>
              <VoltSelect label="严重度" value={severity} onChange={setSeverity} options={SEVERITIES} />
            </div>
            <div>
              <div className="mb-1.5 font-mono text-[11px] uppercase tracking-[0.06em] text-text-3">条件类型</div>
              <VoltSelect label="条件类型" value={condType} onChange={setCondType} options={CONDITION_TYPES} />
            </div>
            <div>
              <div className="mb-1.5 font-mono text-[11px] uppercase tracking-[0.06em] text-text-3">标的</div>
              <input
                value={symbol}
                onChange={(e) => setSymbol(e.target.value)}
                className="w-full rounded-lg border border-border bg-surface px-3 py-2.5 font-mono text-[13px] text-text focus:border-accent/60"
              />
            </div>
            {(condType === "price_above" || condType === "price_below" || condType === "drawdown_exceeds") && (
              <div className="sm:col-span-2">
                <div className="mb-1.5 font-mono text-[11px] uppercase tracking-[0.06em] text-text-3">阈值</div>
                <input
                  value={threshold}
                  onChange={(e) => setThreshold(e.target.value)}
                  inputMode="decimal"
                  placeholder={condType === "drawdown_exceeds" ? "如: 15" : "如: 95000"}
                  className="tnum w-full rounded-lg border border-border bg-surface px-3 py-2.5 font-mono text-[13px] text-text focus:border-accent/60"
                />
              </div>
            )}
          </div>
        </ObsidianModal>
      )}

      <VoltCard className="overflow-hidden p-0">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.06em] text-text-2">
            告警规则 · {rules.length}
          </span>
        </div>
        {rules.length === 0 ? (
          <EmptyState compact icon={<Bell />} title="暂无告警规则" description="创建规则后，系统会按条件自动检测并发送告警通知。" />
        ) : (
          <div className="divide-y divide-border/50">
            {rules.map((r) => {
              const enabled = r.enabled !== false;
              const ruleSym = r.symbol != null ? String(r.symbol).trim() : "";
              return (
                <div key={String(r.id)} className="flex flex-wrap items-center gap-3 px-5 py-3">
                  <span className={cn("size-2 rounded-full", enabled ? "bg-bull" : "bg-text-3")} />
                  <span className="font-semibold text-text">{String(r.name ?? "未命名")}</span>
                  <span className="rounded-md bg-surface px-2 py-0.5 font-mono text-[11px] text-text-3">
                    {CONDITION_TYPES.find((c) => c.value === r.condition_type)?.label ?? String(r.condition_type)}
                  </span>
                  {ruleSym !== "" && (
                    <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-text-2">
                      <SymbolIcon symbol={ruleSym} size={16} />
                      <span>{ruleSym}</span>
                    </span>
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
                  <div className="ml-auto flex items-center gap-2.5">
                    <FlatSwitch
                      checked={enabled}
                      disabled={updateRule.isPending}
                      ariaLabel={`${enabled ? "停用" : "启用"}规则 ${String(r.name ?? r.id)}`}
                      onChange={(nextEnabled) => {
                        setMsg("");
                        updateRule.mutate(
                          { id: String(r.id), enabled: nextEnabled },
                          {
                            onSuccess: () => setMsg(`规则「${String(r.name ?? r.id)}」已${nextEnabled ? "启用" : "停用"}`),
                            onError: (e) => setMsg(e instanceof Error ? e.message : "更新状态失败"),
                          }
                        );
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => deleteRule.mutate(String(r.id))}
                      disabled={deleteRule.isPending}
                      aria-label={`删除规则 ${String(r.name ?? r.id)}`}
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
      </VoltCard>
    </div>
  );
}
