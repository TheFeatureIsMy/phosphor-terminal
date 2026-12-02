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

export interface QuantNodeData extends Record<string, unknown> {
  kind: string;
  title: string;
  subtitle: string;
  tone: "amber" | "mint" | "crimson" | "blue";
  dsl: string;
}

const TONE_MAP = {
  amber: "border-[#e5a93c]/60 text-[#e5a93c]",
  mint: "border-[#14c878]/50 text-[#14c878]",
  crimson: "border-[#ef455a]/60 text-[#ef455a]",
  blue: "border-sky-400/50 text-sky-400",
};

function QuantFlowNode({ data, selected }: NodeProps<Node<QuantNodeData>>) {
  return (
    <div
      className={`min-w-[178px] rounded-lg border bg-[#0f1218] px-3 py-2.5 shadow-lg transition ${
        selected
          ? "border-[#e5a93c] ring-2 ring-[#e5a93c]/25"
          : "border-white/15 hover:border-white/30"
      }`}
    >
      <Handle type="target" position={Position.Left} className="!h-2.5 !w-2.5 !border-[#08090c] !bg-[#e5a93c]" />
      <div className={`font-mono text-[10px] font-bold ${TONE_MAP[data.tone].split(" ")[1]}`}>
        {data.kind}
      </div>
      <div className="mt-0.5 text-xs font-semibold text-white">{data.title}</div>
      <div className="mt-1 font-mono text-[10.5px] text-[#949ba6]">{data.subtitle}</div>
      <Handle type="source" position={Position.Right} className="!h-2.5 !w-2.5 !border-[#08090c] !bg-[#14c878]" />
    </div>
  );
}

export const INITIAL_FLOW_NODES: Node<QuantNodeData>[] = [
  {
    id: "sig",
    type: "quantNode",
    position: { x: 24, y: 92 },
    data: {
      kind: "SIG · 信号源",
      title: "1H OB + 15M Sweep",
      subtitle: "timeframes: [4h, 1h, 15m]",
      tone: "blue",
      dsl: '{\n  "id": "sig_mtf_sweep",\n  "kind": "signal_source",\n  "timeframes": ["4h", "1h", "15m"],\n  "require_liquidity_sweep": true\n}',
    },
  },
  {
    id: "flt",
    type: "quantNode",
    position: { x: 255, y: 26 },
    data: {
      kind: "FLT · 跨周期裁决庭",
      title: "HTF Tribunal Guard",
      subtitle: "allow: ALIGNED | shadow: 12b",
      tone: "mint",
      dsl: '{\n  "id": "flt_htf_tribunal",\n  "kind": "htf_guard",\n  "allow_states": ["ALIGNED", "DEGRADED"],\n  "shadow_window_bars": 12\n}',
    },
  },
  {
    id: "rsk",
    type: "quantNode",
    position: { x: 255, y: 162 },
    data: {
      kind: "RSK · 操纵防火墙",
      title: "Manipulation M1-M8",
      subtitle: "hard >= 82 | cap >= 70 -> 0.5x",
      tone: "amber",
      dsl: '{\n  "id": "rsk_manip_firewall",\n  "kind": "manipulation_guard",\n  "hard_block_score": 82,\n  "soft_cap_factor": 0.5\n}',
    },
  },
  {
    id: "exe",
    type: "quantNode",
    position: { x: 495, y: 92 },
    data: {
      kind: "EXE · 四层护盾执行",
      title: "4-Layer Stop + Paper",
      subtitle: "L4 Reduce-Only · min_rr >= 2.2",
      tone: "crimson",
      dsl: '{\n  "id": "exe_4layer",\n  "kind": "execution_policy",\n  "stop_layers": ["L1_RAW", "L2_LKG", "L3_SECURE", "L4_EXCHANGE"],\n  "min_rr": 2.2,\n  "mode": "paper"\n}',
    },
  },
];

const INITIAL_EDGES: Edge[] = [
  { id: "e-sig-flt", source: "sig", target: "flt", animated: true, style: { stroke: "#60a5fa", strokeWidth: 1.8 } },
  { id: "e-sig-rsk", source: "sig", target: "rsk", animated: true, style: { stroke: "#e5a93c", strokeWidth: 1.8 } },
  { id: "e-flt-exe", source: "flt", target: "exe", animated: true, style: { stroke: "#14c878", strokeWidth: 1.8 } },
  { id: "e-rsk-exe", source: "rsk", target: "exe", animated: true, style: { stroke: "#ef455a", strokeWidth: 1.8 } },
];

export function StrategyFlowCanvas({
  onSelectNode,
}: {
  onSelectNode: (node: QuantNodeData) => void;
}) {
  const nodeTypes = useMemo(() => ({ quantNode: QuantFlowNode }), []);

  return (
    <div className="h-[310px] w-full overflow-hidden rounded-xl border border-white/[0.08] bg-[#080a0e]">
      <ReactFlow
        defaultNodes={INITIAL_FLOW_NODES}
        defaultEdges={INITIAL_EDGES}
        nodeTypes={nodeTypes}
        fitView
        fitViewOptions={{ padding: 0.24 }}
        proOptions={{ hideAttribution: true }}
        onNodeClick={(_, node) => onSelectNode(node.data)}
        colorMode="dark"
      >
        <Background variant={BackgroundVariant.Dots} gap={18} size={1} color="#262b36" />
        <Controls className="!border-white/10 !bg-[#12151d]" />
      </ReactFlow>
    </div>
  );
}
