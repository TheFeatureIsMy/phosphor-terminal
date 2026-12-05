import { useMemo } from "react";
import {
  Background,
  BackgroundVariant,
  BaseEdge,
  Controls,
  EdgeLabelRenderer,
  getBezierPath,
  Handle,
  Position,
  ReactFlow,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  Activity,
  Code2,
  MessageSquareText,
  Newspaper,
  Scale,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { useTheme } from "@/theme/ThemeProvider";
import { cn } from "@/lib/utils";

export type AgentNodeId =
  | "market"
  | "news"
  | "social"
  | "radar"
  | "bull"
  | "bear"
  | "judge"
  | "dsl";

export type AgentNodeStatus = "standby" | "running" | "done" | "error" | "muted";
export type ReasoningStageFilter = "all" | "evidence" | "debate" | "verdict";

export interface AgentNodeSummary {
  status: AgentNodeStatus;
  metric: string;
  stance?: "bullish" | "bearish" | "cautious" | "neutral";
  confidence?: number;
}

export interface AgentNodeData extends Record<string, unknown> {
  nodeId: AgentNodeId;
  stage: Exclude<ReasoningStageFilter, "all">;
  title: string;
  roleTag: string;
  status: AgentNodeStatus;
  metric: string;
  stance?: "bullish" | "bearish" | "cautious" | "neutral";
  confidence?: number;
  accent: string;
  selected: boolean;
  dimmed: boolean;
  hasIn?: boolean;
  hasOut?: boolean;
}

export interface SignalEdgeData extends Record<string, unknown> {
  flowActive: boolean;
  focused: boolean;
  dimmed: boolean;
  stroke: string;
  signalLabel?: string;
}

const ICONS: Record<AgentNodeId, typeof Activity> = {
  market: Activity,
  news: Newspaper,
  social: MessageSquareText,
  radar: ShieldAlert,
  bull: TrendingUp,
  bear: TrendingDown,
  judge: Scale,
  dsl: Code2,
};

const STATUS_BADGE: Record<AgentNodeStatus, { label: string; dot: string; text: string }> = {
  standby: { label: "待命", dot: "bg-text-3", text: "text-text-2" },
  running: { label: "推演中", dot: "bg-accent animate-pulse", text: "text-accent-text" },
  done: { label: "已产出", dot: "bg-bull", text: "text-bull" },
  error: { label: "异常", dot: "bg-bear", text: "text-bear" },
  muted: { label: "未启用", dot: "bg-text-3/60", text: "text-text-3" },
};

const STANCE_PILL: Record<NonNullable<AgentNodeSummary["stance"]>, { label: string; cls: string }> = {
  bullish: { label: "看多", cls: "border-bull/35 bg-bull/12 text-bull" },
  bearish: { label: "看空", cls: "border-bear/35 bg-bear/12 text-bear" },
  cautious: { label: "谨慎", cls: "border-accent/35 bg-accent-soft text-accent-text" },
  neutral: { label: "中性", cls: "border-border bg-surface text-text-2" },
};

function SignalFlowEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
}: EdgeProps<Edge<SignalEdgeData>>) {
  const [edgePath, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    curvature: 0.34,
  });

  const stroke = data?.stroke ?? "rgba(148,155,166,0.28)";
  const flowActive = Boolean(data?.flowActive);
  const focused = Boolean(data?.focused);
  const dimmed = Boolean(data?.dimmed);

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        style={{
          stroke,
          strokeWidth: focused ? 2.5 : flowActive ? 1.9 : 1.35,
          opacity: dimmed ? 0.18 : 0.94,
          strokeDasharray: flowActive && !focused ? "5 4" : undefined,
        }}
      />
      {(flowActive || focused) && !dimmed && (
        <circle r={focused ? 3.6 : 2.8} fill={stroke} opacity={0.95}>
          <animateMotion dur={focused ? "1.45s" : "2.2s"} repeatCount="indefinite" path={edgePath} />
        </circle>
      )}
      {focused && data?.signalLabel && !dimmed && (
        <EdgeLabelRenderer>
          <div
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
            }}
            className="pointer-events-none absolute rounded-full border border-border bg-card/95 px-2 py-0.5 font-mono text-[9.5px] font-medium text-text shadow-card"
          >
            {data.signalLabel}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

