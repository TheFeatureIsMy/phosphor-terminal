import { useMemo } from "react";
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  Position,
  ReactFlow,
  type Edge,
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

export interface AgentNodeData extends Record<string, unknown> {
  nodeId: AgentNodeId;
  title: string;
  roleTag: string;
  status: AgentNodeStatus;
  metric: string;
  accent: string;
  selected: boolean;
  hasIn?: boolean;
  hasOut?: boolean;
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
  standby: { label: "待命", dot: "bg-[#6b7280]", text: "text-[#949ba6]" },
  running: { label: "推理中", dot: "bg-[#e5a93c] animate-pulse", text: "text-[#e5a93c]" },
  done: { label: "已产出", dot: "bg-[#14c878]", text: "text-[#14c878]" },
  error: { label: "异常", dot: "bg-[#ef455a]", text: "text-[#ef455a]" },
  muted: { label: "未启用", dot: "bg-[#4b5563]", text: "text-[#6b7280]" },
};

function AgentDagNode({ data }: NodeProps<Node<AgentNodeData>>) {
  const Icon = ICONS[data.nodeId];
  const st = STATUS_BADGE[data.status];
  const isRunning = data.status === "running";
  const isDone = data.status === "done";
  const isMuted = data.status === "muted";

  return (
    <div
      className={cn(
        "relative w-[220px] cursor-pointer rounded-xl border px-3 py-2.5 backdrop-blur-md transition-all",
        isMuted ? "opacity-45" : "opacity-100",
        data.selected
          ? "border-[#e5a93c] bg-[#141925] shadow-[0_0_24px_rgba(229,169,60,0.28)]"
          : isRunning
          ? "border-[#e5a93c]/70 bg-[#121621] shadow-[0_0_16px_rgba(229,169,60,0.18)]"
          : isDone
          ? "border-[#14c878]/35 bg-[#10141d] hover:border-[#e5a93c]/60"
          : "border-white/[0.1] bg-[#0e121a] hover:border-white/25"
      )}
    >
      {data.hasIn !== false && (
        <Handle
          type="target"
          position={Position.Left}
          style={{
            width: 7,
            height: 7,
            background: isDone ? "#14c878" : isRunning ? "#e5a93c" : "#4b5563",
            border: "1px solid #090b0f",
          }}
        />
      )}

      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className="flex size-6 shrink-0 items-center justify-center rounded-lg border border-white/10"
            style={{ backgroundColor: `${data.accent}1a`, color: data.accent }}
          >
            <Icon className="size-3.5" />
          </div>
          <div className="min-w-0">
            <div className="truncate font-display text-[12px] font-bold text-[#eef0f3]">
              {data.title}
            </div>
            <div className="truncate font-mono text-[9.5px] uppercase tracking-[0.06em] text-[#949ba6]">
              {data.roleTag}
            </div>
          </div>
        </div>

        <span
          className={cn(
            "inline-flex shrink-0 items-center gap-1 rounded-full bg-black/40 px-2 py-0.5 font-mono text-[9.5px] font-semibold",
            st.text
          )}
        >
          <span className={cn("size-1.5 rounded-full", st.dot)} />
          {st.label}
        </span>
      </div>

      <div className="mt-2 truncate rounded-md border border-white/[0.06] bg-[#090b10]/90 px-2 py-1 font-mono text-[10.5px] text-[#cbd5e1]">
        {data.metric}
      </div>

      {data.hasOut !== false && (
        <Handle
          type="source"
          position={Position.Right}
          style={{
            width: 7,
            height: 7,
            background: isDone ? "#14c878" : isRunning ? "#e5a93c" : "#4b5563",
            border: "1px solid #090b0f",
          }}
        />
      )}
    </div>
  );
}

const NODE_TYPES = { agentNode: AgentDagNode };

