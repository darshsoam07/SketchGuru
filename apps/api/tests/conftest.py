from collections.abc import AsyncGenerator

import pytest
from httpx import ASGITransport, AsyncClient
from mongomock_motor import AsyncMongoMockClient

from app.db import get_db
from app.main import app


@pytest.fixture
async def client() -> AsyncGenerator[tuple[AsyncClient, object], None]:
    database = AsyncMongoMockClient()["sketchguru_test"]

    async def override_db():
        yield database

    app.dependency_overrides[get_db] = override_db
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as http_client:
        yield http_client, database
    app.dependency_overrides.clear()


async def register(client: AsyncClient, email: str = "student@example.com", name: str = "Test Student"):
    response = await client.post("/api/v1/auth/register", json={"email": email, "name": name, "password": "very-secure-password"})
    assert response.status_code == 200, response.text
    return response
