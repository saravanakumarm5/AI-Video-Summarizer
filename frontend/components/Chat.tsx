"use client";

import { MessagesSquare, SendHorizontal, Trash2 } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";

import {
  ErrorCard,
  NotConfiguredNotice,
  Spinner,
} from "@/components/StatusCards";
import { TimestampButton } from "@/components/TimestampButton";
import { Button } from "@/components/ui/button";
import type { ApiError } from "@/lib/api";
import type { ChatMessage, Language } from "@/lib/types";
import {
  LANGUAGE_FULL_NAMES,
  cn,
  formatTime,
} from "@/lib/utils";

const SUGGESTIONS = [
  "What are the main takeaways?",
  "What’s the key example explained?",
  "What should I try first?",
];

export type AiBusyKind = "summary" | "quiz" | "chat";

interface ChatProps {
  messages: ChatMessage[];
  language: Language;
  hasTimestamps: boolean;
  active: boolean;
  busyKind: AiBusyKind | null;
  waking: boolean;
  error: ApiError | null;
  aiConfigured: boolean | null;
  onAsk: (question: string) => Promise<boolean>;
  onClear: () => void;
  onSeek: (seconds: number) => void;
}

export function Chat({
  messages,
  language,
  hasTimestamps,
  active,
  busyKind,
  waking,
  error,
  aiConfigured,
  onAsk,
  onClear,
  onSeek,
}: ChatProps) {
  const [input, setInput] = useState("");
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  const [failedQuestion, setFailedQuestion] = useState<string | null>(null);
  const sendingRef = useRef(false);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const isBusy = busyKind !== null;
  const notConfigured =
    aiConfigured === false || error?.code === "AI_NOT_CONFIGURED";
  const visibleError =
    error && error.code !== "AI_NOT_CONFIGURED" ? error : null;

  useEffect(() => {
    if (!active) return;
    const list = listRef.current;
    if (!list || list.scrollHeight <= list.clientHeight) return;
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    list.scrollTo({
      top: list.scrollHeight,
      behavior: reduceMotion ? "auto" : "smooth",
    });
  }, [messages.length, pendingQuestion, active]);

  async function submitQuestion(raw: string, isRetry = false) {
    const question = raw.trim();
    if (!question || sendingRef.current || isBusy) return;

    sendingRef.current = true;
    setPendingQuestion(question);
    setFailedQuestion(null);
    if (!isRetry) setInput("");

    try {
      const ok = await onAsk(question);
      if (!ok) setFailedQuestion(question);
    } catch {
      setFailedQuestion(question);
    } finally {
      sendingRef.current = false;
      setPendingQuestion(null);
    }
  }

  function retryLast() {
    if (!failedQuestion || sendingRef.current || isBusy) return;
    void submitQuestion(failedQuestion, true);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitQuestion(input);
  }

  function handleClear() {
    if (isBusy || pendingQuestion) return;
    setFailedQuestion(null);
    setInput("");
    onClear();
    inputRef.current?.focus();
  }

  const canSend = input.trim().length > 0 && !isBusy;
  const busyHint =
    busyKind === "chat"
      ? waking
        ? "Starting the server, this can take about a minute…"
        : "One moment — reading the transcript…"
      : "One AI request at a time — finishing the current step first.";

  return (
    <section
      aria-label={`Chat about this video in ${LANGUAGE_FULL_NAMES[language]}`}
      className="flex flex-col overflow-hidden rounded-card border border-border bg-surface shadow-[var(--shadow-card)] lg:h-full lg:min-h-0"
    >
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-muted text-foreground">
            <MessagesSquare className="h-4 w-4" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
              Chat · {LANGUAGE_FULL_NAMES[language]}
            </p>
            <h2 className="text-sm font-semibold leading-tight">
              Ask about this video
            </h2>
          </div>
        </div>
        {messages.length > 0 ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleClear}
            disabled={isBusy || pendingQuestion !== null}
            aria-label="Clear chat"
            title="Clear chat"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden />
            <span className="hidden sm:inline">Clear</span>
          </Button>
        ) : null}
      </div>

      <div
        ref={listRef}
        className="scrollbar-thin flex flex-col gap-4 p-4 sm:p-5 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain"
      >
        {notConfigured ? (
          <NotConfiguredNotice
            onRetry={
              failedQuestion && pendingQuestion === null ? retryLast : undefined
            }
            retrying={isBusy}
          />
        ) : null}

        {messages.length === 0 && !pendingQuestion ? (
          <div className="flex flex-1 flex-col items-start justify-center gap-3 py-4">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-surface-muted text-foreground">
              <MessagesSquare className="h-5 w-5" aria-hidden />
            </span>
            <div>
              <p className="text-sm font-semibold">
                Ask anything about this video
              </p>
              <p className="mt-1 max-w-md text-pretty text-sm leading-relaxed text-muted-foreground">
                Answers come only from the transcript
                {hasTimestamps
                  ? ", with timestamps so you can jump to the source."
                  : ". Timestamps aren’t available for pasted transcripts."}
              </p>
            </div>
            {!notConfigured ? (
              <div className="flex flex-wrap gap-2">
                {SUGGESTIONS.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => void submitQuestion(suggestion)}
                    disabled={isBusy}
                    className="rounded-full border border-border bg-background px-3 py-1.5 text-left text-xs font-medium text-foreground transition-colors duration-200 hover:border-border-strong hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        {messages.map((message) => {
          const isUser = message.role === "user";
          const timestamps =
            !isUser && hasTimestamps ? (message.timestamps ?? []) : [];

          return (
            <div
              key={message.id}
              className={cn(
                "flex flex-col gap-1.5",
                isUser ? "items-end" : "items-start",
              )}
            >
              <div
                className={cn(
                  "max-w-[92%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed sm:max-w-[85%]",
                  isUser
                    ? "rounded-br-md bg-foreground text-background"
                    : "rounded-bl-md border border-border bg-surface-muted text-foreground",
                )}
              >
                <p className="whitespace-pre-wrap break-words">
                  {message.content}
                </p>
                {timestamps.length > 0 ? (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {timestamps.map((timestamp, index) => (
                      <TimestampButton
                        key={`${timestamp}-${index}`}
                        seconds={timestamp}
                        onSeek={onSeek}
                        ariaLabel={`Jump to ${formatTime(timestamp)} in the video`}
                      />
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          );
        })}

        {pendingQuestion ? (
          <div className="flex flex-col items-end gap-2">
            <div className="max-w-[92%] rounded-2xl rounded-br-md bg-foreground px-3.5 py-2.5 text-sm leading-relaxed text-background sm:max-w-[85%]">
              <p className="whitespace-pre-wrap break-words">
                {pendingQuestion}
              </p>
            </div>
            <div
              role="status"
              aria-live="polite"
              className="flex items-center gap-2 rounded-2xl rounded-bl-md border border-border bg-surface-muted px-3.5 py-2.5 text-xs text-muted-foreground"
            >
              <Spinner className="h-3.5 w-3.5 text-foreground" />
              <span>
                {busyKind === "summary" || busyKind === "quiz"
                  ? "Waiting for the current step to finish…"
                  : waking
                    ? "Starting the server, this can take about a minute…"
                    : "Thinking…"}
              </span>
            </div>
          </div>
        ) : null}

        {visibleError ? (
          <ErrorCard
            error={visibleError}
            onRetry={
              failedQuestion && pendingQuestion === null ? retryLast : undefined
            }
          />
        ) : null}

        {failedQuestion &&
        !visibleError &&
        !notConfigured &&
        pendingQuestion === null ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-danger/25 bg-danger-soft px-3.5 py-2.5 text-xs text-foreground"
          >
            <span>That message didn’t go through.</span>
            <button
              type="button"
              onClick={retryLast}
              disabled={isBusy}
              className="rounded font-semibold underline decoration-current/40 underline-offset-4 transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            >
              Try again
            </button>
          </div>
        ) : null}
      </div>

      <div className="shrink-0 border-t border-border bg-surface p-3 sm:p-4">
        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <label htmlFor="chat-input" className="sr-only">
            Ask a question about the video
          </label>
          <input
            ref={inputRef}
            id="chat-input"
            type="text"
            autoComplete="off"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder="Ask about the video…"
            aria-describedby="chat-input-hint"
            className="h-11 min-w-0 flex-1 rounded-xl border border-border bg-background px-3.5 text-sm text-foreground outline-none transition-colors duration-200 placeholder:text-muted-foreground focus:border-border-strong focus-visible:ring-2 focus-visible:ring-ring"
          />
          <Button
            type="submit"
            disabled={!canSend}
            aria-label="Send message"
            className="h-11 shrink-0 rounded-xl px-3.5 sm:px-4"
          >
            {busyKind === "chat" ? (
              <Spinner />
            ) : (
              <SendHorizontal className="h-4 w-4" aria-hidden />
            )}
            <span className="hidden sm:inline">Send</span>
          </Button>
        </form>
        <p
          id="chat-input-hint"
          className="mt-2 text-[11px] leading-relaxed text-muted-foreground"
        >
          {isBusy
            ? busyHint
            : hasTimestamps
              ? "Answers come only from this video’s transcript."
              : "Answers come only from the pasted transcript."}
        </p>
      </div>
    </section>
  );
}
