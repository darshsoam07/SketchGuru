import "server-only";
import { createHash } from "crypto";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import type { Syllabus, SyllabusTopic } from "./schema";

const unitPattern = /^\s*(?:unit|module|block)\s*[-–:]?\s*(\d{1,2}|[IVX]{1,5})\b[\s:–-]*(.*)/i;
const topicPattern = /^\s*(?:(?:\d+(?:\.\d+){0,3})|[-•*▪]|[a-z][)])\s*[.:)-]?\s+(.+)/i;
const roman: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10 };
const clean = (line: string, max = 240) => line.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, "").replace(/\s+/g, " ").trim().replace(/^[-–:;\s]+|[-–:;\s]+$/g, "").slice(0, max);
function weight(text: string): SyllabusTopic["exam_weight"] {
  if (/important|deadlock|normalization|algorithm|theorem/i.test(text)) return "high";
  if (/introduction|overview|history|basics/i.test(text)) return "low";
  return "medium";
}

export class PdfValidationError extends Error {}
export async function extractSyllabus(input: ArrayBuffer) {
  const bytes = new Uint8Array(input);
  if (bytes.length > 10 * 1024 * 1024) throw new PdfValidationError("PDF must be at most 10 MB");
  if (new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") throw new PdfValidationError("File does not begin with the required %PDF- signature");
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  let document;
  const loadingTask = getDocument({ data: bytes, disableFontFace: true, useSystemFonts: true });
  try { document = await loadingTask.promise; }
  catch { throw new PdfValidationError("PDF is encrypted, damaged, or unsupported"); }
  if (document.numPages > 40) { await loadingTask.destroy(); throw new PdfValidationError("PDF exceeds the 40-page limit"); }
  const pages: string[] = [];
  for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
    const page = await document.getPage(pageNumber);
    const content = await page.getTextContent();
    pages.push(content.items.map((item) => ("str" in item ? item.str : "")).join(" "));
    page.cleanup();
  }
  await loadingTask.destroy();
  const text = pages.join("\n");
  if (text.trim().length < 80) throw new PdfValidationError("No usable text found; scanned PDFs need OCR before upload");
  const lines = text.split("\n").map((line) => clean(line)).filter(Boolean);
  const courseTitle = lines.slice(0, 25).find((line) => /\b[A-Z]{2,5}[- ]?\d{3,4}\b/.test(line) && line.length > 8) ?? lines.find((line) => line.length > 12) ?? "Uploaded syllabus";
  const rawUnits: { number: number; title: string; lines: string[] }[] = [];
  lines.forEach((line) => {
    const match = line.match(unitPattern);
    if (match) rawUnits.push({ number: /^\d+$/.test(match[1]) ? Number(match[1]) : (roman[match[1].toUpperCase()] ?? rawUnits.length + 1), title: match[2] || `Unit ${rawUnits.length + 1}`, lines: [] });
    else if (rawUnits.length) rawUnits.at(-1)!.lines.push(line);
  });
  if (!rawUnits.length) rawUnits.push({ number: 1, title: courseTitle, lines });
  const excerpts: Record<string, string> = {};
  const units: Syllabus["units"] = rawUnits.slice(0, 30).map((unit) => {
    let candidates = unit.lines.map((line) => line.match(topicPattern)?.[1]).filter((line): line is string => Boolean(line));
    if (!candidates.length) candidates = unit.lines.filter((line) => line.length >= 18 && line.length <= 240);
    const seen = new Set<string>();
    const topics: SyllabusTopic[] = [];
    candidates.forEach((candidate) => {
      if (topics.length >= 12) return;
      const parts = candidate.split(/[,;•]/).map((part) => clean(part, 90)).filter(Boolean);
      const title = parts[0] ?? "";
      if (title.length < 4 || seen.has(title.toLowerCase()) || unitPattern.test(title)) return;
      seen.add(title.toLowerCase());
      topics.push({ topic_id: `u${unit.number}_t${topics.length + 1}`, title, subtopics: parts.slice(1, 9), exam_weight: weight(candidate), board_id: null });
    });
    if (!topics.length) topics.push({ topic_id: `u${unit.number}_t1`, title: clean(unit.title) || `Unit ${unit.number} concepts`, subtopics: [], exam_weight: "medium", board_id: null });
    excerpts[String(unit.number)] = unit.lines.join("\n").slice(0, 12_000);
    return { unit_number: unit.number, title: clean(unit.title), topics };
  });
  return { sha256, courseTitle: clean(courseTitle), units, excerpts };
}
