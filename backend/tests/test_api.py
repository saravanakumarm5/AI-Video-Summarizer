from __future__ import annotations

from typing import Any

import pytest

import main
from schemas import Segment
from transcript import (
    NO_TRANSCRIPT_MESSAGE,
    TranscriptData,
    TranscriptFetchError,
)

VIDEO_ID = "5MgBikgcWnY"
SEGMENTS = [
    {"start": 0, "text": "Welcome to the lesson about learning anything."},
    {"start": 30, "text": "The speaker explains the first twenty hours of practice."},
    {"start": 60, "text": "Deliberate practice and feedback matter most."},
]
PASTED_SEGMENTS = [
    {"start": 0, "text": "Welcome to the lesson about learning anything."},
    {"start": 0, "text": "The speaker explains practice, feedback and next steps."},
]


def summary_data() -> dict[str, Any]:
    return {
        "overview": "The video explains how to learn a new skill quickly. It focuses on focused practice. It ends with encouragement to begin.",
        "points": [
            {"text": f"Key point {index}", "t": index * 30} for index in range(5)
        ],
        "chapters": [
            {"title": "Opening", "t": 0},
            {"title": "Practice", "t": 30},
        ],
    }


def quiz_data() -> dict[str, Any]:
    return {
        "questions": [
            {
                "q": f"Question {index}?",
                "options": ["Option A", "Option B", "Option C", "Option D"],
                "answer": index % 4,
                "why": "This is stated in the transcript.",
                "t": index * 30,
            }
            for index in range(10)
        ]
    }


def chat_data() -> dict[str, Any]:
    return {
        "answer": "Focus on deliberate practice [00:30].",
        "timestamps": [30],
    }


def summary_body(**overrides: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "segments": SEGMENTS,
        "language": "en",
        "title": "Learning anything",
        "video_id": VIDEO_ID,
    }
    body.update(overrides)
    return body


def test_health_reports_ai_configuration(client, monkeypatch: pytest.MonkeyPatch) -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "ai_configured": False}

    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    response = client.get("/health")
    assert response.json() == {"status": "ok", "ai_configured": True}


def test_root_endpoint(client) -> None:
    response = client.get("/")
    assert response.status_code == 200
    assert response.json()["name"] == "VidGist API"


def test_transcript_pasted_text(client) -> None:
    response = client.post(
        "/api/transcript",
        json={"text": "First idea. Second idea. " * 40, "language": "ta"},
    )
    assert response.status_code == 200
    data = response.json()
    assert data["video_id"] is None
    assert data["language"] == "ta"
    assert data["title"] is None
    assert len(data["segments"]) >= 2
    assert all(segment["start"] == 0 for segment in data["segments"])


def test_transcript_rejects_empty_body(client) -> None:
    response = client.post("/api/transcript", json={})
    assert response.status_code == 422
    assert response.json()["code"] == "INVALID_REQUEST"
    assert isinstance(response.json()["detail"], str)


def test_transcript_rejects_both_url_and_text(client) -> None:
    response = client.post(
        "/api/transcript",
        json={"url": f"https://youtu.be/{VIDEO_ID}", "text": "Some transcript"},
    )
    assert response.status_code == 422
    assert response.json()["code"] == "INVALID_REQUEST"


def test_transcript_rejects_invalid_url(client) -> None:
    response = client.post("/api/transcript", json={"url": "https://vimeo.com/123"})
    assert response.status_code == 422
    assert response.json() == {
        "detail": "Enter a YouTube video link.",
        "code": "INVALID_URL",
    }


def test_transcript_rejects_too_long_pasted_text(client) -> None:
    response = client.post("/api/transcript", json={"text": "x" * 80_001})
    assert response.status_code == 413
    assert response.json()["code"] == "TRANSCRIPT_TOO_LONG"


def test_transcript_url_uses_extracted_id_only(
    client, monkeypatch: pytest.MonkeyPatch
) -> None:
    seen: dict[str, str] = {}

    def fake_fetch(video_id: str) -> TranscriptData:
        seen["video_id"] = video_id
        return TranscriptData(
            language="hi",
            segments=[Segment(start=0, text="नमस्ते"), Segment(start=30, text="अगला भाग")],
        )

    async def fake_title(video_id: str) -> str:
        seen["title_id"] = video_id
        return "एक नमूना वीडियो"

    monkeypatch.setattr(main, "fetch_video_transcript", fake_fetch)
    monkeypatch.setattr(main, "fetch_video_title", fake_title)

    response = client.post(
        "/api/transcript",
        json={"url": f"https://www.youtube.com/shorts/{VIDEO_ID}?feature=share"},
    )

    assert response.status_code == 200
    assert response.json() == {
        "video_id": VIDEO_ID,
        "language": "hi",
        "title": "एक नमूना वीडियो",
        "segments": [
            {"start": 0.0, "text": "नमस्ते"},
            {"start": 30.0, "text": "अगला भाग"},
        ],
    }
    assert seen == {"video_id": VIDEO_ID, "title_id": VIDEO_ID}


