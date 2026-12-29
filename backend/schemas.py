from __future__ import annotations

import math
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

Language = Literal["en", "ta", "hi"]

SUPPORTED_LANGUAGES: tuple[Language, ...] = ("en", "ta", "hi")
MAX_SEGMENTS = 300
MAX_TOTAL_TRANSCRIPT_CHARS = 120_000
MAX_PASTED_CHARS = 80_000
MAX_VIDEO_SECONDS = 3_600
MAX_TIMESTAMP_SECONDS = 86_400


def _coerce_int(value: Any, *, clamp_negative: bool = False) -> int:
    if isinstance(value, bool):
        raise ValueError("must be a number")

    if isinstance(value, (int, float)):
        number = float(value)
    elif isinstance(value, str):
        text = value.strip()
        if ":" in text and not any(ch in text for ch in ".eE"):
            parts = text.split(":")
            if 2 <= len(parts) <= 3 and all(part.strip().isdigit() for part in parts):
                number = 0.0
                for part in parts:
                    number = number * 60 + int(part)
            else:
                raise ValueError("must be a number of seconds")
        else:
            try:
                number = float(text)
            except ValueError as exc:
                raise ValueError("must be a number of seconds") from exc
    else:
        raise ValueError("must be a number of seconds")

    if not math.isfinite(number):
        raise ValueError("must be a finite number")

    if clamp_negative and number < 0:
        return 0
    return int(number)


def _coerce_seconds(value: Any) -> int:
    return _coerce_int(value, clamp_negative=True)


def _coerce_answer(value: Any) -> int:
    return _coerce_int(value)


class Segment(BaseModel):
    model_config = ConfigDict(extra="ignore")

    start: float = Field(ge=0, le=MAX_TIMESTAMP_SECONDS, allow_inf_nan=False)
    text: str = Field(min_length=1, max_length=2_000)


class TranscriptResponse(BaseModel):
    video_id: str | None
    language: Language
    title: str | None = None
    segments: list[Segment]


class TranscriptRequest(BaseModel):
    url: str | None = Field(default=None, max_length=2_048)
    text: str | None = None
    language: Language = "en"


class TranscriptPayload(BaseModel):
    model_config = ConfigDict(extra="ignore")

    segments: list[Segment] = Field(min_length=1, max_length=MAX_SEGMENTS)
    language: Language = "en"
    title: str | None = Field(default=None, max_length=300)
    video_id: str | None = Field(default=None, pattern=r"^[A-Za-z0-9_-]{11}$")

    @model_validator(mode="after")
    def _check_transcript_size(self) -> "TranscriptPayload":
        total = sum(len(segment.text) for segment in self.segments)
        if total > MAX_TOTAL_TRANSCRIPT_CHARS:
            raise ValueError(
                f"transcript is too long (max {MAX_TOTAL_TRANSCRIPT_CHARS:,} characters)"
            )
        return self


class SummaryPoint(BaseModel):
    model_config = ConfigDict(extra="ignore")

    text: str = Field(min_length=1, max_length=1_000)
    t: int = Field(default=0, ge=0, le=MAX_TIMESTAMP_SECONDS)

    @field_validator("t", mode="before")
    @classmethod
    def _validate_t(cls, value: Any) -> int:
        return _coerce_seconds(value)


class Chapter(BaseModel):
    model_config = ConfigDict(extra="ignore")

    title: str = Field(min_length=1, max_length=300)
    t: int = Field(default=0, ge=0, le=MAX_TIMESTAMP_SECONDS)

    @field_validator("t", mode="before")
    @classmethod
    def _validate_t(cls, value: Any) -> int:
        return _coerce_seconds(value)


class SummaryResponse(BaseModel):
    model_config = ConfigDict(extra="ignore")

    overview: str = Field(min_length=1, max_length=4_000)
    points: list[SummaryPoint] = Field(min_length=5, max_length=8)
    chapters: list[Chapter] = Field(min_length=1, max_length=12)


class QuizQuestion(BaseModel):
    model_config = ConfigDict(extra="ignore")

    q: str = Field(min_length=1, max_length=1_000)
    options: list[str] = Field(min_length=4, max_length=4)
    answer: int = Field(ge=0, le=3)
    why: str = Field(min_length=1, max_length=1_500)
    t: int = Field(default=0, ge=0, le=MAX_TIMESTAMP_SECONDS)

    @field_validator("options", mode="before")
    @classmethod
    def _validate_options(cls, value: Any) -> Any:
        if isinstance(value, (list, tuple)):
            cleaned = [str(item).strip() if isinstance(item, str) else item for item in value]
            if any(not isinstance(item, str) or not item for item in cleaned):
                raise ValueError("each option must be a non-empty string")
            return cleaned
        return value

    @field_validator("answer", mode="before")
    @classmethod
    def _validate_answer(cls, value: Any) -> int:
        return _coerce_answer(value)

    @field_validator("t", mode="before")
    @classmethod
    def _validate_t(cls, value: Any) -> int:
        return _coerce_seconds(value)


class QuizResponse(BaseModel):
    model_config = ConfigDict(extra="ignore")

    questions: list[QuizQuestion] = Field(min_length=10, max_length=10)


class ChatMessage(BaseModel):
    model_config = ConfigDict(extra="ignore")

    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=2_000)


class ChatRequest(TranscriptPayload):
    language: Language | None = None
    question: str = Field(min_length=1, max_length=500)
    history: list[ChatMessage] = Field(default_factory=list, max_length=6)


class ChatResponse(BaseModel):
    model_config = ConfigDict(extra="ignore")

    answer: str = Field(min_length=1, max_length=6_000)
    timestamps: list[int] = Field(default_factory=list, max_length=6)

    @field_validator("timestamps", mode="before")
    @classmethod
    def _validate_timestamps(cls, value: Any) -> list[int]:
        if value is None:
            return []
        if isinstance(value, (int, float, str)):
            value = [value]
        if not isinstance(value, (list, tuple)):
            raise ValueError("timestamps must be a list of seconds")

        seen: set[int] = set()
        result: list[int] = []
        for item in value:
            seconds = _coerce_seconds(item)
            if seconds > MAX_TIMESTAMP_SECONDS:
                raise ValueError("timestamp is out of range")
            if seconds not in seen:
                seen.add(seconds)
                result.append(seconds)
        return result
