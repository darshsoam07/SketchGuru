"use client";
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ArrowRight, BookMarked, Check, ChevronRight, CircleStop, Download, FileJson, FileImage, FileText, Focus, Layers3, Library, LoaderCircle, Pause, Play, RefreshCw, RotateCcw, Sparkles, SquareArrowOutUpRight, X, Zap } from "lucide-react";
import BoardCanvas from "./board-canvas";
import SyllabusPanel from "./syllabus-panel";
import RevisionModal from "./revision-modal";
import { analyseImpact, drilldown, getBoard, listSyllabi, patchBoard, streamBoard, type StreamMeta } from "../lib/api";
import { cumulativeGraph } from "../lib/graph";
import type { BoardLayout } from "../lib/elk-layout";
import { exportMarkdown, exportScene } from "../lib/exporters";
import type { Board, DisplayMode, GraphStep, Impact, StudyProgress, Syllabus, SyllabusTopic } from "../lib/schema";

const seedShortcuts = ["TCP Three-Way Handshake", "OS Deadlock & Coffman Conditions", "DBMS 1NF to 3NF Normalization"];
type Toast = { id: number; message: string };
type Breadcrumb = { id: string; topic: string };

function readSavedWorkspace(): { board_id?: string; step?: number; mode?: DisplayMode } {
  if (typeof window === "undefined") return {};
  try { return JSON.parse(localStorage.getItem("sketchguru:workspace") ?? "{}") as { board_id?: string; step?: number; mode?: DisplayMode }; }
  catch { return {}; }
}

