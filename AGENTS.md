# Working notes for coding agents

This file is the quick reference for anyone (human or AI) continuing this build. The original requirements live in `AI Video Summarization System project plan.md`; the architecture diagram is `images/chart-134dc85cdd4b403c.png`.

## Product in one line

A zero-cost web app that turns a YouTube link (or pasted transcript) into a timestamped summary, a 10-question MCQ quiz and a transcript-grounded chat, in English, Tamil or Hindi.

## Current state

- [x] Requirements reviewed
- [x] `frontend/` Next.js app
- [x] `backend/` FastAPI app
- [x] Backend tests passing (79 passed)
- [x] Frontend lint, typecheck and build passing
- [x] Local end-to-end check (transcript fetch, mocked AI flows, live Groq summary verified with a real key; immediate follow-up quiz/chat can hit Groq free-tier 429)
- [x] Docker setup added (`backend/Dockerfile`, `frontend/Dockerfile`, `docker-compose.yml`; image build not run here because Docker CLI is unavailable)

Keep this checklist updated as stages finish. Remaining optional checks: Docker image build with Docker Desktop, live Gemini call (current project returned 403 free-tier unavailable), deployment (Vercel + Render) and demo recording.

## Environment (verified on this machine)

- Windows, PowerShell 5.1; run commands from the repository root unless noted.
- `node` v23.3.0, `npm` 10.9.0. Next.js 16.5.x requires Node >= 20.9.
- Default `python` is 3.9.0 (too old). CPython 3.14.3 is available through `uv`.
- `py -3.14` does not resolve the uv-managed interpreter, so use uv directly:
  - Create venv: `uv venv backend/.venv --python 3.14`
  - Install: `uv pip install --python backend/.venv/Scripts/python.exe -r backend/requirements.txt`
  - Run: `backend/.venv/Scripts/python.exe -m uvicorn main:app --reload` (workdir `backend`)
