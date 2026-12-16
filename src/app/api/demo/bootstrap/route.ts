import { listBoards, listProgress, listSyllabi } from "@web/lib/demo-store";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const [boards, syllabi, progress] = await Promise.all([listBoards(), listSyllabi(), listProgress()]);
    return Response.json({ boards, syllabi, progress, transport: "demo" });
  } catch {
    return Response.json({ message: "The demo notebook could not be opened" }, { status: 500 });
  }
}
