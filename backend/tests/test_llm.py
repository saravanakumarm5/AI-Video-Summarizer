from __future__ import annotations

import json
from typing import Any

import pytest

import llm
from llm import (
    AINotConfiguredError,
    LLMFormatError,
    LLMRateLimitError,
    LLMUnavailableError,
    ProviderFailure,
    generate_validated,
)
from schemas import ChatResponse, QuizResponse, SummaryResponse


def summary_data(*, points: int = 5) -> dict[str, Any]:
    return {
        "overview": "The video explains a practical method. It gives examples. It ends with next steps.",
        "points": [
            {"text": f"Key point {index}", "t": index * 30} for index in range(points)
        ],
        "chapters": [
            {"title": "Introduction", "t": 0},
            {"title": "Wrap up", "t": 120},
        ],
    }


def quiz_data() -> dict[str, Any]:
    return {
        "questions": [
            {
                "q": f"Question {index}?",
                "options": ["A", "B", "C", "D"],
                "answer": index % 4,
                "why": "The transcript says so.",
                "t": index * 60,
            }
            for index in range(10)
        ]
    }


def chat_data() -> dict[str, Any]:
    return {"answer": "The video recommends starting small [01:00].", "timestamps": [60]}


def set_both_keys(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-key")
    monkeypatch.setenv("GROQ_API_KEY", "test-groq-key")


def test_no_configured_provider_raises_not_configured() -> None:
    with pytest.raises(AINotConfiguredError) as exc_info:
        generate_validated("prompt", SummaryResponse.model_validate)
    assert exc_info.value.status_code == 503
    assert exc_info.value.code == "AI_NOT_CONFIGURED"


def test_uses_gemini_and_returns_validated_model(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    calls: list[tuple[str, str]] = []

    def fake_provider(name: str, prompt: str) -> str:
        calls.append((name, prompt))
        return json.dumps(summary_data())

    monkeypatch.setattr(llm, "_call_provider", fake_provider)

    result = generate_validated("the prompt", SummaryResponse.model_validate)

    assert isinstance(result, SummaryResponse)
    assert len(result.points) == 5
    assert calls == [("gemini", "the prompt")]


def test_rate_limit_retries_once_then_falls_back_to_groq(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    set_both_keys(monkeypatch)
    calls: list[str] = []
    sleeps: list[float] = []

    def fake_provider(name: str, prompt: str) -> str:
        calls.append(name)
        if name == "gemini":
            raise ProviderFailure("rate_limit", "quota exceeded", retry_after=0.25)
        return json.dumps(summary_data())

    monkeypatch.setattr(llm, "_call_provider", fake_provider)
    monkeypatch.setattr(llm, "_sleep", sleeps.append)

    result = generate_validated("the prompt", SummaryResponse.model_validate)

    assert isinstance(result, SummaryResponse)
    assert calls == ["gemini", "gemini", "groq"]
    assert sleeps == [0.25]


def test_retry_wait_is_capped(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    sleeps: list[float] = []

    def fake_provider(name: str, prompt: str) -> str:
        if not sleeps:
            raise ProviderFailure("server", "temporary", retry_after=120.0)
        return json.dumps(summary_data())

    monkeypatch.setattr(llm, "_call_provider", fake_provider)
    monkeypatch.setattr(llm, "_sleep", sleeps.append)

    generate_validated("the prompt", SummaryResponse.model_validate)

    assert sleeps == [llm.MAX_RETRY_WAIT_SECONDS]


def test_invalid_json_retries_once_with_repair_instruction(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    prompts: list[str] = []

    def fake_provider(name: str, prompt: str) -> str:
        prompts.append(prompt)
        if len(prompts) == 1:
            return "Sorry, I cannot do that."
        return "```json\n" + json.dumps(summary_data()) + "\n```"

    monkeypatch.setattr(llm, "_call_provider", fake_provider)

    result = generate_validated("original prompt", SummaryResponse.model_validate)

    assert isinstance(result, SummaryResponse)
    assert len(prompts) == 2
    assert prompts[0] == "original prompt"
    assert "previous reply was not accepted" in prompts[1]


def test_schema_violation_gets_one_repair_attempt(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    responses = [
        json.dumps(summary_data(points=4)),
        json.dumps(summary_data(points=5)),
    ]
    prompts: list[str] = []

    def fake_provider(name: str, prompt: str) -> str:
        prompts.append(prompt)
        return responses[len(prompts) - 1]

    monkeypatch.setattr(llm, "_call_provider", fake_provider)

    result = generate_validated("summary prompt", SummaryResponse.model_validate)

    assert len(result.points) == 5
    assert len(prompts) == 2
    assert "points" in prompts[1]


def test_invalid_json_twice_raises_format_error(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    calls: list[str] = []

    def fake_provider(name: str, prompt: str) -> str:
        calls.append(prompt)
        return "not json at all"

    monkeypatch.setattr(llm, "_call_provider", fake_provider)

    with pytest.raises(LLMFormatError) as exc_info:
        generate_validated("the prompt", SummaryResponse.model_validate)

    assert len(calls) == 2
    assert exc_info.value.status_code == 502
    assert exc_info.value.code == "AI_INVALID_RESPONSE"


def test_invalid_output_falls_back_to_backup(monkeypatch: pytest.MonkeyPatch) -> None:
    set_both_keys(monkeypatch)
    calls: list[str] = []

    def fake_provider(name: str, prompt: str) -> str:
        calls.append(name)
        if name == "gemini":
            return "broken"
        return json.dumps(summary_data())

    monkeypatch.setattr(llm, "_call_provider", fake_provider)

    result = generate_validated("the prompt", SummaryResponse.model_validate)

    assert isinstance(result, SummaryResponse)
    assert calls == ["gemini", "gemini", "groq"]


def test_all_providers_rate_limited_returns_rate_limit(monkeypatch: pytest.MonkeyPatch) -> None:
    set_both_keys(monkeypatch)
    calls: list[str] = []
    sleeps: list[float] = []

    def fake_provider(name: str, prompt: str) -> str:
        calls.append(name)
        raise ProviderFailure("rate_limit", "slow down")

    monkeypatch.setattr(llm, "_call_provider", fake_provider)
    monkeypatch.setattr(llm, "_sleep", sleeps.append)

    with pytest.raises(LLMRateLimitError) as exc_info:
        generate_validated("the prompt", SummaryResponse.model_validate)

    assert calls == ["gemini", "gemini", "groq", "groq"]
    assert sleeps == [llm.BACKOFF_SECONDS, llm.BACKOFF_SECONDS]
    assert exc_info.value.status_code == 429


def test_auth_error_falls_back_without_retrying_same_provider(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    set_both_keys(monkeypatch)
    calls: list[str] = []

    def fake_provider(name: str, prompt: str) -> str:
        calls.append(name)
        if name == "gemini":
            raise ProviderFailure("auth", "bad key")
        return json.dumps(summary_data())

    monkeypatch.setattr(llm, "_call_provider", fake_provider)

    result = generate_validated("the prompt", SummaryResponse.model_validate)

    assert isinstance(result, SummaryResponse)
    assert calls == ["gemini", "groq"]


def test_other_errors_raise_unavailable(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")

    def fake_provider(name: str, prompt: str) -> str:
        raise ProviderFailure("other", "bad request")

    monkeypatch.setattr(llm, "_call_provider", fake_provider)

    with pytest.raises(LLMUnavailableError) as exc_info:
        generate_validated("the prompt", SummaryResponse.model_validate)

    assert exc_info.value.status_code == 502


def test_chat_and_quiz_validators_work(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    responses = iter((json.dumps(chat_data()), json.dumps(quiz_data())))

    def fake_provider(name: str, prompt: str) -> str:
        return next(responses)

    monkeypatch.setattr(llm, "_call_provider", fake_provider)

    chat = generate_validated("question prompt", ChatResponse.model_validate)
    quiz = generate_validated("quiz prompt", QuizResponse.model_validate)

    assert chat.timestamps == [60]
    assert len(quiz.questions) == 10


def test_classify_exception_reads_status_and_retry_after() -> None:
    class FakeResponse:
        headers = {"retry-after": "1.5"}

    class FakeRateLimitError(Exception):
        status_code = 429
        response = FakeResponse()

    failure = llm._classify_exception(FakeRateLimitError("quota"))

    assert failure.kind == "rate_limit"
    assert failure.retry_after == 1.5


@pytest.mark.parametrize(
    ("status", "kind"),
    [(401, "auth"), (403, "auth"), (404, "not_found"), (500, "server"), (503, "server"), (400, "other")],
)
def test_classify_exception_status_mapping(status: int, kind: str) -> None:
    class FakeStatusError(Exception):
        status_code = status

    assert llm._classify_exception(FakeStatusError("x")).kind == kind


def test_configured_providers_order(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("GROQ_API_KEY", "groq-key")
    assert llm.configured_providers() == ["groq"]

    set_both_keys(monkeypatch)
    assert llm.configured_providers() == ["gemini", "groq"]
