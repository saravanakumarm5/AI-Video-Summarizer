import type {
  ChatReply,
  ChatRequestPayload,
  HealthResponse,
  Language,
  QuizData,
  SummaryData,
  SummaryRequestPayload,
  TranscriptData,
} from "@/lib/types";

const RAW_API_URL =
  process.env.NEXT_PUBLIC_API_URL?.trim() || "http://localhost:8000";

export const API_URL = RAW_API_URL.replace(/\/+$/, "");

const IS_LOCAL_API =
  /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$)/i.test(API_URL);
const READY_TTL_MS = 30_000;
const HEALTH_QUICK_TIMEOUT_MS = 3_500;
const WAKE_TIMEOUT_MS = 75_000;
const WAKE_POLL_INTERVAL_MS = 3_000;
const TRANSCRIPT_TIMEOUT_MS = 60_000;
const AI_TIMEOUT_MS = 150_000;

const CLIENT_AI_LIMIT = 8;
const CLIENT_AI_WINDOW_MS = 60_000;
const THROTTLE_STORAGE_KEY = "avs:v1:throttle:ai";

export const RATE_LIMIT_MESSAGE = "Free limit reached, try again shortly.";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryAfter?: number;

  constructor(
    message: string,
    status = 0,
    code = "ERROR",
    retryAfter?: number,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }

  get isRateLimit(): boolean {
    return (
      this.status === 429 ||
      this.code === "RATE_LIMITED" ||
      this.code === "AI_RATE_LIMITED" ||
      this.code === "CLIENT_RATE_LIMITED"
    );
  }
}

export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (error instanceof Error) {
    return new ApiError(
      error.message || "Something went wrong. Please try again.",
      0,
      "UNKNOWN",
    );
  }
  return new ApiError("Something went wrong. Please try again.", 0, "UNKNOWN");
}

let readyCache: { health: HealthResponse; at: number } | null = null;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function fetchWithTimeout(
  input: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function tryHealth(timeoutMs: number): Promise<HealthResponse | null> {
  try {
    const response = await fetchWithTimeout(
      `${API_URL}/health`,
      {
        method: "GET",
        cache: "no-store",
        headers: { Accept: "application/json" },
      },
      timeoutMs,
    );
    if (!response.ok) return null;
    const data: unknown = await response.json();
    if (!isRecord(data) || data.status !== "ok") return null;
    return { status: "ok", ai_configured: Boolean(data.ai_configured) };
  } catch {
    return null;
  }
}

export async function ensureServerReady(
  onWaking?: () => void,
): Promise<HealthResponse> {
  if (readyCache && Date.now() - readyCache.at < READY_TTL_MS) {
    return readyCache.health;
  }

  const quick = await tryHealth(HEALTH_QUICK_TIMEOUT_MS);
  if (quick) {
    readyCache = { health: quick, at: Date.now() };
    return quick;
  }

  readyCache = null;

  if (IS_LOCAL_API) {
    throw new ApiError(
      "Can’t reach the server. Make sure the backend is running, then try again.",
      0,
      "SERVER_UNREACHABLE",
    );
  }

  onWaking?.();
  const deadline = Date.now() + WAKE_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await sleep(WAKE_POLL_INTERVAL_MS);
    const health = await tryHealth(5_000);
    if (health) {
      readyCache = { health, at: Date.now() };
      return health;
    }
  }

  throw new ApiError(
    "The server is still starting. Please try again in a moment.",
    0,
    "SERVER_WAKING",
  );
}

function defaultErrorMessage(status: number): string {
  if (status === 429) return RATE_LIMIT_MESSAGE;
  if (status === 503) {
    return "The service is temporarily unavailable. Please try again shortly.";
  }
  if (status >= 500) {
    return "The server had a problem. Please try again shortly.";
  }
  if (status === 404) return "That resource wasn’t found.";
  return "Something went wrong. Please try again.";
}

function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : undefined;
}

