import hashlib
import secrets
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from typing import Annotated, Any

import jwt
from fastapi import Cookie, Depends, HTTPException, Request, Response, status
from motor.motor_asyncio import AsyncIOMotorDatabase
from pwdlib import PasswordHash

from app.config import get_settings
from app.db import get_db

settings = get_settings()
password_hash = PasswordHash.recommended()
ACCESS_COOKIE = "sg_access"
REFRESH_COOKIE = "sg_refresh"


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def hash_password(password: str) -> str:
    return password_hash.hash(password)


def verify_password(password: str, encoded: str) -> bool:
    try:
        return password_hash.verify(password, encoded)
    except Exception:
        return False


def create_access_token(user_id: str) -> str:
    now = now_utc()
    payload = {
        "sub": user_id,
        "type": "access",
        "iat": now,
        "exp": now + timedelta(minutes=settings.access_token_minutes),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def new_refresh_token() -> tuple[str, str]:
    raw = secrets.token_urlsafe(48)
    return raw, hashlib.sha256(raw.encode()).hexdigest()


def set_session_cookies(response: Response, user_id: str, refresh: str) -> None:
    common: dict[str, Any] = {
        "httponly": True,
        "secure": settings.cookie_secure or settings.production,
        "samesite": "lax",
        "path": "/",
    }
    response.set_cookie(
        ACCESS_COOKIE,
        create_access_token(user_id),
        max_age=settings.access_token_minutes * 60,
        **common,
    )
    response.set_cookie(
        REFRESH_COOKIE,
        refresh,
        max_age=settings.refresh_token_days * 86400,
        **common,
    )


def clear_session_cookies(response: Response) -> None:
    response.delete_cookie(ACCESS_COOKIE, path="/")
    response.delete_cookie(REFRESH_COOKIE, path="/")


async def current_user(
    access_token: Annotated[str | None, Cookie(alias=ACCESS_COOKIE)] = None,
    database: AsyncIOMotorDatabase = Depends(get_db),
) -> dict[str, Any]:
    if not access_token:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Authentication required")
    try:
        payload = jwt.decode(
            access_token, settings.jwt_secret, algorithms=[settings.jwt_algorithm]
        )
        if payload.get("type") != "access" or not payload.get("sub"):
            raise ValueError("wrong token type")
    except (jwt.PyJWTError, ValueError):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired session")
    from bson import ObjectId

    try:
        user = await database.users.find_one({"_id": ObjectId(payload["sub"])})
    except Exception:
        user = None
    if not user:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Account no longer exists")
    return user


async def require_csrf(request: Request) -> None:
    if request.headers.get("X-Requested-With") != "SketchGuru":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Missing SketchGuru CSRF header")


async def optional_user(
    access_token: Annotated[str | None, Cookie(alias=ACCESS_COOKIE)] = None,
    database: AsyncIOMotorDatabase = Depends(get_db),
) -> dict[str, Any] | None:
    if not access_token:
        return None
    try:
        payload = jwt.decode(access_token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
        if payload.get("type") != "access" or not payload.get("sub"):
            return None
        from bson import ObjectId
        return await database.users.find_one({"_id": ObjectId(payload["sub"])})
    except Exception:
        return None


CurrentUser = Annotated[dict[str, Any], Depends(current_user)]
OptionalUser = Annotated[dict[str, Any] | None, Depends(optional_user)]
Database = Annotated[AsyncIOMotorDatabase, Depends(get_db)]

_buckets: dict[str, deque[float]] = defaultdict(deque)


def rate_limit(limit: int, window_seconds: int = 60):
    async def dependency(request: Request) -> None:
        key = f"{request.client.host if request.client else 'unknown'}:{request.url.path}"
        now = time.monotonic()
        bucket = _buckets[key]
        while bucket and bucket[0] <= now - window_seconds:
            bucket.popleft()
        if len(bucket) >= limit:
            raise HTTPException(
                status.HTTP_429_TOO_MANY_REQUESTS,
                "Too many requests; please try again shortly",
                headers={"Retry-After": str(window_seconds)},
            )
        bucket.append(now)

    return dependency
