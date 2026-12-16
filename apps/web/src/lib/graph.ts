import type { Board, GraphBoard, GraphEdge, GraphNode, GraphStep, Impact } from "./schema";

export type CumulativeGraph = {
  nodes: Map<string, GraphNode>;
  edges: Map<string, GraphEdge>;
  introduced: Map<string, number>;
};

export function cumulativeGraph(board: GraphBoard): CumulativeGraph {
  const nodes = new Map<string, GraphNode>();
  const edges = new Map<string, GraphEdge>();
  const introduced = new Map<string, number>();
  board.steps.forEach((step) => {
    step.add_nodes.forEach((node) => { nodes.set(node.id, node); introduced.set(node.id, step.step); });
    step.add_edges.forEach((edge) => { edges.set(edge.id, edge); introduced.set(edge.id, step.step); });
  });
  return { nodes, edges, introduced };
}

export function visibleGraph(board: GraphBoard, activeStep: number) {
  const cumulative = cumulativeGraph(board);
  return {
    nodes: [...cumulative.nodes.values()].filter((node) => (cumulative.introduced.get(node.id) ?? 99) <= activeStep),
    edges: [...cumulative.edges.values()].filter((edge) => (cumulative.introduced.get(edge.id) ?? 99) <= activeStep),
    introduced: cumulative.introduced,
  };
}

export function calculateImpact(board: GraphBoard, nodeId: string): Impact {
  const { nodes, edges } = cumulativeGraph(board);
  const node = nodes.get(nodeId);
  if (!node) throw new Error("Node not found on this board");
  const brokenNodes = new Set([nodeId]);
  const queue = [nodeId];
  while (queue.length) {
    const current = queue.shift()!;
    edges.forEach((edge) => {
      if (edge.from_id === current && !brokenNodes.has(edge.to_id)) {
        brokenNodes.add(edge.to_id);
        queue.push(edge.to_id);
      }
    });
  }
  const brokenEdges = new Set([...edges.values()].filter((edge) => brokenNodes.has(edge.from_id) || brokenNodes.has(edge.to_id)).map((edge) => edge.id));
  const downstream = [...brokenNodes].filter((id) => id !== nodeId);
  const explanation = downstream.length
    ? `Removing ${node.label} interrupts ${brokenEdges.size} connection${brokenEdges.size === 1 ? "" : "s"} and leaves ${downstream.length} downstream concept${downstream.length === 1 ? "" : "s"} without this dependency: ${downstream.map((id) => nodes.get(id)?.label).filter(Boolean).join(", ")}. Restore the node or provide an alternate path to recover the flow.`
    : `${node.label} has no downstream dependents. Removing it deletes ${brokenEdges.size} direct connection${brokenEdges.size === 1 ? "" : "s"}, while later stages retain their other inputs.`;
  return {
    node_id: nodeId, node_label: node.label, broken_node_ids: [...brokenNodes], broken_edge_ids: [...brokenEdges], explanation,
    overlay_step: { step: 1, title: `Without ${node.label}`, caption: explanation, exam_point: "Trace each directed dependency. Every unreachable successor is part of the failure impact.", add_nodes: [], add_edges: [], highlight_ids: [...brokenNodes, ...brokenEdges] },
  };
}

export function deriveDrilldown(parent: Board, nodeId: string): GraphBoard {
  const { nodes, edges } = cumulativeGraph(parent);
  const focus = nodes.get(nodeId);
  if (!focus?.drillable) throw new Error("This node is not marked for drill-down");
  const selected = new Set([nodeId]);
  let changed = true;
  while (changed) {
    changed = false;
    edges.forEach((edge) => {
      if (selected.has(edge.from_id) && !selected.has(edge.to_id)) { selected.add(edge.to_id); changed = true; }
    });
  }
  const steps: GraphStep[] = [];
  parent.steps.forEach((original) => {
    const add_nodes = original.add_nodes.filter((node) => selected.has(node.id));
    const add_edges = original.add_edges.filter((edge) => selected.has(edge.from_id) && selected.has(edge.to_id));
    if (!add_nodes.length && !add_edges.length) return;
    const visible = new Set(steps.flatMap((step) => [...step.add_nodes.map((node) => node.id), ...step.add_edges.map((edge) => edge.id)]));
    add_nodes.forEach((node) => visible.add(node.id));
    add_edges.forEach((edge) => visible.add(edge.id));
    steps.push({ ...original, step: steps.length + 1, add_nodes, add_edges, highlight_ids: original.highlight_ids.filter((id) => visible.has(id)) });
  });
  return { topic: `${parent.topic}: ${focus.label}`.slice(0, 160), level: parent.level, language: parent.language, steps };
}
