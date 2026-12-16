import re
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

NodeShape = Literal["rectangle", "diamond", "ellipse"]
Level = Literal["school", "undergrad", "gate", "exam"]
Language = Literal["en", "hinglish"]
_ID = re.compile(r"^[A-Za-z][A-Za-z0-9_-]{0,47}$")


class GraphNode(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str = Field(pattern=_ID.pattern)
    label: str = Field(min_length=1, max_length=64)
    shape: NodeShape = "rectangle"
    drillable: bool = False

    @field_validator("label")
    @classmethod
    def label_is_short(cls, value: str) -> str:
        value = " ".join(value.split())
        if len(value.split()) > 4:
            raise ValueError("node label must contain at most 4 words")
        return value


class GraphEdge(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str = Field(pattern=_ID.pattern)
    from_id: str
    to_id: str
    label: str = Field(default="", max_length=64)
    allow_self_loop: bool = False

    @model_validator(mode="after")
    def no_accidental_self_loop(self) -> "GraphEdge":
        if self.from_id == self.to_id and not self.allow_self_loop:
            raise ValueError(f"self-loop {self.id} requires allow_self_loop=true")
        return self


class GraphStep(BaseModel):
    model_config = ConfigDict(extra="forbid")
    step: int = Field(ge=1, le=8)
    title: str = Field(min_length=1, max_length=100)
    caption: str = Field(min_length=1, max_length=700)
    hinglish_analogy: str | None = Field(default=None, max_length=700)
    exam_point: str | None = Field(default=None, max_length=700)
    add_nodes: list[GraphNode] = Field(default_factory=list, max_length=12)
    add_edges: list[GraphEdge] = Field(default_factory=list, max_length=24)
    highlight_ids: list[str] = Field(default_factory=list, max_length=24)


class GraphBoard(BaseModel):
    model_config = ConfigDict(extra="forbid")
    topic: str = Field(min_length=1, max_length=160)
    level: Level = "undergrad"
    language: Language = "en"
    steps: list[GraphStep] = Field(min_length=1, max_length=8)

    @model_validator(mode="after")
    def validate_incremental_graph(self) -> "GraphBoard":
        nodes: dict[str, GraphNode] = {}
        edges: dict[str, GraphEdge] = {}
        for index, step in enumerate(self.steps, start=1):
            if step.step != index:
                raise ValueError(f"steps must be sequential: expected {index}, got {step.step}")
            step_node_ids = {node.id for node in step.add_nodes}
            available = set(nodes) | step_node_ids
            if len(step_node_ids) != len(step.add_nodes):
                raise ValueError(f"step {index}: duplicate node id within add_nodes")
            if len(nodes) + len(step_node_ids) > 12:
                raise ValueError("cumulative graph exceeds the maximum of 12 nodes")
            for node in step.add_nodes:
                if node.id in nodes:
                    raise ValueError(f"step {index}: duplicate node id '{node.id}'")
            step_edge_ids = {edge.id for edge in step.add_edges}
            if len(step_edge_ids) != len(step.add_edges):
                raise ValueError(f"step {index}: duplicate edge id within add_edges")
            for edge in step.add_edges:
                if edge.id in edges:
                    raise ValueError(f"step {index}: duplicate edge id '{edge.id}'")
                for endpoint in (edge.from_id, edge.to_id):
                    if endpoint not in available:
                        raise ValueError(
                            f"step {index}: orphan edge '{edge.id}' references unknown "
                            f"or future node '{endpoint}'"
                        )
            for node in step.add_nodes:
                nodes[node.id] = node
            for edge in step.add_edges:
                edges[edge.id] = edge
            for item_id in step.highlight_ids:
                if item_id not in nodes and item_id not in edges:
                    raise ValueError(
                        f"step {index}: highlight '{item_id}' is not visible at this step"
                    )
        if not nodes:
            raise ValueError("board must contain at least one node")
        return self


class WhatBreaksResponse(BaseModel):
    node_id: str
    node_label: str
    broken_node_ids: list[str]
    broken_edge_ids: list[str]
    explanation: str
    overlay_step: GraphStep
