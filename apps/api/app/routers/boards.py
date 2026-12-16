import asyncio
import json
from copy import deepcopy
from datetime import datetime
from typing import Any

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Response, status
from fastapi.responses import StreamingResponse

from app.config import get_settings
from app.schemas.api import BoardPatch, BoardRequest, BoardResponse, DrilldownRequest, WhatBreaksRequest
from app.schemas.graph import GraphBoard, GraphStep, WhatBreaksResponse
from app.security import CurrentUser, Database, OptionalUser, now_utc, rate_limit, require_csrf
from app.services.agent import AgentGenerationError, generate_board
from app.services.mock_data import MOCK_BOARDS, seed_for_topic

router = APIRouter(prefix="/api/v1/boards", tags=["boards"])
settings = get_settings()


def serialize_board(document: dict[str, Any]) -> dict[str, Any]:
    result = deepcopy(document)
    result.pop("llm_mode", None)
    result["board_id"] = str(result.pop("_id"))
    if isinstance(result.get("owner_id"), ObjectId):
        result["owner_id"] = str(result["owner_id"])
    if isinstance(result.get("parent_board_id"), ObjectId):
        result["parent_board_id"] = str(result["parent_board_id"])
    return result


def cumulative(board: GraphBoard) -> tuple[dict[str, Any], dict[str, Any], dict[str, int]]:
    nodes: dict[str, Any] = {}
    edges: dict[str, Any] = {}
    introduced: dict[str, int] = {}
    for step in board.steps:
        for node in step.add_nodes:
            nodes[node.id] = node
            introduced[node.id] = step.step
        for edge in step.add_edges:
            edges[edge.id] = edge
            introduced[edge.id] = step.step
    return nodes, edges, introduced


async def owned_board(board_id: str, database: Database, user: CurrentUser) -> dict[str, Any]:
    try:
        document = await database.boards.find_one({"_id": ObjectId(board_id), "owner_id": user["_id"]})
    except Exception:
        document = None
    if not document:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Board not found")
    return document


async def actionable_board(board_id: str, database: Database, user: CurrentUser) -> dict[str, Any]:
    if settings.demo_mode and board_id in MOCK_BOARDS:
        return {"_id": board_id, "owner_id": user["_id"], **deepcopy(MOCK_BOARDS[board_id])}
    return await owned_board(board_id, database, user)


async def syllabus_context(database: Database, user: CurrentUser, payload: BoardRequest) -> tuple[dict[str, Any] | None, dict[str, Any] | None, dict[str, int] | None]:
    if not payload.syllabus_id:
        return None, None, None
    try:
        syllabus = await database.syllabi.find_one({"_id": ObjectId(payload.syllabus_id), "user_id": user["_id"]})
    except Exception:
        syllabus = None
    if not syllabus:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Syllabus not found")
    location = None
    for unit_index, unit in enumerate(syllabus["units"]):
        for topic_index, topic in enumerate(unit["topics"]):
            if not payload.topic_id or topic["topic_id"] == payload.topic_id:
                if topic["title"].casefold() == payload.topic.casefold() or topic["topic_id"] == payload.topic_id:
                    location = {"unit": unit_index, "topic": topic_index}
                    context = {
                        "course_title": syllabus["course_title"],
                        "unit_title": unit["title"],
                        "subtopics": topic["subtopics"],
                        "excerpt": syllabus.get("excerpts", {}).get(str(unit["unit_number"]), ""),
                    }
                    return context, syllabus, location
    raise HTTPException(status.HTTP_404_NOT_FOUND, "Syllabus topic not found")


async def link_syllabus_topic(database: Database, syllabus: dict[str, Any] | None, location: dict[str, int] | None, board_id: str) -> None:
    if syllabus and location:
        path = f"units.{location['unit']}.topics.{location['topic']}.board_id"
        await database.syllabi.update_one({"_id": syllabus["_id"]}, {"$set": {path: board_id}})


