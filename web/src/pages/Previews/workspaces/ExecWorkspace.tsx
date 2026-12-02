import { useMemo, useState } from "react";
import { DeskChart, type DeskPriceLine } from "@/components/desk/DeskChart";
import BorderGlow from "@/components/BorderGlow";
import CallChip from "@/components/CallChip";
import CountUp from "@/components/CountUp";
import FuseButton from "@/components/FuseButton";
import GlareHover from "@/components/GlareHover";
import JellyRadio from "@/components/JellyRadio";
import RubberSegment from "@/components/RubberSegment";
import ScrubField from "@/components/ScrubField";
import ShinyText from "@/components/ShinyText";
import SpotlightCard from "@/components/SpotlightCard";
import StarBorder from "@/components/StarBorder";
import SwipeRow from "@/components/SwipeRow";
import ThoughtLine from "@/components/ThoughtLine";
import WakeSlider from "@/components/WakeSlider";
import type { SymbolSnapshot } from "../studioData";

export function ExecWorkspace({
  symbol,
  symInfo,
  zenMode = false,
  onNotify,
}: {
  symbol: string;
  symInfo: SymbolSnapshot;
  zenMode?: boolean;
  onNotify: (title: string, desc: string) => void;
}) {
  const [timeframe, setTimeframe] = useState("1H");
  const [bookTab, setBookTab] = useState("ob");
  const [orderSide, setOrderSide] = useState("buy");
  const [marginMode, setMarginMode] = useState("全仓");
  const [leverage, setLeverage] = useState("2x");
  const [entryPrice, setEntryPrice] = useState(symInfo.price);
  const [sizePct, setSizePct] = useState(70);
  const [stopOffset, setStopOffset] = useState(0);
  const [bottomTab, setBottomTab] = useState("pos");
  const [tracedSym, setTracedSym] = useState("BTC/USDT");

  const dec = symInfo.price > 1000 ? 1 : 2;
  const activeStopPrice = Number((symInfo.stop + stopOffset).toFixed(dec));

  const priceLines: DeskPriceLine[] = useMemo(
    () => [
      { price: symInfo.obPrice, color: "#14c878", title: "1H OB 支撑", dashed: true },
      { price: symInfo.fvgPrice, color: "#60a5fa", title: "FVG 失衡区", dashed: true },
      { price: activeStopPrice, color: "#ef455a", title: "L4 硬止损", dashed: false },
    ],
    [symInfo.obPrice, symInfo.fvgPrice, activeStopPrice]
  );

  const orderAsks = [4, 3, 2, 1].map((i) => ({
    price: (symInfo.price + symInfo.step * i).toFixed(dec),
    qty: (0.18 + i * 0.14).toFixed(2),
    depth: 22 + i * 16,
  }));
  const orderBids = [1, 2, 3, 4].map((i) => ({
    price: (symInfo.price - symInfo.step * i).toFixed(dec),
    qty: (0.24 + i * 0.16).toFixed(2),
    depth: 26 + i * 15,
  }));

  return (
    <div className="mx-auto flex max-w-[1520px] flex-col gap-3.5">
      {/* Top 4 Rich KPI Cards (collapsed cleanly in Zen Mode) */}
      {!zenMode && <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <BorderGlow glowColor="40 76 57" backgroundColor="#0f1218" borderRadius={10}>
          <div className="flex items-center justify-between gap-2 p-3.5">
            <div>
              <div className="flex items-center gap-2 text-xs text-[#949ba6]">
                <span>组合净值</span>
                <ShinyText text="超额 +22.4%" color="#14c878" shineColor="#ffffff" />
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-white">
                <CountUp to={134820.4} from={134820.4} prefix="$" decimals={2} />
              </div>
              <div className="mt-1 font-mono text-[11px] text-[#14c878]">Sharpe 2.41 · Calmar 8.26</div>
            </div>
            <svg viewBox="0 0 92 38" className="h-10 w-24 shrink-0 overflow-visible">
              <defs>
                <linearGradient id="eqSparkGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#14c878" stopOpacity="0.32" />
                  <stop offset="100%" stopColor="#14c878" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path d="M2,32 L18,28 L34,20 L50,23 L68,11 L90,4 L90,38 L2,38 Z" fill="url(#eqSparkGrad)" />
              <path d="M2,32 L18,28 L34,20 L50,23 L68,11 L90,4" fill="none" stroke="#14c878" strokeWidth="2" />
              <circle cx="90" cy="4" r="3" fill="#14c878" />
            </svg>
          </div>
        </BorderGlow>

        <GlareHover width="100%" height="auto" borderRadius="10px" background="#0f1218" borderColor="rgba(255,255,255,0.08)" glareColor="#e5a93c" glareOpacity={0.14} rimGlint>
          <SpotlightCard
            className="w-full rounded-[10px] bg-transparent p-3.5"
            spotlightColor="rgba(229, 169, 60, 0.14)"
          >
            <div className="flex items-center justify-between text-xs text-[#949ba6]">
              <span>今日盈亏与回撤预算</span>
              <span className="font-mono text-[#14c878]">+$2,410.15</span>
            </div>
            <div className="mt-1 font-mono text-2xl font-bold text-[#e5a93c]">-4.21%</div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#1a1f2b]">
              <div className="h-full rounded-full bg-[#e5a93c]" style={{ width: "28%" }} />
            </div>
          </SpotlightCard>
        </GlareHover>

        <GlareHover width="100%" height="auto" borderRadius="10px" background="#0f1218" borderColor="rgba(255,255,255,0.08)" glareColor="#14c878" glareOpacity={0.14} rimGlint>
          <SpotlightCard
            className="w-full rounded-[10px] bg-transparent p-3.5"
            spotlightColor="rgba(20, 200, 120, 0.14)"
          >
            <div className="flex items-center justify-between text-xs text-[#949ba6]">
              <span>全局 L4 护盾覆盖率</span>
              <span className="font-mono text-[#14c878]">2 笔敞口</span>
            </div>
            <div className="mt-1 font-mono text-2xl font-bold text-[#14c878]">100%</div>
            <div className="mt-1 font-mono text-[11px] text-[#949ba6]">BTC 2x (+1.4R) · ETH 1.5x (+0.6R)</div>
          </SpotlightCard>
        </GlareHover>

        <GlareHover width="100%" height="auto" borderRadius="10px" background="#0f1218" borderColor="rgba(255,255,255,0.08)" glareColor="#e5a93c" glareOpacity={0.14} rimGlint>
          <SpotlightCard
            className="w-full rounded-[10px] bg-transparent p-3.5"
            spotlightColor="rgba(239, 69, 90, 0.14)"
          >
            <div className="flex items-center justify-between text-xs text-[#949ba6]">
              <span>防火墙避险统计</span>
              <span className="font-mono text-[#e5a93c]">3 次拦截</span>
            </div>
            <div className="mt-1 font-mono text-2xl font-bold text-[#14c878]">+$4,820</div>
            <div className="mt-1 text-[11px] text-[#949ba6]">已阻断 DOGE 盲目补仓与 SOL 超限追单</div>
          </SpotlightCard>
        </GlareHover>
      </div>}

      {/* 3-Column Trading Floor */}
      <div className="grid grid-cols-1 gap-3.5 xl:grid-cols-[1fr_250px_340px]">
        <div className="flex flex-col rounded-xl border border-white/[0.08] bg-[#0f1218] p-3.5">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="text-sm font-bold text-white">{symbol} 结构 K 线与价线叠加</span>
              <RubberSegment
                items={["15m", "1H", "4H", "1D"]}
                value={timeframe}
                onChange={(v) => {
                  setTimeframe(v);
                  onNotify("周期已切换", `${symbol} 已切换至 ${v} 视图`);
                }}
                size="sm"
                trackColor="#08090c"
                thumbColor="#e5a93c"
                activeTextColor="#08090c"
                textColor="#949ba6"
              />
            </div>
            <div className="flex items-center gap-3 font-mono text-[11px]">
              <span className="text-[#14c878]">● OB [{symInfo.ob}]</span>
              <span className="text-sky-400">● FVG [{symInfo.fvg}]</span>
              <span className="text-[#ef455a]">— L4 @{activeStopPrice}</span>
            </div>
          </div>
          <div className={`${zenMode ? "h-[435px]" : "h-[325px]"} overflow-hidden rounded-lg border border-white/[0.08] bg-[#090b0f] transition-all duration-300`}>
            <DeskChart
              candles={symInfo.candles}
              volume
              priceLines={priceLines}
              background="#090b0f"
              text="#949ba6"
              grid="#171b24"
              up="#14c878"
              down="#ef455a"
            />
          </div>
        </div>

        {/* Order Book */}
        <div className="flex flex-col rounded-xl border border-white/[0.08] bg-[#0f1218] p-3">
          <div className="mb-2">
            <RubberSegment
              items={[
                { value: "ob", label: "盘口深度" },
                { value: "tape", label: "实时成交" },
              ]}
              value={bookTab}
              onChange={(v) => setBookTab(v)}
              size="sm"
              equalSlots
              trackColor="#08090c"
              thumbColor="#222735"
              activeTextColor="#eef0f3"
              textColor="#949ba6"
            />
          </div>
          {bookTab === "ob" ? (
            <div className="flex flex-1 flex-col justify-between font-mono text-[11px]">
              <div className="grid grid-cols-3 pb-1 text-[10px] text-[#6b7280]">
                <span>价格</span><span className="text-right">数量</span><span className="text-right">深度</span>
              </div>
              <div className="flex flex-col gap-1">
                {orderAsks.map((a, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setEntryPrice(Number(a.price));
                      onNotify("委托价已填充", `已点击卖盘价位 ${a.price} USDT`);
                    }}
                    className="relative grid w-full grid-cols-3 rounded px-1.5 py-0.5 text-left transition hover:bg-white/[0.06]"
                  >
                    <div className="absolute inset-y-0 right-0 rounded bg-[#ef455a]/15" style={{ width: `${a.depth}%` }} />
                    <span className="relative z-10 text-[#ef455a]">{a.price}</span>
                    <span className="relative z-10 text-right text-slate-200">{a.qty}</span>
                    <span className="relative z-10 text-right text-[#6b7280]">{a.depth}%</span>
                  </button>
                ))}
              </div>
              <div className="my-1.5 flex items-center justify-between border-y border-white/[0.08] py-1.5">
                <strong className="text-sm text-[#14c878]">{symInfo.price.toFixed(dec)}</strong>
                <span className="text-[10.5px] text-[#949ba6]">标记 {symInfo.mark}</span>
              </div>
              <div className="flex flex-col gap-1">
                {orderBids.map((b, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setEntryPrice(Number(b.price));
                      onNotify("委托价已填充", `已点击买盘价位 ${b.price} USDT`);
                    }}
                    className="relative grid w-full grid-cols-3 rounded px-1.5 py-0.5 text-left transition hover:bg-white/[0.06]"
                  >
                    <div className="absolute inset-y-0 right-0 rounded bg-[#14c878]/15" style={{ width: `${b.depth}%` }} />
                    <span className="relative z-10 text-[#14c878]">{b.price}</span>
                    <span className="relative z-10 text-right text-slate-200">{b.qty}</span>
                    <span className="relative z-10 text-right text-[#6b7280]">{b.depth}%</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-1.5 font-mono text-[11px]">
              {Array.from({ length: 10 }).map((_, i) => (
                <div key={i} className="flex justify-between">
                  <span className={i % 2 === 0 ? "text-[#14c878]" : "text-[#ef455a]"}>
                    {(symInfo.price + (i % 3 - 1) * symInfo.step).toFixed(dec)}
                  </span>
                  <span className="text-slate-300">{(0.08 + i * 0.05).toFixed(2)}</span>
                  <span className="text-[#6b7280]">23:2{i}:04</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Order Execution Ticket */}
        <div className="flex flex-col gap-2.5 rounded-xl border border-white/[0.08] bg-[#0f1218] p-3.5">
          <div className="flex items-center justify-between">
            <JellyRadio
              items={["全仓", "逐仓"]}
              value={marginMode}
              onChange={(v) => setMarginMode(v)}
              size="sm"
              chipColor="#161a24"
              activeColor="#e5a93c"
              activeTextColor="#08090c"
              textColor="#949ba6"
            />
            <JellyRadio
              items={["1x", "2x", "3x", "5x"]}
              value={leverage}
              onChange={(v) => setLeverage(v)}
              size="sm"
              chipColor="#161a24"
              activeColor="#e5a93c"
              activeTextColor="#08090c"
              textColor="#949ba6"
            />
          </div>

          <RubberSegment
            items={[
              { value: "buy", label: "买入 / 做多" },
              { value: "sell", label: "卖出 / 做空" },
            ]}
            value={orderSide}
            onChange={(v) => setOrderSide(v)}
            equalSlots
            trackColor="#08090c"
            thumbColor={orderSide === "buy" ? "#14c878" : "#ef455a"}
            activeTextColor="#08090c"
            textColor="#949ba6"
          />

          <div className="flex items-center justify-between text-xs text-[#949ba6]">
            <span>委托价（可左右拖拽）</span>
            <ScrubField
              label=""
              suffix="USDT"
              value={entryPrice}
              min={Number((symInfo.price * 0.92).toFixed(dec))}
              max={Number((symInfo.price * 1.08).toFixed(dec))}
              step={symbol === "SOL/USDT" ? 0.1 : 5}
              size="md"
              className="!w-[165px]"
              accent="#e5a93c"
              chipColor="#161a24"
              onChange={(v) => setEntryPrice(v)}
            />
          </div>

          <div className="flex items-center justify-between text-xs text-[#949ba6]">
            <span>AI 建议仓位</span>
            <ScrubField
              label=""
              suffix="%"
              value={sizePct}
              min={10}
              max={100}
              step={5}
              size="md"
              className="!w-[165px]"
              accent="#14c878"
              chipColor="#161a24"
              onChange={(v) => setSizePct(v)}
            />
          </div>

          <div className="rounded-lg border border-white/[0.08] bg-[#0a0c10] p-2.5">
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="text-[#949ba6]">L4 保护止损（同步左图红线）</span>
              <span className="font-mono font-bold text-[#ef455a]">{activeStopPrice}</span>
            </div>
            <WakeSlider
              min={-250}
              max={250}
              step={symbol === "SOL/USDT" ? 0.2 : 10}
              value={stopOffset}
              onChange={(v) => setStopOffset(v)}
              fillColor="#ef455a"
              crestColor="#fda4af"
              trackColor="#1d222e"
              showValue={false}
              ariaLabel="L4 止损调节"
            />
          </div>

          <div className="mt-auto flex items-center justify-between rounded-md border border-white/[0.06] bg-[#0a0c10] px-2.5 py-1.5 font-mono text-[10.5px] text-[#949ba6]">
            <span>名义 ${(sizePct * 125).toLocaleString()}</span>
            <span className="text-[#14c878]">R:R 1:2.6</span>
            <span className="text-[#e5a93c]">风险 1.1%</span>
          </div>

          <StarBorder
            as="button"
            color={orderSide === "buy" ? "#14c878" : "#ef455a"}
            trailColor={orderSide === "buy" ? "#34d399" : "#fda4af"}
            duration={4.2}
            radius={10}
            thickness={1.4}
            backgroundColor={orderSide === "buy" ? "rgba(20, 200, 120, 0.16)" : "rgba(239, 69, 90, 0.16)"}
            textColor="#ffffff"
            className="!w-full !py-2.5 text-sm !font-bold transition hover:brightness-110"
            onClick={() =>
              onNotify(
                "模拟委托已提交",
                `${symbol} ${marginMode} ${leverage} ${orderSide === "buy" ? "做多" : "做空"} · 价位 ${entryPrice} · 仓位 ${sizePct}% · L4 止损 ${activeStopPrice}`
              )
            }
          >
            提交 Paper {orderSide === "buy" ? "做多" : "做空"}
          </StarBorder>
        </div>
      </div>

      {/* Bottom Positions + 5-Step Trace */}
      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-[1.35fr_1fr]">
        <div className="rounded-xl border border-white/[0.08] bg-[#0f1218] p-3.5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <RubberSegment
              items={[
                { value: "pos", label: "当前持仓 (2)" },
                { value: "ord", label: "挂单 (1)" },
                { value: "rec", label: "对账总线 (0漂移)" },
              ]}
              value={bottomTab}
              onChange={(v) => setBottomTab(v)}
              size="sm"
              trackColor="#08090c"
              thumbColor="#e5a93c"
              activeTextColor="#08090c"
              textColor="#949ba6"
            />
            <FuseButton
              label="撤回挂单"
              undoLabel="撤销"
              doneLabel="已撤单"
              size="sm"
              color="#fda4af"
              background="#261217"
              fuseColor="#ef455a"
              onCommit={() => onNotify("挂单已撤销", "SOL/USDT 限价多单已从模拟引擎撤销")}
            />
          </div>

          {bottomTab === "pos" && (
            <div className="flex flex-col gap-2">
              <SwipeRow
                rowColor="#141821"
                textColor="#eef0f3"
                drawerColor="#0a0c10"
                actions={[
                  { id: "trace-btc", label: "溯源", color: "#e5a93c", onSelect: () => setTracedSym("BTC/USDT") },
                  { id: "close-btc", label: "平仓", color: "#ef455a", onSelect: () => onNotify("平仓演练", "BTC/USDT 平仓已入队") },
                ]}
              >
                <div className="grid w-full grid-cols-4 items-center px-3 font-mono text-xs">
                  <span className="font-sans font-bold text-white">BTC/USDT <span className="text-[#14c878]">多 2x</span></span>
                  <span className="text-[#949ba6]">67,540 → 68,420</span>
                  <span className="text-[#ef455a]">L4 @ 67,180</span>
                  <span className="text-right font-bold text-[#14c878]">+$1,642 (+1.4R)</span>
                </div>
              </SwipeRow>
              <SwipeRow
                rowColor="#141821"
                textColor="#eef0f3"
                drawerColor="#0a0c10"
                actions={[
                  { id: "trace-eth", label: "溯源", color: "#e5a93c", onSelect: () => setTracedSym("ETH/USDT") },
                  { id: "close-eth", label: "平仓", color: "#ef455a", onSelect: () => onNotify("平仓演练", "ETH/USDT 平仓已入队") },
                ]}
              >
                <div className="grid w-full grid-cols-4 items-center px-3 font-mono text-xs">
                  <span className="font-sans font-bold text-white">ETH/USDT <span className="text-[#14c878]">多 1.5x</span></span>
                  <span className="text-[#949ba6]">3,472 → 3,512</span>
                  <span className="text-amber-400">L3 @ 3,425</span>
                  <span className="text-right font-bold text-[#14c878]">+$768 (+0.6R)</span>
                </div>
              </SwipeRow>
            </div>
          )}

          {bottomTab === "ord" && (
            <div className="flex items-center justify-between rounded-lg border border-white/[0.08] bg-[#141821] px-3 py-2.5 font-mono text-xs">
              <span>SOL/USDT 限价多单 · 181.80 · 12.0 SOL</span>
              <span className="text-amber-400">挂单中（操纵限仓 0.5x）</span>
            </div>
          )}

          {bottomTab === "rec" && (
            <div className="flex flex-col gap-1.5 font-mono text-xs text-[#949ba6]">
              <div className="flex justify-between"><span>BTC 持仓：本地 0.4200 vs 交易所 0.4200</span><span className="text-[#14c878]">0 漂移</span></div>
              <div className="flex justify-between"><span>L4 保护单：67,180 vs CEX NEW</span><span className="text-[#14c878]">一致</span></div>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#0f1218] p-3.5">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="text-sm font-bold text-white">{tracedSym} 五步成交溯源</span>
            <span className="font-mono text-[11px] text-[#e5a93c]">左滑持仓行切换</span>
          </div>
          <ThoughtLine
            label={`加载 ${tracedSym} 因果链…`}
            doneLabel={`${tracedSym} 五步溯源已核验（0 漂移）`}
            working={false}
            steps={[
              `1. 信号触发：${tracedSym} 1H OB 与 15M 扫损回收`,
              "2. 策略规则：MTF Sweep v2.5 (min_rr >= 2.2)",
              "3. 跨周期裁决：HTF 4H ALIGNED · 操纵评分通过",
              "4. 四层保护止损：L4 Reduce-Only 交易所单已武装",
              "5. 执行回报：模拟滑点 0.9 bps",
            ]}
            color="#eef0f3"
            glyphColor="#e5a93c"
          />
          <div className="mt-2.5 flex flex-wrap gap-2">
            <CallChip name="dsl_validate" argument="v2.5" status="done" showTimer={false} doneColor="#14c878" />
            <CallChip name="htf_tribunal" argument="ALIGNED" status="done" showTimer={false} doneColor="#e5a93c" />
            <CallChip name="reconcile_bus" argument="0 drift" status="done" showTimer={false} doneColor="#14c878" />
          </div>
        </div>
      </div>
    </div>
  );
}
