import type {
  ChatMessage,
  Chapter,
  Language,
  QuizData,
  QuizQuestion,
  Segment,
  SummaryData,
  SummaryPoint,
  TranscriptData,
  WorkspaceCache,
} from "@/lib/types";

const STORAGE_PREFIX = "avs:v1:";
const PENDING_PASTE_KEY = `${STORAGE_PREFIX}pending-paste`;

function workspaceKey(routeId: string): string {
  return `${STORAGE_PREFIX}workspace:${routeId}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function isLanguage(value: unknown): value is Language {
  return value === "en" || value === "ta" || value === "hi";
}

function isSegment(value: unknown): value is Segment {
  return (
    isRecord(value) &&
    isFiniteNumber(value.start) &&
    value.start >= 0 &&
    isNonEmptyString(value.text)
  );
}

function isTranscriptData(value: unknown): value is TranscriptData {
  return (
    isRecord(value) &&
    (value.video_id === null || typeof value.video_id === "string") &&
    isLanguage(value.language) &&
    (value.title === null || typeof value.title === "string") &&
    Array.isArray(value.segments) &&
    value.segments.length > 0 &&
    value.segments.every(isSegment)
  );
}

function isSummaryPoint(value: unknown): value is SummaryPoint {
  return (
    isRecord(value) &&
    isNonEmptyString(value.text) &&
    isFiniteNumber(value.t) &&
    value.t >= 0
  );
}

function isChapter(value: unknown): value is Chapter {
  return (
    isRecord(value) &&
    isNonEmptyString(value.title) &&
    isFiniteNumber(value.t) &&
    value.t >= 0
  );
}

function isSummaryData(value: unknown): value is SummaryData {
  return (
    isRecord(value) &&
    isNonEmptyString(value.overview) &&
    Array.isArray(value.points) &&
    value.points.length > 0 &&
    value.points.every(isSummaryPoint) &&
    Array.isArray(value.chapters) &&
    value.chapters.length > 0 &&
    value.chapters.every(isChapter)
  );
}

function isQuizQuestion(value: unknown): value is QuizQuestion {
  return (
    isRecord(value) &&
    isNonEmptyString(value.q) &&
    Array.isArray(value.options) &&
    value.options.length === 4 &&
    value.options.every(isNonEmptyString) &&
    typeof value.answer === "number" &&
    Number.isInteger(value.answer) &&
    value.answer >= 0 &&
    value.answer <= 3 &&
    isNonEmptyString(value.why) &&
    isFiniteNumber(value.t) &&
    value.t >= 0
  );
}

function isQuizData(value: unknown): value is QuizData {
  return (
    isRecord(value) &&
    Array.isArray(value.questions) &&
    value.questions.length === 10 &&
    value.questions.every(isQuizQuestion)
  );
}

function isChatMessage(value: unknown): value is ChatMessage {
  return (
    isRecord(value) &&
    isNonEmptyString(value.id) &&
    (value.role === "user" || value.role === "assistant") &&
    isNonEmptyString(value.content) &&
    isFiniteNumber(value.createdAt) &&
    (value.timestamps === undefined ||
      (Array.isArray(value.timestamps) &&
        value.timestamps.every(isFiniteNumber)))
  );
}

function pickByLanguage<T>(
  value: unknown,
  validator: (item: unknown) => item is T,
): Partial<Record<Language, T>> {
  const result: Partial<Record<Language, T>> = {};
  if (!isRecord(value)) return result;
  for (const language of ["en", "ta", "hi"] as const) {
    const item = value[language];
    if (validator(item)) result[language] = item;
  }
  return result;
}

function pickChats(
  value: unknown,
): Partial<Record<Language, ChatMessage[]>> {
  const result: Partial<Record<Language, ChatMessage[]>> = {};
  if (!isRecord(value)) return result;
  for (const language of ["en", "ta", "hi"] as const) {
    const list = value[language];
    if (Array.isArray(list) && list.every(isChatMessage)) {
      result[language] = list;
    }
  }
  return result;
}

function readStorage(storage: Storage, key: string): unknown | null {
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

export function createWorkspaceCache(transcript: TranscriptData): WorkspaceCache {
  return {
    transcript,
    language: transcript.language,
    summaries: {},
    quizzes: {},
    chats: {},
    updatedAt: Date.now(),
  };
}

export function loadWorkspace(routeId: string): WorkspaceCache | null {
  if (typeof window === "undefined") return null;

  let raw: unknown = null;
  try {
    raw = readStorage(window.localStorage, workspaceKey(routeId));
  } catch {
    return null;
  }

  if (!isRecord(raw) || !isTranscriptData(raw.transcript)) return null;

  const transcript = raw.transcript;
  const language = isLanguage(raw.language) ? raw.language : transcript.language;

  return {
    transcript,
    language,
    summaries: pickByLanguage(raw.summaries, isSummaryData),
    quizzes: pickByLanguage(raw.quizzes, isQuizData),
    chats: pickChats(raw.chats),
    updatedAt: isFiniteNumber(raw.updatedAt) ? raw.updatedAt : Date.now(),
  };
}

export function saveWorkspace(routeId: string, cache: WorkspaceCache): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(workspaceKey(routeId), JSON.stringify(cache));
  } catch {
    // Quota or privacy-mode failures should never break the workspace.
  }
}

export function savePendingPaste(transcript: TranscriptData): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(PENDING_PASTE_KEY, JSON.stringify(transcript));
  } catch {
    // The workspace can still accept a pasted transcript directly.
  }
}

export function takePendingPaste(): TranscriptData | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = readStorage(window.sessionStorage, PENDING_PASTE_KEY);
    window.sessionStorage.removeItem(PENDING_PASTE_KEY);
    return isTranscriptData(raw) ? raw : null;
  } catch {
    return null;
  }
}
