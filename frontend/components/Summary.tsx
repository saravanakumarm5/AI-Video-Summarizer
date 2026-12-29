"use client";

import { Check, Copy, Download } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  ErrorCard,
  NotConfiguredNotice,
  SummarySkeleton,
} from "@/components/StatusCards";
import { TimestampButton } from "@/components/TimestampButton";
import { Button } from "@/components/ui/button";
import type { ApiError } from "@/lib/api";
import type { Language, SummaryData } from "@/lib/types";
import {
  LANGUAGE_FULL_NAMES,
  buildSummaryMarkdown,
  copyText,
  downloadTextFile,
  formatTime,
} from "@/lib/utils";

interface SummaryProps {
  summary: SummaryData | null;
  language: Language;
  title: string | null;
  videoId: string | null;
  hasTimestamps: boolean;
  loadingMessage: string;
  error: ApiError | null;
  aiConfigured: boolean | null;
  retrying: boolean;
  onRetry: () => void;
  onSeek: (seconds: number) => void;
}

export function Summary({
  summary,
  language,
  title,
  videoId,
  hasTimestamps,
  loadingMessage,
  error,
  aiConfigured,
  retrying,
  onRetry,
  onSeek,
}: SummaryProps) {
  const [copied, setCopied] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const markdown = useMemo(
    () =>
      summary
        ? buildSummaryMarkdown({
            summary,
            language,
            title,
            hasTimestamps,
            videoId,
          })
        : "",
    [summary, language, title, hasTimestamps, videoId],
  );

  useEffect(
    () => () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    },
    [],
  );

  if (!summary) {
    const notConfigured =
      error?.code === "AI_NOT_CONFIGURED" ||
      (aiConfigured === false && !error);
    if (notConfigured) {
      return (
        <NotConfiguredNotice onRetry={onRetry} retrying={retrying} />
      );
    }
    if (error) {
      return <ErrorCard error={error} onRetry={onRetry} />;
    }
    return (
      <section className="scrollbar-thin rounded-card border border-border bg-surface p-4 shadow-[var(--shadow-card)] sm:p-5 lg:h-full lg:overflow-y-auto lg:p-6">
        <SummarySkeleton message={loadingMessage} />
      </section>
    );
  }

  async function handleCopy() {
    if (!summary) return;
    setActionError(null);
    const ok = await copyText(markdown);
    if (!ok) {
      setActionError(
        "Couldn’t copy automatically. Download the summary instead.",
      );
      return;
    }
    setCopied(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopied(false), 2000);
  }

  function handleDownload() {
    if (!summary) return;
    setActionError(null);
    downloadTextFile(
      `summary-${videoId ?? "pasted"}.md`,
      markdown,
      "text/markdown",
    );
  }

  const displayTitle =
    title?.trim() || (hasTimestamps ? "Video summary" : "Transcript summary");

  return (
    <section
      aria-label={`${LANGUAGE_FULL_NAMES[language]} summary`}
      className="scrollbar-thin rounded-card border border-border bg-surface shadow-[var(--shadow-card)] lg:flex lg:h-full lg:min-h-0 lg:flex-col lg:overflow-hidden"
    >
      <div className="scrollbar-thin p-4 sm:p-5 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
              Summary · {LANGUAGE_FULL_NAMES[language]}
            </p>
            <h2
              className="mt-1 line-clamp-2 text-pretty text-lg font-semibold tracking-tight"
              title={displayTitle}
            >
              {displayTitle}
            </h2>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void handleCopy()}
              aria-label="Copy summary as Markdown"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5" aria-hidden />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden />
              )}
              {copied ? "Copied" : "Copy"}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleDownload}
              aria-label="Download summary as a Markdown file"
            >
              <Download className="h-3.5 w-3.5" aria-hidden />
              Download .md
            </Button>
          </div>
        </div>

        {actionError ? (
          <p role="alert" className="mt-2 text-xs text-danger">
            {actionError}
          </p>
        ) : null}

        <div className="mt-6 space-y-7">
          <section aria-labelledby={`summary-overview-${language}`}>
            <h3
              id={`summary-overview-${language}`}
              className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground"
            >
              Overview
            </h3>
            <p className="mt-3 text-pretty text-[15px] leading-7 text-foreground/90">
              {summary.overview}
            </p>
          </section>

          <section aria-labelledby={`summary-points-${language}`}>
            <h3
              id={`summary-points-${language}`}
              className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground"
            >
              Key points
            </h3>
            <ol className="mt-3 space-y-4">
              {summary.points.map((point, index) => (
                <li
                  key={`${point.t}-${index}`}
                  className="flex items-start gap-3"
                >
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-border bg-surface-muted text-[11px] font-semibold tabular-nums text-muted-foreground">
                    {index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    {hasTimestamps ? (
                      <TimestampButton
                        seconds={point.t}
                        onSeek={onSeek}
                        className="mb-1.5"
                        ariaLabel={`Jump to ${formatTime(point.t)} for key point ${index + 1}`}
                      />
                    ) : null}
                    <p className="text-pretty text-sm leading-relaxed text-foreground/90">
                      {point.text}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          <section aria-labelledby={`summary-chapters-${language}`}>
            <h3
              id={`summary-chapters-${language}`}
              className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground"
            >
              Chapters
            </h3>
            <ul className="mt-3 space-y-2">
              {summary.chapters.map((chapter, index) => (
                <li key={`${chapter.t}-${index}`}>
                  {hasTimestamps ? (
                    <button
                      type="button"
                      onClick={() => onSeek(chapter.t)}
                      className="flex w-full items-start gap-3 rounded-xl border border-border bg-background/50 px-3 py-2.5 text-left transition-colors duration-200 hover:border-border-strong hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="mt-px shrink-0 rounded-md bg-surface-muted px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-muted-foreground">
                        {formatTime(chapter.t)}
                      </span>
                      <span className="min-w-0 flex-1 break-words text-sm font-medium leading-snug text-foreground">
                        {chapter.title}
                      </span>
                    </button>
                  ) : (
                    <div className="flex items-start gap-3 rounded-xl border border-border/70 bg-background/40 px-3 py-2.5">
                      <span
                        className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-border-strong"
                        aria-hidden
                      />
                      <span className="min-w-0 flex-1 break-words text-sm font-medium leading-snug text-foreground">
                        {chapter.title}
                      </span>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
        </div>

        <p className="mt-7 text-xs leading-relaxed text-muted-foreground">
          Generated from the transcript in {LANGUAGE_FULL_NAMES[language]}.
          Double-check important details before you rely on them.
        </p>
      </div>
    </section>
  );
}
