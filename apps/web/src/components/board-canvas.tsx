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
  const [layout, setLayout] = useState<BoardLayout | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true; setLayout(null); setError(""); onLayout(null);
    layoutBoard(board).then((result) => { if (live) { setLayout(result); onLayout(result); } }).catch((reason: unknown) => { if (live) setError(reason instanceof Error ? reason.message : "Layout failed"); });
    return () => { live = false; };
  }, [board, onLayout]);
  if (error) return <div className="canvas-loading error"><strong>Layout could not be computed</strong><span>{error}</span></div>;
  if (!layout) return <CanvasLoading label="Routing the complete graph with ELK" />;
  return <Stage layout={layout} activeStep={activeStep} highlightIds={board.steps[activeStep - 1]?.highlight_ids ?? []} impact={impact} onSelectNode={onSelectNode} />;
}