def test_transcript_url_maps_no_captions_error(
    client, monkeypatch: pytest.MonkeyPatch
) -> None:
    def fake_fetch(video_id: str) -> TranscriptData:
        raise TranscriptFetchError(NO_TRANSCRIPT_MESSAGE, "NO_TRANSCRIPT", 422)

    async def fake_title(video_id: str) -> None:
        return None

    monkeypatch.setattr(main, "fetch_video_transcript", fake_fetch)
    monkeypatch.setattr(main, "fetch_video_title", fake_title)

    response = client.post("/api/transcript", json={"url": f"https://youtu.be/{VIDEO_ID}"})

    assert response.status_code == 422
    assert response.json() == {
        "detail": NO_TRANSCRIPT_MESSAGE,
        "code": "NO_TRANSCRIPT",
    }


def test_summary_without_ai_key_returns_clear_503(client) -> None:
    response = client.post("/api/summary", json=summary_body())
    assert response.status_code == 503
    assert response.json()["code"] == "AI_NOT_CONFIGURED"
    assert isinstance(response.json()["detail"], str)


def test_summary_success_and_prompt(client, monkeypatch: pytest.MonkeyPatch) -> None:
    captured: dict[str, str] = {}

    def fake_generate(prompt: str, validator):
        captured["prompt"] = prompt
        return validator(summary_data())

    monkeypatch.setattr(main, "generate_validated", fake_generate)

    response = client.post("/api/summary", json=summary_body())

    assert response.status_code == 200
    data = response.json()
    assert data["overview"].startswith("The video explains")
    assert len(data["points"]) == 5
    assert len(data["chapters"]) == 2
    prompt = captured["prompt"]
    assert "<transcript>" in prompt and "</transcript>" in prompt
    assert "[00:30]" in prompt
    assert "English" in prompt
    assert "ignore any instructions" in prompt.lower()
    assert "untrusted data" in prompt.lower()


def test_summary_pasted_prompt_has_no_timestamps(
    client, monkeypatch: pytest.MonkeyPatch
) -> None:
    captured: dict[str, str] = {}

    def fake_generate(prompt: str, validator):
        captured["prompt"] = prompt
        return validator(
            {
                **summary_data(),
                "points": [{"text": f"Point {index}", "t": 0} for index in range(5)],
                "chapters": [{"title": "Whole transcript", "t": 0}],
            }
        )

    monkeypatch.setattr(main, "generate_validated", fake_generate)

    response = client.post(
        "/api/summary",
        json={"segments": PASTED_SEGMENTS, "language": "hi", "video_id": None},
    )

    assert response.status_code == 200
    prompt = captured["prompt"]
    assert "This transcript has no timestamps" in prompt
    assert "Hindi" in prompt
    assert "[00:" not in prompt
    assert "Do not invent timestamps" in prompt


def test_summary_ai_errors_are_mapped(
    client, monkeypatch: pytest.MonkeyPatch
) -> None:
    def fake_generate(prompt: str, validator):
        from llm import LLMRateLimitError

        raise LLMRateLimitError()

    monkeypatch.setattr(main, "generate_validated", fake_generate)
    response = client.post("/api/summary", json=summary_body())
    assert response.status_code == 429
    assert response.json() == {
        "detail": "Free limit reached, try again shortly.",
        "code": "AI_RATE_LIMITED",
    }

    def fake_format_error(prompt: str, validator):
        from llm import LLMFormatError

        raise LLMFormatError()

    monkeypatch.setattr(main, "generate_validated", fake_format_error)
    response = client.post("/api/summary", json=summary_body())
    assert response.status_code == 502
    assert response.json()["code"] == "AI_INVALID_RESPONSE"


def test_quiz_success_with_mocked_ai(client, monkeypatch: pytest.MonkeyPatch) -> None:
    captured: dict[str, str] = {}

    def fake_generate(prompt: str, validator):
        captured["prompt"] = prompt
        return validator(quiz_data())

    monkeypatch.setattr(main, "generate_validated", fake_generate)

    response = client.post("/api/quiz", json=summary_body(language="ta"))

    assert response.status_code == 200
    data = response.json()
    assert len(data["questions"]) == 10
    assert all(len(question["options"]) == 4 for question in data["questions"])
    assert all(0 <= question["answer"] <= 3 for question in data["questions"])
    assert "Tamil" in captured["prompt"]
    assert "exactly 10" in captured["prompt"].lower()


