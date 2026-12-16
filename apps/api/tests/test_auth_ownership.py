from bson import ObjectId

from tests.conftest import register


async def test_argon2_storage_and_atomic_refresh_rotation(client):
    http, database = client
    response = await register(http)
    assert "password_hash" not in response.json()
    user = await database.users.find_one({"email": "student@example.com"})
    assert user["password_hash"].startswith("$argon2")
    assert user["password_hash"] != "very-secure-password"
    old_refresh = http.cookies.get("sg_refresh")
    sessions = await database.refresh_sessions.find().to_list()
    assert len(sessions) == 1
    assert sessions[0]["token_hash"] != old_refresh

    rotated = await http.post("/api/v1/auth/refresh", headers={"X-Requested-With": "SketchGuru"})
    assert rotated.status_code == 200
    new_refresh = http.cookies.get("sg_refresh")
    assert new_refresh != old_refresh
    assert len(await database.refresh_sessions.find().to_list()) == 1

    http.cookies.set("sg_refresh", old_refresh)
    reused = await http.post("/api/v1/auth/refresh", headers={"X-Requested-With": "SketchGuru"})
    assert reused.status_code == 401


async def test_csrf_and_cross_user_resources_return_safe_errors(client):
    http, database = client
    await register(http, "owner@example.com", "Owner User")
    owner = await database.users.find_one({"email": "owner@example.com"})
    board_id = ObjectId()
    syllabus_id = ObjectId()
    await database.boards.insert_one({"_id": board_id, "owner_id": owner["_id"], "topic": "Private", "level": "undergrad", "language": "en", "steps": []})
    await database.syllabi.insert_one({"_id": syllabus_id, "user_id": owner["_id"], "course_title": "Private", "units": []})
    await register(http, "other@example.com", "Other User")

    board = await http.get(f"/api/v1/boards/{board_id}")
    syllabus = await http.get(f"/api/v1/syllabi/{syllabus_id}")
    assert board.status_code == 404
    assert syllabus.status_code == 404
    assert board.json()["detail"] == "Board not found"

    csrf = await http.post(f"/api/v1/boards/{board_id}/what-breaks", json={"node_id": "client"})
    assert csrf.status_code == 403


async def test_logout_revokes_refresh_session(client):
    http, database = client
    await register(http)
    response = await http.post("/api/v1/auth/logout", headers={"X-Requested-With": "SketchGuru"})
    assert response.status_code == 200
    assert await database.refresh_sessions.count_documents({}) == 0
    assert (await http.get("/api/v1/auth/me")).status_code == 401
