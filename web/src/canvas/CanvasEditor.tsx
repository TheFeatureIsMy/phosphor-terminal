import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  addEdge,
  useEdgesState,
  useNodesState,
  type Connection,
  type Edge,
  type EdgeTypes,
  type Node,
  type NodeTypes,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { Plus, Save, Send, Sparkles, Trash2 } from "lucide-react";
import { SignalInputNode } from "@/canvas/nodes/SignalInputNode";
import { IndicatorConditionNode } from "@/canvas/nodes/IndicatorConditionNode";
import { FilterNode } from "@/canvas/nodes/FilterNode";
import { PositionSizingNode } from "@/canvas/nodes/PositionSizingNode";
import { RiskPolicyNode } from "@/canvas/nodes/RiskPolicyNode";
import { ExecutionOutputNode } from "@/canvas/nodes/ExecutionOutputNode";
import StructureDefenseNode from "@/canvas/nodes/StructureDefenseNode";
import AccountRiskNode from "@/canvas/nodes/AccountRiskNode";
import MTFGuardNode from "@/canvas/nodes/MTFGuardNode";
import { SentimentNewsNode, TrendingNode, FundingNode, OnchainNode } from "@/canvas/nodes/AltDataNodes";
import { CircuitBreakerNode, StructureSignalNode, AIGrowthNode } from "@/canvas/nodes/PlatformNodes";
import MTFGuardEdge from "@/canvas/edges/MTFGuardEdge";
import { dslToGraph } from "@/canvas/converters/dslToGraph";
import { graphToDsl } from "@/canvas/converters/graphToDsl";
import { useCanvasAIGenerate, useValidateDSL } from "@/lib/hooks";
import { useTheme } from "@/theme/ThemeProvider";
import { cn } from "@/lib/utils";
import "@/canvas/styles/nodes.css";
import "@/canvas/styles/volt-canvas.css";

const nodeTypes: NodeTypes = {
  signalInput: SignalInputNode,
  indicatorCondition: IndicatorConditionNode,
  filter: FilterNode,
  positionSizing: PositionSizingNode,
  riskPolicy: RiskPolicyNode,
  executionOutput: ExecutionOutputNode,
  structureDefense: StructureDefenseNode,
  accountRisk: AccountRiskNode,
  mtfGuard: MTFGuardNode,
  sentimentNews: SentimentNewsNode,
  trending: TrendingNode,
  funding: FundingNode,
  onchain: OnchainNode,
  circuitBreaker: CircuitBreakerNode,
  structureSignal: StructureSignalNode,
  aiGrowth: AIGrowthNode,
};

const edgeTypes: EdgeTypes = {
  mtfGuard: MTFGuardEdge,
};

