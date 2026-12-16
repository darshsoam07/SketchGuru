from collections.abc import AsyncGenerator

from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase

from app.config import get_settings

settings = get_settings()
client = AsyncIOMotorClient(settings.mongodb_uri, serverSelectionTimeoutMS=5000)
db = client[settings.mongodb_db]


async def get_db() -> AsyncGenerator[AsyncIOMotorDatabase, None]:
    yield db


async def ensure_indexes(database: AsyncIOMotorDatabase = db) -> None:
    await database.users.create_index("email", unique=True)
    await database.refresh_sessions.create_index("token_hash", unique=True)
    await database.refresh_sessions.create_index("expires_at", expireAfterSeconds=0)
    await database.syllabi.create_index([("user_id", 1), ("created_at", -1)])
    await database.syllabi.create_index(
        [("user_id", 1), ("file_sha256", 1)], unique=True
    )
    await database.boards.create_index([("owner_id", 1), ("updated_at", -1)])
    await database.boards.create_index([("syllabus_id", 1), ("unit_number", 1)])
    await database.boards.create_index("parent_board_id")
    await database.prompt_cache.create_index(
        [
            ("topic_hash", 1),
            ("level", 1),
            ("language", 1),
            ("syllabus_context_hash", 1),
        ],
        unique=True,
    )
    await database.study_progress.create_index(
        [("owner_id", 1), ("board_id", 1)], unique=True
    )
