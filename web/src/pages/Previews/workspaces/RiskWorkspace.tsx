import { useState } from "react";
import FuseButton from "@/components/FuseButton";
import GlareHover from "@/components/GlareHover";
import SloshGauge from "@/components/SloshGauge";
import SpotlightCard from "@/components/SpotlightCard";
import { BREAKER_LOGS, type SymbolSnapshot } from "../studioData";

export function RiskWorkspace({
  symbol,
  symInfo,
  onNotify,
}: {
  symbol: string;
  symInfo: SymbolSnapshot;
  onNotify: (title: string, desc: string) => void;
}) {
  const [resolvedIds, setResolvedIds] = useState<Record<string, boolean>>({});
  const [dcaCheckMode, setDcaCheckMode] = useState<"blocked" | "allowed">("blocked");

  const dec = symInfo.stop < 500 ? 1 : 0;
  const distPct = (p: number) => (((p - symInfo.price) / symInfo.price) * 100).toFixed(2);
  const stopTiers = [
    { tier: "L1 · RAW", desc: "策略 DSL 原始结构止损（OB 下沿 - 0.5 ATR）", price: Number((symInfo.stop * 1.0016).toFixed(dec)), armed: "SYNC" },
    { tier: "L2 · LKG", desc: "上次已知有效兜底止损（防指标 NaN 漂移）", price: Number((symInfo.stop * 1.0009).toFixed(dec)), armed: "SYNC" },
    { tier: "L3 · SECURE", desc: "Runtime 风控强制收紧线（单笔最大 1.2%）", price: Number((symInfo.stop * 1.0004).toFixed(dec)), armed: "ENFORCED" },
    { tier: "L4 · EXCHANGE", desc: "交易所原生 Reduce-Only 委托（断网自动触发）", price: symInfo.stop, armed: "ARMED ON CEX" },
  ];

  return (
    <div className="mx-auto flex max-w-[1520px] flex-col gap-3.5">
      {/* Top 4-Card Risk Matrix */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
        <GlareHover width="100%" height="auto" borderRadius="12px" background="#0f1218" borderColor="rgba(255,255,255,0.08)" glareColor="#e5a93c" glareOpacity={0.14} rimGlint>
          <div className="flex w-full items-center justify-between p-4">
            <div>
              <div className="text-xs text-[#949ba6]">全局回撤预算水位</div>
              <div className="mt-1 font-mono text-xl font-bold text-[#e5a93c]">-4.21% / -15%</div>
              <div className="mt-1 text-[11px] text-[#949ba6]">回撤余量充裕（L3 NORMAL）</div>
            </div>
            <SloshGauge value={28} unit="%" liquidColor="#e5a93c" glassColor="#161a24" width={86} height={96} />
          </div>
        </GlareHover>

        <GlareHover width="100%" height="auto" borderRadius="12px" background="#0f1218" borderColor="rgba(255,255,255,0.08)" glareColor="#14c878" glareOpacity={0.14} rimGlint>
          <div className="flex w-full items-center justify-between p-4">
            <div>
              <div className="text-xs text-[#949ba6]">单日亏损预算消耗</div>
              <div className="mt-1 font-mono text-xl font-bold text-[#14c878]">18%</div>
              <div className="mt-1 text-[11px] text-[#949ba6]">日最大允许亏损 -3.0%</div>
            </div>
            <SloshGauge value={18} unit="%" liquidColor="#14c878" glassColor="#161a24" width={86} height={96} />
          </div>
        </GlareHover>

        <SpotlightCard
          className="rounded-xl border border-white/[0.08] bg-[#0f1218] p-4"
          spotlightColor="rgba(229, 169, 60, 0.14)"
        >
          <div className="text-xs text-[#949ba6]">持仓组合相关性（BTC+ETH）</div>
          <div className="mt-1 font-mono text-2xl font-bold text-white">0.44</div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#1a1f2b]">
            <div className="h-full rounded-full bg-[#14c878]" style={{ width: "44%" }} />
          </div>
          <div className="mt-1.5 text-[11px] text-[#949ba6]">远低于拥挤警戒阈值 0.80</div>
        </SpotlightCard>

        <SpotlightCard
          className="rounded-xl border border-white/[0.08] bg-[#0f1218] p-4"
          spotlightColor="rgba(239, 69, 90, 0.14)"
        >
          <div className="text-xs text-[#949ba6]">当前标的操纵风险暴露 · {symbol}</div>
          <div className={`mt-1 font-mono text-2xl font-bold ${symInfo.manip >= 70 ? "text-amber-400" : "text-[#14c878]"}`}>
            {symInfo.manip} / 100
          </div>
          <div className="mt-1.5 text-[11px] text-[#949ba6]">
            {symInfo.manip >= 70 ? "已触发 M4 软降仓上限 0.5x" : "低操纵风险，允许正常执行配额"}
          </div>
        </SpotlightCard>
      </div>

      {/* Bottom 2-Column Deep Defense Workbench */}
      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#0f1218] p-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold text-white">四层止损护盾阶梯（{symbol}）</span>
            <span className="font-mono text-xs text-[#ef455a]">距现价 {distPct(symInfo.stop)}%</span>
          </div>
          <div className="flex flex-col gap-2">
            {stopTiers.map((st, idx) => (
              <div
                key={st.tier}
                className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-xs ${
                  idx === 3
                    ? "border-[#ef455a]/50 bg-[#ef455a]/10 text-[#fda4af]"
                    : "border-white/[0.07] bg-[#141821] text-slate-200"
                }`}
              >
                <div>
                  <strong className="font-mono">{st.tier}</strong>
                  <div className="mt-0.5 text-[11px] text-[#949ba6]">{st.desc}</div>
                </div>
                <div className="text-right font-mono">
                  <div className="font-bold">{st.price}</div>
                  <div className="text-[10.5px] text-[#949ba6]">{distPct(st.price)}% · {st.armed}</div>
                </div>
              </div>
            ))}
          </div>
          <div className="rounded-lg border border-white/[0.07] bg-[#090b0f] p-3 text-xs text-[#949ba6]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-white">反盲目补仓校验器（Anti-Blind-DCA）</strong>
              <div className="flex gap-1.5 font-mono text-[10.5px]">
                <button
                  type="button"
                  onClick={() => {
                    setDcaCheckMode("blocked");
                    onNotify("防火墙已拦截", "逆势无 15M CHoCH 支撑，拒绝盲目补仓委托");
                  }}
                  className={`rounded border px-2 py-0.5 transition ${
                    dcaCheckMode === "blocked"
                      ? "border-[#ef455a]/60 bg-[#ef455a]/15 text-[#fda4af]"
                      : "border-white/10 bg-[#141821] text-[#949ba6]"
                  }`}
                >
                  模拟无结构补仓
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDcaCheckMode("allowed");
                    onNotify("结构校验通过", "15M CHoCH + 1H OB 吸收已确认，允许金字塔加仓");
                  }}
                  className={`rounded border px-2 py-0.5 transition ${
                    dcaCheckMode === "allowed"
                      ? "border-[#14c878]/60 bg-[#14c878]/15 text-[#14c878]"
                      : "border-white/10 bg-[#141821] text-[#949ba6]"
                  }`}
                >
                  模拟 CHoCH 确认
                </button>
              </div>
            </div>
            <div className={`mt-2 font-mono text-[11px] ${dcaCheckMode === "blocked" ? "text-[#ef455a]" : "text-[#14c878]"}`}>
              {dcaCheckMode === "blocked"
                ? "BLOCKED · 亏损 -2.4% 且无 15M CHoCH / OB 吸收信号，自动阻断摊低成本补仓。"
                : "ALLOWED · 15M 看涨 CHoCH + OB 二次回踩吸收完成，允许 0.5x 加仓并上移 L4。"}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-3 rounded-xl border border-white/[0.08] bg-[#0f1218] p-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold text-white">熔断与防线审计实录</span>
            <span className="font-mono text-xs text-amber-400">4 条近期记录</span>
          </div>
          <div className="flex flex-col gap-2">
            {BREAKER_LOGS.map((row) => {
              const resolved = !row.active || resolvedIds[row.id];
              return (
                <div
                  key={row.id}
                  className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-xs ${
                    resolved
                      ? "border-white/[0.07] bg-[#131720]"
                      : "border-amber-500/45 bg-amber-500/10"
                  }`}
                >
                  <div>
                    <div className="font-semibold text-white">{row.rule}</div>
                    <div className="mt-0.5 font-mono text-[11px] text-[#949ba6]">
                      {row.time} · {row.action} · {row.code}
                    </div>
                  </div>
                  {row.active && !resolvedIds[row.id] ? (
                    <FuseButton
                      label="解除熔断"
                      undoLabel="撤销"
                      doneLabel="已解除"
                      size="sm"
                      onCommit={() => {
                        setResolvedIds((p) => ({ ...p, [row.id]: true }));
                        onNotify("熔断已解除", `${row.rule} 已恢复正常限额`);
                      }}
                    />
                  ) : (
                    <span className="shrink-0 rounded bg-[#14c878]/15 px-2 py-0.5 font-mono text-[10.5px] text-[#14c878]">
                      {row.active ? "RESOLVED" : "LOGGED"}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