/* 节点调色板：按三大类自由积木分组，全部接入 DSL 校验与求值器 */
const PALETTE: { type: string; label: string; group: "core" | "alphaloop" | "hotspots"; make: () => Node }[] = [
  {
    type: "signalInput",
    label: "信号输入",
    group: "core",
    make: () => ({
      id: `n_${Date.now()}_sig`,
      type: "signalInput",
      position: { x: 40, y: 220 },
      data: { timeframe: "1d", symbols: ["BTC/USDT"] },
    }),
  },
  {
    type: "indicatorCondition",
    label: "指标条件",
    group: "core",
    make: () => ({
      id: `n_${Date.now()}_ind`,
      type: "indicatorCondition",
      position: { x: 300, y: 100 },
      data: { ruleType: "indicator_threshold", indicator: "rsi", params: { period: 14 }, operator: "<", value: 30 },
    }),
  },
  {
    type: "positionSizing",
    label: "仓位管理",
    group: "core",
    make: () => ({
      id: `n_${Date.now()}_pos`,
      type: "positionSizing",
      position: { x: 560, y: 100 },
      data: { type: "fixed_pct", positionPct: 0.05 },
    }),
  },
  {
    type: "riskPolicy",
    label: "止损风控",
    group: "core",
    make: () => ({
      id: `n_${Date.now()}_risk`,
      type: "riskPolicy",
      position: { x: 560, y: 300 },
      data: { stoploss: -0.05, maxOpenTrades: 3, trailingStop: false },
    }),
  },
  {
    type: "executionOutput",
    label: "执行输出",
    group: "core",
    make: () => ({
      id: `n_${Date.now()}_out`,
      type: "executionOutput",
      position: { x: 820, y: 200 },
      data: { entryLogic: "AND", exitLogic: "AND", schemaVersion: "2.5" },
    }),
  },
  {
    type: "filter",
    label: "庄家评分过滤",
    group: "alphaloop",
    make: () => ({
      id: `n_${Date.now()}_flt`,
      type: "filter",
      position: { x: 300, y: 300 },
      data: { ruleType: "manipulation_score_filter", maxScore: 0.5 },
    }),
  },
  {
    type: "structureDefense",
    label: "结构防御",
    group: "alphaloop",
    make: () => ({
      id: `n_${Date.now()}_struct`,
      type: "structureDefense",
      position: { x: 300, y: 480 },
      data: { structures: ["liquidity_pool", "fvg"], minStructureScore: 70 },
    }),
  },
  {
    type: "structureSignal",
    label: "结构信号",
    group: "alphaloop",
    make: () => ({
      id: `n_${Date.now()}_ssig`,
      type: "structureSignal",
      position: { x: 60, y: 800 },
      data: { ruleType: "structure_signal_filter", structureType: "liquidity_pool", minScore: 70, requireFresh: true },
    }),
  },
  {
    type: "mtfGuard",
    label: "多周期守卫",
    group: "alphaloop",
    make: () => ({
      id: `n_${Date.now()}_mtf`,
      type: "mtfGuard",
      position: { x: 820, y: 480 },
      data: {
        guardId: `guard_${Date.now()}`,
        name: "HTF Guard",
        fastTimeframe: "1h",
        slowTimeframe: "4h",
        sourceNode: "",
        targetNode: "",
        structureType: "fvg",
        shadowWindow: { mode: "shadow", maxFastCandles: 3, allowLowTfTouch: true, allowLowTfUpdateFilledRatio: false },
        violationPolicy: { temporaryViolation: "hold", reclaimPending: "hold", confirmedReclaim: "allow", confirmedBreak: "block" },
      },
    }),
  },
  {
    type: "funding",
    label: "资金费率",
    group: "alphaloop",
    make: () => ({
      id: `n_${Date.now()}_fund`,
      type: "funding",
      position: { x: 1080, y: 480 },
      data: { ruleType: "funding_filter", maxFundingRate: 0.0001, avoidCrowded: true },
    }),
  },
  {
    type: "onchain",
    label: "链上 / 巨鲸",
    group: "alphaloop",
    make: () => ({
      id: `n_${Date.now()}_onch`,
      type: "onchain",
      position: { x: 1080, y: 640 },
      data: { ruleType: "onchain_filter", whaleThreshold: 1000000, requireInflow: false },
    }),
  },
  {
    type: "accountRisk",
    label: "账户风控",
    group: "alphaloop",
    make: () => ({
      id: `n_${Date.now()}_acct`,
      type: "accountRisk",
      position: { x: 560, y: 480 },
      data: { maxDailyLoss: 0.03, maxWeeklyLoss: 0.08, maxConsecutiveLosses: 4 },
    }),
  },
  {
    type: "circuitBreaker",
    label: "熔断保护",
    group: "alphaloop",
    make: () => ({
      id: `n_${Date.now()}_cb`,
      type: "circuitBreaker",
      position: { x: 1080, y: 800 },
      data: { ruleType: "circuit_breaker_filter", blockWhenTripped: true, respectKillSwitch: true },
    }),
  },
  {
    type: "aiGrowth",
    label: "AI 共振",
    group: "alphaloop",
    make: () => ({
      id: `n_${Date.now()}_grow`,
      type: "aiGrowth",
      position: { x: 560, y: 800 },
      data: { ruleType: "ai_growth_filter", mode: "winning_pattern", minConfidence: 0.6 },
    }),
  },
  {
    type: "trending",
    label: "突发热点 / 趋势",
    group: "hotspots",
    make: () => ({
      id: `n_${Date.now()}_trend`,
      type: "trending",
      position: { x: 60, y: 640 },
      data: { ruleType: "news_heat_filter", minHeatScore: 50, keywords: ["ETF", "SOL"] },
    }),
  },
  {
    type: "sentimentNews",
    label: "X / 新闻情绪",
    group: "hotspots",
    make: () => ({
      id: `n_${Date.now()}_sent`,
      type: "sentimentNews",
      position: { x: 60, y: 480 },
      data: { ruleType: "sentiment_filter", source: "combined", minSentiment: 0.1, requirePositive: false },
    }),
  },
];

