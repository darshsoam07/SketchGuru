import { proxyToBackend } from "@web/lib/backend-proxy";

// Same-origin gateway to FastAPI. See apps/web/src/lib/backend-proxy.ts for the security model.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const GET = proxyToBackend;
export const POST = proxyToBackend;
export const PATCH = proxyToBackend;
export const DELETE = proxyToBackend;
