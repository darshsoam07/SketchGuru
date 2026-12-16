from datetime import timedelta
from typing import Any

from bson import ObjectId
from fastapi import APIRouter, Cookie, Depends, HTTPException, Response, status
from pymongo.errors import DuplicateKeyError

from app.schemas.api import LoginRequest, RegisterRequest, UserResponse
from app.security import (
    ACCESS_COOKIE,
    REFRESH_COOKIE,
    CurrentUser,
    Database,
    clear_session_cookies,
    hash_password,
    new_refresh_token,
    now_utc,
    rate_limit,
    require_csrf,
    set_session_cookies,
    verify_password,
)

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


def public_user(user: dict[str, Any]) -> dict[str, str]:
    return {"id": str(user["_id"]), "email": user["email"], "name": user["name"]}


async def create_session(database: Database, response: Response, user_id: ObjectId) -> None:
    raw, token_hash = new_refresh_token()
    await database.refresh_sessions.insert_one(
        {
            "user_id": user_id,
            "token_hash": token_hash,
            "created_at": now_utc(),
            "expires_at": now_utc() + timedelta(days=14),
        }
    )
    set_session_cookies(response, str(user_id), raw)


@router.post("/register", response_model=UserResponse, dependencies=[Depends(rate_limit(8, 300))])
async def register(payload: RegisterRequest, response: Response, database: Database) -> dict[str, str]:
    email = str(payload.email).lower()
    if await database.users.find_one({"email": email}):
        raise HTTPException(status.HTTP_409_CONFLICT, "An account already uses this email")
    document = {
        "email": email,
        "name": " ".join(payload.name.split()),
        "password_hash": hash_password(payload.password),
        "created_at": now_utc(),
    }
    try:
        result = await database.users.insert_one(document)
    except DuplicateKeyError:
        raise HTTPException(status.HTTP_409_CONFLICT, "An account already uses this email")
    document["_id"] = result.inserted_id
    await create_session(database, response, result.inserted_id)
    return public_user(document)


@router.post("/login", response_model=UserResponse, dependencies=[Depends(rate_limit(10, 300))])
async def login(payload: LoginRequest, response: Response, database: Database) -> dict[str, str]:
    user = await database.users.find_one({"email": str(payload.email).lower()})
    if not user or not verify_password(payload.password, user["password_hash"]):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid email or password")
    await create_session(database, response, user["_id"])
    return public_user(user)


@router.post(
    "/refresh",
    response_model=UserResponse,
    dependencies=[Depends(require_csrf), Depends(rate_limit(30, 60))],
)
async def refresh(
    response: Response,
    database: Database,
    refresh_token: str | None = Cookie(default=None, alias=REFRESH_COOKIE),
) -> dict[str, str]:
    if not refresh_token:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Refresh session required")
    import hashlib

    token_hash = hashlib.sha256(refresh_token.encode()).hexdigest()
    session = await database.refresh_sessions.find_one({"token_hash": token_hash})
    if not session:
        clear_session_cookies(response)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Refresh session was rotated or revoked")
    expires_at = session["expires_at"]
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=now_utc().tzinfo)
    if expires_at <= now_utc():
        await database.refresh_sessions.delete_one({"_id": session["_id"]})
        clear_session_cookies(response)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Refresh session expired")
    deleted = await database.refresh_sessions.delete_one(
        {"_id": session["_id"], "token_hash": token_hash}
    )
    if deleted.deleted_count != 1:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Refresh session already used")
    user = await database.users.find_one({"_id": session["user_id"]})
    if not user:
        clear_session_cookies(response)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Account no longer exists")
    await create_session(database, response, user["_id"])
    return public_user(user)


@router.post("/logout", dependencies=[Depends(require_csrf)])
async def logout(
    response: Response,
    database: Database,
    refresh_token: str | None = Cookie(default=None, alias=REFRESH_COOKIE),
) -> dict[str, bool]:
    if refresh_token:
        import hashlib

        token_hash = hashlib.sha256(refresh_token.encode()).hexdigest()
        await database.refresh_sessions.delete_one({"token_hash": token_hash})
    clear_session_cookies(response)
    return {"ok": True}


@router.get("/me", response_model=UserResponse)
async def me(user: CurrentUser) -> dict[str, str]:
    return public_user(user)
