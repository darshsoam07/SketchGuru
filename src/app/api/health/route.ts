export const dynamic = "force-dynamic";
export async function GET() {
  try {
    if (process.env.DATABASE_URL) {
      const [{ db }, { sql }] = await Promise.all([import("@/db"), import("drizzle-orm")]);
      await db.execute(sql`select 1`);
      if (!process.env.NEXT_PUBLIC_API_URL) {
        const { ensureDemoData } = await import("@web/lib/demo-store");
        await ensureDemoData();
      }
      return Response.json({ ok: true, service: "web", database: "postgresql" });
    }
    const response = await fetch(`${process.env.API_INTERNAL_URL ?? "http://localhost:8000"}/health`, { cache: "no-store" });
    if (!response.ok) throw new Error("API unhealthy");
    return Response.json({ ok: true, service: "web", api: "fastapi" });
  } catch {
    return Response.json({ ok: false }, { status: 500 });
  }
}
