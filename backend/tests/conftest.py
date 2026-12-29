from __future__ import annotations

import sys
from pathlib import Path

import pytest

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))


@pytest.fixture(autouse=True)
def _clean_environment(monkeypatch: pytest.MonkeyPatch):
    for name in (
        "GEMINI_API_KEY",
        "GROQ_API_KEY",
        "GEMINI_MODEL",
        "GROQ_MODEL",
        "RATE_LIMIT_AI_PER_MINUTE",
        "RATE_LIMIT_TRANSCRIPT_PER_MINUTE",
    ):
        monkeypatch.delenv(name, raising=False)

    import main

    main.reset_rate_limits()
    yield
    main.reset_rate_limits()


@pytest.fixture
def client():
    from fastapi.testclient import TestClient

    import main

    with TestClient(main.app, raise_server_exceptions=False) as test_client:
        yield test_client
