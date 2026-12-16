import { boardRequestSchema, type GraphStep } from "@web/lib/schema";
import { DemoGenerationError, generateDemoBoard } from "@web/lib/demo-store";
export const dynamic = "force-dynamic";
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
export async function POST(request: Request) {
  if (request.headers.get("X-Requested-With") !== "SketchGuru") return Response.json({ message: "Missing SketchGuru CSRF header" }, { status: 403 });
  const parsed = boardRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ message: parsed.error.issues[0]?.message ?? "Invalid topic" }, { status: 422 });
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (event: string, data: unknown) => controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      try {
        const { board, cacheHit } = await generateDemoBoard(parsed.data);
        emit("meta", { board_id: board.board_id, topic: board.topic, level: board.level, language: board.language, total_steps: board.steps.length, cache_hit: cacheHit, mode: "mock" });
        for (const step of board.steps) { emit("step", step satisfies GraphStep); await wait(70); }
        emit("done", { board_id: board.board_id, steps: board.steps.length });
      } catch (error) {
        emit("error", { message: error instanceof DemoGenerationError ? error.message : "Board generation failed safely; no layout data was produced." });
      } finally { controller.close(); }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", "X-Accel-Buffering": "no" } });
}