- `backend/.env` exists locally and is gitignored: `GROQ_API_KEY` is set, `GEMINI_API_KEY` is blank (the key's project returned 403 "free tier not available for this project"), and `GROQ_MODEL=openai/gpt-oss-120b`. Never print or commit key values. `backend/.env.example` and `frontend/.env.example` are the safe templates.
- Git is installed and the folder is initialized as a local repository; no commits yet (only commit when explicitly asked).

## Repository map

```text
frontend/                 Next.js + TypeScript + Tailwind
  Dockerfile              Node 22 build + production runtime (NEXT_PUBLIC_* build args)
  .dockerignore
  app/                    page.tsx (landing), watch/[id]/page.tsx (workspace), layout.tsx
  components/             UrlForm, LandingPage, Workspace, Player, Transcript, Summary, Quiz, Chat, CaptionFallback, StatusCards, SiteHeader, Brand, GitHubIcon, ThemeProvider, ThemeToggle, Reveal, LanguageSelector, TimestampButton, UI primitives
  lib/                    api.ts, storage.ts, types.ts, utils.ts, site.ts
  .env.example            NEXT_PUBLIC_API_URL, NEXT_PUBLIC_GITHUB_URL
backend/
  Dockerfile              Python 3.14 slim runtime, non-root, /health healthcheck
  .dockerignore
  main.py                 FastAPI app, CORS, routes
  transcript.py           YouTube ID parsing + caption fetching
  llm.py                  Gemini/Groq calls, fallback, retries
  prompts.py              Summary, quiz, chat prompts
  schemas.py              Pydantic request/response models
  tests/                  pytest unit + mocked API tests
  requirements.txt
  .env.example            AI keys, model overrides, CORS, rate limits
docker-compose.yml        backend + frontend services, backend/.env injected at runtime
README.md                 setup, env vars, API, testing, Docker, deployment
```

## Architecture rules

- Frontend never sees an AI key. Browsers send the transcript segments with summary/quiz/chat requests.
- No database. Cache transcript and generated results in `localStorage` by video ID (and language where relevant).
- Pipeline: parse video ID -> captions (prefer English, then Tamil/Hindi) -> group into 30-second segments -> one AI request for summary -> quiz generated lazily when tab opens.
- Use only the extracted YouTube video ID for remote fetches. Reject non-YouTube URLs.
- Treat transcript text as untrusted data; prompts must delimit it and say to ignore instructions inside it.
- Provider order is Gemini then Groq; when `GEMINI_API_KEY` is blank, Groq handles all AI calls. Groq is also the fallback on any Gemini failure. Retry once on invalid JSON, then return a clear error.
- Groq free tier is ~8K tokens/minute. The default model is `openai/gpt-oss-120b` (`llama-3.3-70b-versatile` is no longer in Groq's model list). A large summary can exhaust the minute's tokens, so an immediate quiz/chat request may return 429; wait ~60s or use the UI retry. Live check: sample summary returned 200; immediate quiz/chat returned 429 from Groq.
- Pasted transcripts have no timestamps: hide/disable timestamp-based UI features for them.
- Version 1 limits video length to 60 minutes.
- Render AI output as plain text (no raw `dangerouslySetInnerHTML`).

## API contract

| Method and path | Body | Result |
| --- | --- | --- |
| `GET /health` | none | `{status, ai_configured}` |
| `POST /api/transcript` | `{url}` or `{text, language?}` | video ID (null for pasted), language, title?, segments |
| `POST /api/summary` | `{segments, language, title?, video_id?}` | overview, points, chapters |
| `POST /api/quiz` | `{segments, language, title?, video_id?}` | 10 questions |
| `POST /api/chat` | `{segments, question, language?, history, title?}` | answer, timestamps |

- Segment: `{start: number, text: string}` (`start` in seconds; `0` may be a real start).
- Summary: `{overview: string, points: [{text, t}], chapters: [{title, t}]}`.
- Question: `{q, options: [4 strings], answer: 0..3, why, t}`.
- Chat: `{answer: string, timestamps: [seconds...]}`.
- Errors: JSON `{detail: string}` with appropriate 4xx/429/502 status.
- Supported language codes: `en`, `ta`, `hi`.

## Design tokens / UI

- Screens: landing page (header, hero with one input, 3 feature cards, 3 steps, footer) and workspace (video + searchable transcript left 45%, tabs Summary/Quiz/Chat right 55%; mobile stacks and transcript becomes a tab).
- Dark background `#0B0F19`, light background `#FAFAFC`; violet-to-cyan gradient `#7C3AED` -> `#06B6D4` only on hero/main CTA.
- Cards: 16px radius, thin border, soft hover lift.
- Fonts: Inter + Noto Sans Tamil + Noto Sans Devanagari via `next/font`.
- Icons: `lucide-react`. Motion: `framer-motion`, 200ms, respect `prefers-reduced-motion`.
- Required states: empty/sample, loading with step text + skeletons, no captions (paste box), rate limit with retry, server waking (health check before heavy work).

## Useful commands

```powershell
# Frontend
npm run dev --prefix frontend
npm run lint --prefix frontend
npm run build --prefix frontend

# Backend tests (from backend/)
.venv/Scripts/python.exe -m pytest
# Backend dev server (from backend/)
.venv/Scripts/python.exe -m uvicorn main:app --reload --port 8000
# Frontend production server (from frontend/, after build)
npm start -- --port 3000
```

## Decisions and gotchas

- SEO/demo note: don't rely on YouTube transcript fetching from cloud IPs; keep paste fallback and a saved sample prominent.
- Client-side per-visitor throttling plus server-side per-IP limiter should be lightweight and dependency-free where practical.
- `localStorage` keys should be namespaced (e.g. `avs:v1:...`) and all reads guarded against malformed JSON.
- If TypeScript types for Next 16 / React 19 differ from older examples, follow the installed versions and fix build errors rather than downgrading without reason.
- Lucide 1.96 removed brand icons (`Github` no longer exists). The header uses a custom inline SVG in `components/GitHubIcon.tsx`.
- Next 16 `cacheComponents` build treats async `params` in `/watch/[id]` as blocking; the page exports `instant = false`. `next.config.ts` sets `turbopack.root = process.cwd()` to stop Next walking up to a lockfile outside the repo.
- Workspace sets `aiConfigured` from `/health`; when false it skips automatic AI calls and shows `NotConfiguredNotice` (explicit Try again still calls the route). The default theme is dark (`defaultTheme="dark"`).
- In Next 16 client navigation, the previous route subtree can remain in the DOM hidden (`main:visible` or specific locators are needed in browser tests).
- Local browser verification was run with Playwright-core + system Chrome from a temp harness (not a repo dependency): landing desktop/mobile and both themes, URL/paste validation, sample transcript fetch, no-key 503 UI/retry, pasted flow + no timestamps + reload cache, invalid route, 390px overflow checks, and mocked AI success flows (summary copy/download/seek, quiz 9/10 + retake, chat pending/history/clear, localStorage reload without extra calls).
- Docker setup added: separate `backend/Dockerfile` and `frontend/Dockerfile` plus root `docker-compose.yml` (backend on 8000, frontend on 3000; frontend build args `NEXT_PUBLIC_API_URL`/`NEXT_PUBLIC_GITHUB_URL`). Docker CLI is not installed on this machine, so image builds/compose have not been executed locally; Dockerfile steps mirror the verified local production build/runtime.
- Do not commit unless asked. Never commit `.env`, `.venv`, keys or generated build output.
