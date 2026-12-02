import type { DeskCandle } from "@/components/desk/DeskChart";

export type WorkspaceId = "exec" | "strategy" | "radar" | "risk" | "ai";

export interface SymbolSnapshot {
  pair: string;
  price: number;
  chg: string;
  mark: number;
  funding: string;
  stop: number;
  obPrice: number;
  fvgPrice: number;
  manip: number;
  fsmStage: number; // 0..4
  htf: string;
  ob: string;
  fvg: string;
  liqPool: string;
  step: number;
  radarAxes: { code: string; label: string; score: number; layer: string }[];
  candles: DeskCandle[];
}

export const SYMBOL_DATA: Record<string, SymbolSnapshot> = {
  "BTC/USDT": {
    pair: "BTC/USDT",
    price: 68420.5,
    chg: "+2.14%",
    mark: 68418.2,
    funding: "+0.0100%",
    stop: 67180,
    obPrice: 67550,
    fvgPrice: 67910,
    manip: 28,
    fsmStage: 0,
    htf: "ALIGNED",
    ob: "67,420 - 67,680",
    fvg: "67,820 - 67,960",
    liqPool: "69,400 EQH (+$42M 空头止损)",
    step: 1.5,
    radarAxes: [
      { code: "M1", label: "盘口撒单", score: 22, layer: "L1" },
      { code: "M2", label: "刷量对敲", score: 18, layer: "L1" },
      { code: "M3", label: "插针诱空", score: 31, layer: "L1" },
      { code: "M4", label: "巨鲸集中", score: 26, layer: "L2" },
      { code: "M5", label: "费率偏离", score: 19, layer: "L3" },
      { code: "M6", label: "OI 杠杆", score: 34, layer: "L3" },
      { code: "M7", label: "社交加速", score: 29, layer: "L4" },
      { code: "M8", label: "暗池溢价", score: 15, layer: "L5" },
    ],
    candles: Array.from({ length: 36 }).map((_, i) => {
      const base = 66800 + i * 48 + Math.sin(i * 0.55) * 260;
      const open = Math.round(base);
      const close = Math.round(base + Math.cos(i * 0.7) * 190);
      return {
        time: 1732800000 + i * 3600,
        open,
        high: Math.max(open, close) + 140,
        low: Math.min(open, close) - 130,
        close,
        volume: 120 + (i % 7) * 38,
      };
    }),
  },
  "ETH/USDT": {
    pair: "ETH/USDT",
    price: 3512.8,
    chg: "+1.42%",
    mark: 3511.9,
    funding: "+0.0085%",
    stop: 3425,
    obPrice: 3442,
    fvgPrice: 3476,
    manip: 34,
    fsmStage: 1,
    htf: "ALIGNED",
    ob: "3,430 - 3,455",
    fvg: "3,468 - 3,482",
    liqPool: "3,590 EQH (+$18M 空头止损)",
    step: 0.4,
    radarAxes: [
      { code: "M1", label: "盘口撒单", score: 30, layer: "L1" },
      { code: "M2", label: "刷量对敲", score: 24, layer: "L1" },
      { code: "M3", label: "插针诱空", score: 28, layer: "L1" },
      { code: "M4", label: "巨鲸集中", score: 38, layer: "L2" },
      { code: "M5", label: "费率偏离", score: 22, layer: "L3" },
      { code: "M6", label: "OI 杠杆", score: 42, layer: "L3" },
      { code: "M7", label: "社交加速", score: 35, layer: "L4" },
      { code: "M8", label: "暗池溢价", score: 20, layer: "L5" },
    ],
    candles: Array.from({ length: 36 }).map((_, i) => {
      const base = 3390 + i * 3.5 + Math.sin(i * 0.5) * 18;
      const open = Number(base.toFixed(1));
      const close = Number((base + Math.cos(i * 0.8) * 14).toFixed(1));
      return {
        time: 1732800000 + i * 3600,
        open,
        high: Number((Math.max(open, close) + 10).toFixed(1)),
        low: Number((Math.min(open, close) - 9).toFixed(1)),
        close,
        volume: 420 + (i % 6) * 85,
      };
    }),
  },
  "SOL/USDT": {
    pair: "SOL/USDT",
    price: 184.25,
    chg: "-0.68%",
    mark: 184.18,
    funding: "+0.0310%",
    stop: 179.4,
    obPrice: 179.4,
    fvgPrice: 182.0,
    manip: 74,
    fsmStage: 2,
    htf: "SHADOW_WAIT",
    ob: "178.5 - 180.2",
    fvg: "181.4 - 182.6",
    liqPool: "188.5 EQH (高杠杆密集止损)",
    step: 0.08,
    radarAxes: [
      { code: "M1", label: "盘口撒单", score: 68, layer: "L1" },
      { code: "M2", label: "刷量对敲", score: 54, layer: "L1" },
      { code: "M3", label: "插针诱空", score: 62, layer: "L1" },
      { code: "M4", label: "巨鲸集中", score: 86, layer: "L2" },
      { code: "M5", label: "费率偏离", score: 71, layer: "L3" },
      { code: "M6", label: "OI 杠杆", score: 79, layer: "L3" },
      { code: "M7", label: "社交加速", score: 64, layer: "L4" },
      { code: "M8", label: "暗池溢价", score: 38, layer: "L5" },
    ],
    candles: Array.from({ length: 36 }).map((_, i) => {
      const base = 186 - i * 0.08 + Math.sin(i * 0.65) * 2.1;
      const open = Number(base.toFixed(2));
      const close = Number((base + Math.cos(i * 0.9) * 1.4).toFixed(2));
      return {
        time: 1732800000 + i * 3600,
        open,
        high: Number((Math.max(open, close) + 0.9).toFixed(2)),
        low: Number((Math.min(open, close) - 0.85).toFixed(2)),
        close,
        volume: 980 + (i % 5) * 210,
      };
    }),
  },
};

