import { randomUUID } from "crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { demoSyllabi } from "@/db/schema";
import { extractSyllabus, PdfValidationError } from "@web/lib/pdf";
import { rowToSyllabus } from "@web/lib/demo-store";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  if (request.headers.get("X-Requested-With") !== "SketchGuru") return Response.json({ message: "Missing SketchGuru CSRF header" }, { status: 403 });
  try {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return Response.json({ message: "Choose a PDF file" }, { status: 422 });
    if (file.size > 10 * 1024 * 1024) return Response.json({ message: "PDF must be at most 10 MB" }, { status: 413 });
    const parsed = await extractSyllabus(await file.arrayBuffer());
    const [existing] = await db.select().from(demoSyllabi).where(eq(demoSyllabi.fileSha256, parsed.sha256)).limit(1);
    if (existing) return Response.json({ ...rowToSyllabus(existing), duplicate: true });
    const id = `syl_${randomUUID().replaceAll("-", "")}`;
    const [row] = await db.insert(demoSyllabi).values({ id, courseTitle: parsed.courseTitle, units: parsed.units, excerpts: parsed.excerpts, fileSha256: parsed.sha256, originalFilename: file.name.slice(0, 180) }).returning();
    return Response.json({ ...rowToSyllabus(row), duplicate: false });
  } catch (error) {
    if (error instanceof PdfValidationError) return Response.json({ message: error.message }, { status: 422 });
    return Response.json({ message: "The syllabus could not be parsed safely" }, { status: 422 });
  }
}
