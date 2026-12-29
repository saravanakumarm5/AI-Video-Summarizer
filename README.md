# VidGist — AI Video Summarizer

Turn a YouTube link or pasted transcript into a timestamped summary, a 10-question MCQ quiz and a transcript-grounded chat — in English, Tamil or Hindi.

Built with Next.js and FastAPI as a zero-cost, no-database app: AI keys stay on the server, and transcripts plus generated results are cached in the browser.

![Architecture diagram](images/chart-134dc85cdd4b403c.png)

## Features

- **YouTube link input** — `watch`, `youtu.be` and `shorts` links are supported; invalid links show a clear message.
- **Searchable transcript** — grouped into 30-second blocks. Clicking a line seeks the embedded player to that moment.
- **Timestamped summary** — overview, key points and chapters, generated once per language and cached locally. Copy or download it as Markdown.
- **10-question quiz** — four options per question, instant score, explanations and review timestamps. Generated lazily when the Quiz tab opens.
- **Transcript-grounded chat** — answers cite timestamps and stay grounded in the transcript. Chat history is kept per language in the browser.
- **Three languages** — English, Tamil and Hindi for summary, quiz and chat.
- **Paste fallback** — when captions are missing or blocked, paste the transcript directly. Timestamp features are hidden for pasted text.
- **Resilient states** — loading skeletons with step text, server-wake polling, rate-limit messages, retry actions and a clear “AI not configured” notice.
- **Responsive and themeable** — works from 360px wide; dark and light themes; reduced-motion preferences respected.

## Tech stack

| Layer | Choice |
| --- | --- |
| Frontend | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Radix UI, Framer Motion, Lucide |
| Backend | FastAPI, Pydantic v2, Uvicorn, `youtube-transcript-api` |
| AI | Gemini (`google-genai`) or Groq (`groq`) free tier; Gemini first when both are set, Groq fallback/primary when Gemini is blank |
| Storage | No database; `localStorage` / `sessionStorage` namespaced under `avs:v1:*` |

## Project structure

```text
frontend/                 Next.js app
  app/                    landing page, watch/[id]/page.tsx, layout.tsx
  components/             UrlForm, Player, Transcript, Summary, Quiz, Chat, LandingPage, Workspace, UI primitives
  lib/                    api.ts, storage.ts, types.ts, utils.ts, site.ts
backend/                  FastAPI app
  main.py                 routes, CORS, per-IP limits
  transcript.py           YouTube ID parsing, captions, pasted transcript chunking
  llm.py                  Gemini/Groq calls, fallback, validation retries
  prompts.py              summary, quiz, chat prompts
  schemas.py              request/response models
  tests/                  pytest unit + mocked API tests
  requirements.txt
images/                   architecture diagram
```

## Local setup

Prerequisites: Node.js 20.9+ (tested on v23), Python 3.11+ (tested on 3.14), and optionally an AI key. Without a key, transcripts, search, playback and layout still work; AI tabs show an “AI isn’t switched on yet” notice.

### 1. Backend

From the repository root in PowerShell:

```powershell
uv venv backend/.venv --python 3.14
uv pip install --python backend/.venv/Scripts/python.exe -r backend/requirements.txt
Copy-Item backend/.env.example backend/.env
```

Edit `backend/.env` and set at least one of `GEMINI_API_KEY` or `GROQ_API_KEY`. For a zero-cost setup, use a free Groq key and leave `GEMINI_API_KEY` blank. Then start the API:

```powershell
Set-Location backend
.venv/Scripts/python.exe -m uvicorn main:app --reload --port 8000
```

Without `uv`, use `python -m venv backend/.venv` and `backend/.venv/Scripts/pip install -r backend/requirements.txt`.

### 2. Frontend

In a second terminal, from the repository root:

```powershell
npm install --prefix frontend
Copy-Item frontend/.env.example frontend/.env.local
npm run dev --prefix frontend
```

Open <http://localhost:3000>. The default backend URL is `http://localhost:8000`.

### 3. Try it

- Click **Try a sample video**, or paste any captioned YouTube link.
- If a video has no captions or fetching is blocked, use **Paste a transcript instead**.
- Open **Quiz** to generate the quiz lazily once AI is configured.

## Run with Docker

Requires Docker Desktop with Compose. Make sure `backend/.env` exists with at least one AI key; Compose injects it at runtime and it is never copied into the image.

From the repository root:

```powershell
docker compose up --build
```

Open <http://localhost:3000>. Stop with `docker compose down`. The backend API is published at <http://localhost:8000>.

For a non-local backend URL, set `NEXT_PUBLIC_API_URL` before building because Next.js inlines it into the frontend bundle. Also add the frontend origin to `ALLOWED_ORIGIN` in `backend/.env`:

```powershell
$env:NEXT_PUBLIC_API_URL = "https://api.example.com"
$env:NEXT_PUBLIC_GITHUB_URL = "https://github.com/yourname/vidgist"
docker compose build --no-cache frontend
docker compose up -d
```

## Environment variables

