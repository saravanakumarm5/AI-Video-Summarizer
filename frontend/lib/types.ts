export type Language = "en" | "ta" | "hi";

export const LANGUAGES: readonly Language[] = ["en", "ta", "hi"] as const;

export interface Segment {
  start: number;
  text: string;
}

export interface TranscriptData {
  video_id: string | null;
  language: Language;
  title: string | null;
  segments: Segment[];
}

export interface SummaryPoint {
  text: string;
  t: number;
}

export interface Chapter {
  title: string;
  t: number;
}

export interface SummaryData {
  overview: string;
  points: SummaryPoint[];
  chapters: Chapter[];
}

export interface QuizQuestion {
  q: string;
  options: string[];
  answer: number;
  why: string;
  t: number;
}

export interface QuizData {
  questions: QuizQuestion[];
}

export type ChatRole = "user" | "assistant";

export interface ChatMessage {
  id: string;
  role: ChatRole;
  content: string;
  timestamps?: number[];
  createdAt: number;
}

export interface ChatApiMessage {
  role: ChatRole;
  content: string;
}

export interface ChatReply {
  answer: string;
  timestamps: number[];
}

export interface WorkspaceCache {
  transcript: TranscriptData;
  language: Language;
  summaries: Partial<Record<Language, SummaryData>>;
  quizzes: Partial<Record<Language, QuizData>>;
  chats: Partial<Record<Language, ChatMessage[]>>;
  updatedAt: number;
}

export interface HealthResponse {
  status: string;
  ai_configured: boolean;
}

export interface SummaryRequestPayload {
  segments: Segment[];
  language: Language;
  title?: string | null;
  video_id?: string | null;
}

export interface ChatRequestPayload extends SummaryRequestPayload {
  question: string;
  history: ChatApiMessage[];
}
