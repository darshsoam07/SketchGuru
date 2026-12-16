"use client";
import { useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { BookOpen, Check, ChevronDown, FileUp, LoaderCircle, Trash2, UploadCloud } from "lucide-react";
import { deleteSyllabus, uploadSyllabus } from "../lib/api";
import type { StudyProgress, Syllabus, SyllabusTopic } from "../lib/schema";

export default function SyllabusPanel({ syllabi, progress, generating, onChange, onGenerate, notify }: { syllabi: Syllabus[]; progress: StudyProgress[]; generating: boolean; onChange: (items: Syllabus[]) => void; onGenerate: (topic: SyllabusTopic, syllabus: Syllabus) => void; notify: (message: string) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false); const [dragging, setDragging] = useState(false);
  const [openUnits, setOpenUnits] = useState<Set<string>>(new Set(["sample_os:1"]));
  async function upload(file?: File) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".pdf")) { notify("Choose a PDF syllabus, not an image or document"); return; }
    setUploading(true);
    try {
      const result = await uploadSyllabus(file);
      onChange([result, ...syllabi.filter((item) => item.syllabus_id !== result.syllabus_id)]);
      notify(result.duplicate ? "Duplicate recognised—opened your existing syllabus" : `Extracted ${result.units.length} units from ${result.course_title}`);
    } catch (error) { notify(error instanceof Error ? error.message : "Upload failed"); }
    finally { setUploading(false); if (inputRef.current) inputRef.current.value = ""; }
  }
  async function remove(id: string) {
    try { await deleteSyllabus(id); onChange(syllabi.filter((item) => item.syllabus_id !== id)); notify("Syllabus removed; existing boards remain in your library"); }
    catch (error) { notify(error instanceof Error ? error.message : "Could not remove syllabus"); }
  }
  return <div className="syllabus-panel">
    <div className={`upload-dropzone ${dragging ? "dragging" : ""}`} onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={(event) => { event.preventDefault(); setDragging(false); void upload(event.dataTransfer.files[0]); }}>
      <input ref={inputRef} type="file" accept="application/pdf,.pdf" hidden onChange={(event) => void upload(event.target.files?.[0])} />
      {uploading ? <LoaderCircle className="spin" size={25} /> : <UploadCloud size={25} />}
      <strong>{uploading ? "Extracting units & topics…" : "Drop your syllabus PDF"}</strong>
      <span>Text PDF · 10 MB · 40 pages max</span>
      <button className="button button-small button-paper" disabled={uploading} onClick={() => inputRef.current?.click()}><FileUp size={14} /> Choose PDF</button>
    </div>
    <div className="syllabus-list">{syllabi.map((syllabus) => {
      const topics = syllabus.units.flatMap((unit) => unit.topics); const complete = topics.filter((topic) => topic.board_id && progress.find((item) => item.board_id === topic.board_id)?.completed).length;
      return <section className="syllabus-course" key={syllabus.syllabus_id}>
        <div className="course-heading"><div className="course-icon"><BookOpen size={17} /></div><div><h3>{syllabus.course_title}</h3><p>{syllabus.units.length} units · {complete}/{topics.length} completed</p></div><button className="icon-button subtle" title="Delete syllabus" onClick={() => void remove(syllabus.syllabus_id)}><Trash2 size={14} /></button></div>
        <div className="course-progress"><motion.i initial={{ width: 0 }} animate={{ width: `${topics.length ? complete / topics.length * 100 : 0}%` }} /></div>
        {syllabus.units.map((unit) => {
          const key = `${syllabus.syllabus_id}:${unit.unit_number}`; const open = openUnits.has(key);
          return <div className="unit" key={key}><button className="unit-toggle" onClick={() => setOpenUnits((current) => { const next = new Set(current); if (next.has(key)) next.delete(key); else next.add(key); return next; })}><span>UNIT {String(unit.unit_number).padStart(2, "0")}</span><strong>{unit.title}</strong><ChevronDown size={15} className={open ? "rotate-180" : ""} /></button>
            <AnimatePresence initial={false}>{open && <motion.div className="topic-list" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.25 }}>{unit.topics.map((topic) => {
              const topicProgress = topic.board_id ? progress.find((item) => item.board_id === topic.board_id) : undefined;
              const status = topicProgress?.completed ? "Completed" : topic.board_id ? "In progress" : "Not started";
              return <div className="syllabus-topic" key={topic.topic_id}><button disabled={generating} onClick={() => onGenerate(topic, syllabus)}><span className={`status-ring ${status.toLowerCase().replace(" ", "-")}`}>{topicProgress?.completed && <Check size={11} />}</span><span><strong>{topic.title}</strong><small>{topic.subtopics.slice(0, 3).join(" · ") || "Open visual walkthrough"}</small><em className={`weight ${topic.exam_weight}`}>{topic.exam_weight} exam weight · {status}</em></span></button></div>;
            })}</motion.div>}</AnimatePresence>
          </div>;
        })}
      </section>;
    })}</div>
  </div>;
}
