"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight, BookOpenCheck, FileUp, GitBranch, GraduationCap, LoaderCircle, MousePointer2, ShieldCheck } from "lucide-react";
import Hero from "./hero";
import Workspace from "./workspace";
import PipelineScene from "./pipeline-scene";
import { bootstrap, isDemoTransport, type Bootstrap } from "../lib/api";

export default function SketchGuruApp({ initialBoardId, focusSyllabus = false }: { initialBoardId?: string; focusSyllabus?: boolean }) {
  const [data, setData] = useState<Bootstrap | null>(null); const [error, setError] = useState(""); const [attempt, setAttempt] = useState(0);
  useEffect(() => { let live = true; bootstrap().then((result) => { if (live) { setError(""); setData(result); } }).catch((reason: unknown) => { if (live) setError(reason instanceof Error ? reason.message : "Could not open notebook"); }); return () => { live = false; }; }, [attempt]);
  const scrollStudio = useCallback(() => document.getElementById("studio")?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }), []);
  useEffect(() => {
    if (data && (initialBoardId || focusSyllabus)) window.setTimeout(() => document.getElementById("studio")?.scrollIntoView({ behavior: "auto", block: "start" }), 0);
  }, [data, initialBoardId, focusSyllabus]);
  return <main>
    <nav className="site-nav"><Link href="/" className="brand"><span className="brand-mark">SG</span><span>SketchGuru<small>VISUAL LEARNING AGENT</small></span></Link><div className="nav-links"><a href="#studio">Notebook</a><Link href="/syllabus">Syllabus</Link><a href="#method">How it works</a></div><div className="nav-actions"><span className={`transport-badge ${isDemoTransport ? "demo" : "live"}`}><i />{isDemoTransport ? "Deterministic demo" : "FastAPI connected"}</span><Link className="button button-small button-ink" href="/login">{isDemoTransport ? "Guest notebook" : "Sign in"}<ArrowRight size={14} /></Link></div></nav>
    <Hero onStart={scrollStudio} />
    {isDemoTransport && <div className="demo-ribbon"><ShieldCheck size={16} /><span><strong>Honest demo mode:</strong> three expert-authored boards, real PDF parsing, real exports, and PostgreSQL progress. Custom AI topics activate with the included FastAPI + LLM service.</span><a href="#method">See architecture <ArrowRight size={14} /></a></div>}
    {data ? <Workspace initialBoards={data.boards} initialSyllabi={data.syllabi} initialProgress={data.progress} initialBoardId={initialBoardId} focusSyllabus={focusSyllabus} /> : <div className="studio-loading">{error ? <><strong>Your notebook could not be opened</strong><p>{error}</p><button className="button button-primary" onClick={() => { setError(""); setAttempt((value) => value + 1); }}>Try again</button></> : <><LoaderCircle className="spin" size={25} /><strong>Opening your visual notebook</strong><span>Loading authored boards, syllabus units, and study progress…</span></>}</div>}
    <PipelineScene />
    <section className="feature-section"><div className="section-heading compact"><p className="eyebrow">MORE THAN A PRETTY DIAGRAM</p><h2>A study tool for <em>how exams happen.</em></h2></div><div className="feature-grid">
      <motion.article initial={{ opacity: 0, y: 40 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}><span className="feature-icon"><FileUp /></span><small>01 / SEMESTER MAP</small><h3>Your PDF becomes a checklist.</h3><p>Upload a text-based university syllabus. SketchGuru verifies the actual PDF signature, extracts units and topics, keeps bounded excerpts, and deduplicates the file by SHA-256.</p><ul><li>Up to 40 pages and 10 MB</li><li>High / medium / low exam weights</li><li>Not started, in-progress, and completed states</li></ul><Link href="/syllabus">Open syllabus workspace <ArrowRight size={15} /></Link></motion.article>
      <motion.article initial={{ opacity: 0, y: 40 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: 0.1 }}><span className="feature-icon"><GitBranch /></span><small>02 / CAUSE & EFFECT</small><h3>Ask what breaks. See why.</h3><p>Select any visible node to traverse its real directed dependency graph. Downstream nodes and incident edges turn dashed red, with a concrete failure explanation instead of a generic warning.</p><ul><li>Deterministic downstream traversal</li><li>Drillable nodes open linked sub-boards</li><li>Breadcrumbs preserve conceptual context</li></ul><a href="#studio">Try the simulator <MousePointer2 size={15} /></a></motion.article>
      <motion.article initial={{ opacity: 0, y: 40 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: 0.2 }}><span className="feature-icon"><BookOpenCheck /></span><small>03 / ZERO RE-GENERATION</small><h3>One graph. Three ways to learn.</h3><p>Plain captions, natural Hinglish analogies, and marks-oriented exam points live on the same steps. Switch instantly, then export the current scene or a complete Markdown revision pack.</p><ul><li>5-mark and 10-mark answer mapping</li><li>Editable Excalidraw, SVG, and PNG</li><li>Progress restored after every reload</li></ul><a href="#studio">Open a walkthrough <GraduationCap size={15} /></a></motion.article>
    </div></section>
    <section className="closing-section"><div className="closing-doodle" aria-hidden="true">∴</div><p className="eyebrow">FROM “I GIVE UP” TO “OH, I SEE IT”</p><h2>Make the hard thing<br /><em>make sense.</em></h2><p>Start with TCP, deadlock, or normalization. Bring your own syllabus. Keep every visual step and exam point in one calm notebook.</p><button className="button button-primary button-large" onClick={scrollStudio}>Back to your notebook <ArrowRight size={18} /></button></section>
    <footer className="site-footer"><div className="brand"><span className="brand-mark">SG</span><span>SketchGuru<small>DRAW THE IDEA. OWN THE ANSWER.</small></span></div><p>FastAPI · MongoDB · Next.js · ELK · Excalidraw</p><div><a href="#method">Architecture</a><Link href="/login">Account</Link><a href="/api/health">Health</a></div></footer>
  </main>;
}
