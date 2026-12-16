import re
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.schemas.graph import GraphBoard, Language, Level


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=10, max_length=128)
    name: str = Field(min_length=2, max_length=80)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(max_length=128)


class UserResponse(BaseModel):
    id: str
    email: EmailStr
    name: str


class BoardRequest(BaseModel):
    topic: str = Field(min_length=2, max_length=160)
    level: Level = "undergrad"
    language: Language = "en"
    syllabus_id: str | None = None
    topic_id: str | None = None

    @field_validator("topic")
    @classmethod
    def clean_topic(cls, value: str) -> str:
        value = " ".join(value.split())
        if re.search(r"[\x00-\x1f\x7f]", value):
            raise ValueError("topic contains control characters")
        return value


class DrilldownRequest(BaseModel):
    node_id: str = Field(min_length=1, max_length=48)


class WhatBreaksRequest(BaseModel):
    node_id: str = Field(min_length=1, max_length=48)


class BoardPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: str | None = Field(default=None, min_length=2, max_length=160)
    last_step: int | None = Field(default=None, ge=1, le=8)
    completed: bool | None = None
    language: Language | None = None


class Topic(BaseModel):
    topic_id: str
    title: str = Field(max_length=240)
    subtopics: list[str] = Field(default_factory=list, max_length=16)
    exam_weight: Literal["high", "medium", "low"] = "medium"
    board_id: str | None = None


class Unit(BaseModel):
    unit_number: int = Field(ge=1, le=30)
    title: str = Field(max_length=240)
    topics: list[Topic] = Field(default_factory=list)


class SyllabusResponse(BaseModel):
    syllabus_id: str
    course_title: str
    units: list[Unit]
    created_at: datetime | None = None


class BoardResponse(GraphBoard):
    board_id: str
    owner_id: str
    syllabus_id: str | None = None
    topic_id: str | None = None
    unit_number: int | None = None
    parent_board_id: str | None = None
    created_at: datetime | None = None
    updated_at: datetime | None = None