interface ChatMsg {
  role: "user" | "ai";
  text: string;
}

/* 计算从某节点出发的上游+下游链路（流水追踪） */
function computeFlowPath(nodeId: string, edges: Edge[]): { nodeIds: Set<string>; edgeIds: Set<string> } {
  const nodeIds = new Set<string>([nodeId])
  const edgeIds = new Set<string>()
  // 下游：从该节点出发能到达的
  const downQueue = [nodeId]
  while (downQueue.length) {
    const cur = downQueue.shift()!
    for (const e of edges) {
      if (e.source === cur) {
        edgeIds.add(e.id)
        if (!nodeIds.has(e.target)) { nodeIds.add(e.target); downQueue.push(e.target) }
      }
    }
  }
  // 上游：能到达该节点的
  const upQueue = [nodeId]
  while (upQueue.length) {
    const cur = upQueue.shift()!
    for (const e of edges) {
      if (e.target === cur) {
        edgeIds.add(e.id)
        if (!nodeIds.has(e.source)) { nodeIds.add(e.source); upQueue.push(e.source) }
      }
    }
  }
  return { nodeIds, edgeIds }
}

export function CanvasEditor({
  initialDsl,
  onSave,
  keywordHint,
}: {
  initialDsl: Record<string, unknown> | null;
  onSave?: (dsl: Record<string, unknown>) => void;
  keywordHint?: string | null;
}) {
  const initial = initialDsl ? dslToGraph(initialDsl as never) : { nodes: [], edges: [] };
  const [nodes, setNodes, onNodesChange] = useNodesState(initial.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initial.edges);

  // initialDsl 是异步加载的:mount 时常为 null,数据就绪后才变为真实 DSL。
  // useNodesState 只在 mount 取初值,因此需要在 initialDsl 首次就绪时初始化画布。
  // 用引用比较:仅当换成另一份 DSL(切策略/新版本)时才重置,避免覆盖画布上的编辑。
  const lastDslRef = useRef<unknown>(null);
  const { isDark } = useTheme();
  useEffect(() => {
    if (!initialDsl) return;
    if (lastDslRef.current === initialDsl) return;
    lastDslRef.current = initialDsl;
    const g = dslToGraph(initialDsl as never);
    setNodes(g.nodes);
    setEdges(g.edges);
  }, [initialDsl, setNodes, setEdges]);
  const [showAI, setShowAI] = useState(false);
  const [saveMsg, setSaveMsg] = useState("");
  const [tracedNodeId, setTracedNodeId] = useState<string | null>(null);
  const validate = useValidateDSL();

  // 选中的节点（供 AI 修改）
  const selectedNodes = useMemo(() => nodes.filter((n) => n.selected), [nodes]);

  // 流水追踪：点击节点时高亮上下游链路
  const traced = useMemo(() => {
    if (!tracedNodeId) return null
    return computeFlowPath(tracedNodeId, edges)
  }, [tracedNodeId, edges])

  const tracedNodes = useMemo(() => {
    if (!traced) return nodes
    return nodes.map((n) => ({ ...n, className: traced.nodeIds.has(n.id) ? "flow-traced" : "flow-dimmed" }))
  }, [nodes, traced])

  const tracedEdges = useMemo(() => {
    if (!traced) return edges
    return edges.map((e) => ({
      ...e,
      animated: traced.edgeIds.has(e.id),
      className: traced.edgeIds.has(e.id) ? "flow-traced-edge" : "flow-dimmed-edge",
    }))
  }, [edges, traced])

  const onConnect = useCallback(
    (conn: Connection) =>
      setEdges((eds) =>
        addEdge(
          {
            ...conn,
            id: `e_${conn.source}_${conn.sourceHandle ?? "out"}_${conn.target}_${conn.targetHandle ?? "in"}`,
          },
          eds
        )
      ),
    [setEdges]
  );

  const addNode = (make: () => Node) => {
    setNodes((ns) => {
      const n = make();
      const offset = (ns.length % 6) * 28;
      return [
        ...ns,
        {
          ...n,
          id: `${n.id}_${Math.random().toString(36).slice(2, 6)}`,
          position: { x: n.position.x + offset, y: n.position.y + offset },
        },
      ];
    });
  };

  const deleteSelected = () => {
    const removedIds = new Set(nodes.filter((n) => n.selected).map((n) => n.id));
    setNodes((ns) => ns.filter((n) => !n.selected));
    setEdges((eds) =>
      eds.filter((e) => !e.selected && !removedIds.has(e.source) && !removedIds.has(e.target))
    );
  };

  const handleSave = () => {
    setSaveMsg("");
    const result = graphToDsl(nodes, edges);
    if (!result.dsl) {
      setSaveMsg(`无法保存：${result.errors.map((e) => e.message).join("；")}`);
      return;
    }
    validate.mutate(result.dsl as unknown as Record<string, unknown>, {
      onSuccess: (v) => {
        if (v.valid) {
          onSave?.(result.dsl as unknown as Record<string, unknown>);
          setSaveMsg("已提交保存请求");
        } else {
          const detail = v.errors?.slice(0, 2).map((e) => e.message).join("；");
          setSaveMsg(`DSL 有 ${v.error_count} 个错误，未保存${detail ? `：${detail}` : ""}`);
        }
      },
      onError: (e) => {
        setSaveMsg(`校验请求失败：${e instanceof Error ? e.message : "网络错误"}`);
      },
    });
  };

  return (
    <div className="flex h-full">
      {/* 左侧节点调色板 */}
      <div className="flex w-[176px] shrink-0 flex-col gap-1.5 overflow-y-auto border-r border-border bg-card/95 p-3">
        {/* AI 入口（顶部醒目） */}
        <button
          onClick={() => setShowAI((v) => !v)}
          className={cn(
            "mb-1 flex w-full items-center justify-center gap-2 rounded-lg border px-2.5 py-2.5 text-[12px] font-semibold transition-all",
            showAI
              ? "border-accent bg-accent text-on-accent shadow-card"
              : "border-accent/35 bg-accent-soft text-accent-text hover:bg-accent/20"
          )}
        >
          <Sparkles className="size-4" />
          AI 助手
        </button>
        {keywordHint && (
          <button
            type="button"
            onClick={() =>
              addNode(() => ({
                id: `n_${Date.now()}_hot_${keywordHint}`,
                type: "trending",
                position: { x: 180, y: 420 },
                data: {
                  ruleType: "news_heat_filter",
                  minHeatScore: 55,
                  keywords: [keywordHint],
                },
              }))
            }
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-accent/40 bg-accent-soft px-2 py-1.5 font-mono text-[11px] font-semibold text-accent-text transition hover:bg-accent/20"
          >
            <Plus className="size-3 shrink-0" />
            注入热点 ${keywordHint}
          </button>
        )}
        {(
          [
            { key: "core", label: "基础技术" },
            { key: "alphaloop", label: "自产情报" },
            { key: "hotspots", label: "突发热点 & X" },
          ] as const
        ).map((grp) => (
          <div key={grp.key} className="space-y-1">
            <div className="mb-1 mt-2 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-text-3">
              {grp.label}
            </div>
            {PALETTE.filter((p) => p.group === grp.key).map((p) => (
              <button
                key={p.type}
                onClick={() => addNode(p.make)}
                className="flex w-full items-center gap-2 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-left text-[11.5px] font-medium text-text-2 transition-colors hover:border-accent/50 hover:text-text"
              >
                <Plus className="size-3 shrink-0 text-accent-text" />
                <span className="truncate">{p.label}</span>
              </button>
            ))}
          </div>
        ))}
        <div className="mt-2 border-t border-border pt-2">
          <button
            onClick={deleteSelected}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12px] font-medium text-text-2 transition-colors hover:bg-bear/10 hover:text-bear"
          >
            <Trash2 className="size-3 shrink-0" />
            删除选中
          </button>
        </div>
        <div className="mt-auto space-y-1.5 border-t border-border pt-2">
          <button
            onClick={handleSave}
            disabled={validate.isPending}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-2.5 py-2 text-[12px] font-semibold text-on-accent transition-colors hover:bg-accent-light disabled:opacity-50"
          >
            <Save className="size-3.5" />
            {validate.isPending ? "校验中…" : "保存"}
          </button>
        </div>
        {saveMsg && (
          <div className="rounded-lg border border-accent/25 bg-accent-soft px-2 py-1.5 text-[11px] font-medium text-accent-text">
            {saveMsg}
          </div>
        )}
      </div>

      {/* 画布 */}
      <div className="volt-canvas min-w-0 flex-1 bg-bg">
        <ReactFlow
          nodes={tracedNodes}
          edges={tracedEdges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onNodeClick={(_, node) => setTracedNodeId((cur) => (cur === node.id ? null : node.id))}
          onPaneClick={() => setTracedNodeId(null)}
          fitView
          deleteKeyCode={["Backspace", "Delete"]}
          proOptions={{ hideAttribution: true }}
        >
          <Background variant={BackgroundVariant.Dots} gap={22} size={1} color="var(--border-hover)" />
          <Controls position="bottom-left" />
          <MiniMap
            position="bottom-right"
            pannable
            zoomable
            nodeColor={isDark ? "#2d3548" : "#cbd5e1"}
            maskColor={isDark ? "rgba(7,9,13,0.72)" : "rgba(246,247,249,0.72)"}
          />
        </ReactFlow>
      </div>

      {/* 右侧 AI 对话面板 */}
      {showAI && (
        <AIPanel
          selectedNodes={selectedNodes}
          getCurrentDsl={() => graphToDsl(nodes, edges) as unknown as Record<string, unknown>}
          onGenerated={(dsl) => {
            const g = dslToGraph(dsl as never);
            setNodes(g.nodes);
            setEdges(g.edges);
          }}
        />
      )}
    </div>
  );
}

