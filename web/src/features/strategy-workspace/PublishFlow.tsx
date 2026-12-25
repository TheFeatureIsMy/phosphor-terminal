import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle2, Circle, Loader2, Rocket, ShieldCheck } from "lucide-react";
import { VoltButton } from "@/components/shell/VoltButton";
import { formatStatusCn } from "@/lib/format";
import { useStartPaper } from "@/lib/hooks";
import { defaultExchangeForMarket, useMarketScope } from "@/lib/market";
import { useThesisStore } from "@/lib/thesisStore";
import { cn } from "@/lib/utils";

export interface PublishVersion {
  id: string;
  version_no: number;
  status: string;
}

const STAGES = ["draft", "validated", "backtested", "paper_running", "paper_passed"] as const;
const STAGE_LABEL: Record<string, string> = {
  draft: "草稿",
  validated: "已校验",
  backtested: "已回测",
  paper_running: "模拟运行",
  paper_passed: "模拟通过",
};

/**
 * 发布流程(状态机驱动,目标 dry-run)。
 * 阶梯展示版本生命周期,按当前状态给出下一步操作。
 * live_small_enabled=false,故真实实盘入口禁用并标注。
 */
export function PublishFlow({
  version,
  dslSymbols,
  initialWallet,
  maxOpenTrades,
  currencySymbol,
  onGoto,
}: {
  version: PublishVersion | null;
  dslSymbols?: string[];
  initialWallet?: number;
  maxOpenTrades?: number;
  currencySymbol?: string;
  onGoto: (tab: "validation" | "backtest") => void;
}) {
  const { market, meta } = useMarketScope();
  const { excludedSymbols } = useThesisStore();
  const startPaper = useStartPaper();
  const [msg, setMsg] = useState("");
  const [msgTone, setMsgTone] = useState<"info" | "bear">("info");
  const [confirmPublish, setConfirmPublish] = useState(false);
  const status = version?.status ?? "draft";
  const isPostPaper = status === "live_pending" || status === "live_small";
  const stageIdx = isPostPaper
    ? STAGES.length - 1
    : STAGES.indexOf(status as (typeof STAGES)[number]);
  const rawPool = dslSymbols && dslSymbols.length > 0 ? dslSymbols : meta.watchSymbols.slice(0, 5);
  const filteredPool = rawPool.filter((s) => !excludedSymbols.includes(s));
  const basketSymbols = filteredPool.length > 0 ? filteredPool : rawPool;
  const blockedCount = rawPool.length - filteredPool.length;
  const isEquity = market === "a_share" || market === "us_stock" || market === "hk_stock";
  const currSym = currencySymbol ?? (market === "a_share" ? "¥" : market === "hk_stock" ? "HK$" : "$");
  const defaultWallet = initialWallet && initialWallet >= 1000 ? initialWallet : isEquity ? 100000 : 10000;
  const defaultSlots = maxOpenTrades && maxOpenTrades >= 1 ? maxOpenTrades : Math.min(5, Math.max(2, basketSymbols.length));
  const defaultStake = Math.round((defaultWallet * 0.99) / defaultSlots);

  const publishToDryRun = () => {
    if (!version) return;
    setMsg("");
    setConfirmPublish(false);
    startPaper.mutate(
      {
        strategy_version_id: version.id,
        symbols: basketSymbols,
        stake_amount: defaultStake,
        initial_wallet: defaultWallet,
        max_open_trades: defaultSlots,
        exchange: defaultExchangeForMarket(market, basketSymbols[0]),
      },
      {
        onSuccess: () => {
          setMsgTone("info");
          setMsg(
            `已提交多标的模拟运行启动命令 (${basketSymbols.slice(0, 3).join(", ")}${basketSymbols.length > 3 ? ` 等${basketSymbols.length}只` : ""})`
          );
        },
        onError: (e) => {
          setMsgTone("bear");
          setMsg(e instanceof Error ? e.message : "发布失败");
        },
      }
    );
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-2 font-mono text-[11px]">
        <span className="text-text-2">
          拟运行资产池{blockedCount > 0 ? `（已隔离 ${blockedCount} 只雷达高危标的）` : ""}：
        </span>
        <span className="font-semibold text-accent-text">
          {basketSymbols.slice(0, 5).join(" / ")}
          {basketSymbols.length > 5 ? ` 等 ${basketSymbols.length} 标的` : ""}
        </span>
      </div>
      {/* 状态阶梯 */}
      <div className="flex items-center">
        {STAGES.map((s, i) => {
          const reached = stageIdx >= 0 && i <= stageIdx;
          const isCurrent = i === stageIdx;
          return (
            <div key={s} className="flex flex-1 items-center">
              <div className="flex flex-col items-center gap-1">
                {reached ? (
                  <CheckCircle2 className={cn("size-4", isCurrent ? "text-accent-text" : "text-bull")} />
                ) : (
                  <Circle className="size-4 text-text-3" />
                )}
                <span className={cn("whitespace-nowrap font-mono text-[11px]", isCurrent ? "font-semibold text-accent-text" : "text-text-3")}>
                  {STAGE_LABEL[s]}
                </span>
              </div>
              {i < STAGES.length - 1 && <div className={cn("mx-1 mb-4 h-px flex-1", i < stageIdx ? "bg-bull" : "bg-border")} />}
            </div>
          );
        })}
      </div>

      {msg && (
        <div
          role={msgTone === "bear" ? "alert" : "status"}
          className={cn(
            "mt-4 rounded-lg border px-3 py-2 text-[12px] font-medium",
            msgTone === "bear"
              ? "border-bear/30 bg-bear-soft text-bear"
              : "border-accent/25 bg-accent-soft text-accent-text"
          )}
        >
          {msg}
        </div>
      )}

      {/* 下一步操作 */}
      <div className="mt-5 rounded-[12px] border border-border bg-surface p-4">
        {!version && <div className="text-[12.5px] text-text-2">该策略还没有版本，请先在画布保存策略规则。</div>}
        {version && status === "draft" && (
          <ActionRow hint="先通过规则校验，确认策略条件与风控合法。">
            <VoltButton size="sm" onClick={() => onGoto("validation")}>去校验</VoltButton>
          </ActionRow>
        )}
        {version && status === "validated" && (
          <ActionRow hint="校验通过，跑一次历史回测验证表现。">
            <VoltButton size="sm" onClick={() => onGoto("backtest")}>去回测</VoltButton>
          </ActionRow>
        )}
        {version && status === "backtested" && (
          <div className="space-y-2.5">
            <ActionRow hint="回测已通过，可发布到模拟运行验证实盘前表现。">
              {!confirmPublish && (
                <VoltButton size="sm" icon={<Rocket />} loading={startPaper.isPending} onClick={() => setConfirmPublish(true)}>
                  发布到模拟运行
                </VoltButton>
              )}
            </ActionRow>
            <div className="tnum flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2 font-mono text-[11px] text-text-2">
              <span>模拟资金 <strong className="text-text">{currSym}{defaultWallet.toLocaleString()}</strong></span>
              <span>最大槽位 <strong className="text-text">{defaultSlots} 仓</strong></span>
              <span>单笔约 <strong className="text-text">{currSym}{defaultStake.toLocaleString()}</strong></span>
            </div>
            {confirmPublish && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-accent/30 bg-accent-soft px-3 py-2 text-[11.5px]">
                <span className="font-medium text-accent-text">
                  确认按上方资金与 {basketSymbols.length} 只标的启动模拟运行？
                </span>
                <div className="flex items-center gap-1.5">
                  <VoltButton size="sm" variant="ghost" onClick={() => setConfirmPublish(false)}>
                    取消
                  </VoltButton>
                  <VoltButton size="sm" variant="primary" icon={<Rocket />} loading={startPaper.isPending} onClick={publishToDryRun}>
                    {startPaper.isPending ? "提交中…" : "确认启动模拟"}
                  </VoltButton>
                </div>
              </div>
            )}
          </div>
        )}
        {version && status === "paper_running" && (
          <ActionRow hint="正在模拟运行盯盘验证中。">
            <span className="flex items-center gap-1.5 text-[12px] font-semibold text-warn"><Loader2 className="size-3.5 animate-spin" />运行中</span>
          </ActionRow>
        )}
        {version && status === "paper_passed" && (
          <ActionRow hint="模拟已通过,满足小仓实盘前置条件。">
            <span className="flex items-center gap-1.5 text-[12px] font-semibold text-bull"><CheckCircle2 className="size-3.5" />模拟通过</span>
          </ActionRow>
        )}
        {version && isPostPaper && (
          <ActionRow hint={status === "live_small" ? "当前处于小仓实盘运行阶段。" : "已提交小仓实盘审批，等待风控确认。"}>
            <span className="flex items-center gap-1.5 text-[12px] font-semibold text-bull"><CheckCircle2 className="size-3.5" />{status === "live_small" ? "实盘运行中" : "待实盘审批"}</span>
          </ActionRow>
        )}
        {version && !STAGES.includes(status as (typeof STAGES)[number]) && !isPostPaper && (
          <div className={cn("text-[12.5px]", status === "rejected" || status === "failed" ? "text-bear" : "text-text-2")}>
            当前状态：{formatStatusCn(status)}
          </div>
        )}
      </div>

      {/* 实盘授权统一收口到 /trade?tab=readiness */}
      <Link
        to="/trade?tab=readiness"
        className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-border bg-card px-3.5 py-2.5 text-[12px] font-medium text-text-2 transition-colors hover:border-border-hover hover:bg-surface hover:text-text"
      >
        <span className="inline-flex items-center gap-2">
          <ShieldCheck className="size-3.5 text-accent-text" />
          <span>实盘小仓点火与 11 项硬门禁</span>
        </span>
        <span className="inline-flex items-center gap-1 font-semibold text-accent-text">
          前往实盘与风控
          <ArrowRight className="size-3" />
        </span>
      </Link>
    </div>
  );
}

function ActionRow({ hint, children }: { hint: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[12.5px] text-text-2">{hint}</span>
      {children}
    </div>
  );
}
