from copy import deepcopy

import pytest
from pydantic import ValidationError

import app.services.agent as agent
from app.schemas.api import BoardRequest
from app.schemas.graph import GraphBoard
from app.services.mock_data import MOCK_BOARDS, TCP


def test_all_seed_boards_obey_incremental_contract():
    for seed in MOCK_BOARDS.values():
        board = GraphBoard.model_validate(seed)
        assert 1 <= len(board.steps) <= 8
        assert sum(len(step.add_nodes) for step in board.steps) <= 12


def test_rejects_long_labels_duplicate_ids_orphan_edges_and_self_loops():
    long_label = deepcopy(TCP)
    long_label["steps"][0]["add_nodes"][0]["label"] = "one two three four five"
    with pytest.raises(ValidationError, match="at most 4 words"):
        GraphBoard.model_validate(long_label)

    duplicate = deepcopy(TCP)
    duplicate["steps"][1]["add_nodes"][0]["id"] = "client"
    with pytest.raises(ValidationError, match="duplicate node id"):
        GraphBoard.model_validate(duplicate)

    orphan = deepcopy(TCP)
    orphan["steps"][0]["add_edges"][0]["to_id"] = "future_node"
    with pytest.raises(ValidationError, match="orphan edge"):
        GraphBoard.model_validate(orphan)

    loop = deepcopy(TCP)
    loop["steps"][0]["add_edges"][0]["from_id"] = "server"
    loop["steps"][0]["add_edges"][0]["to_id"] = "server"
    with pytest.raises(ValidationError, match="allow_self_loop"):
        GraphBoard.model_validate(loop)


def test_rejects_more_than_twelve_nodes_and_nine_steps():
    board = deepcopy(TCP)
    board["steps"][5]["add_nodes"] = [
        {"id": f"extra_{index}", "label": f"Extra {index}", "shape": "rectangle"}
        for index in range(5)
    ]
    board["steps"][5]["add_edges"] = []
    board["steps"][5]["highlight_ids"] = []
    with pytest.raises(ValidationError, match="maximum of 12 nodes"):
        GraphBoard.model_validate(board)

    too_many = deepcopy(TCP)
    too_many["steps"] = (too_many["steps"] * 2)[:9]
    with pytest.raises(ValidationError):
        GraphBoard.model_validate(too_many)


@pytest.mark.asyncio
async def test_agent_repairs_exact_validation_errors_once(monkeypatch):
    invalid = deepcopy(TCP)
    invalid["steps"][0]["add_nodes"][0]["label"] = "far too many words in this label"
    responses = iter([__import__("json").dumps(invalid), __import__("json").dumps(TCP)])
    calls = []

    async def fake_call(messages):
        calls.append(messages)
        return next(responses)

    monkeypatch.setattr(agent, "_call_llm", fake_call)
    result = await agent._live_generate(BoardRequest(topic="TCP Three-Way Handshake"), None)
    assert result.steps[0].add_nodes[0].label == "Client Host"
    assert len(calls) == 2
    assert "at most 4 words" in calls[1][-1]["content"]


@pytest.mark.asyncio
async def test_agent_stops_after_two_targeted_repairs(monkeypatch):
    async def fake_call(_):
        return "{not-json"

    monkeypatch.setattr(agent, "_call_llm", fake_call)
    with pytest.raises(agent.AgentGenerationError, match="after 2 repairs"):
        await agent._live_generate(BoardRequest(topic="TCP Three-Way Handshake"), None)
