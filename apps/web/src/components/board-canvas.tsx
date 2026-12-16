"use client";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { layoutBoard, type BoardLayout } from "../lib/elk-layout";
import type { Board, Impact } from "../lib/schema";

const Stage = dynamic(() => import("./excalidraw-stage"), { ssr: false, loading: () => <CanvasLoading label="Loading hand-drawn renderer" /> });
function CanvasLoading({ label }: { label: string }) {
  return <div className="canvas-loading"><LoaderCircle className="spin" size={20} /><span>{label}</span><small>Geometry comes from ELK, never the LLM</small></div>;
}
export default function BoardCanvas({ board, activeStep, impact, onSelectNode, onLayout }: { board: Board; activeStep: number; impact: Impact | null; onSelectNode: (id: string) => void; onLayout: (layout: BoardLayout | null) => void }) {
  const [result, setResult] = useState<{ board: Board; layout: BoardLayout | null; error: string } | null>(null);
  useEffect(() => {
    let live = true; onLayout(null);
    layoutBoard(board).then((layout) => { if (live) { setResult({ board, layout, error: "" }); onLayout(layout); } }).catch((reason: unknown) => { if (live) setResult({ board, layout: null, error: reason instanceof Error ? reason.message : "Layout failed" }); });
    return () => { live = false; };
  }, [board, onLayout]);
  const current = result?.board === board ? result : null;
  if (current?.error) return <div className="canvas-loading error"><strong>Layout could not be computed</strong><span>{current.error}</span></div>;
  if (!current?.layout) return <CanvasLoading label="Routing the complete graph with ELK" />;
  return <Stage layout={current.layout} activeStep={activeStep} highlightIds={board.steps[activeStep - 1]?.highlight_ids ?? []} impact={impact} onSelectNode={onSelectNode} />;
}
