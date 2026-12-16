import "server-only";
import { randomUUID } from "crypto";
import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { demoBoards, demoProgress, demoSyllabi } from "@/db/schema";
import { sampleSyllabus, seedBoards, findSeed } from "./demo-data";
import type { Board, BoardRequest, GraphBoard, StudyProgress, Syllabus } from "./schema";

let seeded: Promise<void> | undefined;

async function seed() {
  await Promise.all(seedBoards.map(({ id, graph }) => db.insert(demoBoards).values({ id, topic: graph.topic, graph }).onConflictDoNothing()));
  await db.insert(demoSyllabi).values({ id: sampleSyllabus.syllabus_id, courseTitle: sampleSyllabus.course_title, units: sampleSyllabus.units, excerpts: sampleSyllabus.excerpts, fileSha256: "seeded-os-syllabus-v1", originalFilename: "CS-501-sample.pdf" }).onConflictDoNothing();
}

export function ensureDemoData() {
  seeded ??= seed().catch((error) => { seeded = undefined; throw error; });
  return seeded;
}

type BoardRow = typeof demoBoards.$inferSelect;
export function rowToBoard(row: BoardRow): Board {
  return { ...row.graph, board_id: row.id, owner_id: "demo", parent_board_id: row.parentBoardId, syllabus_id: row.syllabusId, topic_id: row.topicId, unit_number: row.unitNumber, created_at: row.createdAt.toISOString(), updated_at: row.updatedAt.toISOString() };
}

type SyllabusRow = typeof demoSyllabi.$inferSelect;
export function rowToSyllabus(row: SyllabusRow): Syllabus {
  return { syllabus_id: row.id, course_title: row.courseTitle, units: row.units, created_at: row.createdAt.toISOString() };
}

export async function listBoards() {
  await ensureDemoData();
  return (await db.select().from(demoBoards).orderBy(desc(demoBoards.updatedAt))).map(rowToBoard);
}
export async function getBoard(id: string) {
  await ensureDemoData();
  const [row] = await db.select().from(demoBoards).where(eq(demoBoards.id, id)).limit(1);
  return row ? rowToBoard(row) : null;
}
export async function listSyllabi() {
  await ensureDemoData();
  return (await db.select().from(demoSyllabi).orderBy(desc(demoSyllabi.createdAt))).map(rowToSyllabus);
}
export async function listProgress(): Promise<StudyProgress[]> {
  await ensureDemoData();
  const rows = await db.select().from(demoProgress).orderBy(asc(demoProgress.boardId));
  return rows.map((row) => ({ board_id: row.boardId, last_step: row.lastStep, language: row.language, completed: row.completed }));
}

export class DemoGenerationError extends Error {}
export async function generateDemoBoard(request: BoardRequest) {
  await ensureDemoData();
  const seed = findSeed(request.topic);
  if (!seed) throw new DemoGenerationError("Hosted deterministic mode includes three authored boards. Run the FastAPI service with LLM_MODE=live for custom topics.");
  const graph = { ...structuredClone(seed.graph), topic: request.topic, level: request.level, language: request.language };
  const id = `board_${randomUUID().replaceAll("-", "")}`;
  let unitNumber: number | null = null;
  let syllabusLink: { id: string; units: Syllabus["units"] } | null = null;
  if (request.syllabus_id && request.topic_id) {
    const [row] = await db.select().from(demoSyllabi).where(eq(demoSyllabi.id, request.syllabus_id)).limit(1);
    if (!row) throw new DemoGenerationError("Syllabus not found");
    const units = structuredClone(row.units);
    const unit = units.find((item) => item.topics.some((topic) => topic.topic_id === request.topic_id));
    const topic = unit?.topics.find((item) => item.topic_id === request.topic_id);
    if (!unit || !topic) throw new DemoGenerationError("Syllabus topic not found");
    topic.board_id = id;
    unitNumber = unit.unit_number;
    syllabusLink = { id: row.id, units };
  }
  await db.transaction(async (transaction) => {
    await transaction.insert(demoBoards).values({ id, topic: graph.topic, graph, syllabusId: request.syllabus_id ?? null, topicId: request.topic_id ?? null, unitNumber });
    await transaction.insert(demoProgress).values({ boardId: id, lastStep: 1, language: request.language, completed: false });
    if (syllabusLink) await transaction.update(demoSyllabi).set({ units: syllabusLink.units }).where(eq(demoSyllabi.id, syllabusLink.id));
  });
  const board = await getBoard(id);
  if (!board) throw new Error("Generated board could not be reloaded");
  return { board, cacheHit: false };
}

export async function saveProgress(boardId: string, changes: { last_step?: number; completed?: boolean; language?: "en" | "hinglish" }) {
  await ensureDemoData();
  const values = { lastStep: changes.last_step, language: changes.language, completed: changes.completed, updatedAt: new Date() };
  await db.insert(demoProgress).values({ boardId, lastStep: changes.last_step ?? 1, language: changes.language ?? "en", completed: changes.completed ?? false }).onConflictDoUpdate({ target: demoProgress.boardId, set: values });
}

export async function insertDerivedBoard(parent: Board, graph: GraphBoard) {
  const id = `board_${randomUUID().replaceAll("-", "")}`;
  await db.insert(demoBoards).values({ id, topic: graph.topic, graph, parentBoardId: parent.board_id });
  return getBoard(id);
}