function AgentDagNode({ data }: NodeProps<Node<AgentNodeData>>) {
  const { isDark } = useTheme();
  const Icon = ICONS[data.nodeId];
  const st = STATUS_BADGE[data.status];
  const stanceMeta = data.stance ? STANCE_PILL[data.stance] : null;
  const isRunning = data.status === "running";
  const isDone = data.status === "done";
  const isMuted = data.status === "muted";
  const confPct =
    typeof data.confidence === "number" && !Number.isNaN(data.confidence)
      ? Math.round(Math.max(0, Math.min(1, data.confidence)) * 100)
      : null;

  return (
    <div
      className={cn(
        "relative w-[240px] cursor-pointer rounded-xl border px-3 py-2.5 backdrop-blur-md transition-all duration-200",
        isMuted ? "opacity-40" : data.dimmed ? "opacity-55" : "opacity-100",
        data.selected
          ? "border-accent bg-card shadow-elevated ring-2 ring-accent/25"
          : isRunning
          ? "border-accent/70 bg-card shadow-card"
          : isDone
          ? "border-bull/40 bg-card shadow-card hover:border-accent/65"
          : "border-border bg-card shadow-card hover:border-border-hover"
      )}
    >
      {data.hasIn !== false && (
        <Handle
          type="target"
          position={Position.Left}
          style={{
            width: 8,
            height: 8,
            background: isDone ? "var(--bull)" : isRunning ? "var(--accent)" : "var(--text-3)",
            border: `1.5px solid ${isDark ? "#090b0f" : "#ffffff"}`,
          }}
        />
      )}

      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <div
            className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-border"
            style={{ backgroundColor: `${data.accent}1f`, color: data.accent }}
          >
            <Icon className="size-3.5" />
          </div>
          <div className="min-w-0">
            <div className="truncate font-display text-[12px] font-bold text-text">
              {data.title}
            </div>
            <div className="truncate font-mono text-[9.5px] uppercase tracking-[0.06em] text-text-2">
              {data.roleTag}
            </div>
          </div>
        </div>

        <span
          className={cn(
            "inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-surface px-2 py-0.5 font-mono text-[9.5px] font-semibold",
            st.text
          )}
        >
          <span className={cn("size-1.5 rounded-full", st.dot)} />
          {st.label}
        </span>
      </div>

      <div className="mt-2 min-h-[34px] rounded-md border border-border bg-surface px-2 py-1.5 font-sans text-[11px] leading-[1.35] text-text-2 line-clamp-2">
        {data.metric}
      </div>

      {(stanceMeta || confPct !== null) && (
        <div className="mt-2 flex items-center justify-between gap-2">
          {stanceMeta ? (
            <span className={cn("rounded border px-1.5 py-0.5 font-mono text-[9.5px] font-semibold", stanceMeta.cls)}>
              {stanceMeta.label}
            </span>
          ) : (
            <span />
          )}
          {confPct !== null && (
            <div className="flex min-w-0 flex-1 items-center justify-end gap-1.5">
              <div className="h-1.5 w-16 overflow-hidden rounded-full bg-surface">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{ width: `${Math.max(6, confPct)}%`, backgroundColor: data.accent }}
                />
              </div>
              <span className="tnum font-mono text-[10px] font-semibold text-text">
                {confPct}%
              </span>
            </div>
          )}
        </div>
      )}

      {data.hasOut !== false && (
        <Handle
          type="source"
          position={Position.Right}
          style={{
            width: 8,
            height: 8,
            background: isDone ? "var(--bull)" : isRunning ? "var(--accent)" : "var(--text-3)",
            border: `1.5px solid ${isDark ? "#090b0f" : "#ffffff"}`,
          }}
        />
      )}
    </div>
  );
}

const NODE_TYPES = { agentNode: AgentDagNode };
const EDGE_TYPES = { signalFlow: SignalFlowEdge };

const EDGE_DEFS: Array<[AgentNodeId, AgentNodeId, string, string]> = [
  ["market", "bull", "#38bdf8", "结构多头锚点"],
  ["market", "bear", "#38bdf8", "阻力量价背离"],
  ["news", "bull", "#a78bfa", "事件正催化"],
  ["social", "bull", "#fb923c", "情绪动能"],
  ["radar", "bear", "#f59e0b", "风控审计边界"],
  ["news", "bear", "#a78bfa", "潜在黑天鹅"],
  ["bull", "judge", "#14c878", "多头立论"],
  ["bear", "judge", "#ef455a", "空头反证"],
  ["judge", "dsl", "#e5a93c", "裁决转策略"],
];

