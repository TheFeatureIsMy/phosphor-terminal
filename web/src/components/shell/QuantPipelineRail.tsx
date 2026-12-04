import { Link, useLocation } from "react-router-dom";
import {
  Activity,
  Brain,
  ChevronRight,
  Cpu,
  History,
  Radar,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { useExecutionCenter } from "@/lib/hooks";
import { useMarketScope } from "@/lib/market";
import { useQuantFlow } from "@/lib/quantFlow";
import { cn } from "@/lib/utils";
import { useZenMode } from "@/lib/zen";

export function QuantPipelineRail() {
  const { pathname, search } = useLocation();
  const { zenMode } = useZenMode();
  const { meta, sectorMeta } = useMarketScope();
  const { flow, cleanBasket, resetFlow } = useQuantFlow();
  const { data: exec } = useExecutionCenter();

  if (zenMode || pathname.startsWith("/settings") || pathname.startsWith("/previews")) {
    return null;
  }

  const runningCount = exec?.total_running ?? 0;

  const steps = [
    {
      id: "discover",
      num: "1",
      label: "发现选池",
      to: "/",
      active: pathname === "/" && !search.includes("tab=radar"),
      done: cleanBasket.length > 0,
      badge: sectorMeta ? `${sectorMeta.shortName} · ${cleanBasket.length}只` : `${meta.shortLabel} · ${cleanBasket.length}只`,
      icon: Activity,
    },
    {
      id: "radar",
      num: "2",
      label: "雷达排雷",
      to: "/radar",
      active: pathname.startsWith("/radar") || search.includes("tab=radar"),
      done: flow.radarAudited,
      badge: flow.excludedSymbols.length > 0 ? `已屏蔽 ${flow.excludedSymbols.length}` : flow.radarAudited ? "已审计" : "待筛查",
      icon: Radar,
    },
    {
      id: "research",
      num: "3",
      label: "AI 论证",
      to: "/research?tab=ai",
      active: pathname.startsWith("/research"),
      done: Boolean(flow.researchVerdict),
      badge: flow.researchVerdict
        ? `${flow.researchVerdict.rating} ${Math.round(flow.researchVerdict.confidence * 100)}%`
        : "待研判",
      icon: Brain,
    },
    {
      id: "strategy",
      num: "4",
      label: "策略 & 回测",
      to: flow.backtestSummary ? "/factory?tab=backtest" : "/factory?tab=compose",
      active: pathname.startsWith("/factory"),
      done: Boolean(flow.backtestSummary || flow.strategyId),
      badge: flow.backtestSummary
        ? `回测 ${flow.backtestSummary.totalReturn >= 0 ? "+" : ""}${flow.backtestSummary.totalReturn.toFixed(1)}%`
        : flow.strategyName
        ? flow.strategyName.slice(0, 10)
        : "待验证",
      icon: flow.backtestSummary ? History : Cpu,
    },
    {
      id: "execute",
      num: "5",
      label: "实盘与风控",
      to: "/trade",
      active: pathname.startsWith("/trade"),
      done: runningCount > 0,
      badge: runningCount > 0 ? `${runningCount} 运行中` : "就绪待命",
      icon: ShieldCheck,
    },
  ];

  return (
    <div className="border-b border-border/70 bg-surface/65 px-5 py-1.5 backdrop-blur-md xl:px-7 2xl:px-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1 overflow-x-auto">
          <span className="mr-1.5 hidden font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-text-3 xl:inline">
            QUANT WORKFLOW
          </span>
          {steps.map((s, idx) => {
            const Icon = s.icon;
            return (
              <div key={s.id} className="flex items-center gap-1">
                <Link
                  to={s.to}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[10.5px] transition-all",
                    s.active
                      ? "border-accent bg-accent-soft font-semibold text-accent-text shadow-[0_0_10px_rgba(229,169,60,0.16)]"
                      : s.done
                      ? "border-bull/30 bg-bull/8 text-text hover:border-bull/55"
                      : "border-transparent bg-transparent text-text-2 hover:border-border hover:bg-card hover:text-text"
                  )}
                >
                  <span
                    className={cn(
                      "inline-flex size-4 items-center justify-center rounded-full text-[9.5px] font-bold",
                      s.active
                        ? "bg-accent text-on-accent"
                        : s.done
                        ? "bg-[#14c878]/20 text-bull"
                        : "bg-card text-text-3"
                    )}
                  >
                    {s.num}
                  </span>
                  <Icon className="size-3 shrink-0 opacity-85" />
                  <span className="whitespace-nowrap">{s.label}</span>
                  <span
                    className={cn(
                      "hidden rounded px-1.5 py-0.2 text-[9.5px] sm:inline",
                      s.active ? "bg-card/80 text-accent-text" : s.done ? "bg-card/70 text-bull" : "text-text-3"
                    )}
                  >
                    {s.badge}
                  </span>
                </Link>
                {idx < steps.length - 1 && <ChevronRight className="size-3 shrink-0 text-text-3/60" />}
              </div>
            );
          })}
        </div>

        <div className="flex items-center gap-2 font-mono text-[10px]">
          <span className="hidden text-text-3 2xl:inline">
            当前安全篮子 ({cleanBasket.length}): {cleanBasket.slice(0, 3).join(", ")}
            {cleanBasket.length > 3 ? ` 等` : ""}
          </span>
          <button
            type="button"
            onClick={resetFlow}
            title="重置闭环上下文并按当前市场/行业重新初始化篮子"
            className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-0.5 text-text-2 transition hover:border-accent/45 hover:text-text"
          >
            <RotateCcw className="size-2.5" />
            <span>重置流程</span>
          </button>
        </div>
      </div>
    </div>
  );
}
