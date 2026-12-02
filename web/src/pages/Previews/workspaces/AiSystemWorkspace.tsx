import { useState } from "react";
import BlurText from "@/components/BlurText";
import CometDial from "@/components/CometDial";
import Counter from "@/components/Counter";
import FuseButton from "@/components/FuseButton";
import LatticeLoader from "@/components/LatticeLoader";
import PromptBar from "@/components/PromptBar";
import RubberSegment from "@/components/RubberSegment";
import SpecularButton from "@/components/SpecularButton";
import StatusMark from "@/components/StatusMark";
import { AGENT_LEADERBOARD, SYSTEM_LOOPS, type SymbolSnapshot } from "../studioData";

export function AiSystemWorkspace({
  symbol,
  symInfo,
  onNotify,
}: {
  symbol: string;
  symInfo: SymbolSnapshot;
  onNotify: (title: string, desc: string) => void;
}) {
  const [aiBusy, setAiBusy] = useState(false);
  const [aiAnswer, setAiAnswer] = useState<string | null>(null);
  const [conflictChoice, setConflictChoice] = useState<string | null>(null);
  const [infraTab, setInfraTab] = useState("loops");
  const [selectedAgent, setSelectedAgent] = useState(AGENT_LEADERBOARD[0].name);

  return (
    <div className="mx-auto flex max-w-[1520px] flex-col gap-3.5">
      {/* Split Hero: 7-Agent PromptBar & Debate Arena + Sentiment & Agent Weights */}
      <div className="grid grid-cols-1 gap-3.5 xl:grid-cols-[1.6fr_1fr]">
        <div className="flex flex-col gap-3 rounded-xl border border-white/[0.08] bg-[#0f1218] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <BlurText
                text="7-Agent 多空投研辩论与指令台"
                animateBy="words"
                delay={28}
                trigger="load"
                className="text-sm font-bold text-white"
              />
              <p className="text-xs text-[#949ba6]">多智能体结构化交锋，强制隔离「客观事实 / 逻辑解读 / 不确定性 / 风险警示」</p>
            </div>
            <SpecularButton
              size="sm"
              tint="#e5a93c"
              tintOpacity={0.3}
              onClick={() => onNotify("已生成策略草稿", `已把 ${symbol} 最新辩论结论转为策略工作台草稿`)}
            >
              转为策略草稿
            </SpecularButton>
          </div>

          <PromptBar
            className="!w-full !max-w-full"
            background="#141821"
            color="#eef0f3"
            menuBackground="#1a1f2c"
            placeholder={`输入 @ 选择上下文或 / 触发命令，例如：@${symbol} 评估 4H 延续性与操纵风险`}
            sources={[
              { key: "btc", name: "BTC/USDT", description: "现货与永续 K 线结构" },
              { key: "sol", name: "SOL/USDT", description: "M1-M8 操纵雷达日志" },
              { key: "htf", name: "HTF_4H", description: "跨周期裁决庭实时快照" },
            ]}
            commands={[
              { key: "bt", name: "/backtest", description: "触发 7-Regime 样本外回测" },
              { key: "tr", name: "/trace", description: "导出最新 5 步成交溯源" },
            ]}
            models={[
              { key: "fast", name: "FastTrack Guard", tag: "21ms" },
              { key: "debate", name: "7-Agent Debate", tag: "LLM" },
            ]}
            busy={aiBusy}
            onSend={(text) => {
              setAiBusy(true);
              setTimeout(() => {
                setAiBusy(false);
                setAiAnswer(`针对「${text}」已生成四层隔离研报：${symbol} 1H OB 未破，建议回踩 ${symInfo.fvg} FVG 轻仓介入，硬止损 @ ${symInfo.stop}。`);
                onNotify("AI 研报已生成", "已完成多空 Agent 共识收敛");
              }, 450);
            }}
          />

          {aiAnswer && (
            <div className="rounded-lg border border-[#e5a93c]/40 bg-[#e5a93c]/10 p-2.5 text-xs text-[#eef0f3]">
              {aiAnswer}
            </div>
          )}

          {/* Bull vs Bear + 4-Layer Output */}
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 text-xs">
            <div className="rounded-lg border border-[#14c878]/30 bg-[#14c878]/5 p-3">
              <div className="flex justify-between font-bold text-[#14c878]"><span>看多分析师 · Bull Analyst</span><span>置信度 82%</span></div>
              <p className="mt-1 text-[#949ba6]">1H OB 连续防守有效且完成 15M 扫损回收，现货 CVD 净买入占优。</p>
            </div>
            <div className="rounded-lg border border-[#ef455a]/30 bg-[#ef455a]/5 p-3">
              <div className="flex justify-between font-bold text-[#ef455a]"><span>对抗风控 · Risk Adversary</span><span>否决权重 0.91</span></div>
              <p className="mt-1 text-[#949ba6]">上方 {symInfo.liqPool}，且 SOL 操纵评分偏高，禁止追突破多单。</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4 text-xs">
            <div className="rounded-lg border border-white/[0.07] bg-[#0a0c10] p-2.5"><strong className="text-[#14c878]">1. 客观事实</strong><div className="mt-1 text-[#949ba6]">1H BOS 确认，ETF 净流入 +$210M</div></div>
            <div className="rounded-lg border border-white/[0.07] bg-[#0a0c10] p-2.5"><strong className="text-[#e5a93c]">2. 逻辑解读</strong><div className="mt-1 text-[#949ba6]">回踩 FVG 低吸 0.7x 胜率最高</div></div>
            <div className="rounded-lg border border-white/[0.07] bg-[#0a0c10] p-2.5"><strong className="text-amber-400">3. 不确定性</strong><div className="mt-1 text-[#949ba6]">跌破 {symInfo.stop} 则多头失效</div></div>
            <div className="rounded-lg border border-white/[0.07] bg-[#0a0c10] p-2.5"><strong className="text-[#ef455a]">4. 风险警示</strong><div className="mt-1 text-[#949ba6]">单笔风险 &lt;= 1.2%，必挂 L4</div></div>
          </div>
        </div>

        {/* Right: Fear & Greed CometDial + Agent Weight Leaderboard */}
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#0f1218] p-4">
          <div className="flex items-center gap-4 rounded-xl border border-white/[0.07] bg-[#0a0c10] p-3">
            <CometDial value={64} min={0} max={100} unit="分" label="市场情绪" accent="#14c878" ink="#eef0f3" size={118} disabled />
            <div>
              <div className="flex items-center gap-1.5 text-sm font-bold text-white">
                <Counter value={64} fontSize={18} fontWeight={700} textColor="#14c878" intro={false} />
                <span>· 贪婪安全区</span>
              </div>
              <div className="mt-1 text-xs text-[#949ba6]">资金费率 +0.010% · 期权 Skew +4.8%，未到极度贪婪 (&gt;80) 降仓阈值。</div>
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between text-xs font-bold text-[#949ba6]">
              <span>Agent 胜率与动态权重榜</span>
              <span className="font-mono text-[10px] text-[#e5a93c]">点击查看独立论点</span>
            </div>
            <div className="flex flex-col gap-1.5">
              {AGENT_LEADERBOARD.map((ag) => {
                const active = selectedAgent === ag.name;
                return (
                  <button
                    key={ag.name}
                    type="button"
                    onClick={() => setSelectedAgent(ag.name)}
                    className={`w-full rounded-lg border px-3 py-2 text-left text-xs transition ${
                      active
                        ? "border-[#e5a93c]/60 bg-[#e5a93c]/10"
                        : "border-white/[0.07] bg-[#131720] hover:border-white/20"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="font-semibold text-white">{ag.name} <span className="font-normal text-[#949ba6]">· {ag.role}</span></div>
                        <div className="mt-0.5 font-mono text-[11px] text-[#949ba6]">胜率 {ag.winRate} · {ag.avgR}</div>
                      </div>
                      <div className="text-right font-mono">
                        <div className={ag.weight < 0.5 ? "text-amber-400" : "text-[#e5a93c]"}>权重 {ag.weight}</div>
                        <div className="text-[10px] text-[#949ba6]">{ag.status}</div>
                      </div>
                    </div>
                    {active && (
                      <div className="mt-1.5 border-t border-white/[0.08] pt-1.5 text-[11px] text-slate-200">
                        {ag.thesis}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom 2-Column: Signal Conflict Queue + System 9 Loops / Provider HKDF / PG RLS */}
      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#0f1218] p-4 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold text-white">信号冲突裁决队列</span>
            <span className="font-mono text-amber-400">{conflictChoice ?? "SOL/USDT 多空冲突待决"}</span>
          </div>
          <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3">
            <div className="flex justify-between font-bold text-white"><span>SOL/USDT 方向冲突</span><span className="font-mono text-amber-400">R:R 2.4 vs M4 74分</span></div>
            <div className="mt-1 text-[#949ba6]">15M 扫损看多信号触发，但 L2 链上监测到 Top 10 巨鲸净流入交易所 +$48.2M。</div>
            <div className="mt-2.5 flex gap-2">
              <SpecularButton
                size="sm"
                tint="#e5a93c"
                tintOpacity={0.28}
                onClick={() => {
                  setConflictChoice("SOL 已裁决 0.5x 限仓");
                  onNotify("冲突已裁决", "SOL/USDT 已锁定最高 0.5x 仓位");
                }}
              >
                采纳 0.5x 限仓
              </SpecularButton>
              <FuseButton
                label="拦截观望"
                undoLabel="撤销"
                doneLabel="已拦截"
                size="sm"
                onCommit={() => setConflictChoice("SOL 已拦截观望")}
              />
            </div>
          </div>
          <div className="flex items-center justify-between rounded-lg border border-white/[0.07] bg-[#131720] px-3 py-2 font-mono">
            <span>BTC/USDT 1H OB + 4H ALIGNED 共振</span>
            <span className="text-[#14c878]">AUTO ALLOW 0.70x</span>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#0f1218] p-4">
          <div className="flex items-center justify-between gap-2">
            <RubberSegment
              items={[
                { value: "loops", label: "9 大后台调度循环" },
                { value: "infra", label: "Provider 凭据 & PG RLS" },
              ]}
              value={infraTab}
              onChange={(v) => setInfraTab(v)}
              size="sm"
              trackColor="#08090c"
              thumbColor="#e5a93c"
              activeTextColor="#08090c"
              textColor="#949ba6"
            />
            <LatticeLoader label="推理队列" doneLabel="空闲" status="working" color="#e5a93c" />
          </div>

          {infraTab === "loops" ? (
            <div className="flex flex-col gap-2 text-xs">
              {SYSTEM_LOOPS.map((lp) => (
                <div key={lp.name} className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-[#131720] px-3 py-1.5">
                  <StatusMark status={lp.status} strike={false} label={`${lp.name} (${lp.proc})`} />
                  <span className="font-mono text-[#14c878]">{lp.beat}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-col gap-2 font-mono text-xs">
              <div className="flex justify-between rounded-lg border border-white/[0.06] bg-[#131720] px-3 py-2"><span>Binance Futures · HKDF Fernet</span><span className="text-[#14c878]">21ms · Paper Only</span></div>
              <div className="flex justify-between rounded-lg border border-white/[0.06] bg-[#131720] px-3 py-2"><span>Freqtrade Dedicated Profile</span><span className="text-[#14c878]">HEALTHY · 14ms</span></div>
              <div className="flex justify-between rounded-lg border border-white/[0.06] bg-[#131720] px-3 py-2"><span>PostgreSQL RLS 租户隔离</span><span className="text-[#e5a93c]">42 / 47 表强制</span></div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
