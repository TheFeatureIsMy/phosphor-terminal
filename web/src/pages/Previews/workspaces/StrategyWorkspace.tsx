import { useState } from "react";
import GlareHover from "@/components/GlareHover";
import RubberSegment from "@/components/RubberSegment";
import SlideCommit from "@/components/SlideCommit";
import { StrategyFlowCanvas, INITIAL_FLOW_NODES, type QuantNodeData } from "../components/StrategyFlowCanvas";
import { STRATEGY_TRACKS } from "../studioData";

const IGNITION_STAGES = [
  "1. Draft 草稿",
  "2. Validated 校验",
  "3. Backtested 回测",
  "4. Paper Run 模拟",
  "5. Paper ✓ 达标",
  "6. Live Pending",
  "7. Live Small",
];

export function StrategyWorkspace({
  onNotify,
}: {
  onNotify: (title: string, desc: string) => void;
}) {
  const [selTrack, setSelTrack] = useState("t1");
  const [selectedNode, setSelectedNode] = useState<QuantNodeData>(INITIAL_FLOW_NODES[1].data);
  const [stratTab, setStratTab] = useState("regimes");

  const activeTrack = STRATEGY_TRACKS.find((t) => t.id === selTrack) ?? STRATEGY_TRACKS[0];

  return (
    <div className="mx-auto flex max-w-[1520px] flex-col gap-3.5">
      {/* Labeled 7-Stage Ignition Rail synced to selected Strategy Track */}
      <div className="grid grid-cols-2 gap-2 rounded-xl border border-white/[0.08] bg-[#0f1218] p-3 md:grid-cols-7">
        {IGNITION_STAGES.map((label, idx) => {
          const state =
            idx < activeTrack.stageIdx
              ? "done"
              : idx === activeTrack.stageIdx
              ? "current"
              : "todo";
          return (
            <div
              key={label}
              className={`rounded-lg border px-2.5 py-2 text-center font-mono text-[11px] font-semibold transition ${
                state === "done"
                  ? "border-[#14c878]/40 bg-[#14c878]/10 text-[#14c878]"
                  : state === "current"
                  ? "border-[#e5a93c] bg-[#e5a93c]/15 text-[#e5a93c] shadow-[0_0_16px_rgba(229,169,60,0.14)]"
                  : "border-white/[0.07] bg-[#131720] text-[#6b7280]"
              }`}
            >
              {label}
            </div>
          );
        })}
      </div>

      {/* 3-Column Strategy Studio with real @xyflow/react */}
      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-[235px_1fr_330px]">
        <div className="rounded-xl border border-white/[0.08] bg-[#0f1218] p-3.5">
          <div className="mb-2.5 flex items-center justify-between text-xs font-bold text-[#949ba6]">
            <span>策略轨道（4 条）</span>
            <span className="font-mono text-[10px] text-[#e5a93c]">{activeTrack.hash}</span>
          </div>
          <div className="flex flex-col gap-2">
            {STRATEGY_TRACKS.map((tr) => (
              <GlareHover
                key={tr.id}
                width="100%"
                height="auto"
                borderRadius="8px"
                background={selTrack === tr.id ? "rgba(229, 169, 60, 0.1)" : "#131720"}
                borderColor={selTrack === tr.id ? "rgba(229, 169, 60, 0.7)" : "rgba(255, 255, 255, 0.07)"}
                glareColor="#e5a93c"
                glareOpacity={0.14}
                rimGlint={selTrack === tr.id}
              >
                <button
                  type="button"
                  onClick={() => {
                    setSelTrack(tr.id);
                    onNotify("策略轨道已切换", `${tr.name} · 阶段 ${IGNITION_STAGES[tr.stageIdx]}`);
                  }}
                  className="w-full p-2.5 text-left transition"
                >
                  <div className="flex items-center justify-between text-xs font-semibold text-white">
                    <span>{tr.name}</span>
                    <span className="font-mono text-[10px] text-[#e5a93c]">{tr.state}</span>
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-[#14c878]">
                    {tr.ret} · DD {tr.dd} · Sharpe {tr.sharpe}
                  </div>
                </button>
              </GlareHover>
            ))}
          </div>
        </div>

        <StrategyFlowCanvas onSelectNode={(data) => setSelectedNode(data)} />

        <div className="flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#0f1218] p-3.5">
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold text-white">{selectedNode.title} DSL</span>
              <span className="rounded bg-[#14c878]/15 px-2 py-0.5 font-mono text-[10px] text-[#14c878]">
                VALID · 0 ERR
              </span>
            </div>
            <pre className="overflow-x-auto rounded-lg border border-white/[0.07] bg-[#080a0e] p-3 font-mono text-[11px] text-slate-200">
              {selectedNode.dsl}
            </pre>
            <div className="mt-2.5 grid grid-cols-3 gap-1.5 font-mono text-[10px]">
              <div className="rounded border border-white/[0.07] bg-[#0a0c10] px-2 py-1.5">
                <div className="text-[#6b7280]">SHA-256</div>
                <div className="mt-0.5 text-[#e5a93c]">{activeTrack.hash}</div>
              </div>
              <div className="rounded border border-white/[0.07] bg-[#0a0c10] px-2 py-1.5">
                <div className="text-[#6b7280]">状态机覆写</div>
                <div className="mt-0.5 text-[#14c878]">7-Regime</div>
              </div>
              <div className="rounded border border-white/[0.07] bg-[#0a0c10] px-2 py-1.5">
                <div className="text-[#6b7280]">编译耗时</div>
                <div className="mt-0.5 text-white">1.4ms</div>
              </div>
            </div>
          </div>
          <div className="mt-3 rounded-lg border border-white/[0.07] bg-[#0a0c10] p-2.5 text-[11px] text-[#949ba6]">
            支持在中间 <span className="font-mono text-[#e5a93c]">@xyflow/react</span> 画布中拖拽节点、缩放视图与点击节点切换右侧实时 DSL 切片。
          </div>
        </div>
      </div>

      {/* Bottom 7-Regime / SHAP / Heatmap & DSL Diff Workbench */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0f1218] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <RubberSegment
            items={[
              { value: "regimes", label: "7-Regime 完整回测" },
              { value: "shap", label: "SHAP 特征归因" },
              { value: "diff", label: "失败聚类 & DSL v2.6 Diff" },
            ]}
            value={stratTab}
            onChange={(v) => setStratTab(v)}
            size="sm"
            trackColor="#08090c"
            thumbColor="#e5a93c"
            activeTextColor="#08090c"
            textColor="#949ba6"
          />
          <span className="font-mono text-xs text-[#949ba6]">
            双边摩擦侵蚀 -3.4% · 蒙特卡洛 95% 分位 DD -6.8% · 参数稳定度 91%
          </span>
        </div>

        {stratTab === "regimes" && (
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] text-left text-[11px] text-[#949ba6]">
                <th className="py-2">市场状态 Regime</th><th>交易笔数</th><th>胜率</th><th>净收益</th><th>最大回撤</th><th>WFE</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              <tr className="border-b border-white/[0.05]"><td className="py-1.5 font-sans">TREND_UP 趋势上行</td><td>64</td><td>65.6%</td><td className="text-[#14c878]">+22.4%</td><td>-2.1%</td><td>0.82</td></tr>
              <tr className="border-b border-white/[0.05]"><td className="py-1.5 font-sans">TREND_DOWN 趋势下行</td><td>38</td><td>55.2%</td><td className="text-[#14c878]">+6.8%</td><td>-3.4%</td><td>0.74</td></tr>
              <tr className="border-b border-white/[0.05]"><td className="py-1.5 font-sans">BREAKOUT 突破放量</td><td>29</td><td>62.1%</td><td className="text-[#14c878]">+9.2%</td><td>-2.5%</td><td>0.79</td></tr>
              <tr className="border-b border-white/[0.05]"><td className="py-1.5 font-sans">RANGE 震荡区间</td><td>51</td><td>51.0%</td><td className="text-[#14c878]">+3.1%</td><td>-2.9%</td><td>0.68</td></tr>
              <tr className="border-b border-white/[0.05]"><td className="py-1.5 font-sans">HIGH_VOL 高波动</td><td>22</td><td>59.1%</td><td className="text-[#14c878]">+4.5%</td><td>-4.2%</td><td>0.76</td></tr>
              <tr className="border-b border-white/[0.05]"><td className="py-1.5 font-sans">LOW_VOL 低波盘整</td><td>18</td><td>48.5%</td><td className="text-[#949ba6]">+0.8%</td><td>-1.9%</td><td>0.61</td></tr>
              <tr><td className="py-1.5 font-sans">PANIC 恐慌踩踏</td><td>9</td><td>77.8%</td><td className="text-[#14c878]">+1.9%</td><td>-0.8%</td><td>0.88</td></tr>
            </tbody>
          </table>
        )}

        {stratTab === "shap" && (
          <div className="flex flex-col gap-2 font-mono text-xs">
            {[
              ["1H_FVG_Unmitigated", 44, "+$3,140"],
              ["15M_Liq_Sweep", 34, "+$2,420"],
              ["HTF_Tribunal_Aligned", 28, "+$1,980"],
              ["High_Funding_Chase", -24, "-$1,210"],
              ["Pre_US_Open_Noise", -16, "-$740"],
            ].map(([k, v, u]) => (
              <div key={String(k)} className="grid grid-cols-[185px_1fr_72px] items-center gap-3">
                <span>{k}</span>
                <div className="relative h-3.5 rounded bg-[#08090c]">
                  <div className="absolute inset-y-0 left-1/2 w-px bg-white/20" />
                  <div
                    className={`absolute top-0.5 bottom-0.5 rounded-sm ${Number(v) > 0 ? "left-1/2 bg-[#14c878]" : "right-1/2 bg-[#ef455a]"}`}
                    style={{ width: `${Math.abs(Number(v))}%` }}
                  />
                </div>
                <span className={`text-right ${Number(v) > 0 ? "text-[#14c878]" : "text-[#ef455a]"}`}>{u}</span>
              </div>
            ))}
          </div>
        )}

        {stratTab === "diff" && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="grid grid-cols-4 gap-2 text-center font-mono text-[11px]">
              <div className="rounded border border-[#ef455a]/45 bg-[#ef455a]/15 p-2.5"><strong className="text-[#ef455a]">RANGE 假突破</strong><div>9 笔 · -$1,420</div></div>
              <div className="rounded border border-white/[0.08] bg-[#141821] p-2.5"><strong>高费率追单</strong><div>5 笔 · -$840</div></div>
              <div className="rounded border border-white/[0.08] bg-[#141821] p-2.5"><strong>逆势盲补</strong><div>3 笔 · -$390</div></div>
              <div className="rounded border border-white/[0.08] bg-[#141821] p-2.5"><strong>消息插针</strong><div>2 笔 · -$240</div></div>
            </div>
            <div className="flex flex-col justify-between gap-2">
              <pre className="rounded-lg border border-white/[0.08] bg-[#080a0e] p-2.5 font-mono text-[11px]">
                <span className="text-[#ef455a]">- "require_sweep_in_range": false, "min_rr": 1.8</span>
                {"\n"}
                <span className="text-[#14c878]">+ "require_sweep_in_range": true, "min_rr": 2.2, "block_if": ["RANGE_CHOP"]</span>
              </pre>
              <SlideCommit
                label="右滑批准发布 DSL v2.6"
                doneLabel="v2.6 已发布"
                width={280}
                successColor="#14c878"
                handleColor="#e5a93c"
                onConfirm={() => onNotify("DSL v2.6 已发布", "已加入 RANGE_CHOP 过滤，进入 Paper 观测")}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