export function AgentExecutionGraph({
  selectedNodeId,
  onSelectNode,
  nodeSummaries,
}: {
  selectedNodeId: AgentNodeId;
  onSelectNode: (id: AgentNodeId) => void;
  nodeSummaries: Record<AgentNodeId, { status: AgentNodeStatus; metric: string }>;
}) {
  const nodes = useMemo<Node<AgentNodeData>[]>(() => {
    const defs: Array<{
      id: AgentNodeId;
      x: number;
      y: number;
      title: string;
      roleTag: string;
      accent: string;
      hasIn?: boolean;
      hasOut?: boolean;
    }> = [
      { id: "market", x: 10, y: 12, title: "行情与结构分析师", roleTag: "L0 · MARKET", accent: "#38bdf8", hasIn: false },
      { id: "news", x: 10, y: 106, title: "新闻热点 & RAG", roleTag: "L1 · CATALYST", accent: "#a78bfa", hasIn: false },
      { id: "social", x: 10, y: 200, title: "X 舆情与情绪面", roleTag: "L2 · SENTIMENT", accent: "#fb923c", hasIn: false },
      { id: "radar", x: 10, y: 294, title: "5维识庄 & 防骗炮", roleTag: "L3 · GUARDIAN", accent: "#f59e0b", hasIn: false },
      { id: "bull", x: 290, y: 78, title: "Bull 多头研究员", roleTag: "ROUND · LONG THESIS", accent: "#14c878" },
      { id: "bear", x: 290, y: 224, title: "Bear 空头风控官", roleTag: "ROUND · RISK CHALLENGE", accent: "#ef455a" },
      { id: "judge", x: 565, y: 82, title: "主理裁决官 Judge", roleTag: "ARBITER · CONSENSUS", accent: "#e5a93c" },
      { id: "dsl", x: 565, y: 228, title: "四层研报 + DSL 策略", roleTag: "VERDICT · EXECUTABLE", accent: "#14c878", hasOut: false },
    ];

    return defs.map((d) => ({
      id: d.id,
      type: "agentNode",
      position: { x: d.x, y: d.y },
      data: {
        nodeId: d.id,
        title: d.title,
        roleTag: d.roleTag,
        status: nodeSummaries[d.id]?.status ?? "standby",
        metric: nodeSummaries[d.id]?.metric ?? "等待启动推演",
        accent: d.accent,
        selected: selectedNodeId === d.id,
        hasIn: d.hasIn,
        hasOut: d.hasOut,
      },
    }));
  }, [nodeSummaries, selectedNodeId]);

  const edges = useMemo<Edge[]>(() => {
    const pairs: Array<[AgentNodeId, AgentNodeId, string?]> = [
      ["market", "bull"],
      ["market", "bear"],
      ["news", "bull"],
      ["social", "bull"],
      ["radar", "bear"],
      ["news", "bear"],
      ["bull", "judge", "#14c878"],
      ["bear", "judge", "#ef455a"],
      ["judge", "dsl", "#e5a93c"],
    ];

    return pairs.map(([source, target, customColor]) => {
      const srcStatus = nodeSummaries[source]?.status ?? "standby";
      const tgtStatus = nodeSummaries[target]?.status ?? "standby";
      const isLive = srcStatus === "running" || tgtStatus === "running";
      const isDone = srcStatus === "done" && (tgtStatus === "done" || tgtStatus === "running");
      const isSelected = selectedNodeId === source || selectedNodeId === target;
      const stroke = isLive
        ? "#e5a93c"
        : isDone
        ? customColor ?? "#14c878"
        : isSelected
        ? "rgba(229,169,60,0.55)"
        : "rgba(148,155,166,0.22)";

      return {
        id: `${source}->${target}`,
        source,
        target,
        type: "smoothstep",
        animated: isLive || isDone,
        style: {
          stroke,
          strokeWidth: isLive || isSelected ? 2.2 : 1.5,
          opacity: srcStatus === "muted" || tgtStatus === "muted" ? 0.25 : 0.95,
        },
      };
    });
  }, [nodeSummaries, selectedNodeId]);

  return (
    <div className="relative h-[388px] w-full overflow-hidden rounded-xl border border-white/[0.08] bg-[#080a0f]">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        onNodeClick={(_, node) => onSelectNode(node.id as AgentNodeId)}
        nodesDraggable={false}
        nodesConnectable={false}
        zoomOnScroll={false}
        preventScrolling={false}
        panOnDrag
        fitView
        fitViewOptions={{ padding: 0.14 }}
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} gap={18} size={1} color="rgba(229,169,60,0.16)" />
        <Controls
          showInteractive={false}
          className="!border-white/10 !bg-[#10141d] [&>button]:!border-white/10 [&>button]:!bg-[#10141d] [&>button]:!fill-[#949ba6] hover:[&>button]:!fill-[#e5a93c]"
        />
      </ReactFlow>
    </div>
  );
}