async function postJson<T>(
  path: string,
  body: unknown,
  timeoutMs: number,
): Promise<T> {
  let response: Response;
  try {
    response = await fetchWithTimeout(
      `${API_URL}${path}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(body),
      },
      timeoutMs,
    );
  } catch (error) {
    readyCache = null;
    const name = isRecord(error) && typeof error.name === "string" ? error.name : "";
    if (name === "AbortError") {
      throw new ApiError(
        "The request took too long. Please try again.",
        0,
        "TIMEOUT",
      );
    }
    throw new ApiError(
      "Can’t reach the server. Check your connection and try again.",
      0,
      "NETWORK_ERROR",
    );
  }

  const raw = await response.text();
  let data: unknown = null;
  if (raw) {
    try {
      data = JSON.parse(raw);
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const detail =
      isRecord(data) && typeof data.detail === "string" && data.detail.trim()
        ? data.detail
        : defaultErrorMessage(response.status);
    const code =
      isRecord(data) && typeof data.code === "string" ? data.code : "ERROR";
    const retryAfter = parseRetryAfter(response.headers.get("Retry-After"));
    throw new ApiError(detail, response.status, code, retryAfter);
  }

  if (data === null) {
    throw new ApiError(
      "The server sent an empty response. Please try again.",
      502,
      "BAD_RESPONSE",
    );
  }
  return data as T;
}

function readThrottleHits(): number[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(THROTTLE_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (value): value is number =>
        typeof value === "number" && Number.isFinite(value),
    );
  } catch {
    return [];
  }
}

function writeThrottleHits(hits: number[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(THROTTLE_STORAGE_KEY, JSON.stringify(hits));
  } catch {
    // Storage can be unavailable in private mode; allow the request.
  }
}

function checkClientThrottle(): number | null {
  if (typeof window === "undefined") return null;
  const now = Date.now();
  const hits = readThrottleHits()
    .filter((timestamp) => now - timestamp >= 0 && now - timestamp < CLIENT_AI_WINDOW_MS)
    .sort((a, b) => a - b);

  if (hits.length >= CLIENT_AI_LIMIT) {
    writeThrottleHits(hits);
    const retryMs = hits[0] + CLIENT_AI_WINDOW_MS - now;
    return Math.max(1, Math.ceil(retryMs / 1000));
  }

  hits.push(now);
  writeThrottleHits(hits);
  return null;
}

async function prepareAiCall(onWaking?: () => void): Promise<void> {
  const retryAfter = checkClientThrottle();
  if (retryAfter !== null) {
    throw new ApiError(
      RATE_LIMIT_MESSAGE,
      429,
      "CLIENT_RATE_LIMITED",
      retryAfter,
    );
  }
  await ensureServerReady(onWaking);
}

export async function requestTranscript(
  input: { url?: string; text?: string; language?: Language },
  onWaking?: () => void,
): Promise<TranscriptData> {
  await ensureServerReady(onWaking);
  const body =
    input.url !== undefined
      ? { url: input.url }
      : { text: input.text ?? "", language: input.language ?? "en" };
  return postJson<TranscriptData>("/api/transcript", body, TRANSCRIPT_TIMEOUT_MS);
}

export async function generateSummary(
  payload: SummaryRequestPayload,
  onWaking?: () => void,
): Promise<SummaryData> {
  await prepareAiCall(onWaking);
  return postJson<SummaryData>("/api/summary", payload, AI_TIMEOUT_MS);
}

export async function generateQuiz(
  payload: SummaryRequestPayload,
  onWaking?: () => void,
): Promise<QuizData> {
  await prepareAiCall(onWaking);
  return postJson<QuizData>("/api/quiz", payload, AI_TIMEOUT_MS);
}

export async function generateChat(
  payload: ChatRequestPayload,
  onWaking?: () => void,
): Promise<ChatReply> {
  await prepareAiCall(onWaking);
  return postJson<ChatReply>("/api/chat", payload, AI_TIMEOUT_MS);
}
