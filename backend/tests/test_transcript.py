from __future__ import annotations

from types import SimpleNamespace

import pytest

from schemas import MAX_PASTED_CHARS, Segment
from transcript import (
    TranscriptFetchError,
    VideoIdError,
    build_pasted_transcript,
    extract_video_id,
    group_snippets,
    normalize_language,
    split_pasted_text,
)

VIDEO_ID = "dQw4w9WgXcQ"


@pytest.mark.parametrize(
    "url",
    [
        f"https://www.youtube.com/watch?v={VIDEO_ID}",
        f"https://youtube.com/watch?v={VIDEO_ID}&t=42s",
        f"http://m.youtube.com/watch?v={VIDEO_ID}",
        f"https://music.youtube.com/watch?v={VIDEO_ID}",
        f"https://youtu.be/{VIDEO_ID}",
        f"https://youtu.be/{VIDEO_ID}?si=abc123&t=10",
        f"https://www.youtube.com/shorts/{VIDEO_ID}",
        f"https://www.youtube.com/shorts/{VIDEO_ID}?feature=share",
        f"https://www.youtube.com/embed/{VIDEO_ID}",
        f"https://www.youtube-nocookie.com/embed/{VIDEO_ID}",
        f"https://www.youtube.com/live/{VIDEO_ID}?feature=share",
        f"youtube.com/watch?v={VIDEO_ID}",
        f"  https://www.youtube.com/watch?v={VIDEO_ID}  ",
        f"https://www.youtube.com/watch/?v={VIDEO_ID}",
    ],
)
def test_extract_video_id_accepts_supported_links(url: str) -> None:
    assert extract_video_id(url) == VIDEO_ID


@pytest.mark.parametrize(
    "value",
    [
        "",
        "   ",
        "not a url",
        f"https://vimeo.com/123456",
        f"https://youtube.com.evil.example/watch?v={VIDEO_ID}",
        f"https://evil.example/watch?v={VIDEO_ID}",
        f"https://www.youtube.com/watch?v=too-short",
        f"https://www.youtube.com/watch?v={VIDEO_ID}extra",
        "https://www.youtube.com/playlist?list=PL123",
        "https://www.youtube.com/@somechannel",
        "https://www.youtube.com/watch",
        f"ftp://youtube.com/watch?v={VIDEO_ID}",
        "javascript:alert(1)",
        f"https://youtu.be/",
        f"https://www.youtube.com/watch?v={VIDEO_ID} and more",
    ],
)
def test_extract_video_id_rejects_bad_links(value: str) -> None:
    with pytest.raises(VideoIdError) as exc_info:
        extract_video_id(value)
    assert str(exc_info.value) == "Enter a YouTube video link."


def test_normalize_language() -> None:
    assert normalize_language("en-US") == "en"
    assert normalize_language("ta") == "ta"
    assert normalize_language("hi-IN") == "hi"
    assert normalize_language("ta_IN") == "ta"
    assert normalize_language("fr") == "en"
    assert normalize_language(None) == "en"


def test_group_snippets_into_30_second_buckets() -> None:
    snippets = [
        SimpleNamespace(start=0.0, text="  First   line "),
        SimpleNamespace(start=12.5, text="second line"),
        {"start": 30.0, "text": "thirty"},
        {"start": 59.9, "text": "almost sixty"},
        {"start": 61.2, "text": "sixty one"},
        {"start": 90.0, "text": "ninety"},
        {"start": 95.0, "text": "   "},
    ]

    segments = group_snippets(snippets)

    assert [segment.start for segment in segments] == [0.0, 30.0, 60.0, 90.0]
    assert segments[0].text == "First line second line"
    assert segments[1].text == "thirty almost sixty"
    assert segments[2].text == "sixty one"
    assert segments[3].text == "ninety"
    assert all(isinstance(segment, Segment) for segment in segments)


def test_group_snippets_with_no_content() -> None:
    assert group_snippets([]) == []
    assert group_snippets([{"start": 0, "text": "  "}]) == []


def test_split_pasted_text_keeps_chunks_bounded() -> None:
    text = (
        "First sentence here. Second sentence follows! "
        + ("This is a much longer sentence with several words that should wrap nicely. " * 20)
        + "\n\n"
        + "अंतिम वाक्य है। ஒரு வாக்கியம்."
    )

    chunks = split_pasted_text(text, max_chars=80)

    assert len(chunks) > 1
    assert all(len(chunk) <= 80 for chunk in chunks)
    assert " ".join(chunks) == " ".join(text.split())


def test_split_pasted_text_splits_single_long_word() -> None:
    chunks = split_pasted_text("a" * 25, max_chars=10)
    assert chunks == ["a" * 10, "a" * 10, "a" * 5]


def test_build_pasted_transcript_has_no_timestamps() -> None:
    text = "First idea. Second idea. " * 30

    result = build_pasted_transcript(text, "ta")

    assert result.language == "ta"
    assert result.segments
    assert all(segment.start == 0 for segment in result.segments)
    assert all(len(segment.text) <= 700 for segment in result.segments)
    assert " ".join(segment.text for segment in result.segments) == " ".join(text.split())


def test_build_pasted_transcript_limits() -> None:
    with pytest.raises(TranscriptFetchError) as empty:
        build_pasted_transcript("   ", "en")
    assert empty.value.code == "EMPTY_TRANSCRIPT"
    assert empty.value.status_code == 422

    with pytest.raises(TranscriptFetchError) as too_long:
        build_pasted_transcript("x" * (MAX_PASTED_CHARS + 1), "en")
    assert too_long.value.code == "TRANSCRIPT_TOO_LONG"
    assert too_long.value.status_code == 413
