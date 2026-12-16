"use client";
import { boardSchema, boardRequestSchema, impactSchema, stepSchema, syllabusSchema, type Board, type BoardRequest, type GraphStep, type Impact, type StudyProgress, type Syllabus } from "./schema";

// Default: same-origin `/api/v1`, proxied server-side to FastAPI (see lib/backend-proxy.ts). The browser never sees the
// FastAPI address. The legacy PostgreSQL guest transport is opt-in (`NEXT_PUBLIC_DEMO_TRANSPORT=true`, a build-time flag
// that carries no address) and is scheduled for removal in Phase 2.
export const isDemoTransport = process.env.NEXT_PUBLIC_DEMO_TRANSPORT === "true";
const root = isDemoTransport ? "/api/demo" : "/api/v1";

export class ApiError extends Error {
  constructor(message: string, public status = 0) { super(message); this.name = "ApiError"; }
}
async function parseError(response: Response) {
  const body = await response.json().catch(() => null) as { detail?: string; message?: string } | null;
  return body?.detail ?? body?.message ?? `Request failed (${response.status})`;
}
async function request<T>(path: string, init: RequestInit = {}, retry = true): Promise<T> {
  const method = (init.method ?? "GET").toUpperCase();
  const headers = new Headers(init.headers);
  if (["POST", "PATCH", "DELETE"].includes(method)) headers.set("X-Requested-With", "SketchGuru");
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(`${root}${path}`, { ...init, headers, credentials: "include" });
  if (response.status === 401 && !isDemoTransport && retry && path !== "/auth/refresh") {
    const refreshed = await fetch(`${root}/auth/refresh`, { method: "POST", credentials: "include", headers: { "X-Requested-With": "SketchGuru" } });
    if (refreshed.ok) return request<T>(path, init, false);
  }
  if (!response.ok) throw new ApiError(await parseError(response), response.status);
  return response.json() as Promise<T>;
}

export type Bootstrap = { boards: Board[]; syllabi: Syllabus[]; progress: StudyProgress[]; transport: "demo" | "fastapi" };
export async function bootstrap(): Promise<Bootstrap> {
  if (!isDemoTransport) {
    let syllabi: Syllabus[] = [];
    let stored: Board[] = [];
    try {
      syllabi = await listSyllabi();
      stored = await listBoards();
    } catch (error) { if (!(error instanceof ApiError && error.status === 401)) throw error; }
    const seeds = await Promise.all(["demo_tcp", "demo_deadlock", "demo_normalization"].map(getBoard));
    const boards = [...stored, ...seeds.filter((seed) => !stored.some((board) => board.board_id === seed.board_id))];
    return { boards, syllabi, progress: [], transport: "fastapi" };
  }
  const data = await request<Bootstrap>("/bootstrap");
  return { ...data, boards: data.boards.map((board) => boardSchema.parse(board)), syllabi: data.syllabi.map((item) => syllabusSchema.parse(item)) };
}
export async function getBoard(id: string) { return boardSchema.parse(await request<unknown>(`/boards/${encodeURIComponent(id)}`)); }
export async function listBoards() { const rows = await request<unknown[]>("/boards"); return rows.map((row) => boardSchema.parse(row)); }
export async function listSyllabi() { const rows = await request<unknown[]>("/syllabi"); return rows.map((row) => syllabusSchema.parse(row)); }
export async function uploadSyllabus(file: File) {
  const body = new FormData(); body.append("file", file);
  return syllabusSchema.parse(await request<unknown>("/syllabi/upload", { method: "POST", body }));
}
export async function deleteSyllabus(id: string) { return request<{ ok: boolean }>(`/syllabi/${encodeURIComponent(id)}`, { method: "DELETE" }); }
export async function patchBoard(id: string, changes: { title?: string; last_step?: number; completed?: boolean; language?: "en" | "hinglish" }) {
  return request<{ ok: boolean }>(`/boards/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(changes) });
}
export async function analyseImpact(id: string, nodeId: string) {
  return impactSchema.parse(await request<unknown>(`/boards/${encodeURIComponent(id)}/what-breaks`, { method: "POST", body: JSON.stringify({ node_id: nodeId }) }));
}
export async function drilldown(id: string, nodeId: string) {
  return boardSchema.parse(await request<unknown>(`/boards/${encodeURIComponent(id)}/drilldown`, { method: "POST", body: JSON.stringify({ node_id: nodeId }) }));
}

export type StreamMeta = { board_id: string; topic: string; level: Board["level"]; language: Board["language"]; total_steps: number; cache_hit: boolean; mode: string };
export async function streamBoard(
  payload: BoardRequest,
  handlers: { onMeta: (meta: StreamMeta) => void; onStep: (step: GraphStep) => void },
  signal?: AbortSignal,
): Promise<Board> {
  const validPayload = boardRequestSchema.parse(payload);
  const response = await fetch(`${root}/boards/stream`, { method: "POST", credentials: "include", signal, headers: { "Content-Type": "application/json", "X-Requested-With": "SketchGuru" }, body: JSON.stringify(validPayload) });
  if (!response.ok) throw new ApiError(await parseError(response), response.status);
  if (!response.body) throw new ApiError("Streaming is unavailable in this browser");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = ""; let boardId = ""; let failure = "";
  const dispatch = (block: string) => {
    const lines = block.replaceAll("\r\n", "\n").split("\n");
    const event = lines.find((line) => line.startsWith("event:"))?.slice(6).trim();
    const raw = lines.filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trim()).join("\n");
    if (!event || !raw) return;
    const data = JSON.parse(raw) as unknown;
    if (event === "meta") { const meta = data as StreamMeta; boardId = meta.board_id; handlers.onMeta(meta); }
    if (event === "step") handlers.onStep(stepSchema.parse(data));
    if (event === "done") boardId = (data as { board_id: string }).board_id;
    if (event === "error") failure = (data as { message: string }).message;
  };
  while (true) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const blocks = buffer.split(/\r?\n\r?\n/); buffer = blocks.pop() ?? "";
    blocks.forEach(dispatch);
    if (done) { if (buffer.trim()) dispatch(buffer); break; }
  }
  if (failure) throw new ApiError(failure);
  if (!boardId) throw new ApiError("The stream ended without a board ID");
  return getBoard(boardId);
}

export type User = { id: string; email: string; name: string };
export async function login(email: string, password: string) { return request<User>("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) }); }
export async function register(name: string, email: string, password: string) { return request<User>("/auth/register", { method: "POST", body: JSON.stringify({ name, email, password }) }); }
export async function logout() { return request<{ ok: boolean }>("/auth/logout", { method: "POST" }); }
export async function me() { return request<User>("/auth/me"); }
