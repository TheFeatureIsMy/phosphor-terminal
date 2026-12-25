import { useRef } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Command } from "cmdk";
import {
  Activity,
  Brain,
  Cpu,
  Flame,
  History,
  LogOut,
  Maximize2,
  Plug,
  Radar,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  TrendingUp,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { logout } from "@/lib/api";
import { MARKET_LIST, useMarketScope } from "@/lib/market";
import { ALL_ROUTES } from "@/lib/nav";
import { useDialogFocus } from "@/lib/useDialogFocus";
import { useZenMode } from "@/lib/zen";
import { cn } from "@/lib/utils";
import { useTheme } from "@/theme/ThemeProvider";

const DEEP_LINKS = [
  { id: "sub-combat", label: "单屏联动作战台", path: "/?tab=combat", group: "作战", icon: TrendingUp },
  { id: "sub-radar", label: "操纵雷达全屏工作台", path: "/radar", group: "作战", icon: Radar },
  { id: "sub-structure", label: "SMC 市场结构 & 多周期矩阵", path: "/?tab=structure", group: "作战", icon: Activity },
  { id: "sub-catalog", label: "全部策略库（筛选 / 排序对比）", path: "/factory?view=catalog", group: "工坊", icon: Cpu },
  { id: "sub-compose", label: "策略工坊（研究与画布）", path: "/factory", group: "工坊", icon: Cpu },
  { id: "sub-groups", label: "多策略组合工作台", path: "/factory?view=groups", group: "工坊", icon: Cpu },
  { id: "sub-backtest", label: "运行账本与模拟进程", path: "/factory?view=runs", group: "工坊", icon: History },
  { id: "sub-evolve", label: "失败归因聚类 & 影子补丁进化", path: "/factory?view=evolve", group: "工坊", icon: Sparkles },
  { id: "sub-readiness", label: "72h 模拟 & 实盘准入检查", path: "/trade?tab=readiness", group: "交易", icon: ShieldCheck },
  { id: "sub-exec", label: "执行调度 & 订单持仓溯源", path: "/trade?tab=execution", group: "交易", icon: Activity },
  { id: "sub-risk", label: "风控红线 / L1-L4 止损 / 熔断", path: "/trade?tab=risk", group: "交易", icon: ShieldAlert },
  { id: "sub-reconcile", label: "对账总线 (StateLease)", path: "/trade?tab=reconcile", group: "交易", icon: Activity },
  { id: "sub-signals", label: "信号中心 & Paper 真实胜率榜", path: "/research?tab=signals", group: "投研", icon: Flame },
  { id: "sub-ai", label: "AI 多 Agent 投研 / 因子 / RAG", path: "/research?tab=ai", group: "投研", icon: Brain },
  { id: "sub-sentiment", label: "市场情绪 & ML 模型训练", path: "/research?tab=sentiment", group: "投研", icon: Brain },
  { id: "sub-conn", label: "数据源 / X / 交易所连接配置", path: "/settings?tab=connections", group: "设置", icon: Plug },
  { id: "sub-workstation", label: "工作站偏好 & 告警规则 / 成员", path: "/settings?tab=workstation", group: "设置", icon: Plug },
];

/** ⌘K 全局命令与动作面板 (cmdk) */
export function CommandPalette({
  open,
  onClose,
  onOpenIgnition,
}: {
  open: boolean;
  onClose: () => void;
  onOpenIgnition?: () => void;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { zenMode, toggleZen } = useZenMode();
  const { market, setMarket } = useMarketScope();
  const { isDark, palette, setPalette, polarity, togglePolarity } = useTheme();
  const panelRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  useDialogFocus(open, panelRef, onClose);

  const itemCls =
    "flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] text-text-2 aria-selected:bg-accent aria-selected:font-semibold aria-selected:text-on-accent";

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduce ? 0.05 : 0.14, ease: "easeOut" }}
          className={cn(
            "fixed inset-0 z-50 flex items-start justify-center px-4 pt-[12vh] backdrop-blur-md",
            isDark ? "bg-black/60" : "bg-slate-900/20"
          )}
          onClick={onClose}
        >
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label="全局命令面板"
            tabIndex={-1}
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.97 }}
            animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.98 }}
            transition={{ duration: reduce ? 0.05 : 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-[600px] outline-none"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="volt-border-card overflow-hidden rounded-[14px] border bg-surface-elevated shadow-modal">
                <Command label="全局命令面板">
                  <div className="relative flex items-center gap-3 border-b border-border px-4 focus-within:bg-surface/40 focus-within:ring-2 focus-within:ring-inset focus-within:ring-accent/40">
                    <span className="font-mono text-[15px] font-bold text-accent-text">❯</span>
                    <Command.Input
                      autoFocus
                      aria-label="搜索工作台、子功能或终端动作"
                      placeholder="搜索工作台、子功能、或终端动作 (如 雷达 / 风控 / 回测 / 切换主题)…"
                      className="h-12 w-full bg-transparent font-mono text-[13.5px] tracking-wide text-text placeholder:text-text-3 focus:outline-none"
                    />
                    <kbd className="rounded-md border border-border bg-surface px-1.5 py-0.5 font-mono text-[11px] text-text-2">
                      ESC
                    </kbd>
                    <span className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-accent to-transparent opacity-60" />
                  </div>
                  <Command.List className="max-h-[420px] overflow-y-auto p-2">
                    <Command.Empty className="py-8 text-center text-[13px] text-text-3">
                      未找到匹配的命令或页面
                    </Command.Empty>

                    <Command.Group
                      heading="即时终端动作"
                      className="px-2 py-1.5 font-mono text-[11px] uppercase tracking-[0.08em] text-text-3"
                    >
                    {onOpenIgnition && (
                      <Command.Item
                        value="打开实盘准入与点火抽屉 live readiness ignition"
                        onSelect={() => {
                          onClose();
                          onOpenIgnition();
                        }}
                        className={itemCls}
                      >
                        <ShieldCheck className="size-4 shrink-0" />
                        <span>打开实盘准入与点火抽屉</span>
                        <span className="ml-auto font-mono text-[11px] opacity-65">抽屉</span>
                      </Command.Item>
                    )}
                    <Command.Item
                      value="切换专注盯盘模式 zen focus mode"
                      onSelect={() => {
                        toggleZen();
                        onClose();
                      }}
                      className={itemCls}
                    >
                      <Maximize2 className="size-4 shrink-0" />
                      <span>{zenMode ? "退出专注盯盘模式 (恢复完整视图)" : "开启专注盯盘模式 (折叠次要指标)"}</span>
                      <span className="ml-auto font-mono text-[11px] opacity-65">Z</span>
                    </Command.Item>
                    <Command.Item
                      value="切换主题 VOLT 电光终端 原始主题 Acid Volt theme volt"
                      onSelect={() => {
                        onClose();
                        setPalette("volt", {
                          clientX: Math.round(window.innerWidth * 0.5),
                          clientY: Math.round(window.innerHeight * 0.34),
                        });
                      }}
                      className={itemCls}
                    >
                      <Sparkles className="size-4 shrink-0" />
                      <span>切换主题：VOLT 电光终端（原始主题）</span>
                      {palette === "volt" && <span className="ml-auto font-mono text-[11px]">当前</span>}
                    </Command.Item>
                    <Command.Item
                      value="切换主题 Cyber Terminal 赛博终端 玻璃 theme cyber"
                      onSelect={() => {
                        onClose();
                        setPalette("cyber", {
                          clientX: Math.round(window.innerWidth * 0.5),
                          clientY: Math.round(window.innerHeight * 0.34),
                        });
                      }}
                      className={itemCls}
                    >
                      <Terminal className="size-4 shrink-0" />
                      <span>切换主题：Cyber Terminal 赛博终端玻璃</span>
                      {palette === "cyber" && <span className="ml-auto font-mono text-[11px]">当前</span>}
                    </Command.Item>
                    <Command.Item
                      value="切换涨跌配色 红涨绿跌 绿涨红跌 A股 polarity color"
                      onSelect={() => {
                        togglePolarity();
                        onClose();
                      }}
                      className={itemCls}
                    >
                      <TrendingUp className="size-4 shrink-0" />
                      <span>切换涨跌配色（当前：{polarity === "cn" ? "红涨绿跌" : "绿涨红跌"}）</span>
                      <span className="ml-auto font-mono text-[11px]">
                        → {polarity === "cn" ? "绿涨红跌" : "红涨绿跌"}
                      </span>
                    </Command.Item>
                    {MARKET_LIST.map((m) => (
                      <Command.Item
                        key={`mkt-${m.id}`}
                        value={`切换市场 ${m.label} ${m.shortLabel} ${m.id}`}
                        onSelect={() => {
                          setMarket(m.id);
                          onClose();
                        }}
                        className={itemCls}
                      >
                        <Activity className="size-4 shrink-0" />
                        <span>切换市场域：{m.label}</span>
                        {market === m.id && <span className="ml-auto font-mono text-[11px]">当前</span>}
                      </Command.Item>
                    ))}
                    <Command.Item
                      value="退出登录 注销账号 切换账号 logout sign out"
                      onSelect={() => {
                        onClose();
                        void logout().then(() => queryClient.clear());
                      }}
                      className={itemCls}
                    >
                      <LogOut className="size-4 shrink-0" />
                      <span>退出当前账号登录</span>
                      <span className="ml-auto font-mono text-[11px] opacity-65">会话</span>
                    </Command.Item>
                  </Command.Group>

                  <Command.Group
                    heading="核心工作台"
                    className="px-2 py-1.5 font-mono text-[11px] uppercase tracking-[0.08em] text-text-3"
                  >
                    {ALL_ROUTES.map((route) => (
                      <Command.Item
                        key={route.id}
                        value={`${route.label} ${route.id} ${route.path}`}
                        onSelect={() => {
                          navigate(route.path);
                          onClose();
                        }}
                        className={itemCls}
                      >
                        <route.icon className="size-4 shrink-0" />
                        <span>{route.label}</span>
                        <span className="ml-2 font-mono text-[11px] opacity-55">{route.path}</span>
                        {route.shortcut && (
                          <span className="ml-auto font-mono text-[11px] opacity-60">
                            ⌘{route.shortcut}
                          </span>
                        )}
                      </Command.Item>
                    ))}
                  </Command.Group>

                  <Command.Group
                    heading="直达子功能模块"
                    className="px-2 py-1.5 font-mono text-[11px] uppercase tracking-[0.08em] text-text-3"
                  >
                    {DEEP_LINKS.map((d) => (
                      <Command.Item
                        key={d.id}
                        value={`${d.label} ${d.group} ${d.path}`}
                        onSelect={() => {
                          navigate(d.path);
                          onClose();
                        }}
                        className={cn(itemCls, "text-[12.5px]")}
                      >
                        <d.icon className="size-3.5 shrink-0" />
                        <span>{d.label}</span>
                        <span className="ml-auto rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[11px] opacity-75">
                          {d.group}
                        </span>
                      </Command.Item>
                    ))}
                  </Command.Group>
                </Command.List>
              </Command>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
