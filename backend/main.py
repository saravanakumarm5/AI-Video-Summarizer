from __future__ import annotations

import asyncio
import logging
import math
import os
import threading
import time
from collections import deque
from typing import Any, Callable

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool

load_dotenv()

from llm import LLMError, configured_providers, generate_validated  # noqa: E402
from prompts import (  # noqa: E402
    build_chat_prompt,
    build_quiz_prompt,
    build_summary_prompt,
    segments_have_timestamps,
)
from schemas import (  # noqa: E402
    ChatRequest,
    ChatResponse,
    QuizResponse,
    SummaryResponse,
    TranscriptPayload,
    TranscriptRequest,
    TranscriptResponse,
)
from transcript import (  # noqa: E402
    TranscriptFetchError,
    VideoIdError,
    build_pasted_transcript,
    extract_video_id,
    fetch_video_title,
    fetch_video_transcript,
)

logger = logging.getLogger("vidgist.api")

DEFAULT_ALLOWED_ORIGINS = (
    "http://localhost:3000",
    "http://127.0.0.1:3000",
)
RATE_LIMIT_WINDOW_SECONDS = 60.0
RATE_LIMIT_DETAIL = "Free limit reached, try again shortly."
UNEXPECTED_ERROR_DETAIL = "Something went wrong on the server. Please try again."


class ApiError(Exception):
    def __init__(
        self,
        status_code: int,
        detail: str,
        code: str = "ERROR",
        headers: dict[str, str] | None = None,
    ) -> None:
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail
        self.code = code
        self.headers = headers


class SlidingWindowLimiter:
    """Small in-memory per-key limiter; enough for a single free-tier instance."""

    def __init__(self) -> None:
        self._hits: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def hit(self, key: str, limit: int, window: float) -> float | None:
        now = time.monotonic()
        with self._lock:
            hits = self._hits.get(key)
            if hits is None:
                hits = deque()
                self._hits[key] = hits

            while hits and now - hits[0] >= window:
                hits.popleft()

            if len(hits) >= limit:
                return max(0.001, window - (now - hits[0]))

            hits.append(now)

            if len(self._hits) > 2_000:
                stale = [
                    bucket
                    for bucket, bucket_hits in self._hits.items()
                    if not bucket_hits or now - bucket_hits[-1] >= window
                ]
                for bucket in stale:
                    del self._hits[bucket]
            return None

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


limiter = SlidingWindowLimiter()


def reset_rate_limits() -> None:
    limiter.reset()


def _env_int(name: str, default: int) -> int:
    try:
        return max(1, int(os.getenv(name, str(default))))
    except ValueError:
        return default


def _allowed_origins() -> list[str]:
    raw = (os.getenv("ALLOWED_ORIGIN") or "").strip()
    if not raw:
        return list(DEFAULT_ALLOWED_ORIGINS)
    origins = [origin.strip().rstrip("/") for origin in raw.split(",") if origin.strip()]
    return origins or list(DEFAULT_ALLOWED_ORIGINS)


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        first = forwarded.split(",")[0].strip()
        if first:
            return first[:100]
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def _rate_limit_dependency(
    bucket: str, env_name: str, default: int
) -> Callable[[Request], None]:
    def dependency(request: Request) -> None:
        limit = _env_int(env_name, default)
        retry_after = limiter.hit(
            f"{bucket}:{_client_ip(request)}",
            limit=limit,
            window=RATE_LIMIT_WINDOW_SECONDS,
        )
        if retry_after is not None:
            raise ApiError(
                429,
                RATE_LIMIT_DETAIL,
                "RATE_LIMITED",
                headers={"Retry-After": str(max(1, math.ceil(retry_after)))},
            )

    return dependency


transcript_rate_limit = _rate_limit_dependency(
    "transcript", "RATE_LIMIT_TRANSCRIPT_PER_MINUTE", 20
)
ai_rate_limit = _rate_limit_dependency("ai", "RATE_LIMIT_AI_PER_MINUTE", 10)

app = FastAPI(
    title="VidGist API",
    description="Transcript-grounded summaries, quizzes and chat for YouTube videos.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_origins(),
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type"],
    expose_headers=["Retry-After"],
    max_age=600,
)


@app.exception_handler(ApiError)
async def handle_api_error(request: Request, exc: ApiError) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.detail, "code": exc.code},
        headers=exc.headers,
    )


