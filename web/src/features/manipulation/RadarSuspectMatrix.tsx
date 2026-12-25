import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Ban,
  FileClock,
  Radio,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { EmptyState } from "@/components/shell/EmptyState";
import { SymbolIcon } from "@/components/shell/SymbolIcon";
import { VoltButton } from "@/components/shell/VoltButton";
import type {
  ManipulationAlertItem,
  ManipulationCaseSummary,
  ManipulationScore,
  ScannerHitItem,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import type { RadarViewMode } from "./RadarTopBar";
import {
  formatDirectionCn,
  formatManipulationTypeCn,
  formatStageCn,
  FSM_STAGES,
  isCaseClosed,
  normalizePct,
} from "./radarHelpers";

export interface RadarSuspectMatrixProps {
  viewMode: RadarViewMode;
  marketShortLabel: string;
  radarSector: string;
  radarSectorName?: string;
  onSelectSector: (sectorId: string) => void;
  byStage: Record<string, number>;
  stageFilter: string;
  onSelectStage: (stageKey: string) => void;
  totalCasesCount: number;
  caseStatusFilter: "all" | "active" | "resolved";
  onChangeCaseStatusFilter: (val: "all" | "active" | "resolved") => void;
  marketHits: ScannerHitItem[];
  scoreList: ManipulationScore[];
  filteredCases: ManipulationCaseSummary[];
  scopedAlerts: ManipulationAlertItem[];
  activeTargetSymbol: string;
  selectedCaseId: string | null;
  excludedSymbols: string[];
  onSelectSymbol: (symbol: string) => void;
  onSelectCase: (caseItem: ManipulationCaseSummary) => void;
  onOpenCaseDrawer: (caseId: string) => void;
  onToggleExcludeSymbol: (symbol: string) => void;
  onOpenHistoricalScan: () => void;
}

/** 5-bar inline forensic fingerprint (A–E) */
function MiniFingerprintBars({ bars, muted = false }: { bars: number[]; muted?: boolean }) {
  return (
    <div className="flex h-4 items-end gap-[2px]" aria-hidden="true">
      {bars.map((v, i) => {
        const clamped = Math.max(14, Math.min(100, Math.round(v)));
        const tone = muted
          ? "bg-text-3/30"
          : clamped >= 70
          ? "bg-bear"
          : clamped >= 45
          ? "bg-warn"
          : "bg-bull/65";
        return (
          <span
            key={i}
            className={cn("w-[3px] rounded-full transition-all", tone)}
            style={{ height: `${Math.max(20, clamped)}%` }}
          />
        );
      })}
    </div>
  );
}

function barsFromScore(scoreObj?: ManipulationScore): number[] {
  if (!scoreObj) return [18, 18, 18, 18, 18];
  return [
    normalizePct(scoreObj.stop_hunt_score),
    normalizePct(scoreObj.liquidity_trap_score),
    normalizePct(scoreObj.holder_concentration_score),
    normalizePct(scoreObj.pump_dump_score),
    normalizePct(scoreObj.funding_squeeze_score),
  ];
}

function fmtShortDate(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  return `${mm}-${dd} ${hh}:${mi}`;
}

export function RadarSuspectMatrix({
  viewMode,
  marketShortLabel,
  radarSector,
  radarSectorName,
  onSelectSector,
  byStage,
  stageFilter,
  onSelectStage,
  totalCasesCount,
  caseStatusFilter,
  onChangeCaseStatusFilter,
  marketHits,
  scoreList,
  filteredCases,
  scopedAlerts,
  activeTargetSymbol,
  selectedCaseId,
  excludedSymbols,
  onSelectSymbol,
  onSelectCase,
  onOpenCaseDrawer,
  onToggleExcludeSymbol,
  onOpenHistoricalScan,
}: RadarSuspectMatrixProps) {
  const [liveSubTab, setLiveSubTab] = useState<"tape" | "alerts">("tape");
  const [keyword, setKeyword] = useState("");
  const excludedSet = useMemo(() => new Set(excludedSymbols), [excludedSymbols]);

  const scoreMap = useMemo(() => {
    const m = new Map<string, ManipulationScore>();
    for (const s of scoreList) m.set(s.symbol, s);
    return m;
  }, [scoreList]);

  const q = keyword.trim().toLowerCase();

  // Live Surveillance Items: merge scanner hits + scored symbols cleanly (never mixing historical closed cases)
  const liveRows = useMemo(() => {
    const map = new Map<
      string,
      {
        symbol: string;
        score: number;
        change24h: number | null;
        volumeRatio: number | null;
        sectorName?: string;
        direction: string;
        scoreObj?: ManipulationScore;
      }
    >();

    for (const h of marketHits) {
      const sObj = scoreMap.get(h.symbol);
      const manipScore = sObj ? Math.round(normalizePct(sObj.manipulation_score)) : 0;
      map.set(h.symbol, {
        symbol: h.symbol,
        score: manipScore,
        change24h: Number.isFinite(h.change_24h_pct) ? h.change_24h_pct : null,
        volumeRatio: h.volume_ratio ?? null,
        sectorName: h.sector_name,
        direction: h.direction ?? (h.change_24h_pct >= 0 ? "long" : "short"),
        scoreObj: sObj,
      });
    }

    for (const s of scoreList) {
      if (!map.has(s.symbol)) {
        map.set(s.symbol, {
          symbol: s.symbol,
          score: Math.round(normalizePct(s.manipulation_score)),
          change24h: null,
          volumeRatio: null,
          direction: "neutral",
          scoreObj: s,
        });
      }
    }

    return Array.from(map.values())
      .filter((r) => {
        if (!q) return true;
        return (
          r.symbol.toLowerCase().includes(q) ||
          (r.sectorName ?? "").toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.score - a.score || (b.volumeRatio ?? 0) - (a.volumeRatio ?? 0))
      .slice(0, 24);
  }, [marketHits, scoreList, scoreMap, q]);

  const visibleCases = useMemo(() => {
    return filteredCases.filter((c) => {
      if (caseStatusFilter === "active" && isCaseClosed(c.lifecycle_stage)) return false;
      if (caseStatusFilter === "resolved" && !isCaseClosed(c.lifecycle_stage)) return false;
      if (!q) return true;
      return (
        c.symbol.toLowerCase().includes(q) ||
        c.manipulation_type.toLowerCase().includes(q) ||
        formatManipulationTypeCn(c.manipulation_type).includes(q) ||
        formatStageCn(c.lifecycle_stage).includes(q)
      );
    });
  }, [filteredCases, caseStatusFilter, q]);

  const visibleAlerts = useMemo(() => {
    if (!q) return scopedAlerts;
    return scopedAlerts.filter((a) => {
      const text = `${a.symbol ?? ""} ${a.title ?? ""} ${a.message ?? ""} ${a.detail ?? ""}`.toLowerCase();
      return text.includes(q);
    });
  }, [scopedAlerts, q]);

  return (
    <aside className="quant-card flex min-h-0 flex-col overflow-hidden rounded-2xl xl:h-full">
      {/* Header Search + Mode-Specific Controls */}
      <div className="space-y-2.5 border-b border-border px-3.5 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-text">
            {viewMode === "live" ? (
              <>
                <Radio className="size-3.5 text-bull" />
                <span>实时盘面监控 · {marketShortLabel}</span>
              </>
            ) : (
              <>
                <FileClock className="size-3.5 text-accent-text" />
                <span>操纵案例档案 · {marketShortLabel}</span>
              </>
            )}
          </div>
          {radarSector !== "all" && (
            <button
              type="button"
              onClick={() => onSelectSector("all")}
              className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent-text hover:opacity-85"
            >
              <span>{radarSectorName ?? radarSector}</span>
              <X className="size-3" />
            </button>
          )}
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-text-3" />
          <input
            type="search"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder={viewMode === "live" ? `搜索 ${marketShortLabel} 实时标的…` : "搜索案例标的或手法…"}
            aria-label={viewMode === "live" ? "搜索实时监控标的" : "搜索历史操纵案例"}
            className="h-9 w-full rounded-full border border-border bg-surface pl-8.5 pr-3 text-[12.5px] text-text placeholder:text-text-3 transition focus:border-accent focus:bg-card"
          />
        </div>

        {viewMode === "live" ? (
          <div className="inline-flex w-full items-center gap-0.5 rounded-full border border-border bg-surface p-0.5" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={liveSubTab === "tape"}
              onClick={() => setLiveSubTab("tape")}
              className={cn(
                "flex flex-1 items-center justify-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-medium transition",
                liveSubTab === "tape"
                  ? "bg-card font-semibold text-text shadow-card"
                  : "text-text-2 hover:text-text"
              )}
            >
              <Radio className="size-3 text-accent-text" />
              <span>实时标的 ({liveRows.length})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={liveSubTab === "alerts"}
              onClick={() => setLiveSubTab("alerts")}
              className={cn(
                "flex flex-1 items-center justify-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-medium transition",
                liveSubTab === "alerts"
                  ? "bg-card font-semibold text-text shadow-card"
                  : "text-text-2 hover:text-text"
              )}
            >
              <Activity className="size-3 text-warn" />
              <span>实时告警 ({visibleAlerts.length})</span>
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            {/* Case Status Filter */}
            <div className="inline-flex w-full items-center gap-0.5 rounded-full border border-border bg-surface p-0.5">
              {(
                [
                  { id: "all", label: `全部 (${totalCasesCount})` },
                  { id: "active", label: "进行中" },
                  { id: "resolved", label: "已结案" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={caseStatusFilter === opt.id}
                  onClick={() => onChangeCaseStatusFilter(opt.id)}
                  className={cn(
                    "flex-1 rounded-full px-2 py-1 text-[11px] font-medium transition",
                    caseStatusFilter === opt.id
                      ? "bg-card font-semibold text-text shadow-card"
                      : "text-text-2 hover:text-text"
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Stage Filter Pills — ONLY shown in Historical/Active Case Archive */}
            <div className="flex flex-wrap items-center gap-1" role="group" aria-label="按操盘阶段筛选案例">
              <button
                type="button"
                aria-pressed={stageFilter === "all"}
                onClick={() => onSelectStage("all")}
                className={cn(
                  "rounded-full px-2 py-0.5 text-[11px] font-medium transition",
                  stageFilter === "all"
                    ? "bg-ink-cta font-semibold text-on-ink-cta"
                    : "bg-surface text-text-2 hover:text-text"
                )}
              >
                全阶段
              </button>
              {FSM_STAGES.map((st) => {
                const count = st.aliases.reduce((acc, alias) => acc + Number(byStage[alias] ?? 0), 0);
                const active = stageFilter === st.key;
                return (
                  <button
                    key={st.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onSelectStage(active ? "all" : st.key)}
                    className={cn(
                      "tnum rounded-full px-2 py-0.5 text-[11px] font-medium transition",
                      active
                        ? "bg-accent font-semibold text-on-accent"
                        : count > 0
                        ? "bg-bull-soft text-bull hover:opacity-85"
                        : "bg-surface text-text-3 hover:text-text"
                    )}
                  >
                    {st.label}
                    {count > 0 ? ` ${count}` : ""}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Scrollable Body */}
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {viewMode === "live" ? (
          liveSubTab === "tape" ? (
            liveRows.length === 0 ? (
              <EmptyState
                compact
                icon={<Radio />}
                title="等待实时扫盘"
                description="点击右上「全市场扫盘」拉取最新行情与盘面监控评分。"
              />
            ) : (
              <div className="space-y-1">
                {liveRows.map((row) => {
                  const focused = row.symbol === activeTargetSymbol;
                  const isExcluded = excludedSet.has(row.symbol);
                  const isAlert = row.score >= 65;
                  const isWatch = !isAlert && row.score >= 40;
                  const bars = barsFromScore(row.scoreObj);

                  return (
                    <div
                      key={row.symbol}
                      tabIndex={0}
                      onClick={() => onSelectSymbol(row.symbol)}
                      onKeyDown={(e) => {
                        if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                          e.preventDefault();
                          onSelectSymbol(row.symbol);
                        }
                      }}
                      className={cn(
                        "group flex cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2.5 transition-colors",
                        focused ? "bg-accent-soft/80 ring-1 ring-accent/30" : "hover:bg-surface"
                      )}
                    >
                      <span
                        className={cn(
                          "size-2 shrink-0 rounded-full",
                          isExcluded
                            ? "bg-warn"
                            : isAlert
                            ? "bg-bear"
                            : isWatch
                            ? "bg-warn"
                            : "bg-bull"
                        )}
                      />

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <SymbolIcon symbol={row.symbol} size="sm" />
                          <span
                            className={cn(
                              "truncate font-mono text-[13px] font-semibold",
                              focused ? "text-accent-text" : "text-text"
                            )}
                          >
                            {row.symbol}
                          </span>
                          {row.change24h !== null && (
                            <span
                              className={cn(
                                "tnum shrink-0 font-mono text-[11px] font-semibold",
                                row.change24h >= 0 ? "text-bull" : "text-bear"
                              )}
                            >
                              {row.change24h >= 0 ? "+" : ""}
                              {row.change24h.toFixed(1)}%
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] text-text-3">
                          <span className="truncate">
                            {row.sectorName || formatDirectionCn(row.direction)}
                          </span>
                          {row.volumeRatio != null && (
                            <>
                              <span>·</span>
                              <span className="tnum shrink-0 font-mono">量比 {row.volumeRatio.toFixed(1)}x</span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <MiniFingerprintBars bars={bars} muted={row.score < 20} />
                        <span
                          className={cn(
                            "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                            isAlert
                              ? "bg-bear-soft text-bear"
                              : isWatch
                              ? "bg-warn/15 text-warn"
                              : "bg-bull-soft text-bull"
                          )}
                        >
                          {isAlert ? `${row.score} 高危` : isWatch ? `${row.score} 观察` : "平稳"}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleExcludeSymbol(row.symbol);
                          }}
                          aria-label={isExcluded ? `解除隔离 ${row.symbol}` : `隔离高危标的 ${row.symbol}`}
                          title={isExcluded ? "已加入防骗炮黑名单（点击解除）" : "加入防骗炮黑名单"}
                          className={cn(
                            "inline-flex size-7 items-center justify-center rounded-lg border transition",
                            isExcluded
                              ? "border-warn/50 bg-warn/15 text-warn"
                              : "border-transparent text-text-3 opacity-60 hover:border-border hover:bg-card hover:text-warn group-hover:opacity-100"
                          )}
                        >
                          {isExcluded ? <ShieldCheck className="size-3.5" /> : <Ban className="size-3.5" />}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : visibleAlerts.length === 0 ? (
            <div className="px-4 py-10 text-center text-[12.5px] text-text-3">
              当前盘面平稳，暂无实时操控告警推送。
            </div>
          ) : (
            <div className="space-y-1">
              {visibleAlerts.slice(0, 16).map((a, idx) => {
                const title = a.title ?? a.message ?? a.manipulation_type ?? a.alert_type ?? "异常波动";
                const stageLabel = a.lifecycle_stage ? formatStageCn(a.lifecycle_stage) : "实时告警";
                return (
                  <button
                    key={a.id ?? idx}
                    type="button"
                    onClick={() => {
                      if (a.symbol) onSelectSymbol(a.symbol);
                      if (a.case_id) onOpenCaseDrawer(a.case_id);
                    }}
                    className="flex w-full items-start justify-between gap-2 rounded-xl px-3 py-2.5 text-left transition hover:bg-surface"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-[12.5px]">
                        <AlertTriangle className="size-3.5 shrink-0 text-warn" />
                        {a.symbol && <span className="font-mono font-semibold text-text">{a.symbol}</span>}
                        <span className="truncate font-medium text-text">{title}</span>
                      </div>
                      {a.detail && (
                        <div className="mt-0.5 line-clamp-2 text-[11px] text-text-2">{a.detail}</div>
                      )}
                    </div>
                    <span className="shrink-0 rounded-full bg-surface px-2 py-0.5 text-[11px] font-medium text-accent-text">
                      {stageLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          )
        ) : visibleCases.length === 0 ? (
          <EmptyState
            compact
            icon={<FileClock />}
            title="暂无已立案的操纵案例"
            description="历史操纵案例由系统识别确认或主动回溯历史 K 线生成。正常波动的标的不会被强行归类为操纵案例。"
            action={
              <VoltButton size="sm" variant="primary" onClick={onOpenHistoricalScan}>
                回溯历史 K 线建案
              </VoltButton>
            }
          />
        ) : (
          <div className="space-y-1.5">
            {visibleCases.map((c) => {
              const selected = c.id === selectedCaseId;
              const resolved = isCaseClosed(c.lifecycle_stage);
              const confPct = Math.round(normalizePct(c.confidence));
              const typeLabel = formatManipulationTypeCn(c.manipulation_type);
              return (
                <div
                  key={c.id}
                  tabIndex={0}
                  onClick={() => onSelectCase(c)}
                  onKeyDown={(e) => {
                    if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                      e.preventDefault();
                      onSelectCase(c);
                    }
                  }}
                  className={cn(
                    "group flex cursor-pointer flex-col gap-1.5 rounded-xl border px-3 py-2.5 transition-colors",
                    selected
                      ? "border-accent/40 bg-accent-soft/75"
                      : "border-transparent hover:border-border hover:bg-surface"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <FileClock className={cn("size-3.5 shrink-0", resolved ? "text-text-3" : "text-bear")} />
                      <span
                        className={cn(
                          "truncate font-mono text-[13px] font-bold",
                          selected ? "text-accent-text" : "text-text"
                        )}
                      >
                        {c.symbol}
                      </span>
                      <span
                        className={cn(
                          "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold",
                          resolved ? "bg-surface text-text-2" : "bg-bear-soft text-bear"
                        )}
                      >
                        {resolved ? "历史结案" : "活跃作案"}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenCaseDrawer(c.id);
                      }}
                      aria-label={`打开 ${c.symbol} 深度裁决卷宗`}
                      title="完整卷宗抽屉"
                      className="inline-flex size-6 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-text-2 transition hover:border-accent/50 hover:text-accent-text"
                    >
                      <ArrowRight className="size-3" />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-[11.5px]">
                    <span className="truncate font-medium text-text-2">
                      {typeLabel} · {formatStageCn(c.lifecycle_stage)}
                    </span>
                    <span className="tnum shrink-0 font-mono font-semibold text-accent-text">
                      置信 {confPct}%
                    </span>
                  </div>

                  <div className="tnum font-mono text-[11px] text-text-3">
                    立案 {fmtShortDate(c.created_at)}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      {/* Subtle Keyboard Stepping Footer */}
      <div className="hidden items-center justify-between border-t border-border bg-surface/40 px-3.5 py-2 text-[11px] text-text-3 xl:flex">
        <span>快捷切标的</span>
        <span className="font-mono text-text-2">Alt + ↑ / ↓</span>
      </div>
    </aside>
  );
}
