import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { demoBoards } from "@/db/schema";
import { getBoard, saveProgress } from "@web/lib/demo-store";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
export async function GET(_: Request, { params }: Context) {
  const board = await getBoard((await params).id);
  return board ? Response.json(board) : Response.json({ message: "Board not found" }, { status: 404 });
}
export async function PATCH(request: Request, { params }: Context) {
  if (request.headers.get("X-Requested-With") !== "SketchGuru") return Response.json({ message: "Missing SketchGuru CSRF header" }, { status: 403 });
  const { id } = await params;
  const board = await getBoard(id);
  if (!board) return Response.json({ message: "Board not found" }, { status: 404 });
  const schema = z.object({ title: z.string().trim().min(2).max(160).optional(), last_step: z.number().int().min(1).max(8).optional(), completed: z.boolean().optional(), language: z.enum(["en", "hinglish"]).optional() }).strict();
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ message: "Invalid board update" }, { status: 422 });
  const { title, ...progress } = parsed.data;
  if (title || parsed.data.language) {
    const graph = { topic: title ?? board.topic, level: board.level, language: parsed.data.language ?? board.language, steps: board.steps };
    await db.update(demoBoards).set({ topic: graph.topic, graph, updatedAt: new Date() }).where(eq(demoBoards.id, id));
  }
  await saveProgress(id, progress);
  return Response.json({ ok: true, updated: Object.keys(parsed.data) });
}
