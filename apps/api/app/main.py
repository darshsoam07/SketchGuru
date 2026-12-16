from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.db import db, ensure_indexes
from app.routers import auth, boards, syllabi

settings = get_settings()


@asynccontextmanager
async def lifespan(_: FastAPI):
    await ensure_indexes()
    yield


app = FastAPI(title="SketchGuru API", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.web_origin],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "X-Requested-With"],
    expose_headers=["Retry-After"],
)
app.include_router(auth.router)
app.include_router(syllabi.router)
app.include_router(boards.router)


@app.get("/health")
async def health() -> dict[str, str]:
    await db.command("ping")
    return {"status": "ok", "llm_mode": settings.llm_mode}
