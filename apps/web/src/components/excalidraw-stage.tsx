"use client";
import { useEffect, useMemo, useRef } from "react";
import { Excalidraw } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import "@excalidraw/excalidraw/index.css";
import { compileScene } from "../lib/excalidraw-compiler";
import type { BoardLayout } from "../lib/elk-layout";
import type { Impact } from "../lib/schema";

type Props = { layout: BoardLayout; activeStep: number; highlightIds: string[]; impact: Impact | null; onSelectNode: (id: string) => void };
export default function ExcalidrawStage({ layout, activeStep, highlightIds, impact, onSelectNode }: Props) {
  const apiRef = useRef<ExcalidrawImperativeAPI | null>(null);
  const lastSelected = useRef("");
  const elements = useMemo(() => compileScene(layout, activeStep, highlightIds, impact), [layout, activeStep, highlightIds, impact]);
  const nodeIds = useMemo(() => new Set(layout.nodes.map((node) => node.id)), [layout]);
  useEffect(() => { apiRef.current?.updateScene({ elements }); }, [elements]);
  return (
    <div className="excalidraw-host" aria-label="Interactive hand-drawn concept flowchart">
      <Excalidraw
        excalidrawAPI={(api) => { apiRef.current = api; window.setTimeout(() => api.scrollToContent(elements), 50); }}
        initialData={{ elements, appState: { viewBackgroundColor: "#fbfaf4" }, scrollToContent: true }}
        onChange={(_, appState) => {
          const selected = Object.keys(appState.selectedElementIds).find((id) => appState.selectedElementIds[id] && nodeIds.has(id)) ?? "";
          if (selected && selected !== lastSelected.current) { lastSelected.current = selected; onSelectNode(selected); }
          if (!selected) lastSelected.current = "";
        }}
        onPointerDown={() => { lastSelected.current = ""; }}
        zenModeEnabled
        viewModeEnabled
        gridModeEnabled={false}
        theme="light"
        autoFocus={false}
        UIOptions={{ canvasActions: { changeViewBackgroundColor: false, clearCanvas: false, export: false, loadScene: false, saveToActiveFile: false, saveAsImage: false, toggleTheme: false } }}
      />
    </div>
  );
}