@router.post("/stream", dependencies=[Depends(require_csrf), Depends(rate_limit(12, 60))])
async def stream_board(payload: BoardRequest, database: Database, user: CurrentUser) -> StreamingResponse:
    context, syllabus, location = await syllabus_context(database, user, payload)

    async def events():
        try:
            board, cache_hit = await generate_board(payload, database, context)
            timestamp = now_utc()
            document = {
                **board.model_dump(),
                "owner_id": user["_id"],
                "syllabus_id": payload.syllabus_id,
                "topic_id": payload.topic_id,
                "unit_number": syllabus["units"][location["unit"]]["unit_number"] if syllabus and location else None,
                "parent_board_id": None,
                "created_at": timestamp,
                "updated_at": timestamp,
                "llm_mode": settings.llm_mode,
            }
            inserted = await database.boards.insert_one(document)
            board_id = str(inserted.inserted_id)
            await link_syllabus_topic(database, syllabus, location, board_id)
            yield f"event: meta\ndata: {json.dumps({'board_id': board_id, 'topic': board.topic, 'level': board.level, 'language': board.language, 'total_steps': len(board.steps), 'cache_hit': cache_hit, 'mode': settings.llm_mode})}\n\n"
            for step in board.steps:
                yield f"event: step\ndata: {step.model_dump_json()}\n\n"
                await asyncio.sleep(0.06)
            await database.study_progress.update_one(
                {"owner_id": user["_id"], "board_id": board_id},
                {"$set": {"last_step": 1, "completed": False, "updated_at": now_utc()}, "$setOnInsert": {"created_at": timestamp}},
                upsert=True,
            )
            yield f"event: done\ndata: {json.dumps({'board_id': board_id, 'steps': len(board.steps)})}\n\n"
        except AgentGenerationError as exc:
            yield f"event: error\ndata: {json.dumps({'message': str(exc)})}\n\n"
        except Exception:
            yield f"event: error\ndata: {json.dumps({'message': 'Board generation failed safely; no layout data was produced.'})}\n\n"

    return StreamingResponse(events(), media_type="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@router.get("", response_model=list[BoardResponse])
async def list_boards(database: Database, user: CurrentUser) -> list[dict[str, Any]]:
    documents = await database.boards.find({"owner_id": user["_id"]}).sort("updated_at", -1).to_list(length=200)
    return [serialize_board(document) for document in documents]


@router.get("/{board_id}", response_model=BoardResponse)
async def get_board(board_id: str, database: Database, user: OptionalUser) -> dict[str, Any]:
    if settings.demo_mode and board_id in MOCK_BOARDS:
        return {"board_id": board_id, "owner_id": "demo", **deepcopy(MOCK_BOARDS[board_id])}
    if not user:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Authentication required")
    return serialize_board(await owned_board(board_id, database, user))


@router.patch("/{board_id}", dependencies=[Depends(require_csrf)])
async def patch_board(board_id: str, payload: BoardPatch, database: Database, user: CurrentUser) -> dict[str, Any]:
    document = await actionable_board(board_id, database, user)
    changes = payload.model_dump(exclude_none=True)
    board_changes: dict[str, Any] = {}
    progress_changes: dict[str, Any] = {}
    for key, value in changes.items():
        if key == "title":
            board_changes["topic"] = value
        elif key == "language":
            board_changes["language"] = value
        else:
            progress_changes[key] = value
    if board_changes:
        if board_id in MOCK_BOARDS:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Seeded board content is read-only; progress can still be saved")
        board_changes["updated_at"] = now_utc()
        await database.boards.update_one({"_id": document["_id"], "owner_id": user["_id"]}, {"$set": board_changes})
    if progress_changes:
        progress_changes["updated_at"] = now_utc()
        await database.study_progress.update_one(
            {"owner_id": user["_id"], "board_id": board_id},
            {"$set": progress_changes, "$setOnInsert": {"created_at": now_utc()}},
            upsert=True,
        )
    return {"ok": True, "updated": sorted(changes)}


@router.post("/{board_id}/drilldown", dependencies=[Depends(require_csrf), Depends(rate_limit(12, 60))])
async def drilldown(board_id: str, payload: DrilldownRequest, database: Database, user: CurrentUser) -> dict[str, Any]:
    parent_doc = await actionable_board(board_id, database, user)
    parent = GraphBoard.model_validate({key: parent_doc[key] for key in ("topic", "level", "language", "steps")})
    nodes, edges, _ = cumulative(parent)
    if payload.node_id not in nodes or not nodes[payload.node_id].drillable:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Node is not marked drillable")
    if settings.llm_mode == "live":
        request = BoardRequest(topic=f"{parent.topic}: {nodes[payload.node_id].label}"[:160], level=parent.level, language=parent.language)
        try:
            child, _ = await generate_board(request, database)
        except AgentGenerationError as exc:
            raise HTTPException(status.HTTP_502_BAD_GATEWAY, str(exc)) from exc
    else:
        selected = {payload.node_id}
        changed = True
        while changed:
            changed = False
            for edge in edges.values():
                if edge.from_id in selected and edge.to_id not in selected:
                    selected.add(edge.to_id)
                    changed = True
        new_steps = []
        for original in parent.steps:
            added_nodes = [node for node in original.add_nodes if node.id in selected]
            added_edges = [edge for edge in original.add_edges if edge.id in edges and edge.from_id in selected and edge.to_id in selected]
            if not added_nodes and not added_edges:
                continue
            visible = {item.id for step in new_steps for node in step.add_nodes for item in [node]} | {node.id for node in added_nodes}
            visible_edges = {item.id for step in new_steps for edge in step.add_edges for item in [edge]} | {edge.id for edge in added_edges}
            new_steps.append(GraphStep(step=len(new_steps) + 1, title=original.title, caption=original.caption, hinglish_analogy=original.hinglish_analogy, exam_point=original.exam_point, add_nodes=added_nodes, add_edges=added_edges, highlight_ids=[item for item in original.highlight_ids if item in visible or item in visible_edges]))
        child = GraphBoard(topic=f"{parent.topic}: {nodes[payload.node_id].label}"[:160], level=parent.level, language=parent.language, steps=new_steps)
    timestamp = now_utc()
    document = {**child.model_dump(), "owner_id": user["_id"], "parent_board_id": board_id, "syllabus_id": None, "topic_id": None, "unit_number": None, "created_at": timestamp, "updated_at": timestamp, "llm_mode": settings.llm_mode}
    inserted = await database.boards.insert_one(document)
    return serialize_board({**document, "_id": inserted.inserted_id})


@router.post("/{board_id}/what-breaks", response_model=WhatBreaksResponse, dependencies=[Depends(require_csrf)])
async def what_breaks(board_id: str, payload: WhatBreaksRequest, database: Database, user: CurrentUser) -> WhatBreaksResponse:
    document = await actionable_board(board_id, database, user)
    board = GraphBoard.model_validate({key: document[key] for key in ("topic", "level", "language", "steps")})
    nodes, edges, _ = cumulative(board)
    if payload.node_id not in nodes:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Node not found on this board")
    broken_nodes = {payload.node_id}
    queue = [payload.node_id]
    while queue:
        current = queue.pop(0)
        for edge in edges.values():
            if edge.from_id == current and edge.to_id not in broken_nodes:
                broken_nodes.add(edge.to_id)
                queue.append(edge.to_id)
    broken_edges = {edge.id for edge in edges.values() if edge.from_id in broken_nodes or edge.to_id in broken_nodes}
    downstream = broken_nodes - {payload.node_id}
    if downstream:
        explanation = f"Removing {nodes[payload.node_id].label} interrupts {len(broken_edges)} connection(s) and makes {len(downstream)} downstream concept(s) unreachable: {', '.join(nodes[item].label for item in downstream)}. The dashed red overlay shows every affected dependency; restore the node or add an alternate incoming path to recover the flow."
    else:
        explanation = f"{nodes[payload.node_id].label} has no downstream dependents in this graph. Removing it still deletes {len(broken_edges)} direct connection(s), but later stages can retain their existing inputs."
    return WhatBreaksResponse(node_id=payload.node_id, node_label=nodes[payload.node_id].label, broken_node_ids=sorted(broken_nodes), broken_edge_ids=sorted(broken_edges), explanation=explanation, overlay_step=GraphStep(step=1, title=f"Without {nodes[payload.node_id].label}", caption=explanation, exam_point="Trace dependencies from the removed node; every unreachable successor is an affected downstream concept.", add_nodes=[], add_edges=[], highlight_ids=sorted(broken_nodes | broken_edges)[:24]))
