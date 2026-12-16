import ELK from "elkjs/lib/elk.bundled.js";
import { type ElkNode } from "elkjs/lib/main";
import { cumulativeGraph } from "./graph";
import type { GraphBoard, GraphEdge, GraphNode } from "./schema";

export type Point = { x: number; y: number };
export type PositionedNode = GraphNode & { x: number; y: number; width: number; height: number };
export type PositionedEdge = GraphEdge & { points: Point[] };
export type BoardLayout = { nodes: PositionedNode[]; edges: PositionedEdge[]; introduced: Map<string, number>; width: number; height: number };

const elk = new ELK();
const clamp = (min: number, value: number, max: number) => Math.min(max, Math.max(min, value));

export async function layoutBoard(board: GraphBoard): Promise<BoardLayout> {
  const cumulative = cumulativeGraph(board);
  const nodes = [...cumulative.nodes.values()];
  const edges = [...cumulative.edges.values()];
  const dimensions = new Map(nodes.map((node) => {
    const longestWord = Math.max(...node.label.split(/\s+/).map((word) => word.length));
    const width = clamp(150, Math.max(node.label.length * 8.2, longestWord * 11) + 52, 226);
    return [node.id, { width, height: node.shape === "diamond" ? 112 : 78 }];
  }));
  const graph: ElkNode = {
    id: "sketchguru-root",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "RIGHT",
      "elk.edgeRouting": "ORTHOGONAL",
      "elk.padding": "[top=64,left=64,bottom=64,right=64]",
      "elk.spacing.nodeNode": "68",
      "elk.spacing.edgeNode": "42",
      "elk.spacing.edgeEdge": "32",
      "elk.layered.spacing.nodeNodeBetweenLayers": "112",
      "elk.layered.spacing.edgeNodeBetweenLayers": "52",
      "elk.layered.nodePlacement.strategy": "NETWORK_SIMPLEX",
      "elk.layered.crossingMinimization.strategy": "LAYER_SWEEP",
      "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
    },
    children: nodes.map((node) => ({ id: node.id, width: dimensions.get(node.id)!.width, height: dimensions.get(node.id)!.height })),
    edges: edges.map((edge) => ({ id: edge.id, sources: [edge.from_id], targets: [edge.to_id] })),
  };
  const result = await elk.layout(graph);
  const positions = new Map((result.children ?? []).map((node) => [node.id, node]));
  const positionedNodes = nodes.map((node) => {
    const position = positions.get(node.id);
    const size = dimensions.get(node.id)!;
    if (!position || position.x === undefined || position.y === undefined) throw new Error(`ELK did not position node ${node.id}`);
    return { ...node, x: position.x, y: position.y, width: size.width, height: size.height };
  });
  const nodeMap = new Map(positionedNodes.map((node) => [node.id, node]));
  const positionedEdges = edges.map((edge) => {
    const routed = result.edges?.find((item) => item.id === edge.id)?.sections?.[0];
    let points: Point[] = routed ? [routed.startPoint, ...(routed.bendPoints ?? []), routed.endPoint] : [];
    if (!points.length) {
      const from = nodeMap.get(edge.from_id)!; const to = nodeMap.get(edge.to_id)!;
      points = [{ x: from.x + from.width / 2, y: from.y + from.height / 2 }, { x: to.x + to.width / 2, y: to.y + to.height / 2 }];
    }
    return { ...edge, points };
  });
  return { nodes: positionedNodes, edges: positionedEdges, introduced: cumulative.introduced, width: result.width ?? 1200, height: result.height ?? 700 };
}
