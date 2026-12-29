from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any, Iterable
from urllib.parse import parse_qs, urlparse

import httpx
from youtube_transcript_api import (
    AgeRestricted,
    CouldNotRetrieveTranscript,
    InvalidVideoId,
    IpBlocked,
    NoTranscriptFound,
    RequestBlocked,
    TranscriptsDisabled,
    VideoUnavailable,
    VideoUnplayable,
    YouTubeTranscriptApi,
    YouTubeRequestFailed,
)

from schemas import (
    Language,
    MAX_PASTED_CHARS,
    MAX_VIDEO_SECONDS,
    Segment,
)

VIDEO_ID_PATTERN = re.compile(r"^[A-Za-z0-9_-]{11}$")
PREFERRED_LANGUAGES = ("en", "ta", "hi")
BUCKET_SECONDS = 30
PASTED_CHUNK_CHARS = 700

INVALID_LINK_MESSAGE = "Enter a YouTube video link."
NO_TRANSCRIPT_MESSAGE = (
    "This video has no available captions. Paste the transcript below to continue."
)
FETCH_BLOCKED_MESSAGE = (
    "YouTube blocked transcript access from this server. "
    "Paste the transcript below to continue."
)


class VideoIdError(ValueError):
    """Raised when a string is not a supported YouTube video link."""


class TranscriptFetchError(Exception):
    def __init__(self, detail: str, code: str, status_code: int = 422) -> None:
        super().__init__(detail)
        self.detail = detail
        self.code = code
        self.status_code = status_code


@dataclass(frozen=True)
class TranscriptData:
    language: Language
    segments: list[Segment]


def extract_video_id(value: str) -> str:
    """Return the 11-character video ID from a YouTube watch, youtu.be or shorts URL."""
    raw = (value or "").strip()
    if not raw or any(ch.isspace() for ch in raw):
        raise VideoIdError(INVALID_LINK_MESSAGE)

    candidate = raw if "://" in raw else f"https://{raw}"
    parsed = urlparse(candidate)
    if parsed.scheme.lower() not in {"http", "https"}:
        raise VideoIdError(INVALID_LINK_MESSAGE)

    host = (parsed.hostname or "").lower().rstrip(".")
    for prefix in ("www.", "m.", "music."):
        if host.startswith(prefix):
            host = host[len(prefix) :]

    video_id: str | None = None
    parts = [part for part in parsed.path.split("/") if part]

    if host == "youtu.be":
        if parts:
            video_id = parts[0]
    elif host in {"youtube.com", "youtube-nocookie.com"}:
        if parts and parts[0] == "watch":
            video_id = parse_qs(parsed.query).get("v", [None])[0]
        elif len(parts) >= 2 and parts[0] in {"shorts", "embed", "live", "v"}:
            video_id = parts[1]

    if not video_id or not VIDEO_ID_PATTERN.fullmatch(video_id):
        raise VideoIdError(INVALID_LINK_MESSAGE)
    return video_id


def normalize_language(language_code: str | None) -> Language:
    base = (language_code or "").replace("_", "-").split("-", 1)[0].lower()
    if base == "ta":
        return "ta"
    if base == "hi":
        return "hi"
    return "en"


