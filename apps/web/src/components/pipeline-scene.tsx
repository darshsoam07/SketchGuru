"use client";
import { motion, useReducedMotion } from "framer-motion";
import { Binary, Braces, PenTool, Route } from "lucide-react";
const stages = [
  { icon: Binary, number: "01", title: "Decompose", subtitle: "Backend agent", copy: "The LLM returns incremental add_nodes, add_edges, captions, Hinglish analogies, and exam points. Syllabus excerpts are delimited as untrusted data.", tone: "orange" },
  { icon: Braces, number: "02", title: "Validate + repair", subtitle: "Pydantic v2 · Zod", copy: "Unique IDs, known endpoints, four-word labels, eight steps, and twelve cumulative nodes. At most two targeted LLM repairs with exact errors.", tone: "blue" },
  { icon: Route, number: "03", title: "Route once", subtitle: "Deterministic ELK", copy: "Layered layout positions the full cumulative graph with generous spacing and orthogonal edges. Playback never re-routes existing nodes.", tone: "green" },
  { icon: PenTool, number: "04", title: "Compile + reveal", subtitle: "Excalidraw", copy: "Bound text and arrows become rough hand-drawn elements. Active ink is orange, prior steps neutral, and future steps stay hidden.", tone: "pink" },
];
export default function PipelineScene() {
  const reduced = useReducedMotion();
  return <section className="method-section" id="method"><div className="section-heading"><p className="eyebrow">THE NON-NEGOTIABLE PIPELINE</p><h2>The model understands.<br /><em>The engine draws.</em></h2><p>No hallucinated coordinates. No jumpy diagrams. Every visual passes through four distinct, inspectable stages.</p></div>
    <div className="pipeline-scene"><div className="pipeline-spine" />{stages.map((stage, index) => <motion.article className={`pipeline-card ${stage.tone}`} key={stage.title} initial={reduced ? false : { opacity: 0, x: index % 2 ? 100 : -100, y: 60, rotate: index % 2 ? 7 : -7, scale: 0.86 }} whileInView={{ opacity: 1, x: 0, y: 0, rotate: 0, scale: 1 }} viewport={{ once: true, amount: 0.35 }} transition={{ duration: 0.75, delay: index * 0.1, ease: [0.22, 1, 0.36, 1] }}>
      <div className="pipeline-card-top"><span>{stage.number}</span><stage.icon size={23} /></div><p>{stage.subtitle}</p><h3>{stage.title}</h3><div className="pipeline-rule" /><p className="pipeline-copy">{stage.copy}</p>
    </motion.article>)}</div>
  </section>;
}