### Backend (`backend/.env`)

| Name | Required | Default | Purpose |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | One AI key required | — | Gemini API key from Google AI Studio |
| `GROQ_API_KEY` | One AI key required | — | Groq API key (free tier; fallback, or primary when Gemini is blank) |
| `GEMINI_MODEL` | No | `gemini-flash-latest` | Gemini model name |
| `GROQ_MODEL` | No | `openai/gpt-oss-120b` | Groq model name |
| `ALLOWED_ORIGIN` | No | `http://localhost:3000,http://127.0.0.1:3000` | Comma-separated allowed CORS origins |
| `RATE_LIMIT_AI_PER_MINUTE` | No | `10` | Per-IP AI requests per minute |
| `RATE_LIMIT_TRANSCRIPT_PER_MINUTE` | No | `20` | Per-IP transcript requests per minute |

### Frontend (`frontend/.env.local`)

| Name | Required | Default | Purpose |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_API_URL` | No | `http://localhost:8000` | FastAPI base URL |
| `NEXT_PUBLIC_GITHUB_URL` | No | `https://github.com` | Header GitHub link (set to your repository) |

Never put AI keys in `frontend/` variables — anything prefixed `NEXT_PUBLIC_` is visible in the browser.

## API

| Method and path | Body | Result |
| --- | --- | --- |
| `GET /health` | — | `{status, ai_configured}` — used to wake/check the server |
| `POST /api/transcript` | `{url}` or `{text, language?}` | `{video_id, language, title, segments}` |
| `POST /api/summary` | `{segments, language, title?, video_id?}` | `{overview, points, chapters}` |
| `POST /api/quiz` | `{segments, language, title?, video_id?}` | `{questions}` (10 questions) |
| `POST /api/chat` | `{segments, question, language?, history, title?, video_id?}` | `{answer, timestamps}` |

Shapes:

- Segment: `{start: seconds, text}`
- Summary point: `{text, t}`; chapter: `{title, t}`
- Question: `{q, options: [4 strings], answer: 0..3, why, t}`
- Chat: `{answer, timestamps: [seconds...]}`
- Errors return JSON `{detail: string, code: string}` with an appropriate 4xx/429/502 status.

CORS is restricted to configured origins, and AI/transcript endpoints have per-IP sliding-window limits. The frontend also applies a lightweight per-visitor AI throttle.

## Architecture notes

1. Parse the YouTube video ID and accept only YouTube URLs.
2. Fetch captions (preferring English, then Tamil/Hindi), join into 30-second blocks; or chunk a pasted transcript with no timestamps.
3. Cache the transcript in the browser and send it with each AI request — no database.
4. Generate the summary once per language when the Summary tab is available; generate the quiz only when its tab opens; keep chat keyed by language.
5. Treat transcript text as untrusted data: prompts delimit it and instruct the model to ignore embedded instructions.
6. Validate AI JSON with Pydantic, retry once on invalid JSON, and fall back from Gemini to Groq on provider errors (rate limits, 5xx, auth, network).
7. If `/health` reports `ai_configured: false`, the UI skips automatic AI calls and explains how to configure a key.

Limits in version 1: videos up to 60 minutes, 80,000 characters for pasted transcripts, 300 segments / 120,000 transcript characters sent to AI, and 6 messages of chat history.

## Testing

```powershell
# Backend (from backend/)
.venv/Scripts/python.exe -m pytest

# Frontend lint + production build (from repository root)
npm run lint --prefix frontend
npm run build --prefix frontend
```

The test suite covers link parsing, caption fetching and grouping, pasted chunking, prompt/JSON validation, Gemini→Groq fallback, API errors/rate limits and all endpoints with mocked AI. Live summary generation was verified with a real Groq key (`openai/gpt-oss-120b`); Groq's free tier has a low per-minute token limit, so immediate quiz/chat requests after a long summary can return a 429 until the window resets. Browser flows were also verified locally against a headless Chrome run with mocked AI success responses and the real “no key” 503 path.

## Deployment

- **Backend (Render or similar):** deploy `backend/`, install from `requirements.txt`, start with `uvicorn main:app --host 0.0.0.0 --port $PORT`, and set the backend env vars above. Set `ALLOWED_ORIGIN` to your deployed frontend origin.
- **Frontend (Vercel or similar):** deploy `frontend/`, set `NEXT_PUBLIC_API_URL` to the backend URL and `NEXT_PUBLIC_GITHUB_URL` to the repository.
- **Docker (any container host):** build `backend/Dockerfile` and `frontend/Dockerfile` from their directories; pass `GROQ_API_KEY`/`GEMINI_API_KEY` and `ALLOWED_ORIGIN` to the backend at runtime, and the `NEXT_PUBLIC_*` build args to the frontend.
- YouTube may block caption fetching from cloud IPs. Keep the paste-transcript fallback and sample video prominent when demoing.

Never commit `.env`, `.venv`, keys or build output.

## Author

Saravanakumar · built from the project plan in `AI Video Summarization System project plan.md`.
