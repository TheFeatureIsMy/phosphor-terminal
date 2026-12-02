import { useState } from "react";
import CometDial from "@/components/CometDial";
import GlareHover from "@/components/GlareHover";
import { CustomSurveillanceRadar } from "../components/CustomSurveillanceRadar";
import type { SymbolSnapshot } from "../studioData";

const FSM_STEPS = [
  "1. SUSPECT 嫌疑",
  "2. ACCUM 吸筹",
  "3. MARKUP 拉升",
  "4. DISTRIB 派发",
  "5. COLLAPSE 砸盘",
];

export function RadarWorkspace({
  symbol,
  symInfo,
}: {
  symbol: string;
  symInfo: SymbolSnapshot;
}) {
  const [selectedAxis, setSelectedAxis] = useState("M4");

  return (
    <div className="mx-auto flex max-w-[1520px] flex-col gap-3.5">
      {/* 5-Stage Manipulation Lifecycle FSM synced to Symbol */}
      <div className="grid grid-cols-2 gap-2 rounded-xl border border-white/[0.08] bg-[#0f1218] p-3 text-center font-mono text-xs md:grid-cols-5">
        {FSM_STEPS.map((st, idx) => (
          <div
            key={st}
            className={`rounded-md border px-2 py-1.5 ${
              idx === symInfo.fsmStage
                ? "border-[#e5a93c] bg-[#e5a93c]/15 font-bold text-[#e5a93c]"
                : idx < symInfo.fsmStage
                ? "border-[#14c878]/35 bg-[#14c878]/10 text-[#14c878]"
                : "border-white/[0.07] bg-[#141720] text-[#6b7280]"
            }`}
          >
            {st}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
        {/* Left: Custom 8-Axis Polar Radar + Dual-Profile + L1-L5 Evidence */}
        <div className="flex flex-col gap-3.5 rounded-xl border border-white/[0.08] bg-[#0f1218] p-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-white">8 维操纵监测极坐标雷达（{symbol}）</h3>
              <p className="text-xs text-[#949ba6]">点击雷达外圈维度可高亮下方对应证据行</p>
            </div>
            <span className={`font-mono text-xs font-bold ${symInfo.manip >= 70 ? "text-amber-400" : "text-[#14c878]"}`}>
              综合评分 {symInfo.manip} / 100
            </span>
          </div>

          <CustomSurveillanceRadar
            axes={symInfo.radarAxes}
            overallScore={symInfo.manip}
            selectedCode={selectedAxis}
            onSelectAxis={(c) => setSelectedAxis(c)}
          />

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <GlareHover
              width="100%"
              height="auto"
              borderRadius="8px"
              background={symInfo.manip >= 70 ? "rgba(239,69,90,0.1)" : "#141821"}
              borderColor={symInfo.manip >= 70 ? "rgba(239,69,90,0.45)" : "rgba(255,255,255,0.08)"}
              glareColor={symInfo.manip >= 70 ? "#ef455a" : "#14c878"}
              glareOpacity={0.14}
            >
              <div className="w-full p-2.5">
                <strong className="text-white">保守策略组</strong>
                <div className={`mt-1 font-mono ${symInfo.manip >= 70 ? "text-[#ef455a]" : "text-[#14c878]"}`}>
                  {symInfo.manip >= 70 ? "禁止新开多单（HARD BLOCK）" : "正常放行 1.0x"}
                </div>
              </div>
            </GlareHover>
            <GlareHover
              width="100%"
              height="auto"
              borderRadius="8px"
              background={symInfo.manip >= 70 ? "rgba(245,158,11,0.1)" : "#141821"}
              borderColor={symInfo.manip >= 70 ? "rgba(245,158,11,0.45)" : "rgba(255,255,255,0.08)"}
              glareColor={symInfo.manip >= 70 ? "#f59e0b" : "#14c878"}
              glareOpacity={0.14}
            >
              <div className="w-full p-2.5">
                <strong className="text-white">激进策略组</strong>
                <div className={`mt-1 font-mono ${symInfo.manip >= 70 ? "text-amber-400" : "text-[#14c878]"}`}>
                  {symInfo.manip >= 70 ? "仓位上限锁定 0.5x" : "正常放行 1.0x"}
                </div>
              </div>
            </GlareHover>
          </div>

          <table className="w-full border-collapse font-mono text-[11px]">
            <thead>
              <tr className="border-b border-white/[0.08] text-left text-[#949ba6]">
                <th className="py-1">维度</th><th>特征</th><th>评分</th><th>数据质量</th>
              </tr>
            </thead>
            <tbody>
              {symInfo.radarAxes.map((ax) => (
                <tr
                  key={ax.code}
                  onClick={() => setSelectedAxis(ax.code)}
                  className={`cursor-pointer border-b border-white/[0.05] transition ${
                    selectedAxis === ax.code ? "bg-[#e5a93c]/14" : "hover:bg-white/[0.03]"
                  }`}
                >
                  <td className="py-1 font-bold text-[#e5a93c]">{ax.code} ({ax.layer})</td>
                  <td className="font-sans text-slate-200">{ax.label}</td>
                  <td className={ax.score >= 65 ? "text-[#ef455a]" : "text-[#14c878]"}>{ax.score}</td>
                  <td className={ax.layer === "L5" ? "text-[#6b7280]" : "text-[#14c878]"}>
                    {ax.layer === "L5" ? "MISSING" : "HIGH"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Right: HTF 4H Tribunal + 4-Chapter Storyboard + Mitigation Bars */}
        <div className="flex flex-col gap-3.5 rounded-xl border border-white/[0.08] bg-[#0f1218] p-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-white">HTF 跨周期裁决庭与四章结构矩阵</h3>
              <p className="text-xs text-[#949ba6]">I.定调 → II.事件链 → III.距现价排序活跃区 → IV.流动性磁极</p>
            </div>
            <span className={`font-mono text-xs font-bold ${symInfo.htf === "ALIGNED" ? "text-[#14c878]" : "text-amber-400"}`}>
              {symInfo.htf} · 01:02:18
            </span>
          </div>

          <div className="flex items-center gap-5 rounded-xl border border-white/[0.07] bg-[#0a0c10] p-3.5">
            <CometDial
              value={symInfo.htf === "ALIGNED" ? 75 : 48}
              min={0}
              max={100}
              unit="%"
              label="4H 裁决窗"
              accent={symInfo.htf === "ALIGNED" ? "#14c878" : "#f59e0b"}
              ink="#eef0f3"
              size={130}
              disabled
            />
            <div className="flex-1">
              <div className="mb-1.5 flex justify-between text-xs">
                <span className="text-[#949ba6]">12-Bar 影子观察窗</span>
                <span className="font-mono text-[#14c878]">{symInfo.htf === "ALIGNED" ? "9 / 12 已确认" : "5 / 12 观察中"}</span>
              </div>
              <div className="grid grid-cols-12 gap-1">
                {Array.from({ length: 12 }).map((_, i) => (
                  <div
                    key={i}
                    className={`h-2.5 rounded-sm ${
                      i < (symInfo.htf === "ALIGNED" ? 9 : 5) ? "bg-[#14c878]" : "bg-[#1d222e]"
                    }`}
                  />
                ))}
              </div>
              <div className="mt-2.5 font-mono text-[11px] text-[#e5a93c]">IV. 上方磁极：{symInfo.liqPool}</div>
            </div>
          </div>

          <div>
            <div className="mb-2 text-xs font-bold text-[#949ba6]">III. 活跃结构区（按距现价距离排序）</div>
            <div className="flex flex-col gap-2 font-mono text-xs">
              <div className="rounded-lg border border-white/[0.07] bg-[#131720] p-2.5">
                <div className="flex justify-between"><span className="text-sky-400">15M FVG · [{symInfo.fvg}]</span><span className="text-[#14c878]">-0.67%</span></div>
                <div className="mt-1.5 flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#080a0e]"><div className="h-full bg-sky-400" style={{ width: "28%" }} /></div>
                  <span className="text-[10.5px] text-[#949ba6]">缓解度 28%</span>
                </div>
              </div>
              <div className="rounded-lg border border-white/[0.07] bg-[#131720] p-2.5">
                <div className="flex justify-between"><span className="text-[#14c878]">1H 看涨 OB · [{symInfo.ob}]</span><span className="text-[#14c878]">-1.08%</span></div>
                <div className="mt-1.5 flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#080a0e]"><div className="h-full bg-[#14c878]" style={{ width: "12%" }} /></div>
                  <span className="text-[10.5px] text-[#949ba6]">缓解度 12%</span>
                </div>
              </div>
            </div>
          </div>

          <table className="w-full border-collapse font-mono text-[11px]">
            <thead><tr className="border-b border-white/[0.08] text-left text-[#949ba6]"><th className="py-1.5">周期</th><th>结构</th><th>事件</th><th>权重</th></tr></thead>
            <tbody>
              <tr className="border-b border-white/[0.05]"><td className="py-1.5">1W / 1D</td><td className="text-[#14c878]">BULLISH</td><td>BOS 延续</td><td>55%</td></tr>
              <tr className="border-b border-white/[0.05]"><td className="py-1.5">4H / 1H</td><td className="text-[#14c878]">BULLISH</td><td>OB 支撑有效</td><td>40%</td></tr>
              <tr><td className="py-1.5">15M</td><td className="text-amber-400">PULLBACK</td><td>Liq Sweep</td><td>5%</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