export const READINESS_GROUPS = [
  {
    group: "一、策略与样本外校验",
    items: [
      { id: "g1", label: "DSL 规则语义与 SHA-256 哈希绑定", metric: "hash 9f3c..a18", done: true },
      { id: "g2", label: "7-Regime 样本外回测 WFE >= 0.60", metric: "实测 0.78", done: true },
      { id: "g3", label: "双边摩擦与滑点压测净收益为正", metric: "侵蚀 -3.4%", done: true },
      { id: "g4", label: "72 小时 Paper 连续模拟无中断", metric: "72.4h PASS", done: true },
    ],
  },
  {
    group: "二、风控与对账护盾",
    items: [
      { id: "g5", label: "L4 交易所 Reduce-Only 保护止损演练", metric: "ACK 142ms", done: true },
      { id: "g6", label: "对账总线连续 24h 零漂移校验", metric: "0 mismatches", done: true },
      { id: "g7", label: "反盲目补仓拦截器（anti_blind_dca）", metric: "已武装", done: true },
      { id: "g8", label: "单一紧急停止端点 /v2/emergency/stop", metric: "200 OK", done: true },
    ],
  },
  {
    group: "三、交易所与多租户安全",
    items: [
      { id: "g9", label: "PostgreSQL RLS 隔离与 HKDF 密钥", metric: "42/47 表强制", done: true },
      { id: "g10", label: "交易所实盘 API IP 白名单绑定", metric: "待绑定 IP", done: false },
      { id: "g11", label: "Live Small 单笔最大风险 1.2% 确认", metric: "待二次确认", done: false },
    ],
  },
];

export const STRATEGY_TRACKS = [
  { id: "t1", name: "BTC MTF Sweep v2.5", state: "PAPER", stageIdx: 4, ret: "+34.8%", dd: "-4.2%", sharpe: "2.41", hash: "9f3c..a18" },
  { id: "t2", name: "ETH OB Pullback", state: "PAPER", stageIdx: 3, ret: "+18.2%", dd: "-3.1%", sharpe: "1.92", hash: "4d8a..71e" },
  { id: "t3", name: "SOL Range MeanRev", state: "BACKTEST", stageIdx: 2, ret: "+6.4%", dd: "-2.8%", sharpe: "1.34", hash: "7b21..09f" },
  { id: "t4", name: "Panic Short Guard", state: "DRAFT", stageIdx: 0, ret: "待测", dd: "—", sharpe: "—", hash: "draft-04" },
];

export const BREAKER_LOGS = [
  { id: "cb1", time: "23:14:02", rule: "SOL 操纵评分 >= 70 软熔断", action: "上限锁定 0.5x", code: "M4_WHALE_INFLOW", active: true },
  { id: "cb2", time: "22:48:19", rule: "DOGE 逆势盲目补仓拦截", action: "拒绝加仓委托", code: "anti_blind_dca_no_choch", active: false },
  { id: "cb3", time: "昨日 04:20", rule: "Binance WS 重连延迟 > 2000ms", action: "暂停高频入场 90s", code: "ws_jitter_guard", active: false },
  { id: "cb4", time: "昨日 01:12", rule: "BTC 滑点预算阈值检验", action: "保持 L4 限价保护", code: "slippage_ok_0.9bps", active: false },
];

export const AGENT_LEADERBOARD = [
  { name: "Structure-Agent", role: "SMC 结构/FVG", winRate: "66.2%", avgR: "+1.42R", weight: 0.88, status: "CORE", thesis: "BTC 1H OB [67,420-67,680] 完成二次回踩吸收，目标指向 69,400 EQH 空头止损池。" },
  { name: "Onchain-Whale-Agent", role: "巨鲸流向/暗池", winRate: "61.5%", avgR: "+1.18R", weight: 0.82, status: "ACTIVE", thesis: "BTC Coinbase 现货负溢价收敛；仅 SOL 链上监测到 Top 10 巨鲸净流入 +$48.2M。" },
  { name: "Risk-Adversary-Agent", role: "对抗风险审计", winRate: "71.0%", avgR: "避险+$4.8k", weight: 0.91, status: "VETO", thesis: "强制 SOL 上限锁定 0.5x，并校验所有仓位 L4 Reduce-Only 在 150ms 内完成挂单回执。" },
  { name: "Social-Sentiment-Agent", role: "X/TG 情绪加速", winRate: "44.1%", avgR: "-0.15R", weight: 0.35, status: "自动降权", thesis: "过去 30 笔高频噪声信号夏普低于 0.6，系统已自动将其决策权重降至 0.35。" },
];

export const SYSTEM_LOOPS = [
  { name: "CommandWorkerLoop", proc: "worker_main.py", beat: "2s ago", status: "done" as const },
  { name: "TradeSyncLoop", proc: "Freqtrade SQLite", beat: "5s ago", status: "done" as const },
  { name: "ProviderHealthScheduler", proc: "8 类适配器", beat: "14s ago", status: "running" as const },
  { name: "BinanceTickerStream", proc: "WS FastTrack", beat: "21ms", status: "done" as const },
  { name: "TenantRuntimeHealthScheduler", proc: "Dedicated Profile", beat: "18s ago", status: "done" as const },
];
