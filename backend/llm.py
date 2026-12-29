from __future__ import annotations

import json
import logging
import os
import re
import time
from typing import Any, Callable, Literal, TypeVar

from google import genai
from google.genai import types as genai_types
from groq import Groq
from pydantic import BaseModel, ValidationError

logger = logging.getLogger(__name__)

ProviderName = Literal["gemini", "groq"]
FailureKind = Literal["rate_limit", "server", "auth", "not_found", "network", "format", "other"]
ModelT = TypeVar("ModelT", bound=BaseModel)

DEFAULT_GEMINI_MODEL = "gemini-flash-latest"
DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b"
REQUEST_TIMEOUT_SECONDS = 45.0
BACKOFF_SECONDS = 1.0
MAX_RETRY_WAIT_SECONDS = 3.0

_sleep = time.sleep


class LLMError(Exception):
    def __init__(self, detail: str, code: str, status_code: int) -> None:
        super().__init__(detail)
        self.detail = detail
        self.code = code
        self.status_code = status_code


class AINotConfiguredError(LLMError):
    def __init__(self) -> None:
        super().__init__(
            "AI is not configured on the server. Add GEMINI_API_KEY to backend/.env and restart.",
            "AI_NOT_CONFIGURED",
            503,
        )


class LLMRateLimitError(LLMError):
    def __init__(self) -> None:
        super().__init__(
            "Free limit reached, try again shortly.",
            "AI_RATE_LIMITED",
            429,
        )


class LLMFormatError(LLMError):
    def __init__(self) -> None:
        super().__init__(
            "The AI returned an invalid response. Please try again.",
            "AI_INVALID_RESPONSE",
            502,
        )


class LLMUnavailableError(LLMError):
    def __init__(self) -> None:
        super().__init__(
            "The AI service is unavailable right now. Please try again shortly.",
            "AI_UNAVAILABLE",
            502,
        )


class ProviderFailure(Exception):
    def __init__(
        self,
        kind: FailureKind,
        message: str,
        retry_after: float | None = None,
    ) -> None:
        super().__init__(message)
        self.kind = kind
        self.message = message
        self.retry_after = retry_after


def _gemini_api_key() -> str:
    return (os.getenv("GEMINI_API_KEY") or "").strip()


def _groq_api_key() -> str:
    return (os.getenv("GROQ_API_KEY") or "").strip()


def configured_providers() -> list[ProviderName]:
    providers: list[ProviderName] = []
    if _gemini_api_key():
        providers.append("gemini")
    if _groq_api_key():
        providers.append("groq")
    return providers


def _status_code(exc: Exception) -> int | None:
    for attr in ("status_code", "code", "http_status"):
        value = getattr(exc, attr, None)
        if isinstance(value, bool):
            continue
        if isinstance(value, int) and 100 <= value <= 599:
            return value
        if isinstance(value, str) and value.isdigit() and 100 <= int(value) <= 599:
            return int(value)

    response = getattr(exc, "response", None)
    status = getattr(response, "status_code", None)
    if isinstance(status, int) and 100 <= status <= 599:
        return status
    return None


def _retry_after(exc: Exception) -> float | None:
    response = getattr(exc, "response", None)
    headers = getattr(response, "headers", None)
    if headers is None:
        return None
    try:
        value = headers.get("retry-after") or headers.get("Retry-After")
        if value is None:
            return None
        seconds = float(value)
        if seconds >= 0:
            return seconds
    except (TypeError, ValueError, AttributeError):
        return None
    return None


def _classify_exception(exc: Exception) -> ProviderFailure:
    if isinstance(exc, ProviderFailure):
        return exc

    status = _status_code(exc)
    name = type(exc).__name__.lower()

    if status == 429:
        kind: FailureKind = "rate_limit"
    elif status in (401, 403):
        kind = "auth"
    elif status == 404:
        kind = "not_found"
    elif status is not None and 500 <= status <= 599:
        kind = "server"
    elif status == 408 or "timeout" in name or "connection" in name or isinstance(
        exc, (TimeoutError, ConnectionError)
    ):
        kind = "network"
    else:
        kind = "other"

    message = f"{type(exc).__name__}: {str(exc)[:300]}"
    return ProviderFailure(kind, message, _retry_after(exc))


