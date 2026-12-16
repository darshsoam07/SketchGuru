from copy import deepcopy
from typing import Annotated, Any

from bson import ObjectId
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from pymongo.errors import DuplicateKeyError

from app.config import get_settings
from app.schemas.api import SyllabusResponse
from app.security import CurrentUser, Database, now_utc, rate_limit, require_csrf
from app.services.mock_data import MOCK_SYLLABUS
from app.services.syllabus_parser import SyllabusParseError, parse_syllabus

router = APIRouter(prefix="/api/v1/syllabi", tags=["syllabi"])
settings = get_settings()


def serialize_syllabus(document: dict[str, Any]) -> dict[str, Any]:
    return {
        "syllabus_id": str(document["_id"]),
        "course_title": document["course_title"],
        "units": document["units"],
        "created_at": document.get("created_at"),
    }


@router.post(
    "/upload",
    dependencies=[Depends(require_csrf), Depends(rate_limit(8, 300))],
)
async def upload_syllabus(
    database: Database,
    user: CurrentUser,
    file: Annotated[UploadFile, File(description="Text-based university syllabus PDF")],
) -> dict[str, Any]:
    data = await file.read(settings.max_upload_bytes + 1)
    await file.close()
    if len(data) > settings.max_upload_bytes:
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "PDF must be at most 10 MB")
    try:
        parsed = parse_syllabus(data, settings.max_pdf_pages, settings.max_pdf_excerpt_chars)
    except SyllabusParseError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(exc)) from exc
    finally:
        del data
    existing = await database.syllabi.find_one(
        {"user_id": user["_id"], "file_sha256": parsed.sha256}
    )
    if existing:
        return {**serialize_syllabus(existing), "duplicate": True}
    document = {
        "user_id": user["_id"],
        "file_sha256": parsed.sha256,
        "course_title": parsed.syllabus.course_title,
        "units": [unit.model_dump() for unit in parsed.syllabus.units],
        "excerpts": {str(key): value for key, value in parsed.excerpts.items()},
        "original_filename": (file.filename or "syllabus.pdf")[:180],
        "created_at": now_utc(),
    }
    try:
        result = await database.syllabi.insert_one(document)
    except DuplicateKeyError:
        existing = await database.syllabi.find_one(
            {"user_id": user["_id"], "file_sha256": parsed.sha256}
        )
        return {**serialize_syllabus(existing), "duplicate": True}
    document["_id"] = result.inserted_id
    return {**serialize_syllabus(document), "duplicate": False}


@router.get("", response_model=list[SyllabusResponse])
async def list_syllabi(database: Database, user: CurrentUser) -> list[dict[str, Any]]:
    cursor = database.syllabi.find({"user_id": user["_id"]}).sort("created_at", -1)
    documents = await cursor.to_list(length=100)
    if not documents and settings.demo_mode:
        sample = deepcopy(MOCK_SYLLABUS)
        sample.pop("syllabus_id", None)
        sample.update({"user_id": user["_id"], "file_sha256": "seeded-os-syllabus-v1", "created_at": now_utc(), "excerpts": {}})
        try:
            result = await database.syllabi.insert_one(sample)
            sample["_id"] = result.inserted_id
            documents = [sample]
        except DuplicateKeyError:
            documents = await database.syllabi.find({"user_id": user["_id"]}).to_list(length=100)
    return [serialize_syllabus(document) for document in documents]


@router.get("/{syllabus_id}", response_model=SyllabusResponse)
async def get_syllabus(syllabus_id: str, database: Database, user: CurrentUser) -> dict[str, Any]:
    try:
        document = await database.syllabi.find_one({"_id": ObjectId(syllabus_id), "user_id": user["_id"]})
    except Exception:
        document = None
    if not document:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Syllabus not found")
    return serialize_syllabus(document)


@router.delete("/{syllabus_id}", dependencies=[Depends(require_csrf)])
async def delete_syllabus(syllabus_id: str, database: Database, user: CurrentUser) -> dict[str, bool]:
    try:
        result = await database.syllabi.delete_one({"_id": ObjectId(syllabus_id), "user_id": user["_id"]})
    except Exception:
        result = None
    if not result or result.deleted_count != 1:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Syllabus not found")
    await database.boards.update_many(
        {"owner_id": user["_id"], "syllabus_id": syllabus_id},
        {"$unset": {"syllabus_id": "", "topic_id": "", "unit_number": ""}},
    )
    return {"ok": True}
