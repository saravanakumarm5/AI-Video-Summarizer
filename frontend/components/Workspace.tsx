"use client";

import * as Tabs from "@radix-ui/react-tabs";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  FileText,
  ListChecks,
  MessagesSquare,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { CaptionFallback } from "@/components/CaptionFallback";
import { Chat, type AiBusyKind } from "@/components/Chat";
import { LanguageSelector } from "@/components/LanguageSelector";
import { Player, type PlayerHandle } from "@/components/Player";
import { Quiz } from "@/components/Quiz";
import { SiteHeader } from "@/components/SiteHeader";
import {
  ErrorCard,
  LoadingStatus,
  Skeleton,
} from "@/components/StatusCards";
import { Summary } from "@/components/Summary";
import { Transcript } from "@/components/Transcript";
import { Button } from "@/components/ui/button";
import {
  ensureServerReady,
  generateChat,
  generateQuiz,
  generateSummary,
  requestTranscript,
  toApiError,
  type ApiError,
} from "@/lib/api";
import {
  createWorkspaceCache,
  loadWorkspace,
  saveWorkspace,
  takePendingPaste,
} from "@/lib/storage";
import type {
  ChatMessage,
  Language,
  SummaryRequestPayload,
  TranscriptData,
  WorkspaceCache,
} from "@/lib/types";
import { cn, isVideoId, makeId } from "@/lib/utils";

type LoadState =
  | "hydrating"
  | "connecting"
  | "waking"
  | "fetching"
  | "ready"
  | "error"
  | "empty";

type TabValue = "summary" | "quiz" | "chat" | "transcript";
type ErrorMap = Partial<Record<Language, ApiError>>;

interface AiBusyState {
  kind: AiBusyKind;
  language: Language;
  waking: boolean;
}

const PASTE_FALLBACK_CODES = new Set([
  "NO_TRANSCRIPT",
  "FETCH_BLOCKED",
  "VIDEO_UNAVAILABLE",
  "FETCH_FAILED",
]);

const MAX_CHAT_HISTORY = 6;

const TAB_TRIGGER_CLASS =
  "inline-flex h-9 items-center justify-center gap-1 rounded-lg px-1.5 text-[11px] font-medium text-muted-foreground transition-colors duration-200 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=active]:bg-surface data-[state=active]:text-foreground data-[state=active]:shadow-sm sm:gap-1.5 sm:px-2.5 sm:text-sm";

const TAB_CONTENT_CLASS =
  "mt-0 flex flex-col focus-visible:outline-none data-[state=inactive]:hidden lg:min-h-0 lg:flex-1";

function buildPayload(
  transcript: TranscriptData,
  language: Language,
): SummaryRequestPayload {
  return {
    segments: transcript.segments,
    language,
    title: transcript.title,
    video_id: transcript.video_id,
  };
}

function withoutLanguage(source: ErrorMap, language: Language): ErrorMap {
  if (!(language in source)) return source;
  const next = { ...source };
  delete next[language];
  return next;
}

function isPasteFallback(error: ApiError | null): boolean {
  return Boolean(error && PASTE_FALLBACK_CODES.has(error.code));
}

function captionLoadingMessage(state: LoadState): string {
  switch (state) {
    case "hydrating":
      return "Opening your workspace…";
    case "connecting":
      return "Checking the server…";
    case "waking":
      return "Starting the server, this can take about a minute…";
    case "fetching":
      return "Fetching the video’s captions…";
    default:
      return "Getting things ready…";
  }
}

function WorkspaceLoading({ message }: { message: string }) {
  return (
    <section
      aria-busy="true"
      className="rounded-card border border-border bg-surface p-5 shadow-[var(--shadow-card)] sm:p-6"
    >
      <LoadingStatus message={message} />
      <p className="mt-2 text-pretty text-sm leading-relaxed text-muted-foreground">
        This usually takes a few seconds. Longer videos can take a little more.
      </p>
      <div className="mt-5 space-y-2.5">
        <Skeleton className="h-3.5 w-full" />
        <Skeleton className="h-3.5 w-[88%]" />
        <Skeleton className="h-3.5 w-[64%]" />
      </div>
    </section>
  );
}

