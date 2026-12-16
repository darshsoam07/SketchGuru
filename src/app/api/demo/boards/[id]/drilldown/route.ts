import { z } from "zod";
import { deriveDrilldown } from "@web/lib/graph";
import { getBoard, insertDerivedBoard } from "@web/lib/demo-store";
export const dynamic = "force-dynamic";
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (request.headers.get("X-Requested-With") !== "SketchGuru") return Response.json({ message: "Missing SketchGuru CSRF header" }, { status: 403 });
  const body = z.object({ node_id: z.string().min(1).max(48) }).safeParse(await request.json().catch(() => null));
  if (!body.success) return Response.json({ message: "A node_id is required" }, { status: 422 });
  const board = await getBoard((await params).id);
  if (!board) return Response.json({ message: "Board not found" }, { status: 404 });
  try {
    const graph = deriveDrilldown(board, body.data.node_id);
    const child = await insertDerivedBoard(board, graph);
    return Response.json(child);
  } catch (error) { return Response.json({ message: error instanceof Error ? error.message : "Drill-down failed" }, { status: 422 }); }
}
