import { convertToExcalidrawElements } from "@excalidraw/excalidraw";
import type { ExcalidrawElementSkeleton } from "@excalidraw/excalidraw/data/transform";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { BoardLayout } from "./elk-layout";
import type { Impact } from "./schema";

const INK = "#263449";
const ACCENT = "#e96f45";
const BROKEN = "#d9485f";

export function compileScene(layout: BoardLayout, activeStep: number, highlightIds: string[], impact?: Impact | null): ExcalidrawElement[] {
  const highlights = new Set(highlightIds);
  const brokenNodes = new Set(impact?.broken_node_ids ?? []);
  const brokenEdges = new Set(impact?.broken_edge_ids ?? []);
  const skeleton: ExcalidrawElementSkeleton[] = [];
  layout.nodes.forEach((node) => {
    if ((layout.introduced.get(node.id) ?? 99) > activeStep) return;
    const active = highlights.has(node.id) || layout.introduced.get(node.id) === activeStep;
    const broken = brokenNodes.has(node.id);
    skeleton.push({
      id: node.id, type: node.shape, x: node.x, y: node.y, width: node.width, height: node.height,
      strokeColor: broken ? BROKEN : active ? ACCENT : INK,
      backgroundColor: broken ? "#fff0f2" : active ? "#fff0e6" : "#fffef9",
      fillStyle: "hachure", roughness: 1, strokeWidth: broken || active ? 2 : 1.5,
      strokeStyle: broken ? "dashed" : "solid", roundness: { type: 3 }, opacity: 100,
      label: { text: node.label, fontSize: 18, textAlign: "center", verticalAlign: "middle" },
    });
  });
  layout.edges.forEach((edge) => {
    if ((layout.introduced.get(edge.id) ?? 99) > activeStep) return;
    const active = highlights.has(edge.id) || layout.introduced.get(edge.id) === activeStep;
    const broken = brokenEdges.has(edge.id);
    const [first, ...rest] = edge.points;
    skeleton.push({
      id: edge.id, type: "arrow", x: first.x, y: first.y,
      points: [[0, 0], ...rest.map((point) => [point.x - first.x, point.y - first.y] as [number, number])],
      start: { id: edge.from_id }, end: { id: edge.to_id },
      strokeColor: broken ? BROKEN : active ? ACCENT : INK,
      backgroundColor: "transparent", fillStyle: "solid", roughness: 1,
      strokeWidth: broken || active ? 2 : 1.5, strokeStyle: broken ? "dashed" : "solid",
      endArrowhead: "arrow", roundness: { type: 2 }, opacity: 100,
      ...(edge.label ? { label: { text: edge.label, fontSize: 14, textAlign: "center", verticalAlign: "middle" } } : {}),
    });
  });
  return convertToExcalidrawElements(skeleton, { regenerateIds: false });
}