def _call_gemini(prompt: str) -> str:
    model = (os.getenv("GEMINI_MODEL") or DEFAULT_GEMINI_MODEL).strip()
    try:
        client = genai.Client(api_key=_gemini_api_key())
        response = client.models.generate_content(
            model=model,
            contents=prompt,
            config=genai_types.GenerateContentConfig(
                response_mime_type="application/json",
                temperature=0.2,
                max_output_tokens=8192,
            ),
        )
        text = response.text
    except Exception as exc:
        raise _classify_exception(exc) from exc

    if not isinstance(text, str) or not text.strip():
        raise ProviderFailure("other", "Gemini returned an empty response")
    return text


def _call_groq(prompt: str) -> str:
    model = (os.getenv("GROQ_MODEL") or DEFAULT_GROQ_MODEL).strip()
    try:
        client = Groq(
            api_key=_groq_api_key(),
            timeout=REQUEST_TIMEOUT_SECONDS,
            max_retries=0,
        )
        response = client.chat.completions.create(
            model=model,
            messages=[
                {
                    "role": "system",
                    "content": "You are a precise study assistant. Reply with only valid JSON.",
                },
                {"role": "user", "content": prompt},
            ],
            temperature=0.2,
            max_tokens=4096,
            response_format={"type": "json_object"},
        )
        content = response.choices[0].message.content
    except Exception as exc:
        raise _classify_exception(exc) from exc

    if not isinstance(content, str) or not content.strip():
        raise ProviderFailure("other", "Groq returned an empty response")
    return content


def _call_provider(name: ProviderName, prompt: str) -> str:
    if name == "gemini":
        return _call_gemini(prompt)
    if name == "groq":
        return _call_groq(prompt)
    raise ValueError(f"Unknown provider: {name}")


def _extract_json(raw: str) -> Any:
    text = raw.strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text, flags=re.IGNORECASE)
        text = re.sub(r"\s*```$", "", text)

    try:
        return json.loads(text)
    except json.JSONDecodeError:
        start = text.find("{")
        end = text.rfind("}")
        if start != -1 and end > start:
            try:
                return json.loads(text[start : end + 1])
            except json.JSONDecodeError:
                pass
        raise LLMFormatError()

    return None


def _describe_failure(exc: Exception) -> str:
    if isinstance(exc, ValidationError):
        parts: list[str] = []
        for error in exc.errors()[:3]:
            location = ".".join(str(part) for part in error.get("loc", []))
            message = str(error.get("msg", "invalid value"))
            parts.append(f"{location}: {message}" if location else message)
        return "; ".join(parts)[:500]
    return str(exc)[:500]


def _build_repair_prompt(prompt: str, issue: str) -> str:
    return (
        f"{prompt}\n\n---\n"
        f"Your previous reply was not accepted: {issue}\n"
        "Return the corrected result as one valid JSON object that follows the schema exactly. "
        "Do not include markdown fences, explanations, or any text outside the JSON."
    )


def generate_validated(
    prompt: str,
    validator: Callable[[Any], ModelT],
) -> ModelT:
    """Call Gemini (then Groq as backup), retrying once per provider when needed.

    - 429, 5xx and network failures are retried once after a short wait.
    - Invalid JSON or schema violations trigger one repair attempt.
    - A failed provider falls through to the next configured provider.
    """
    providers = configured_providers()
    if not providers:
        raise AINotConfiguredError()

    last_failure: ProviderFailure | None = None

    for name in providers:
        current_prompt = prompt
        for attempt in range(2):
            failure: ProviderFailure
            try:
                raw = _call_provider(name, current_prompt)
            except Exception as exc:
                failure = _classify_exception(exc)
                logger.warning("LLM provider %s failed (%s)", name, failure.kind)
            else:
                try:
                    data = _extract_json(raw)
                    return validator(data)
                except (LLMFormatError, ValidationError) as exc:
                    failure = ProviderFailure("format", _describe_failure(exc))
                    logger.warning(
                        "LLM provider %s returned invalid output (%s)",
                        name,
                        type(exc).__name__,
                    )

            last_failure = failure

            if failure.kind in {"rate_limit", "server", "network"}:
                if attempt == 0:
                    wait = (
                        failure.retry_after
                        if failure.retry_after is not None
                        else BACKOFF_SECONDS
                    )
                    wait = max(0.0, min(float(wait), MAX_RETRY_WAIT_SECONDS))
                    if wait:
                        _sleep(wait)
                    continue
                break

            if failure.kind == "format":
                if attempt == 0:
                    current_prompt = _build_repair_prompt(prompt, failure.message)
                    continue
                break

            break

    if last_failure is None:
        raise LLMUnavailableError()
    if last_failure.kind == "rate_limit":
        raise LLMRateLimitError()
    if last_failure.kind == "format":
        raise LLMFormatError()
    raise LLMUnavailableError()