def group_snippets(
    snippets: Iterable[Any],
    *,
    bucket_seconds: int = BUCKET_SECONDS,
) -> list[Segment]:
    """Join caption snippets into fixed-width blocks (30 seconds by default)."""
    buckets: dict[int, list[str]] = {}
    for snippet in snippets:
        start = snippet["start"] if isinstance(snippet, dict) else snippet.start
        raw_text = snippet["text"] if isinstance(snippet, dict) else snippet.text
        text = re.sub(r"\s+", " ", str(raw_text or "")).strip()
        if not text:
            continue
        bucket = int(max(0.0, float(start)) // bucket_seconds)
        buckets.setdefault(bucket, []).append(text)

    return [
        Segment(start=float(bucket * bucket_seconds), text=" ".join(parts))
        for bucket, parts in sorted(buckets.items())
    ]


def split_pasted_text(text: str, *, max_chars: int = PASTED_CHUNK_CHARS) -> list[str]:
    """Split plain transcript text into readable, timestamp-less chunks."""
    normalized = re.sub(r"\s+", " ", (text or "").replace("\u00a0", " ")).strip()
    if not normalized:
        return []

    sentences = re.split(r"(?<=[.!?।])\s+", normalized)
    chunks: list[str] = []
    current = ""

    for sentence in sentences:
        if not sentence:
            continue
        if len(sentence) > max_chars:
            if current:
                chunks.append(current)
                current = ""
            line = ""
            for word in sentence.split(" "):
                while len(word) > max_chars:
                    if line:
                        chunks.append(line)
                        line = ""
                    chunks.append(word[:max_chars])
                    word = word[max_chars:]
                if line and len(line) + 1 + len(word) > max_chars:
                    chunks.append(line)
                    line = word
                else:
                    line = f"{line} {word}".strip()
            if line:
                current = line
        elif current and len(current) + 1 + len(sentence) > max_chars:
            chunks.append(current)
            current = sentence
        else:
            current = f"{current} {sentence}".strip()

    if current:
        chunks.append(current)
    return chunks


def build_pasted_transcript(
    text: str, language: Language, *, max_chars: int = MAX_PASTED_CHARS
) -> TranscriptData:
    cleaned = (text or "").strip()
    if not cleaned:
        raise TranscriptFetchError(
            "Paste some transcript text to continue.", "EMPTY_TRANSCRIPT", 422
        )
    if len(cleaned) > max_chars:
        raise TranscriptFetchError(
            f"Transcript is too long. The limit is {max_chars:,} characters.",
            "TRANSCRIPT_TOO_LONG",
            413,
        )

    chunks = split_pasted_text(cleaned)
    if not chunks:
        raise TranscriptFetchError(
            "Paste some transcript text to continue.", "EMPTY_TRANSCRIPT", 422
        )
    segments = [Segment(start=0.0, text=chunk) for chunk in chunks]
    return TranscriptData(language=language, segments=segments)


def fetch_video_transcript(video_id: str) -> TranscriptData:
    """Fetch captions (English, then Tamil, then Hindi) and group them."""
    if not VIDEO_ID_PATTERN.fullmatch(video_id):
        raise TranscriptFetchError(INVALID_LINK_MESSAGE, "INVALID_URL", 422)

    api = YouTubeTranscriptApi()
    try:
        fetched = api.fetch(video_id, languages=list(PREFERRED_LANGUAGES))
    except (NoTranscriptFound, TranscriptsDisabled) as exc:
        raise TranscriptFetchError(NO_TRANSCRIPT_MESSAGE, "NO_TRANSCRIPT", 422) from exc
    except (RequestBlocked, IpBlocked) as exc:
        raise TranscriptFetchError(FETCH_BLOCKED_MESSAGE, "FETCH_BLOCKED", 502) from exc
    except InvalidVideoId as exc:
        raise TranscriptFetchError(
            "That YouTube link is not valid. Check it and try again.", "INVALID_URL", 422
        ) from exc
    except VideoUnavailable as exc:
        raise TranscriptFetchError(
            "This video is unavailable or private. Check the link, or paste a transcript below.",
            "VIDEO_UNAVAILABLE",
            422,
        ) from exc
    except AgeRestricted as exc:
        raise TranscriptFetchError(
            "This video is age-restricted, so its captions can’t be read. "
            "Paste the transcript below to continue.",
            "VIDEO_UNAVAILABLE",
            422,
        ) from exc
    except VideoUnplayable as exc:
        raise TranscriptFetchError(
            "This video can’t be played or read right now. "
            "Paste the transcript below to continue.",
            "VIDEO_UNAVAILABLE",
            422,
        ) from exc
    except YouTubeRequestFailed as exc:
        raise TranscriptFetchError(
            "We couldn’t reach YouTube to read this video’s captions. "
            "Check your connection, or paste the transcript below.",
            "FETCH_FAILED",
            502,
        ) from exc
    except CouldNotRetrieveTranscript as exc:
        raise TranscriptFetchError(
            "We couldn’t fetch captions for this video. "
            "Paste the transcript below to continue.",
            "FETCH_FAILED",
            502,
        ) from exc

    snippets = list(fetched.snippets)
    segments = group_snippets(snippets)
    if not segments:
        raise TranscriptFetchError(NO_TRANSCRIPT_MESSAGE, "NO_TRANSCRIPT", 422)

    last_end = max(
        (float(s.start) + float(getattr(s, "duration", 0) or 0) for s in snippets),
        default=0.0,
    )
    if last_end > MAX_VIDEO_SECONDS:
        raise TranscriptFetchError(
            "This video is longer than 60 minutes, which version 1 doesn’t support yet.",
            "VIDEO_TOO_LONG",
            422,
        )

    return TranscriptData(
        language=normalize_language(getattr(fetched, "language_code", None)),
        segments=segments,
    )


async def fetch_video_title(video_id: str) -> str | None:
    """Best-effort title lookup through YouTube's public oEmbed endpoint."""
    if not VIDEO_ID_PATTERN.fullmatch(video_id):
        return None

    try:
        async with httpx.AsyncClient(timeout=4.0, follow_redirects=True) as client:
            response = await client.get(
                "https://www.youtube.com/oembed",
                params={
                    "url": f"https://www.youtube.com/watch?v={video_id}",
                    "format": "json",
                },
            )
        if response.status_code != 200:
            return None
        data = response.json()
    except (httpx.HTTPError, ValueError):
        return None

    title = data.get("title") if isinstance(data, dict) else None
    if not isinstance(title, str):
        return None
    cleaned = re.sub(r"\s+", " ", title).strip()
    return cleaned[:300] or None