export function AgentExecutionGraph({
  selectedNodeId,
  onSelectNode,
  nodeSummaries,
  stageFilter = "all",
}: {
  selectedNodeId: AgentNodeId;
  onSelectNode: (id: AgentNodeId) => void;
  nodeSummaries: Record<AgentNodeId, AgentNodeSummary>;
  stageFilter?: ReasoningStageFilter;
}) {
  const connectedNodes = useMemo(() => {
    const related = new Set<AgentNodeId>([selectedNodeId]);
    for (const [src, tgt] of EDGE_DEFS) {
      if (src === selectedNodeId) related.add(tgt);
      if (tgt === selectedNodeId) related.add(src);
    }
    return related;
  }, [selectedNodeId]);

  const nodes = useMemo<Node<AgentNodeData>[]>(() => {
    const defs: Array<{
      id: AgentNodeId;
      stage: Exclude<ReasoningStageFilter, "all">;
      x: number;
      y: number;
      title: string;
      roleTag: string;
      accent: string;
      hasIn?: boolean;
      hasOut?: boolean;
    }> = [
      { id: "market", stage: "evidence", x: 12, y: 10, title: "行情与结构分析师", roleTag: "L0 · MARKET", accent: "#38bdf8", hasIn: false },
      { id: "news", stage: "evidence", x: 12, y: 128, title: "新闻热点 & RAG", roleTag: "L1 · CATALYST", accent: "#a78bfa", hasIn: false },
      { id: "social", stage: "evidence", x: 12, y: 246, title: "X 舆情与情绪面", roleTag: "L2 · SENTIMENT", accent: "#fb923c", hasIn: false },
      { id: "radar", stage: "evidence", x: 12, y: 364, title: "5维识庄 & 防骗炮", roleTag: "L3 · GUARDIAN", accent: "#f59e0b", hasIn: false },
      { id: "bull", stage: "debate", x: 318, y: 92, title: "Bull 多头研究员", roleTag: "DEBATE · LONG", accent: "#14c878" },
      { id: "bear", stage: "debate", x: 318, y: 274, title: "Bear 空头风控官", roleTag: "DEBATE · RISK", accent: "#ef455a" },
      { id: "judge", stage: "verdict", x: 622, y: 96, title: "主理裁决官 Judge", roleTag: "ARBITER · CONSENSUS", accent: "#e5a93c" },
      { id: "dsl", stage: "verdict", x: 622, y: 278, title: "四层研报 + 策略规则", roleTag: "VERDICT · RULES v2.5", accent: "#14c878", hasOut: false },
    ];

    return defs.map((d) => {
      const summary = nodeSummaries[d.id];
      const stageDimmed = stageFilter !== "all" && d.stage !== stageFilter;
      const focusDimmed = stageFilter === "all" && !connectedNodes.has(d.id);
      return {
        id: d.id,
        type: "agentNode",
        position: { x: d.x, y: d.y },
        data: {
          nodeId: d.id,
          stage: d.stage,
          title: d.title,
          roleTag: d.roleTag,
          status: summary?.status ?? "standby",
          metric: summary?.metric ?? "等待启动推演",
          stance: summary?.stance,
          confidence: summary?.confidence,
          accent: d.accent,
          selected: selectedNodeId === d.id,
          dimmed: stageDimmed || focusDimmed,
          hasIn: d.hasIn,
          hasOut: d.hasOut,
        },
      };
    });
  }, [nodeSummaries, selectedNodeId, stageFilter, connectedNodes]);

  const edges = useMemo<Edge<SignalEdgeData>[]>(() => {
    return EDGE_DEFS.map(([source, target, customColor, signalLabel]) => {
      const srcStatus = nodeSummaries[source]?.status ?? "standby";
      const tgtStatus = nodeSummaries[target]?.status ?? "standby";
      const isLive = srcStatus === "running" || tgtStatus === "running";
      const isDone = srcStatus === "done" && (tgtStatus === "done" || tgtStatus === "running");
      const isFocused = selectedNodeId === source || selectedNodeId === target;
      const stageMatches =
        stageFilter === "all" ||
        (stageFilter === "evidence" && ["market", "news", "social", "radar"].includes(source)) ||
        (stageFilter === "debate" && (source === "bull" || source === "bear" || target === "bull" || target === "bear")) ||
        (stageFilter === "verdict" && (source === "judge" || target === "judge" || target === "dsl"));

      const dimmed =
        srcStatus === "muted" ||
        tgtStatus === "muted" ||
        (stageFilter !== "all" ? !stageMatches : !isFocused);

      const stroke = isLive
        ? "#e5a93c"
        : isFocused
        ? customColor
        : isDone
        ? customColor
        : "rgba(148,155,166,0.34)";

      return {
        id: `${source}->${target}`,
        source,
        target,
        type: "signalFlow",
        data: {
          flowActive: isLive || isDone,
          focused: isFocused,
          dimmed,
          stroke,
          signalLabel,
        },
      };
    });
  }, [nodeSummaries, selectedNodeId, stageFilter]);

  const { isDark } = useTheme();
  return (
    <div
      className="relative h-[476px] w-full overflow-hidden rounded-xl border border-border bg-bg"
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        edgeTypes={EDGE_TYPES}
        onNodeClick={(_, node) => onSelectNode(node.id as AgentNodeId)}
        nodesDraggable={false}
        nodesConnectable={false}
        zoomOnScroll={false}
        preventScrolling={false}
        panOnDrag
        fitView
        fitViewOptions={{ padding: 0.12 }}
        proOptions={{ hideAttribution: true }}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={18}
          size={1}
          color={isDark ? "rgba(229,169,60,0.16)" : "rgba(15,23,42,0.12)"}
        />
        <Controls
          showInteractive={false}
          className="!border-border !bg-card [&>button]:!border-border [&>button]:!bg-card [&>button]:!fill-text-2 hover:[&>button]:!fill-accent-text"
        />
      </ReactFlow>
    </div>
  );
}
