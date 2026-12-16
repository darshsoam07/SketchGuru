import { eq } from "drizzle-orm";
import { db } from "@/db";
import { demoBoards, demoSyllabi } from "@/db/schema";
import { listSyllabi } from "@web/lib/demo-store";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
export async function GET(_: Request, { params }: Context) {
  const { id } = await params;
  const syllabus = (await listSyllabi()).find((item) => item.syllabus_id === id);
  return syllabus ? Response.json(syllabus) : Response.json({ message: "Syllabus not found" }, { status: 404 });
}
export async function DELETE(request: Request, { params }: Context) {
  if (request.headers.get("X-Requested-With") !== "SketchGuru") return Response.json({ message: "Missing SketchGuru CSRF header" }, { status: 403 });
  const { id } = await params;
  const [deleted] = await db.delete(demoSyllabi).where(eq(demoSyllabi.id, id)).returning({ id: demoSyllabi.id });
  if (!deleted) return Response.json({ message: "Syllabus not found" }, { status: 404 });
  await db.update(demoBoards).set({ syllabusId: null, topicId: null, unitNumber: null }).where(eq(demoBoards.syllabusId, id));
  return Response.json({ ok: true });
}
