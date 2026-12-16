"use client";
import { motion } from "framer-motion";
import { Check, Copy, Download, X } from "lucide-react";
import { useState } from "react";
import { exportMarkdown, revisionMarkdown } from "../lib/exporters";
import type { Board } from "../lib/schema";

export default function RevisionModal({ board, onClose }: { board: Board; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  async function copy() { await navigator.clipboard.writeText(revisionMarkdown(board)); setCopied(true); window.setTimeout(() => setCopied(false), 1800); }
  return <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <motion.section className="revision-modal" role="dialog" aria-modal="true" aria-labelledby="revision-title" initial={{ y: 50, scale: 0.97, opacity: 0 }} animate={{ y: 0, scale: 1, opacity: 1 }} exit={{ y: 30, opacity: 0 }} transition={{ type: "spring", damping: 26, stiffness: 280 }}>
      <header><div><p className="eyebrow">LAST-MINUTE REVISION PACK</p><h2 id="revision-title">{board.topic}</h2><span>{board.steps.length} steps · {board.steps.length > 5 ? "10-mark" : "5-mark"} answer map</span></div><button className="icon-button" onClick={onClose} aria-label="Close revision pack"><X size={20} /></button></header>
      <div className="revision-sheet">{board.steps.map((step) => <article key={step.step}><span className="revision-number">{String(step.step).padStart(2, "0")}</span><div><h3>{step.title}</h3><p>{step.caption}</p>{step.hinglish_analogy && <p className="revision-hinglish"><strong>Hinglish:</strong> {step.hinglish_analogy}</p>}<div className="exam-bullet"><strong>Write in exam</strong><p>{step.exam_point ?? step.caption}</p></div></div></article>)}</div>
      <footer><span>Markdown includes every caption, analogy, and exam bullet.</span><div><button className="button button-paper" onClick={() => void copy()}>{copied ? <Check size={16} /> : <Copy size={16} />}{copied ? "Copied" : "Copy notes"}</button><button className="button button-primary" onClick={() => exportMarkdown(board)}><Download size={16} /> Download .md</button></div></footer>
    </motion.section>
  </motion.div>;
}