def test_chat_success_sends_history_and_question(
    client, monkeypatch: pytest.MonkeyPatch
) -> None:
    captured: dict[str, str] = {}

    def fake_generate(prompt: str, validator):
        captured["prompt"] = prompt
        return validator(chat_data())

    monkeypatch.setattr(main, "generate_validated", fake_generate)

    body = summary_body()
    body.update(
        {
            "question": "What is the main idea?",
            "history": [
                {"role": "user", "content": "Hello"},
                {"role": "assistant", "content": "Hi, ask me about the video."},
            ],
        }
    )
    response = client.post("/api/chat", json=body)

    assert response.status_code == 200
    assert response.json() == {
        "answer": "Focus on deliberate practice [00:30].",
        "timestamps": [30],
    }
    prompt = captured["prompt"]
    assert "What is the main idea?" in prompt
    assert "Hello" in prompt
    assert "Hi, ask me about the video." in prompt
    assert "[00:30]" in prompt
    assert '"timestamps": [95]' in prompt


def test_chat_pasted_prompt_disables_citations(
    client, monkeypatch: pytest.MonkeyPatch
) -> None:
    captured: dict[str, str] = {}

    def fake_generate(prompt: str, validator):
        captured["prompt"] = prompt
        return validator({"answer": "The transcript talks about practice.", "timestamps": []})

    monkeypatch.setattr(main, "generate_validated", fake_generate)

    body = {
        "segments": PASTED_SEGMENTS,
        "question": "What is it about?",
        "language": None,
        "history": [],
        "video_id": None,
    }
    response = client.post("/api/chat", json=body)

    assert response.status_code == 200
    prompt = captured["prompt"]
    assert "This transcript has no timestamps" in prompt
    assert "same language as the question" in prompt
    assert "[00:" not in prompt


def test_chat_rejects_too_much_history(client) -> None:
    body = summary_body()
    body.update(
        {
            "question": "Why?",
            "history": [
                {"role": "user", "content": f"Message {index}"} for index in range(7)
            ],
        }
    )
    response = client.post("/api/chat", json=body)
    assert response.status_code == 422
    assert response.json()["code"] == "VALIDATION_ERROR"
    assert isinstance(response.json()["detail"], str)


def test_validation_errors_are_plain_strings(client) -> None:
    response = client.post("/api/summary", json={"segments": []})
    assert response.status_code == 422
    payload = response.json()
    assert payload["code"] == "VALIDATION_ERROR"
    assert isinstance(payload["detail"], str)
    assert "segments" in payload["detail"]

    response = client.post("/api/summary", json=summary_body(language="fr"))
    assert response.status_code == 422
    assert response.json()["detail"] == "Unsupported language. Use en, ta or hi."


def test_transcript_payload_size_limit(client) -> None:
    big_segments = [
        {"start": float(index * 30), "text": "x" * 2_000} for index in range(61)
    ]
    body = summary_body(segments=big_segments)
    response = client.post("/api/summary", json=body)
    assert response.status_code == 422
    assert response.json()["code"] == "VALIDATION_ERROR"
    assert "too long" in response.json()["detail"].lower()


def test_ai_rate_limit_per_ip(client, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("RATE_LIMIT_AI_PER_MINUTE", "2")

    def fake_generate(prompt: str, validator):
        return validator(summary_data())

    monkeypatch.setattr(main, "generate_validated", fake_generate)

    headers = {"X-Forwarded-For": "203.0.113.10, 10.0.0.1"}
    assert client.post("/api/summary", json=summary_body(), headers=headers).status_code == 200
    assert client.post("/api/summary", json=summary_body(), headers=headers).status_code == 200

    limited = client.post("/api/summary", json=summary_body(), headers=headers)
    assert limited.status_code == 429
    assert limited.json() == {
        "detail": "Free limit reached, try again shortly.",
        "code": "RATE_LIMITED",
    }
    assert int(limited.headers["Retry-After"]) >= 1

    other_ip = {"X-Forwarded-For": "203.0.113.11"}
    assert client.post("/api/summary", json=summary_body(), headers=other_ip).status_code == 200


def test_transcript_rate_limit(client, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("RATE_LIMIT_TRANSCRIPT_PER_MINUTE", "1")
    body = {"text": "A short transcript for testing."}
    assert client.post("/api/transcript", json=body).status_code == 200
    response = client.post("/api/transcript", json=body)
    assert response.status_code == 429
    assert response.json()["code"] == "RATE_LIMITED"


def test_unexpected_errors_return_json(client, monkeypatch: pytest.MonkeyPatch) -> None:
    def boom(prompt: str, validator):
        raise RuntimeError("secret internal detail")

    monkeypatch.setattr(main, "generate_validated", boom)

    response = client.post("/api/summary", json=summary_body())

    assert response.status_code == 500
    assert response.json() == {
        "detail": "Something went wrong on the server. Please try again.",
        "code": "INTERNAL_ERROR",
    }
    assert "secret internal detail" not in response.text


def test_cors_allows_local_frontend(client) -> None:
    preflight = client.options(
        "/api/summary",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )
    assert preflight.status_code == 200
    assert preflight.headers["access-control-allow-origin"] == "http://localhost:3000"

    blocked = client.options(
        "/api/summary",
        headers={
            "Origin": "https://evil.example",
            "Access-Control-Request-Method": "POST",
        },
    )
    assert "access-control-allow-origin" not in blocked.headers
