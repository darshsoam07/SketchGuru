# SketchGuru

An interactive visual learning agent for Indian university and engineering students. A backend agent decomposes a concept into incremental graph JSON; Pydantic v2 validates and repairs it; ELK computes all geometry; Excalidraw renders and progressively reveals the result. The model never supplies coordinates, dimensions, or arrow geometry.

## Repository map

```text
.
├── docker-compose.yml             # web + api + mongo, health checks, persistent volume
├── apps/
│   ├── api/
│   │   ├── app/
│   │   │   ├── main.py            # FastAPI, explicit credentialed CORS, lifespan indexes
│   │   │   ├── config.py          # pydantic-settings, server-only secrets
│   │   │   ├── db.py              # Motor connection and required indexes
│   │   │   ├── security.py        # Argon2, JWT, refresh hashes, cookies, CSRF, limits
│   │   │   ├── schemas/           # strict graph and transport contracts
│   │   │   ├── services/          # LLM + repair, PDF parser, three authored seeds
│   │   │   └── routers/           # auth, syllabi, boards/SSE, drill-down, impact
│   │   └── tests/                 # graph/repair, auth/ownership, PDF pytest suites
│   └── web/
│       ├── src/lib/               # Zod, API/SSE, ELK, compiler, graph algorithms, export
│       ├── src/components/        # studio, Excalidraw stage, syllabus, revision, hero
│       └── src/app/               # App Router pages and global design system
└── src/                           # preview entrypoint + labeled PostgreSQL demo transport
```

## Runtime modes

- **Local full stack:** set `NEXT_PUBLIC_API_URL=http://localhost:8000`. The browser talks directly to FastAPI with credentialed HttpOnly cookies. `LLM_MODE=live` enables an OpenAI-compatible chat-completions endpoint; the key is read only by Python on the server.
- **Deterministic local API:** `LLM_MODE=mock` supports exactly TCP Three-Way Handshake, OS Deadlock & Coffman Conditions, and DBMS 1NF to 3NF Normalization. It returns a clear error for other topics rather than fabricating a generic answer. `DEMO_MODE=true` exposes only the three seeded boards to guests; generation and uploads still require an account.
- **Hosted preview:** with no `NEXT_PUBLIC_API_URL`, the UI explicitly identifies its deterministic guest transport. The included Next route handlers use the same Zod graph contract and graph algorithms, persist boards/syllabi/progress in PostgreSQL through Drizzle, stream real SSE events, and parse uploaded text PDFs. It is not presented as a live LLM or as credential authentication.

## Security and data boundaries

Passwords are hashed using Argon2 through pwdlib. Access JWTs last 15 minutes. Refresh tokens are opaque, rotate on every refresh, last 14 days, and are stored only as SHA-256 hashes with a Mongo TTL index. Cookies are HttpOnly and SameSite=Lax; Secure is forced in production. State-changing cookie-authenticated requests require `X-Requested-With: SketchGuru`. CORS uses one explicit origin with credentials. Owner-scoped lookups return 404 across accounts. Uploaded PDF bytes are discarded after extraction; Mongo stores structured topics and bounded excerpts. Syllabus text is JSON-encoded inside an explicit untrusted-data delimiter in agent prompts.

## Core API

- Auth: `POST /api/v1/auth/register`, `/login`, `/refresh`, `/logout`; `GET /api/v1/auth/me`
- Syllabi: `POST /api/v1/syllabi/upload`; `GET /api/v1/syllabi`; `GET|DELETE /api/v1/syllabi/{id}`
- Boards: `GET /api/v1/boards`; `POST /api/v1/boards/stream`; `GET|PATCH /api/v1/boards/{id}`; `POST /api/v1/boards/{id}/drilldown`; `POST /api/v1/boards/{id}/what-breaks`
- Health: `GET /health`
- SSE event names: `meta`, `step`, `done`, and `error`

## Exact local startup

### Docker (FastAPI + MongoDB + Next.js)

```bash
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
# Replace JWT_SECRET in apps/api/.env with a random value of at least 32 characters.
# Keep LLM_MODE=mock for keyless startup, or set LLM_MODE=live and LLM_API_KEY.
docker compose up --build
```

Open `http://localhost:3000`. API documentation is at `http://localhost:8000/docs`; health is at `http://localhost:8000/health`. Register through `/login`, then open the three seed boards or upload a text-based PDF.

### Direct frontend development with hosted demo transport

```bash
cp .env.example .env                         # provide your local PostgreSQL DATABASE_URL
npm ci
npx drizzle-kit push
npm run dev
```

Do not set `NEXT_PUBLIC_API_URL` in this mode. The page labels the transport as deterministic demo mode.

### Backend development and automated tests

```bash
cd apps/api
python3.12 -m venv .venv
source .venv/bin/activate
pip install -e '.[test]'
cp .env.example .env
uvicorn app.main:app --reload --port 8000
pytest -q
```

The auth/ownership tests use an in-memory Mongo-compatible test double; no production database is touched. PDF fixtures are generated as real PDF files in the tests.

## Exact verification commands

From the repository root:

```bash
# Python contract, repair, auth rotation/ownership, and PDF tests
cd apps/api && pytest -q && cd ../..

# Next.js route type generation
bash -lc 'set -o pipefail; npx next typegen 2>&1 | tee /tmp/next-typegen.log'

# Strict TypeScript
bash -lc 'set -o pipefail; npm exec tsc -- --noEmit --pretty false 2>&1 | tee /tmp/tsc.log'

# Production build
bash -lc 'set -o pipefail; npm run build 2>&1 | tee /tmp/build.log'

# Docker health checks
docker compose ps
curl --fail http://localhost:8000/health
curl --fail http://localhost:3000/api/health
```

To verify a real credentialed SSE request after registering through the UI, export the browser's `sg_access` and `sg_refresh` cookies only in your local development environment, or use this cookie-jar flow:

```bash
curl -c /tmp/sg.cookies -H 'Content-Type: application/json' \
  -d '{"name":"Test Student","email":"student@example.com","password":"very-secure-password"}' \
  http://localhost:8000/api/v1/auth/register

curl -N -b /tmp/sg.cookies -H 'X-Requested-With: SketchGuru' \
  -H 'Content-Type: application/json' \
  -d '{"topic":"TCP Three-Way Handshake","level":"undergrad","language":"en"}' \
  http://localhost:8000/api/v1/boards/stream
```

The stream must contain `meta`, six `step` events, and `done`; no event contains `x`, `y`, `width`, `height`, or Excalidraw elements. Geometry is computed only in `apps/web/src/lib/elk-layout.ts`.