export default function Workspace({ initialBoards, initialSyllabi, initialProgress, initialBoardId, focusSyllabus = false }: { initialBoards: Board[]; initialSyllabi: Syllabus[]; initialProgress: StudyProgress[]; initialBoardId?: string; focusSyllabus?: boolean }) {
  const initialBoard = initialBoards.find((item) => item.board_id === initialBoardId) ?? initialBoards.find((item) => item.board_id === "demo_tcp") ?? initialBoards[0] ?? null;
  const [boards, setBoards] = useState(initialBoards); const [syllabi, setSyllabi] = useState(initialSyllabi); const [progress, setProgress] = useState(initialProgress);
  const [board, setBoard] = useState<Board | null>(initialBoard);
  const [activeStep, setActiveStep] = useState(() => {
    if (!initialBoard) return 1;
    const saved = readSavedWorkspace();
    const savedProgress = initialProgress.find((item) => item.board_id === initialBoard.board_id);
    return Math.min(initialBoard.steps.length, Math.max(1, saved.board_id === initialBoard.board_id ? saved.step ?? 1 : savedProgress?.last_step ?? 1));
  });
  const [displayMode, setDisplayMode] = useState<DisplayMode>(() => {
    if (!initialBoard) return "plain";
    const saved = readSavedWorkspace();
    return saved.mode ?? (initialBoard.language === "hinglish" ? "hinglish" : "plain");
  });
  const [leftTab, setLeftTab] = useState<"syllabus" | "library">(focusSyllabus ? "syllabus" : "library"); const [topic, setTopic] = useState(""); const [level, setLevel] = useState<Board["level"]>("undergrad");
  const [generating, setGenerating] = useState(false); const [streamMeta, setStreamMeta] = useState<StreamMeta | null>(null); const [streamedSteps, setStreamedSteps] = useState<GraphStep[]>([]);
  const [playing, setPlaying] = useState(false); const [layout, setLayout] = useState<BoardLayout | null>(null); const [selectedNodeId, setSelectedNodeId] = useState(""); const [impact, setImpact] = useState<Impact | null>(null); const [impactLoading, setImpactLoading] = useState(false);
  const [breadcrumbs, setBreadcrumbs] = useState<Breadcrumb[]>(() => initialBoard ? [{ id: initialBoard.board_id, topic: initialBoard.topic }] : []); const [exportOpen, setExportOpen] = useState(false); const [exporting, setExporting] = useState(""); const [revisionOpen, setRevisionOpen] = useState(false); const [toasts, setToasts] = useState<Toast[]>([]);
  const abortRef = useRef<AbortController | null>(null); const impactRequest = useRef(0); const ready = useRef(false); const toastId = useRef(0);
  const notify = useCallback((message: string) => { const id = ++toastId.current; setToasts((items) => [...items, { id, message }]); window.setTimeout(() => setToasts((items) => items.filter((item) => item.id !== id)), 4600); }, []);
  const onLayout = useCallback((value: BoardLayout | null) => setLayout(value), []);

  const initialiseBoard = useCallback((chosen: Board) => {
    const saved = readSavedWorkspace();
    const savedProgress = progress.find((item) => item.board_id === chosen.board_id);
    setBoard(chosen); setBreadcrumbs([{ id: chosen.board_id, topic: chosen.topic }]);
    setActiveStep(Math.min(chosen.steps.length, Math.max(1, saved.board_id === chosen.board_id ? saved.step ?? 1 : savedProgress?.last_step ?? 1)));
    setDisplayMode(saved.mode ?? (chosen.language === "hinglish" ? "hinglish" : "plain")); setImpact(null); setSelectedNodeId(""); ready.current = true;
  }, [progress]);
  useEffect(() => {
    ready.current = true;
    return () => abortRef.current?.abort();
  }, []);

  useEffect(() => {
    if (!board || !ready.current) return;
    localStorage.setItem("sketchguru:workspace", JSON.stringify({ board_id: board.board_id, step: activeStep, mode: displayMode }));
    const timer = window.setTimeout(() => {
      const completed = activeStep === board.steps.length;
      setProgress((items) => [...items.filter((item) => item.board_id !== board.board_id), { board_id: board.board_id, last_step: activeStep, completed, language: displayMode === "hinglish" ? "hinglish" : "en" }]);
      void patchBoard(board.board_id, { last_step: activeStep, completed }).catch(() => undefined);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [board, activeStep, displayMode]);

  useEffect(() => {
    if (!playing || !board) return;
    if (activeStep >= board.steps.length) {
      const stopTimer = window.setTimeout(() => setPlaying(false), 0);
      return () => window.clearTimeout(stopTimer);
    }
    const timer = window.setTimeout(() => {
      const next = Math.min(board.steps.length, activeStep + 1);
      setActiveStep(next);
      if (next >= board.steps.length) setPlaying(false);
    }, 2800);
    return () => window.clearTimeout(timer);
  }, [playing, activeStep, board]);
  useEffect(() => {
    function keys(event: KeyboardEvent) {
      if (!board || revisionOpen || /INPUT|TEXTAREA|SELECT/.test((event.target as HTMLElement).tagName)) return;
      if (event.key === "ArrowRight") { event.preventDefault(); setPlaying(false); setActiveStep((step) => Math.min(board.steps.length, step + 1)); }
      if (event.key === "ArrowLeft") { event.preventDefault(); setPlaying(false); setActiveStep((step) => Math.max(1, step - 1)); }
      if (event.code === "Space") { event.preventDefault(); setPlaying((value) => !value); }
      if (event.key === "Escape") { setImpact(null); setSelectedNodeId(""); setRevisionOpen(false); setExportOpen(false); }
    }
    window.addEventListener("keydown", keys); return () => window.removeEventListener("keydown", keys);
  }, [board, revisionOpen]);

  async function openBoard(id: string) {
    try { const existing = boards.find((item) => item.board_id === id); const next = existing ?? await getBoard(id); setBoards((items) => existing ? items : [next, ...items]); initialiseBoard(next); }
    catch (error) { notify(error instanceof Error ? error.message : "Board could not be opened"); }
  }
  async function generate(request: { topic: string; syllabus_id?: string; topic_id?: string }) {
    if (generating || request.topic.trim().length < 2) return;
    setGenerating(true); setStreamedSteps([]); setStreamMeta(null); setPlaying(false); setImpact(null); setSelectedNodeId("");
    const controller = new AbortController(); abortRef.current = controller;
    try {
      const generated = await streamBoard({ topic: request.topic, level, language: displayMode === "hinglish" ? "hinglish" : "en", syllabus_id: request.syllabus_id ?? null, topic_id: request.topic_id ?? null }, {
        onMeta: (meta) => setStreamMeta(meta),
        onStep: (step) => setStreamedSteps((items) => [...items, step]),
      }, controller.signal);
      setBoards((items) => [generated, ...items.filter((item) => item.board_id !== generated.board_id)]); setBoard(generated); setBreadcrumbs([{ id: generated.board_id, topic: generated.topic }]); setActiveStep(1); setStreamedSteps([]); setStreamMeta(null); setTopic("");
      if (request.syllabus_id) setSyllabi(await listSyllabi());
      notify(`Board ready: ${generated.steps.length} validated steps, routed once with ELK`);
    } catch (error) { if (!controller.signal.aborted) notify(error instanceof Error ? error.message : "Board generation failed"); }
    finally { if (abortRef.current === controller) { setGenerating(false); abortRef.current = null; } }
  }
  function submitTopic(event: FormEvent) { event.preventDefault(); void generate({ topic }); }
  function generateFromSyllabus(item: SyllabusTopic, syllabus: Syllabus) { void generate({ topic: item.title, syllabus_id: syllabus.syllabus_id, topic_id: item.topic_id }); }

  const selectNode = useCallback(async (id: string) => {
    if (!board) return;
    const requestNumber = ++impactRequest.current; setSelectedNodeId(id); setImpact(null); setImpactLoading(true);
    try { const result = await analyseImpact(board.board_id, id); if (requestNumber === impactRequest.current) setImpact(result); }
    catch (error) { if (requestNumber === impactRequest.current) notify(error instanceof Error ? error.message : "Impact analysis failed"); }
    finally { if (requestNumber === impactRequest.current) setImpactLoading(false); }
  }, [board, notify]);
  async function openDrilldown() {
    if (!board || !selectedNodeId) return;
    try { const child = await drilldown(board.board_id, selectedNodeId); setBoards((items) => [child, ...items]); setBoard(child); setActiveStep(1); setImpact(null); setSelectedNodeId(""); setBreadcrumbs((items) => [...items, { id: child.board_id, topic: child.topic }]); notify("Sub-board linked. Use breadcrumbs to return to the parent."); }
    catch (error) { notify(error instanceof Error ? error.message : "Drill-down failed"); }
  }
  async function runExport(format: "excalidraw" | "svg" | "png") {
    if (!board || !layout) return; setExporting(format); setExportOpen(false);
    try { await exportScene(board, layout, activeStep, impact, format); notify(`${format.toUpperCase()} exported at step ${activeStep}`); }
    catch (error) { notify(error instanceof Error ? error.message : "Export failed"); }
    finally { setExporting(""); }
  }
  function changeMode(mode: DisplayMode) { setDisplayMode(mode); if (board && mode !== "exam") void patchBoard(board.board_id, { language: mode === "hinglish" ? "hinglish" : "en" }).catch(() => undefined); }

  const graph = useMemo(() => board ? cumulativeGraph(board) : null, [board]);
  const selectedNode = selectedNodeId && graph ? graph.nodes.get(selectedNodeId) : undefined;
  const step = board?.steps[activeStep - 1];
  if (!board || !step) return <div className="studio-empty"><LoaderCircle className="spin" /> Preparing your visual notebook…</div>;

  return <section className="studio-section" id="studio">
    <div className="studio-heading"><div><p className="eyebrow">YOUR VISUAL NOTEBOOK</p><h2>Learn the idea, <em>not the jargon.</em></h2></div><div className="keyboard-hint"><span>←</span><span>→</span> steps <span>space</span> play</div></div>
    <div className="studio-shell">
      <aside className="studio-left">
        <div className="left-tabs"><button className={leftTab === "syllabus" ? "active" : ""} onClick={() => setLeftTab("syllabus")}><BookMarked size={15} /> Syllabus</button><button className={leftTab === "library" ? "active" : ""} onClick={() => setLeftTab("library")}><Library size={15} /> Boards <span>{boards.length}</span></button></div>
        <div className="left-scroll">{leftTab === "syllabus" ? <SyllabusPanel syllabi={syllabi} progress={progress} generating={generating} onChange={setSyllabi} onGenerate={generateFromSyllabus} notify={notify} /> : <div className="board-library">{boards.map((item) => { const itemProgress = progress.find((entry) => entry.board_id === item.board_id); return <button key={item.board_id} className={board.board_id === item.board_id ? "active" : ""} onClick={() => void openBoard(item.board_id)}><span className="library-index">{item.board_id.startsWith("demo_") ? "SEED" : item.parent_board_id ? "SUB" : "BOARD"}</span><strong>{item.topic}</strong><small>{item.steps.length} steps · {itemProgress?.completed ? "Completed" : itemProgress ? `Step ${itemProgress.last_step}` : "Not started"}</small><ChevronRight size={15} /></button>; })}</div>}</div>
        <form className="topic-composer" onSubmit={submitTopic}><label htmlFor="topic-input">Teach me a concept</label><textarea id="topic-input" value={topic} onChange={(event) => setTopic(event.target.value)} maxLength={160} rows={2} placeholder="e.g. TCP Three-Way Handshake" /><div className="composer-meta"><select value={level} onChange={(event) => setLevel(event.target.value as Board["level"])} aria-label="Academic level"><option value="school">School</option><option value="undergrad">Undergrad</option><option value="gate">GATE</option><option value="exam">Exam prep</option></select><span>{topic.length}/160</span></div><button className="button button-primary" disabled={generating || topic.trim().length < 2}>{generating ? <LoaderCircle className="spin" size={16} /> : <Sparkles size={16} />}{generating ? "Decomposing…" : "Sketch this concept"}</button><div className="seed-shortcuts">{seedShortcuts.map((seed) => <button type="button" key={seed} onClick={() => { setTopic(seed); void generate({ topic: seed }); }} disabled={generating}>{seed.replace(" Three-Way", "").replace("OS ", "").replace("DBMS ", "")}</button>)}</div></form>
      </aside>

      <div className="studio-center">
        <header className="board-toolbar"><div className="board-title"><div className="breadcrumbs">{breadcrumbs.map((crumb, index) => <span key={crumb.id}><button onClick={() => index < breadcrumbs.length - 1 && void openBoard(crumb.id)}>{index === breadcrumbs.length - 1 ? crumb.topic : `Board ${index + 1}`}</button>{index < breadcrumbs.length - 1 && <ChevronRight size={12} />}</span>)}</div><h3>{board.topic}</h3><p><span className="mode-dot" /> {board.level} · deterministic layout · step {activeStep}/{board.steps.length}</p></div><div className="board-actions"><button className="button button-small button-paper" onClick={() => setRevisionOpen(true)}><FileText size={15} /> Revision</button><div className="export-control"><button className="button button-small button-ink" onClick={() => setExportOpen((value) => !value)} disabled={Boolean(exporting)}>{exporting ? <LoaderCircle size={15} className="spin" /> : <Download size={15} />} Export</button><AnimatePresence>{exportOpen && <motion.div className="export-menu" initial={{ opacity: 0, y: -6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -4 }}><button disabled={!layout} onClick={() => void runExport("excalidraw")}><FileJson size={16} /><span><strong>Excalidraw scene</strong><small>Editable .excalidraw</small></span></button><button disabled={!layout} onClick={() => void runExport("svg")}><SquareArrowOutUpRight size={16} /><span><strong>Vector diagram</strong><small>Current step .svg</small></span></button><button disabled={!layout} onClick={() => void runExport("png")}><FileImage size={16} /><span><strong>Image</strong><small>Current step .png</small></span></button><button onClick={() => { exportMarkdown(board); setExportOpen(false); }}><FileText size={16} /><span><strong>Revision sheet</strong><small>Complete .md notes</small></span></button></motion.div>}</AnimatePresence></div></div></header>
        <div className="canvas-wrap">
          <BoardCanvas board={board} activeStep={activeStep} impact={impact} onSelectNode={(id) => void selectNode(id)} onLayout={onLayout} />
          <div className="canvas-legend"><span><i className="active-ink" /> Active step</span><span><i className="prior-ink" /> Previous</span>{impact && <span><i className="broken-ink" /> Broken path</span>}</div>
          <AnimatePresence>{impact && <motion.div className="impact-banner" initial={{ y: -15, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -10, opacity: 0 }}><Zap size={15} /><span>Failure simulation: {impact.broken_edge_ids.length} edges affected</span><button onClick={() => { setImpact(null); setSelectedNodeId(""); }}><X size={14} /></button></motion.div>}</AnimatePresence>
          <AnimatePresence>{selectedNode && <motion.aside className="node-popover" initial={{ opacity: 0, y: 14, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10 }}><div className="node-popover-head"><span>SELECTED NODE</span><button onClick={() => { setSelectedNodeId(""); setImpact(null); }}><X size={14} /></button></div><h4>{selectedNode.label}</h4><p>{impactLoading ? "Tracing downstream dependencies…" : impact?.explanation ?? "Select to trace what breaks."}</p><div className="node-popover-actions">{selectedNode.drillable && <button className="button button-small button-primary" onClick={() => void openDrilldown()}><Focus size={14} /> Drill into node</button>}<button className="button button-small button-paper" onClick={() => void selectNode(selectedNode.id)}><RefreshCw size={14} /> Re-run impact</button></div></motion.aside>}</AnimatePresence>
          <AnimatePresence>{generating && <motion.div className="generation-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}><div className="generation-card"><div className="generation-orbit"><Sparkles size={24} /></div><p className="eyebrow">CONCEPT DECOMPOSITION</p><h3>{streamMeta?.topic ?? topic}</h3><p>{streamMeta ? "Validated graph is arriving step by step. ELK layout begins after the final event." : "Grounding scope and building an incremental graph—without coordinates."}</p><div className="stream-progress"><motion.i animate={{ width: `${streamMeta ? (streamedSteps.length / streamMeta.total_steps) * 100 : 8}%` }} /></div><div className="stream-steps">{streamedSteps.slice(-3).map((item) => <span key={item.step}><Check size={12} /> {item.step}. {item.title}</span>)}</div><button className="text-link" onClick={() => abortRef.current?.abort()}><CircleStop size={14} /> Cancel request</button></div></motion.div>}</AnimatePresence>
        </div>
        <div className="playback-bar"><button className="play-button" onClick={() => { if (activeStep === board.steps.length) setActiveStep(1); setPlaying((value) => !value); }} aria-label={playing ? "Pause playback" : "Play steps"}>{playing ? <Pause size={19} /> : <Play size={19} fill="currentColor" />}</button><button className="step-arrow" disabled={activeStep === 1} onClick={() => { setPlaying(false); setActiveStep((value) => value - 1); }}><ArrowLeft size={17} /></button><div className="step-track">{board.steps.map((item) => <button key={item.step} className={`${item.step === activeStep ? "active" : ""} ${item.step < activeStep ? "past" : ""}`} style={{ flex: 1 }} onClick={() => { setPlaying(false); setActiveStep(item.step); }} title={item.title}><i /><span>{item.step}</span></button>)}</div><button className="step-arrow" disabled={activeStep === board.steps.length} onClick={() => { setPlaying(false); setActiveStep((value) => value + 1); }}><ArrowRight size={17} /></button><button className="icon-button subtle" title="Restart" onClick={() => { setPlaying(false); setActiveStep(1); }}><RotateCcw size={16} /></button></div>
      </div>

      <aside className="studio-right"><div className="mode-switch" role="tablist" aria-label="Walkthrough language"><button className={displayMode === "plain" ? "active" : ""} onClick={() => changeMode("plain")}>Plain</button><button className={displayMode === "hinglish" ? "active" : ""} onClick={() => changeMode("hinglish")}>Hinglish</button><button className={displayMode === "exam" ? "active" : ""} onClick={() => changeMode("exam")}>Exam</button></div>
        <div className="walkthrough-scroll"><AnimatePresence mode="wait"><motion.div key={`${board.board_id}-${activeStep}-${displayMode}`} className="step-narrative" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 }} transition={{ duration: 0.2 }}><div className="step-kicker"><span>STEP {String(activeStep).padStart(2, "0")}</span><i />{displayMode === "exam" ? `${board.steps.length > 5 ? "10" : "5"}-MARK ANSWER` : displayMode === "hinglish" ? "HINGLISH ANALOGY" : "PLAIN LANGUAGE"}</div><h3>{step.title}</h3><p className="step-caption">{displayMode === "hinglish" ? step.hinglish_analogy ?? step.caption : step.caption}</p>{displayMode === "hinglish" && <p className="plain-support"><strong>In plain terms:</strong> {step.caption}</p>}{displayMode === "exam" && <div className="exam-answer"><span>POINT {activeStep} / {board.steps.length}</span><p>{step.exam_point ?? step.caption}</p><ul><li>Draw and label the highlighted diagram elements.</li><li>Use the exact state, dependency, or protocol terms above.</li><li>Link this point to {activeStep < board.steps.length ? `step ${activeStep + 1}: ${board.steps[activeStep].title}` : "the final outcome"}.</li></ul></div>}{displayMode === "plain" && step.exam_point && <div className="margin-note"><span>EXAM MARGIN</span><p>{step.exam_point}</p></div>}<div className="diagram-additions"><span>ADDED TO YOUR BOARD</span>{step.add_nodes.map((node) => <div key={node.id}><i className={`shape-${node.shape}`} />{node.label}{node.drillable && <Focus size={12} />}</div>)}{step.add_edges.map((edge) => <div key={edge.id}><ArrowRight size={12} />{edge.label || `${edge.from_id} to ${edge.to_id}`}</div>)}</div></motion.div></AnimatePresence>
          <div className="step-outline"><span>WALKTHROUGH MAP</span>{board.steps.map((item) => <button key={item.step} className={item.step === activeStep ? "active" : ""} onClick={() => setActiveStep(item.step)}><i>{item.step < activeStep ? <Check size={11} /> : item.step}</i><span>{item.title}</span></button>)}</div>
          {activeStep === board.steps.length && <motion.button className="completion-card" initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} onClick={() => setRevisionOpen(true)}><Layers3 size={22} /><span><strong>Board complete</strong><small>Open your full revision pack</small></span><ArrowRight size={17} /></motion.button>}
        </div>
      </aside>
    </div>
    <AnimatePresence>{revisionOpen && <RevisionModal board={board} onClose={() => setRevisionOpen(false)} />}</AnimatePresence>
    <div className="toast-stack" aria-live="polite"><AnimatePresence>{toasts.map((toast) => <motion.div className="toast" key={toast.id} initial={{ opacity: 0, y: 16, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, x: 30 }}><span>{toast.message}</span><button onClick={() => setToasts((items) => items.filter((item) => item.id !== toast.id))}><X size={14} /></button></motion.div>)}</AnimatePresence></div>
  </section>;
}
