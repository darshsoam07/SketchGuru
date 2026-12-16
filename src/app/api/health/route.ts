export const dynamic = "force-dynamic";

// Liveness of the web tier = "can it reach the FastAPI service it proxies to?".
// The legacy PostgreSQL guest transport (Phase 2 removal) keeps its own check, selected by the same build-time flag the client uses.
export async function GET() {
  if (process.env.NEXT_PUBLIC_DEMO_TRANSPORT === "true") {
    try {
      const [{ db }, { sql }, { ensureDemoData }] = await Promise.all([import("@/db"), import("drizzle-orm"), import("@web/lib/demo-store")]);
      await db.execute(sql`select 1`);
      await ensureDemoData();
      return Response.json({ ok: true, service: "web", transport: "demo", database: "postgresql" });
    } catch {
      return Response.json({ ok: false, service: "web", transport: "demo", check: "postgresql", error: "unreachable" }, { status: 503 });
    }
  }
  const upstream = process.env.API_INTERNAL_URL?.trim() || "http://localhost:8000";
  try {
    const response = await fetch(new URL("/health", upstream), { cache: "no-store", signal: AbortSignal.timeout(3000) });
    if (!response.ok) return Response.json({ ok: false, service: "web", transport: "fastapi", check: "fastapi", error: "unhealthy", upstream_status: response.status }, { status: 503 });
    return Response.json({ ok: true, service: "web", transport: "fastapi", api: "fastapi" });
  } catch {
    return Response.json({ ok: false, service: "web", transport: "fastapi", check: "fastapi", error: "unreachable" }, { status: 503 });
  }
}