/* ---------- AI 对话面板（自动继承画布上下文，无多余币种输入框） ---------- */

function AIPanel({
  selectedNodes,
  getCurrentDsl,
  onGenerated,
}: {
  selectedNodes: Node[];
  getCurrentDsl: () => Record<string, unknown>;
  onGenerated: (dsl: Record<string, unknown>) => void;
}) {
  const generate = useCanvasAIGenerate();
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState("");
  const [mode, setMode] = useState<"generate" | "modify">("generate");
  const scrollRef = useRef<HTMLDivElement>(null);
  const selectedCount = selectedNodes.length;

  const send = () => {
    const prompt = input.trim();
    if (!prompt || generate.isPending) return;
    setInput("");
    setMessages((m) => [...m, { role: "user", text: prompt }]);

    const currentDsl = getCurrentDsl();
    const currentSymbols = Array.isArray(currentDsl.symbols) ? currentDsl.symbols.map(String) : [];
    const inferredSymbol = currentSymbols[0] || undefined;

    const selectedSummary =
      mode === "modify" && selectedCount > 0
        ? `（仅围绕当前选中的 ${selectedCount} 个节点进行修改：${selectedNodes
            .map((n) => String((n.data as { label?: string } | undefined)?.label ?? n.type ?? n.id))
            .join("、")}）`
        : "";
    const finalPrompt = mode === "modify" ? `${prompt}${selectedSummary}` : prompt;

    generate.mutate(
      {
        prompt: finalPrompt,
        symbol: inferredSymbol,
        previous_dsl: mode === "modify" ? currentDsl : undefined,
      },
      {
        onSuccess: (res) => {
          const status = res.valid
            ? mode === "modify"
              ? `已基于当前画布完成修改（${res.warning_count} 个提示），节点已实时更新。`
              : `已生成有效策略规则（${res.warning_count} 个提示），已渲染到画布。`
            : `生成的规则包含 ${res.error_count} 项错误（未覆盖当前画布）：${res.errors.map((e) => e.message).join("；")}`;
          setMessages((m) => [...m, { role: "ai", text: status }]);
          if (res.valid) {
            onGenerated(res.dsl);
          }
          setTimeout(() => scrollRef.current?.scrollTo({ top: 99999, behavior: "smooth" }), 50);
        },
        onError: (e) => {
          setMessages((m) => [...m, { role: "ai", text: `生成失败：${e instanceof Error ? e.message : "请重试"}` }]);
        },
      }
    );
  };

  return (
    <div className="flex w-[320px] shrink-0 flex-col border-l border-border bg-card">
      {/* 头部 + 模式切换 */}
      <div className="border-b border-border px-4 py-3">
        <div className="flex items-center gap-2">
          <Sparkles className="size-4 text-accent-text" />
          <span className="text-[13px] font-semibold text-text">AI 策略助手</span>
        </div>
        <div className="mt-2.5 flex gap-1 rounded-full bg-surface p-0.5">
          <button
            type="button"
            onClick={() => setMode("generate")}
            className={cn(
              "flex-1 rounded-full px-2.5 py-1.5 text-[11.5px] font-semibold transition-colors",
              mode === "generate" ? "bg-card text-text shadow-card" : "text-text-3 hover:text-text"
            )}
          >
            重绘策略
          </button>
          <button
            type="button"
            onClick={() => setMode("modify")}
            className={cn(
              "flex-1 rounded-full px-2.5 py-1.5 text-[11.5px] font-semibold transition-colors",
              mode === "modify" ? "bg-card text-text shadow-card" : "text-text-3 hover:text-text"
            )}
          >
            修改当前 {selectedCount > 0 && `(${selectedCount})`}
          </button>
        </div>
      </div>

      {/* 对话流 */}
      <div ref={scrollRef} className="flex-1 space-y-2.5 overflow-y-auto p-3.5">
        {messages.length === 0 && (
          <div className="rounded-xl border border-border bg-surface/60 p-3.5 text-[12px] leading-relaxed text-text-2">
            {mode === "generate" ? (
              <>
                直接描述你想搭建的策略逻辑，AI 会自动沿用当前画布标的池并生成节点：
                <div className="mt-2 rounded-lg border border-border bg-card p-2.5 text-[11.5px] text-text-3">
                  "均线多头排列且 RSI 低于 35 时入场，跌破 60 日线离场，硬止损 -8%"
                </div>
              </>
            ) : (
              <>
                {selectedCount > 0
                  ? `已选中 ${selectedCount} 个节点，直接说明要调整的参数或过滤条件：`
                  : "直接描述想在当前画布基础上微调的内容（也可先点选目标节点）："}
                <div className="mt-2 rounded-lg border border-border bg-card p-2.5 text-[11.5px] text-text-3">
                  "把 RSI 阈值从 30 改成 25，止损收紧到 -5%"
                </div>
              </>
            )}
          </div>
        )}
        {messages.map((m, i) => (
          <div
            key={i}
            className={cn(
              "max-w-[92%] rounded-xl px-3 py-2 text-[12px] leading-relaxed",
              m.role === "user"
                ? "ml-auto bg-ink-cta text-on-ink-cta"
                : "border border-border bg-surface text-text-2"
            )}
          >
            {m.text}
          </div>
        ))}
        {generate.isPending && (
          <div className="rounded-xl border border-border bg-surface px-3 py-2 text-[12px] text-text-3">
            AI 正在同步画布节点…
          </div>
        )}
      </div>

      {/* 简洁输入区（不再出现奇怪的币种选择框） */}
      <div className="border-t border-border p-3">
        <div className="flex items-center gap-1.5 rounded-xl border border-border bg-surface px-2.5 py-1.5 focus-within:border-accent focus-within:bg-card">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) send();
            }}
            placeholder={mode === "modify" ? "输入要修改的参数或规则…" : "描述你想生成的策略逻辑…"}
            className="min-w-0 flex-1 bg-transparent py-1 text-[12.5px] text-text placeholder:text-text-3 outline-none"
          />
          <button
            type="button"
            onClick={send}
            disabled={!input.trim() || generate.isPending}
            aria-label="发送给 AI 策略助手"
            className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-ink-cta text-on-ink-cta transition-colors hover:bg-ink-cta-hover disabled:opacity-35"
          >
            <Send className="size-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}