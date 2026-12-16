"use client";
import type { Board, Impact } from "./schema";
import type { BoardLayout } from "./elk-layout";

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a"); anchor.href = url; anchor.download = filename; anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const safeName = (topic: string) => topic.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70) || "sketchguru-board";

export function revisionMarkdown(board: Board) {
  const lines = [`# ${board.topic}`, "", `Level: ${board.level} · ${board.steps.length} visual steps`, "", "> SketchGuru revision pack — diagram steps, plain-language walkthrough, Hinglish analogies, and exam points.", ""];
  board.steps.forEach((step) => {
    lines.push(`## ${step.step}. ${step.title}`, "", step.caption, "");
    if (step.hinglish_analogy) lines.push(`**Hinglish analogy:** ${step.hinglish_analogy}`, "");
    if (step.exam_point) lines.push(`**Exam answer:** ${step.exam_point}`, "");
    const added = [...step.add_nodes.map((node) => node.label), ...step.add_edges.map((edge) => edge.label).filter(Boolean)];
    if (added.length) lines.push(`**Diagram additions:** ${added.join(" · ")}`, "");
  });
  lines.push("## Rapid exam checklist", "", ...board.steps.map((step) => `- [ ] Step ${step.step}: ${step.exam_point ?? step.title}`), "", "Exported from SketchGuru. Layout is deterministic; conceptual content remains editable in Excalidraw.");
  return lines.join("\n");
}
export function exportMarkdown(board: Board) { download(new Blob([revisionMarkdown(board)], { type: "text/markdown;charset=utf-8" }), `${safeName(board.topic)}-revision.md`); }

export async function exportScene(board: Board, layout: BoardLayout, activeStep: number, impact: Impact | null, format: "excalidraw" | "svg" | "png") {
  const [excalidraw, compiler] = await Promise.all([import("@excalidraw/excalidraw"), import("./excalidraw-compiler")]);
  const highlights = board.steps[activeStep - 1]?.highlight_ids ?? [];
  const elements = compiler.compileScene(layout, activeStep, highlights, impact);
  const appState = { viewBackgroundColor: "#fbfaf4", exportBackground: true, exportWithDarkMode: false };
  if (format === "excalidraw") {
    const scene = JSON.stringify({ type: "excalidraw", version: 2, source: "https://sketchguru.local", elements, appState, files: {} }, null, 2);
    download(new Blob([scene], { type: "application/json" }), `${safeName(board.topic)}.excalidraw`);
    return;
  }
  if (format === "svg") {
    const svg = await excalidraw.exportToSvg({ elements, appState, files: null, exportPadding: 32 });
    download(new Blob([svg.outerHTML], { type: "image/svg+xml;charset=utf-8" }), `${safeName(board.topic)}.svg`);
    return;
  }
  const blob = await excalidraw.exportToBlob({ elements, appState, files: null, mimeType: "image/png", exportPadding: 32, quality: 1 });
  download(blob, `${safeName(board.topic)}.png`);
}