@app.exception_handler(RequestValidationError)
async def handle_validation_error(
    request: Request, exc: RequestValidationError
) -> JSONResponse:
    detail = "Invalid request."
    errors = exc.errors()
    if errors:
        first = errors[0]
        location = ".".join(
            str(part)
            for part in first.get("loc", [])
            if part not in {"body", "query", "path"}
        )
        message = str(first.get("msg", "Invalid value"))
        if message.lower().startswith("value error, "):
            message = message[len("value error, ") :]
        error_type = first.get("type")

        if error_type == "missing":
            detail = f"{location} is required." if location else "A required field is missing."
        elif error_type == "literal_error" and location.endswith("language"):
            detail = "Unsupported language. Use en, ta or hi."
        elif error_type == "string_too_long":
            detail = f"{location} is too long." if location else "Input is too long."
        elif location:
            detail = f"{location}: {message}"
        else:
            detail = message

    return JSONResponse(
        status_code=422,
        content={"detail": detail, "code": "VALIDATION_ERROR"},
    )


@app.exception_handler(Exception)
async def handle_unexpected_error(request: Request, exc: Exception) -> JSONResponse:
    logger.exception("Unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(
        status_code=500,
        content={"detail": UNEXPECTED_ERROR_DETAIL, "code": "INTERNAL_ERROR"},
    )


@app.get("/")
async def root() -> dict[str, Any]:
    return {
        "name": "VidGist API",
        "docs": "/docs",
        "health": "/health",
    }


@app.get("/health")
async def health() -> dict[str, Any]:
    return {"status": "ok", "ai_configured": bool(configured_providers())}


@app.post("/api/transcript", response_model=TranscriptResponse)
async def create_transcript(
    payload: TranscriptRequest,
    _: None = Depends(transcript_rate_limit),
) -> TranscriptResponse:
    url = (payload.url or "").strip()
    text = payload.text or ""
    has_text = bool(text.strip())

    if url and has_text:
        raise ApiError(
            422,
            "Provide either a YouTube link or pasted text, not both.",
            "INVALID_REQUEST",
        )
    if not url and not has_text:
        raise ApiError(
            422,
            "Enter a YouTube video link or paste a transcript.",
            "INVALID_REQUEST",
        )

    if url:
        try:
            video_id = extract_video_id(url)
        except VideoIdError as exc:
            raise ApiError(422, str(exc), "INVALID_URL") from exc

        try:
            title, data = await asyncio.gather(
                fetch_video_title(video_id),
                run_in_threadpool(fetch_video_transcript, video_id),
            )
        except TranscriptFetchError as exc:
            raise ApiError(exc.status_code, exc.detail, exc.code) from exc

        return TranscriptResponse(
            video_id=video_id,
            language=data.language,
            title=title,
            segments=data.segments,
        )

    try:
        data = build_pasted_transcript(text, payload.language)
    except TranscriptFetchError as exc:
        raise ApiError(exc.status_code, exc.detail, exc.code) from exc

    return TranscriptResponse(
        video_id=None,
        language=data.language,
        title=None,
        segments=data.segments,
    )


@app.post("/api/summary", response_model=SummaryResponse)
def create_summary(
    payload: TranscriptPayload,
    _: None = Depends(ai_rate_limit),
) -> SummaryResponse:
    timestamped = segments_have_timestamps(payload.segments, payload.video_id)
    prompt = build_summary_prompt(
        payload.segments, payload.language, timestamped=timestamped
    )
    try:
        return generate_validated(prompt, SummaryResponse.model_validate)
    except LLMError as exc:
        raise ApiError(exc.status_code, exc.detail, exc.code) from exc


@app.post("/api/quiz", response_model=QuizResponse)
def create_quiz(
    payload: TranscriptPayload,
    _: None = Depends(ai_rate_limit),
) -> QuizResponse:
    timestamped = segments_have_timestamps(payload.segments, payload.video_id)
    prompt = build_quiz_prompt(payload.segments, payload.language, timestamped=timestamped)
    try:
        return generate_validated(prompt, QuizResponse.model_validate)
    except LLMError as exc:
        raise ApiError(exc.status_code, exc.detail, exc.code) from exc


@app.post("/api/chat", response_model=ChatResponse)
def create_chat(
    payload: ChatRequest,
    _: None = Depends(ai_rate_limit),
) -> ChatResponse:
    timestamped = segments_have_timestamps(payload.segments, payload.video_id)
    prompt = build_chat_prompt(
        payload.segments,
        payload.question,
        payload.language,
        payload.history,
        timestamped=timestamped,
    )
    try:
        return generate_validated(prompt, ChatResponse.model_validate)
    except LLMError as exc:
        raise ApiError(exc.status_code, exc.detail, exc.code) from exc
