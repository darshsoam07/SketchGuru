# Security notes

## 1. Same-origin API proxy and client-IP trust

The browser only talks to the Next.js origin. `apps/web/src/lib/backend-proxy.ts`, mounted at `src/app/api/v1/[...path]/route.ts`, forwards `/api/v1/*` to FastAPI.

- Upstream address: server-only `API_INTERNAL_URL`, read at runtime. Verified absent from the client bundle.
- Only `accept`, `accept-language`, `content-type`, `content-length`, `cookie`, `user-agent` and `x-requested-with` are forwarded. Authentication and CSRF are still enforced by FastAPI, unchanged.
- Every `Set-Cookie` header is forwarded individually; responses are streamed (SSE stays incremental; `no-transform` stops compression buffering).
- Redirect `Location` headers pointing at the upstream are rewritten to relative paths (no internal host leak).

**Client IP.** Next.js passes a client-supplied `X-Forwarded-For` through unchanged and exposes no socket address to route handlers, so the proxy cannot learn the real peer itself.
FastAPI's rate limiter keys on the client address, therefore:

| Deployment | Setting | Behaviour |
|---|---|---|
| Default / local / Compose | `TRUST_PROXY_HEADERS` unset | All client forwarding headers are dropped (a spoofed header cannot change the bucket). FastAPI sees the web tier's address, so **all users share one rate-limit bucket** — acceptable for development, not for production. |
| Behind a trusted reverse proxy (nginx, ALB, Cloudflare…) that appends the real peer to `X-Forwarded-For` | `TRUST_PROXY_HEADERS=true` on `web`, and on `api` set `FORWARDED_ALLOW_IPS` to the web tier's address/CIDR | The last `X-Forwarded-For` entry (the one the trusted hop appended) is forwarded and used as the client IP. Never enable this when the Next.js server is directly internet-facing. |

Production release requirement: run behind such a proxy with the second row configured.

## 2. Production configuration guards

`APP_ENV` must be `development`, `test` or `production` (case-insensitive; anything else fails startup). With `production`, startup is refused when `JWT_SECRET` is missing (falls back to the public default), equals the default, looks like a placeholder, or has too little variety. MongoDB authentication is a **release requirement** that is documented but not yet enforced.

## 3. Proposed refresh-token concurrency strategy (NOT implemented — Phase 3)

Today a replayed, already-rotated refresh token is rejected (401) but the session family is not revoked. A fixed "10 second grace period" is deliberately **not** added, because it widens the replay window without defined semantics. Proposal to define and test first:

1. Store every refresh token with `family_id`, `status` (`active`/`rotated`/`revoked`), `rotated_at`, `replaced_by`; rotate with an atomic `find_one_and_update(status="active" -> "rotated")`.
2. Presenting a `rotated` token outside a small, configurable window (≤ 5 s) revokes the whole family and clears cookies (reuse = theft signal).
3. Inside the window, and only if the replacement has not itself been used, return a fresh **access token only** — never a new refresh token — so the window cannot extend what a stolen token is worth beyond one access-token lifetime.
4. Prefer eliminating the race client-side (one tab refreshes via Web Locks / BroadcastChannel) so the window can stay tiny.
5. Required tests: `asyncio.gather` double refresh (one rotation, one windowed access-only), replay after the window (family revoked), replay of a revoked family, window disabled = strict mode.

Also noted: when FastAPI rejects a replayed refresh token (401) the "clear cookies" headers are lost because they are set on an injected `Response` and `HTTPException` is raised; verified identical with and without the proxy.