function EmptyPastedWorkspace() {
  return (
    <section className="rounded-card border border-border bg-surface p-6 text-center shadow-[var(--shadow-card)] sm:p-10">
      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-surface-muted text-foreground">
        <FileText className="h-5 w-5" aria-hidden />
      </span>
      <h2 className="mt-4 text-lg font-semibold tracking-tight">
        No transcript yet
      </h2>
      <p className="mx-auto mt-2 max-w-md text-pretty text-sm leading-relaxed text-muted-foreground">
        Paste a transcript on the home page to get a summary, quiz and chat.
        Nothing is stored on a server.
      </p>
      <Button asChild className="mt-5">
        <Link href="/">
          Go to home
          <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </Button>
    </section>
  );
}

export function Workspace({ routeId }: { routeId: string }) {
  const isValidRoute = routeId === "pasted" || isVideoId(routeId);
  const playerVideoId =
    routeId !== "pasted" && isVideoId(routeId) ? routeId : null;

  const [loadState, setLoadState] = useState<LoadState>(
    routeId === "pasted" ? "hydrating" : "connecting",
  );
  const [loadError, setLoadError] = useState<ApiError | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [cache, setCache] = useState<WorkspaceCache | null>(null);
  const [language, setLanguage] = useState<Language>("en");
  const [tab, setTab] = useState<TabValue>("summary");
  const [currentTime, setCurrentTime] = useState(0);
  const [aiBusy, setAiBusy] = useState<AiBusyState | null>(null);
  const [aiConfigured, setAiConfigured] = useState<boolean | null>(null);
  const [summaryErrors, setSummaryErrors] = useState<ErrorMap>({});
  const [quizErrors, setQuizErrors] = useState<ErrorMap>({});
  const [chatErrors, setChatErrors] = useState<ErrorMap>({});

  const cacheRef = useRef<WorkspaceCache | null>(null);
  const languageRef = useRef<Language>("en");
  const aiBusyRef = useRef<AiBusyState | null>(null);
  const playerRef = useRef<PlayerHandle>(null);

  const transcript = cache?.transcript ?? null;
  const hasTimestamps = Boolean(
    transcript && transcript.video_id !== null && playerVideoId !== null,
  );
  const showSplit = Boolean(playerVideoId) || cache !== null;

  const activateCache = useCallback(
    (next: WorkspaceCache, persist: boolean) => {
      cacheRef.current = next;
      languageRef.current = next.language;
      setCache(next);
      setLanguage(next.language);
      if (persist) saveWorkspace(routeId, next);
    },
    [routeId],
  );

  const updateCache = useCallback(
    (updater: (current: WorkspaceCache) => WorkspaceCache) => {
      const current = cacheRef.current;
      if (!current) return null;
      const next = { ...updater(current), updatedAt: Date.now() };
      cacheRef.current = next;
      setCache(next);
      saveWorkspace(routeId, next);
      return next;
    },
    [routeId],
  );

  const beginBusy = useCallback(
    (kind: AiBusyKind, targetLanguage: Language): boolean => {
      if (aiBusyRef.current) return false;
      const next: AiBusyState = {
        kind,
        language: targetLanguage,
        waking: false,
      };
      aiBusyRef.current = next;
      setAiBusy(next);
      return true;
    },
    [],
  );

  const markWaking = useCallback(() => {
    const current = aiBusyRef.current;
    if (!current || current.waking) return;
    const next: AiBusyState = { ...current, waking: true };
    aiBusyRef.current = next;
    setAiBusy(next);
  }, []);

  const endBusy = useCallback(() => {
    aiBusyRef.current = null;
    setAiBusy(null);
  }, []);

  const runSummary = useCallback(
    async (targetLanguage: Language) => {
      const current = cacheRef.current;
      if (!current) return;
      if (current.summaries[targetLanguage]) return;
      if (!beginBusy("summary", targetLanguage)) return;

      setSummaryErrors((previous) =>
        withoutLanguage(previous, targetLanguage),
      );
      try {
        const summary = await generateSummary(
          buildPayload(current.transcript, targetLanguage),
          markWaking,
        );
        updateCache((latest) => ({
          ...latest,
          summaries: { ...latest.summaries, [targetLanguage]: summary },
        }));
        setAiConfigured(true);
      } catch (caught) {
        const apiError = toApiError(caught);
        if (apiError.code === "AI_NOT_CONFIGURED") setAiConfigured(false);
        setSummaryErrors((previous) => ({
          ...previous,
          [targetLanguage]: apiError,
        }));
      } finally {
        endBusy();
      }
    },
    [beginBusy, endBusy, markWaking, updateCache],
  );

  const runQuiz = useCallback(
    async (targetLanguage: Language) => {
      const current = cacheRef.current;
      if (!current) return;
      if (current.quizzes[targetLanguage]) return;
      if (!beginBusy("quiz", targetLanguage)) return;

      setQuizErrors((previous) => withoutLanguage(previous, targetLanguage));
      try {
        const quiz = await generateQuiz(
          buildPayload(current.transcript, targetLanguage),
          markWaking,
        );
        updateCache((latest) => ({
          ...latest,
          quizzes: { ...latest.quizzes, [targetLanguage]: quiz },
        }));
        setAiConfigured(true);
      } catch (caught) {
        const apiError = toApiError(caught);
        if (apiError.code === "AI_NOT_CONFIGURED") setAiConfigured(false);
        setQuizErrors((previous) => ({
          ...previous,
          [targetLanguage]: apiError,
        }));
      } finally {
        endBusy();
      }
    },
    [beginBusy, endBusy, markWaking, updateCache],
  );

  const askQuestion = useCallback(
    async (question: string): Promise<boolean> => {
      const current = cacheRef.current;
      if (!current) return false;
      const trimmed = question.trim();
      if (!trimmed) return false;
      const targetLanguage = languageRef.current;
      if (!beginBusy("chat", targetLanguage)) return false;

      setChatErrors((previous) => withoutLanguage(previous, targetLanguage));
      const previousMessages = current.chats[targetLanguage] ?? [];
      const history = previousMessages
        .slice(-MAX_CHAT_HISTORY)
        .map(({ role, content }) => ({ role, content }));

      try {
        const reply = await generateChat(
          {
            ...buildPayload(current.transcript, targetLanguage),
            question: trimmed,
            history,
          },
          markWaking,
        );
        const userMessage: ChatMessage = {
          id: makeId(),
          role: "user",
          content: trimmed,
          createdAt: Date.now(),
        };
        const assistantMessage: ChatMessage = {
          id: makeId(),
          role: "assistant",
          content: reply.answer,
          timestamps:
            reply.timestamps.length > 0 ? reply.timestamps : undefined,
          createdAt: Date.now(),
        };
        updateCache((latest) => ({
          ...latest,
          chats: {
            ...latest.chats,
            [targetLanguage]: [
              ...(latest.chats[targetLanguage] ?? []),
              userMessage,
              assistantMessage,
            ],
          },
        }));
        setAiConfigured(true);
        return true;
      } catch (caught) {
        const apiError = toApiError(caught);
        if (apiError.code === "AI_NOT_CONFIGURED") setAiConfigured(false);
        setChatErrors((previous) => ({
          ...previous,
          [targetLanguage]: apiError,
        }));
        return false;
      } finally {
        endBusy();
      }
    },
    [beginBusy, endBusy, markWaking, updateCache],
  );

  useEffect(() => {
    if (!isValidRoute) return;
    let cancelled = false;

    async function load() {
      if (routeId === "pasted") {
        const pending = takePendingPaste();
        if (cancelled) return;
        if (pending) {
          const fresh = createWorkspaceCache(pending);
          activateCache(fresh, true);
          setLoadError(null);
          setLoadState("ready");
          return;
        }
        const cached = loadWorkspace(routeId);
        if (cancelled) return;
        if (cached) {
          activateCache(cached, false);
          setLoadError(null);
          setLoadState("ready");
        } else {
          setLoadState("empty");
        }
        return;
      }

      const cached = loadWorkspace(routeId);
      if (cancelled) return;
      if (cached) {
        activateCache(cached, false);
        setLoadError(null);
        setLoadState("ready");
        return;
      }

      try {
        const health = await ensureServerReady(() => {
          if (!cancelled) setLoadState("waking");
        });
        if (cancelled) return;
        setAiConfigured(health.ai_configured);
        setLoadState("fetching");
        const transcript = await requestTranscript({
          url: `https://www.youtube.com/watch?v=${routeId}`,
        });
        if (cancelled) return;
        const fresh = createWorkspaceCache(transcript);
        activateCache(fresh, true);
        setLoadState("ready");
      } catch (caught) {
        if (cancelled) return;
        setLoadError(toApiError(caught));
        setLoadState("error");
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [routeId, reloadKey, isValidRoute, activateCache]);

  useEffect(() => {
    if (loadState !== "ready" || !cache) return;
    if (tab !== "summary") return;
    if (cache.summaries[language]) return;
    if (summaryErrors[language]) return;
    if (aiConfigured === false) return;
    if (aiBusy) return;
    const timer = window.setTimeout(() => {
      void runSummary(language);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [
    loadState,
    cache,
    tab,
    language,
    summaryErrors,
    aiConfigured,
    aiBusy,
    runSummary,
  ]);

  useEffect(() => {
    if (loadState !== "ready" || !cache) return;
    if (tab !== "quiz") return;
    if (cache.quizzes[language]) return;
    if (quizErrors[language]) return;
    if (aiConfigured === false) return;
    if (aiBusy) return;
    const timer = window.setTimeout(() => {
      void runQuiz(language);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [
    loadState,
    cache,
    tab,
    language,
    quizErrors,
    aiConfigured,
    aiBusy,
    runQuiz,
  ]);

  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)");
    const handleChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        setTab((previous) =>
          previous === "transcript" ? "summary" : previous,
        );
      }
    };
    query.addEventListener("change", handleChange);
    return () => query.removeEventListener("change", handleChange);
  }, []);

  const handleLanguageChange = useCallback(
    (nextLanguage: Language) => {
      if (nextLanguage === languageRef.current) return;
      if (aiBusyRef.current) return;
      languageRef.current = nextLanguage;
      setLanguage(nextLanguage);
      setChatErrors({});
      updateCache((current) => ({ ...current, language: nextLanguage }));
    },
    [updateCache],
  );

  const handleSeek = useCallback(
    (seconds: number) => {
      if (!hasTimestamps) return;
      playerRef.current?.seekTo(seconds);
    },
    [hasTimestamps],
  );

  const handleTimeUpdate = useCallback((seconds: number) => {
    setCurrentTime(seconds);
  }, []);

  const handleRetryFetch = useCallback(() => {
    setLoadError(null);
    setLoadState("hydrating");
    setReloadKey((key) => key + 1);
  }, []);

  const handlePastedFallback = useCallback(
    (pasted: TranscriptData) => {
      const fresh = createWorkspaceCache(pasted);
      activateCache(fresh, true);
      setLoadError(null);
      setLoadState("ready");
      setCurrentTime(0);
      setSummaryErrors({});
      setQuizErrors({});
      setChatErrors({});
    },
    [activateCache],
  );

  const handleClearChat = useCallback(() => {
    if (aiBusyRef.current) return;
    const targetLanguage = languageRef.current;
    updateCache((current) => ({
      ...current,
      chats: { ...current.chats, [targetLanguage]: [] },
    }));
    setChatErrors((previous) => withoutLanguage(previous, targetLanguage));
  }, [updateCache]);

  if (!isValidRoute) {
    return (
      <div className="flex min-h-dvh flex-col">
        <SiteHeader wide />
        <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center px-4 py-16 text-center sm:px-6">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-surface-muted text-foreground">
            <AlertCircle className="h-5 w-5" aria-hidden />
          </span>
          <h1 className="mt-4 text-balance text-2xl font-semibold tracking-tight">
            That video link doesn’t look right
          </h1>
          <p className="mt-2 text-pretty text-sm leading-relaxed text-muted-foreground">
            Use a YouTube link on the home page, or paste a transcript if the
            video has no captions.
          </p>
          <Button asChild className="mt-6">
            <Link href="/">
              <ArrowLeft className="h-4 w-4" aria-hidden />
              Back to home
            </Link>
          </Button>
        </main>
      </div>
    );
  }

  let rightContent: ReactNode;
  if (cache && transcript) {
    const summaryBusyMessage =
      aiBusy?.kind === "summary"
        ? aiBusy.waking
          ? "Starting the server, this can take about a minute…"
          : "Reading the video and finding the key ideas…"
        : aiBusy
          ? "Waiting for the current step to finish…"
          : "Preparing your summary…";
    const quizBusyMessage =
      aiBusy?.kind === "quiz"
        ? aiBusy.waking
          ? "Starting the server, this can take about a minute…"
          : "Writing 10 questions from the video…"
        : aiBusy
          ? "Waiting for the current step to finish…"
          : "Preparing your quiz…";
    const anyAiBusy = aiBusy !== null;

    rightContent = (
      <Tabs.Root
        value={tab}
        onValueChange={(value) => setTab(value as TabValue)}
        className="flex min-w-0 flex-col gap-3 lg:min-h-0 lg:flex-1"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <LanguageSelector
            value={language}
            onChange={handleLanguageChange}
            disabled={anyAiBusy}
          />
          <p className="hidden text-xs text-muted-foreground sm:block">
            {hasTimestamps
              ? "Grounded in the video’s captions"
              : "Grounded in the pasted transcript"}
          </p>
        </div>

        <Tabs.List
          aria-label="Study tools"
          className="grid grid-cols-4 gap-1 rounded-xl border border-border bg-surface-muted/70 p-1 lg:grid-cols-3"
        >
          <Tabs.Trigger value="summary" className={TAB_TRIGGER_CLASS}>
            <Sparkles className="hidden h-3.5 w-3.5 sm:block" aria-hidden />
            Summary
          </Tabs.Trigger>
          <Tabs.Trigger value="quiz" className={TAB_TRIGGER_CLASS}>
            <ListChecks className="hidden h-3.5 w-3.5 sm:block" aria-hidden />
            Quiz
          </Tabs.Trigger>
          <Tabs.Trigger value="chat" className={TAB_TRIGGER_CLASS}>
            <MessagesSquare
              className="hidden h-3.5 w-3.5 sm:block"
              aria-hidden
            />
            Chat
          </Tabs.Trigger>
          <Tabs.Trigger
            value="transcript"
            className={cn(TAB_TRIGGER_CLASS, "lg:hidden")}
          >
            <FileText className="hidden h-3.5 w-3.5 sm:block" aria-hidden />
            Transcript
          </Tabs.Trigger>
        </Tabs.List>

        <Tabs.Content
          value="summary"
          forceMount
          className={TAB_CONTENT_CLASS}
        >
          <Summary
            key={`summary-${language}`}
            summary={cache.summaries[language] ?? null}
            language={language}
            title={transcript.title}
            videoId={playerVideoId}
            hasTimestamps={hasTimestamps}
            loadingMessage={summaryBusyMessage}
            error={summaryErrors[language] ?? null}
            aiConfigured={aiConfigured}
            retrying={anyAiBusy}
            onRetry={() => void runSummary(language)}
            onSeek={handleSeek}
          />
        </Tabs.Content>

        <Tabs.Content value="quiz" forceMount className={TAB_CONTENT_CLASS}>
          <Quiz
            key={`quiz-${language}`}
            data={cache.quizzes[language] ?? null}
            language={language}
            hasTimestamps={hasTimestamps}
            loadingMessage={quizBusyMessage}
            error={quizErrors[language] ?? null}
            aiConfigured={aiConfigured}
            retrying={anyAiBusy}
            onRetry={() => void runQuiz(language)}
            onSeek={handleSeek}
          />
        </Tabs.Content>

        <Tabs.Content value="chat" forceMount className={TAB_CONTENT_CLASS}>
          <Chat
            key={`chat-${language}`}
            messages={cache.chats[language] ?? []}
            language={language}
            hasTimestamps={hasTimestamps}
            active={tab === "chat"}
            busyKind={aiBusy?.kind ?? null}
            waking={aiBusy?.waking ?? false}
            error={chatErrors[language] ?? null}
            aiConfigured={aiConfigured}
            onAsk={askQuestion}
            onClear={handleClearChat}
            onSeek={handleSeek}
          />
        </Tabs.Content>

        <Tabs.Content
          value="transcript"
          forceMount
          className={cn(TAB_CONTENT_CLASS, "lg:hidden")}
        >
          <Transcript
            idPrefix="tab"
            transcript={transcript}
            hasTimestamps={hasTimestamps}
            currentTime={currentTime}
            onSeek={handleSeek}
          />
        </Tabs.Content>
      </Tabs.Root>
    );
  } else if (loadState === "empty") {
    rightContent = <EmptyPastedWorkspace />;
  } else if (loadState === "error" && loadError) {
    rightContent = isPasteFallback(loadError) ? (
      <CaptionFallback
        initialError={loadError}
        onRetryFetch={handleRetryFetch}
        onPasted={handlePastedFallback}
      />
    ) : (
      <ErrorCard error={loadError} onRetry={handleRetryFetch} />
    );
  } else {
    rightContent = (
      <WorkspaceLoading message={captionLoadingMessage(loadState)} />
    );
  }

  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh lg:overflow-hidden">
      <SiteHeader wide />
      <main
        className={cn(
          "mx-auto flex w-full flex-1 flex-col px-4 py-4 sm:px-6 lg:py-5",
          showSplit
            ? "max-w-[1500px] gap-4 lg:min-h-0 lg:flex-row lg:gap-5 lg:overflow-hidden lg:px-8"
            : "max-w-2xl justify-center py-10 sm:py-14",
        )}
      >
        {showSplit ? (
          <>
            <div
              className={cn(
                "flex min-w-0 flex-col gap-3 lg:h-full lg:min-h-0 lg:w-[45%]",
                !playerVideoId && "hidden lg:flex",
              )}
            >
              {playerVideoId ? (
                <Player
                  key={playerVideoId}
                  ref={playerRef}
                  videoId={playerVideoId}
                  title={transcript?.title ?? null}
                  onTimeUpdate={handleTimeUpdate}
                />
              ) : null}
              {transcript ? (
                <div className="hidden min-h-0 flex-1 flex-col lg:flex">
                  <Transcript
                    idPrefix="main"
                    transcript={transcript}
                    hasTimestamps={hasTimestamps}
                    currentTime={currentTime}
                    onSeek={handleSeek}
                  />
                </div>
              ) : null}
            </div>

            <div className="flex min-w-0 flex-col lg:h-full lg:min-h-0 lg:w-[55%]">
              {rightContent}
            </div>
          </>
        ) : (
          rightContent
        )}
      </main>
    </div>
  );
}
