"use client";
import { useRef } from "react";
import { motion, useReducedMotion, useScroll, useTransform } from "framer-motion";
import { ArrowDown, ArrowUpRight, Braces, Route, ScanText } from "lucide-react";

const nodes = [
  { x: 54, y: 82, w: 150, label: "Client Host", step: "01" },
  { x: 328, y: 48, w: 166, label: "SYN · seq=x", step: "02" },
  { x: 328, y: 190, w: 176, label: "SYN-ACK", step: "03" },
  { x: 608, y: 112, w: 164, label: "Established", step: "05" },
];
export default function Hero({ onStart }: { onStart: () => void }) {
  const ref = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const boardY = useTransform(scrollYProgress, [0, 1], [0, reduced ? 0 : 170]);
  const boardScale = useTransform(scrollYProgress, [0, 1], [1, reduced ? 1 : 0.78]);
  const boardRotate = useTransform(scrollYProgress, [0, 1], [-2, reduced ? -2 : 5]);
  const copyOpacity = useTransform(scrollYProgress, [0, 0.75], [1, reduced ? 1 : 0.08]);
  const enter = (delay: number) => reduced ? {} : { initial: { y: 36, opacity: 0 }, animate: { y: 0, opacity: 1 }, transition: { duration: 0.85, delay, ease: [0.22, 1, 0.36, 1] as const } };
  return (
    <section ref={ref} className="hero" id="top">
      <div className="hero-grid" aria-hidden="true" />
      <div className="hero-orb orb-one" aria-hidden="true" /><div className="hero-orb orb-two" aria-hidden="true" />
      <motion.div className="hero-copy" style={{ opacity: copyOpacity }}>
        <motion.div className="eyebrow" {...enter(0.05)}><span className="live-dot" /> Visual learning agent · built for India</motion.div>
        <h1 aria-label="Hard concepts. Finally click.">
          <span className="headline-mask"><motion.span {...enter(0.12)}>Hard concepts.</motion.span></span>
          <span className="headline-mask accent-line"><motion.span {...enter(0.22)}>Finally <em>click.</em></motion.span></span>
        </h1>
        <motion.p className="hero-subtitle" {...enter(0.34)}>SketchGuru turns dense engineering topics and university PDFs into <strong>hand-drawn visual stories</strong>—with Hinglish analogies and answers your examiner actually wants.</motion.p>
        <motion.div className="hero-actions" {...enter(0.44)}>
          <button className="button button-primary button-large" onClick={onStart}>Open your visual notebook <ArrowUpRight size={19} /></button>
          <a className="text-link" href="#method">See the 4-stage method <ArrowDown size={16} /></a>
        </motion.div>
        <motion.div className="hero-proof" {...enter(0.54)}><span>12-node clarity limit</span><span>8 steps or fewer</span><span>Zero guessed pixels</span></motion.div>
      </motion.div>
      <motion.div className="hero-board-wrap" style={{ y: boardY, scale: boardScale, rotate: boardRotate }} initial={reduced ? false : { opacity: 0, x: 90, rotate: 4 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 1.1, delay: 0.25, ease: [0.22, 1, 0.36, 1] }}>
        <div className="hero-board-tape" />
        <div className="hero-board-head"><div><span className="micro-label">VISUAL BOARD / 001</span><h2>TCP Three-Way Handshake</h2></div><span className="handwritten">reliable connection!</span></div>
        <svg className="hero-sketch" viewBox="0 0 840 330" role="img" aria-label="Progressive TCP handshake diagram">
          <motion.path d="M204 128 C255 128 265 92 328 92" fill="none" stroke="#e96f45" strokeWidth="3" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1, delay: 0.8 }} />
          <motion.path d="M411 111 L411 190" fill="none" stroke="#263449" strokeWidth="2.5" strokeDasharray="7 6" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.8, delay: 1.2 }} />
          <motion.path d="M504 233 C580 233 565 175 608 162" fill="none" stroke="#e96f45" strokeWidth="3" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1, delay: 1.55 }} />
          {nodes.map((node, index) => <motion.g key={node.label} initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.55 + index * 0.25, type: "spring", stiffness: 160 }}>
            <rect x={node.x} y={node.y} width={node.w} height="82" rx={index === 3 ? 40 : 9} fill={index === 2 ? "#fff0e6" : "#fffef9"} stroke={index === 1 || index === 2 ? "#e96f45" : "#263449"} strokeWidth="2.2" transform={`rotate(${index % 2 ? 0.7 : -0.5} ${node.x} ${node.y})`} />
            <text x={node.x + node.w / 2} y={node.y + 47} textAnchor="middle" fill="#263449" fontSize="17" fontFamily="ui-monospace, monospace">{node.label}</text>
            <text x={node.x + 8} y={node.y - 11} fill="#8c8579" fontSize="12" fontFamily="ui-monospace, monospace">STEP {node.step}</text>
          </motion.g>)}
          <motion.path d="M96 280 Q160 262 224 280 T352 280" fill="none" stroke="#87a9a0" strokeWidth="3" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 1.8, duration: 1 }} />
          <text x="96" y="310" fill="#68766f" fontSize="15" fontStyle="italic">“Hello, sunai de raha hai?”</text>
        </svg>
        <div className="hero-board-foot"><span><Route size={15} /> ELK routed</span><span><Braces size={15} /> Validated JSON</span><span><ScanText size={15} /> Exam-ready</span></div>
      </motion.div>
      <div className="scroll-cue"><span>SCROLL TO DECOMPOSE</span><i /></div>
    </section>
  );
}
