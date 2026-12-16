import "server-only";
import { isIP } from "node:net";

/**
 * Same-origin proxy from the browser to the FastAPI service (`/api/v1/*`).
 *
 * Security model (all of it is server-side; nothing here reaches client JavaScript):
 *  - The upstream address comes from the server-only `API_INTERNAL_URL` variable at *runtime*.
 *  - Only an allow-list of request headers is forwarded. Authentication (cookies) and the CSRF header
 *    (`X-Requested-With`) are forwarded untouched and are still enforced by FastAPI.
 *  - Client-supplied `X-Forwarded-*`, `Forwarded` and `X-Real-IP` headers are NEVER forwarded, because
 *    Next.js passes a client-supplied X-Forwarded-For through verbatim and the rate limiter would be spoofable.
 *    A client IP is forwarded only when `TRUST_PROXY_HEADERS=true`, i.e. an operator declares that a trusted
 *    reverse proxy sits in front of this server and appends the real peer address to X-Forwarded-For.
 *  - Every Set-Cookie header is forwarded individually; the response body is streamed (SSE stays incremental).
 *  - Only paths under `/api/v1/` are proxied, and redirects never leak the internal hostname.
 */

const API_PREFIX = "/api/v1/";
const FORWARDED_REQUEST_HEADERS = ["accept", "accept-language", "content-type", "content-length", "cookie", "user-agent", "x-requested-with"] as const;
// Hop-by-hop headers, plus headers that no longer describe the (already decoded / re-streamed) body.
const DROPPED_RESPONSE_HEADERS = new Set([
  "connection", "keep-alive", "proxy-authenticate", "proxy-authorization", "te", "trailer", "transfer-encoding", "upgrade",
  "content-length", "content-encoding", "set-cookie", "x-powered-by",
]);

function upstreamOrigin(): URL {
  const raw = process.env.API_INTERNAL_URL?.trim() || "http://localhost:8000";
  const url = new URL(raw);
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("API_INTERNAL_URL must be an http(s) URL");
  return new URL(url.origin);
}

/** Last X-Forwarded-For entry (the one appended by the trusted hop) — only if the operator opted in. */
export function trustedClientIp(headers: Headers, trust = process.env.TRUST_PROXY_HEADERS === "true"): string | null {
  if (!trust) return null;
  const entries = (headers.get("x-forwarded-for") ?? "").split(",").map((part) => part.trim()).filter(Boolean);
  const last = entries.at(-1);
  return last && isIP(last) ? last : null;
}

export function buildUpstreamHeaders(incoming: Headers): Headers {
  const headers = new Headers();
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = incoming.get(name);
    if (value !== null) headers.set(name, value);
  }
  const clientIp = trustedClientIp(incoming);
  if (clientIp) headers.set("x-forwarded-for", clientIp);
  return headers;
}

function isSafeApiPath(pathname: string): boolean {
  if (!pathname.startsWith(API_PREFIX) || pathname.includes("\\")) return false;
  let decoded: string;
  try { decoded = decodeURIComponent(pathname); } catch { return false; }
  return !decoded.split("/").some((segment) => segment === "..");
}

export async function proxyToBackend(request: Request): Promise<Response> {
  const incoming = new URL(request.url);
  if (!isSafeApiPath(incoming.pathname)) return Response.json({ detail: "Not found" }, { status: 404 });

  let origin: URL;
  try { origin = upstreamOrigin(); } catch { return Response.json({ detail: "Backend is not configured" }, { status: 500 }); }
  const target = new URL(incoming.pathname + incoming.search, origin);

  const method = request.method.toUpperCase();
  const init: RequestInit & { duplex?: "half" } = { method, headers: buildUpstreamHeaders(request.headers), redirect: "manual", cache: "no-store", signal: request.signal };
  if (method !== "GET" && method !== "HEAD") { init.body = request.body; init.duplex = "half"; }

  let upstream: Response;
  try { upstream = await fetch(target, init); }
  catch { return Response.json({ detail: "The SketchGuru API is unavailable" }, { status: 502 }); }

  const headers = new Headers();
  upstream.headers.forEach((value, name) => { if (!DROPPED_RESPONSE_HEADERS.has(name)) headers.set(name, value); });
  for (const cookie of upstream.headers.getSetCookie()) headers.append("set-cookie", cookie);

  const location = upstream.headers.get("location");
  if (location) {
    try {
      const resolved = new URL(location, target);
      headers.set("location", resolved.origin === origin.origin ? resolved.pathname + resolved.search : location);
    } catch { headers.delete("location"); }
  }
  if ((upstream.headers.get("content-type") ?? "").startsWith("text/event-stream")) {
    // `no-transform` stops Next's gzip layer from buffering the stream; X-Accel-Buffering covers nginx-style proxies.
    headers.set("cache-control", "no-cache, no-transform");
    headers.set("x-accel-buffering", "no");
  }
  return new Response(upstream.body, { status: upstream.status, statusText: upstream.statusText, headers });
}
