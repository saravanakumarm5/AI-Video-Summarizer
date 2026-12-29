"use client";

import { FileText, Search, SearchX, X } from "lucide-react";
import {
  useDeferredValue,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { Button } from "@/components/ui/button";
import type { Segment, TranscriptData } from "@/lib/types";
import { LANGUAGE_FULL_NAMES, cn, formatTime } from "@/lib/utils";

function highlightMatches(text: string, query: string): ReactNode {
  if (!query) return text;

  const lowerText = text.toLowerCase();
  const parts: ReactNode[] = [];
  let cursor = 0;
  let matchIndex = lowerText.indexOf(query, cursor);
  let key = 0;

  while (matchIndex !== -1) {
    if (matchIndex > cursor) {
      parts.push(text.slice(cursor, matchIndex));
    }
    parts.push(
      <mark
        key={key}
        className="rounded-sm bg-warning/25 px-0.5 text-foreground"
      >
        {text.slice(matchIndex, matchIndex + query.length)}
      </mark>,
    );
    key += 1;
    cursor = matchIndex + query.length;
    matchIndex = lowerText.indexOf(query, cursor);
  }

  if (cursor < text.length) parts.push(text.slice(cursor));
  return parts.length > 0 ? parts : text;
}

interface IndexedSegment extends Segment {
  index: number;
}

export function Transcript({
  idPrefix,
  transcript,
  hasTimestamps,
  currentTime,
  onSeek,
}: {
  idPrefix: string;
  transcript: TranscriptData;
  hasTimestamps: boolean;
  currentTime: number;
  onSeek: (seconds: number) => void;
}) {
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const normalizedQuery = deferredQuery.trim().toLowerCase();

  const rows = useMemo<IndexedSegment[]>(() => {
    const indexed = transcript.segments.map((segment, index) => ({
      ...segment,
      index,
    }));
    if (!normalizedQuery) return indexed;
    return indexed.filter((segment) =>
      segment.text.toLowerCase().includes(normalizedQuery),
    );
  }, [transcript.segments, normalizedQuery]);

  const activeIndex = useMemo(() => {
    if (!hasTimestamps) return -1;
    let current = -1;
    for (let index = 0; index < transcript.segments.length; index += 1) {
      if (transcript.segments[index].start <= currentTime + 0.25) {
        current = index;
      } else {
        break;
      }
    }
    return current;
  }, [hasTimestamps, transcript.segments, currentTime]);

  const heading =
    transcript.title?.trim() ||
    (transcript.video_id ? "Video transcript" : "Pasted transcript");

  return (
    <section
      aria-labelledby={`${idPrefix}-transcript-heading`}
      className="flex min-h-0 w-full flex-col overflow-hidden rounded-card border border-border bg-surface shadow-[var(--shadow-card)] lg:h-full"
    >
      <div className="shrink-0 space-y-3 border-b border-border p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            <FileText className="h-3.5 w-3.5" aria-hidden />
            Transcript
          </span>
          <span className="rounded-full border border-border bg-surface-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
            {LANGUAGE_FULL_NAMES[transcript.language]}
          </span>
          {!hasTimestamps ? (
            <span className="rounded-full border border-border bg-surface-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
              No timestamps
            </span>
          ) : null}
        </div>

        <div>
          <h2
            id={`${idPrefix}-transcript-heading`}
            title={heading}
            className="line-clamp-2 text-pretty text-[15px] font-semibold leading-snug tracking-tight sm:text-base"
          >
            {heading}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {transcript.segments.length} segments
            {hasTimestamps
              ? " · Click a line to jump to that moment"
              : " · Pasted transcripts don’t include timestamps"}
          </p>
        </div>

        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <label
            htmlFor={`${idPrefix}-transcript-search`}
            className="sr-only"
          >
            Search the transcript
          </label>
          <input
            id={`${idPrefix}-transcript-search`}
            type="search"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search the transcript…"
            className="h-10 w-full rounded-xl border border-border bg-background pl-9 pr-9 text-sm text-foreground outline-none transition-colors duration-200 placeholder:text-muted-foreground focus:border-border-strong focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-search-cancel-button]:hidden"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="h-3.5 w-3.5" aria-hidden />
            </button>
          ) : null}
        </div>

        {normalizedQuery ? (
          <p role="status" aria-live="polite" className="text-xs text-muted-foreground">
            {rows.length === 0
              ? "No matching lines"
              : `${rows.length} of ${transcript.segments.length} lines match`}
          </p>
        ) : null}
      </div>

      <div className="scrollbar-thin min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain">
        {rows.length > 0 ? (
          <ol className="space-y-0.5 p-2" aria-label="Transcript lines">
            {rows.map((segment) => {
              const isActive =
                hasTimestamps && segment.index === activeIndex;

              if (hasTimestamps) {
                return (
                  <li key={`${segment.index}-${segment.start}`}>
                    <button
                      type="button"
                      onClick={() => onSeek(segment.start)}
                      aria-current={isActive ? "true" : undefined}
                      className={cn(
                        "group flex w-full items-start gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        isActive
                          ? "border-border-strong bg-surface-muted"
                          : "border-transparent hover:bg-surface-muted/60",
                      )}
                    >
                      <span
                        className={cn(
                          "mt-0.5 inline-flex h-6 shrink-0 items-center rounded-md border px-1.5 font-mono text-[11px] tabular-nums transition-colors duration-200",
                          isActive
                            ? "border-transparent bg-foreground text-background"
                            : "border-border bg-surface text-muted-foreground group-hover:text-foreground",
                        )}
                      >
                        {formatTime(segment.start)}
                      </span>
                      <span
                        className={cn(
                          "min-w-0 flex-1 break-words text-[13.5px] leading-relaxed",
                          isActive
                            ? "text-foreground"
                            : "text-muted-foreground group-hover:text-foreground",
                        )}
                      >
                        {highlightMatches(segment.text, normalizedQuery)}
                      </span>
                    </button>
                  </li>
                );
              }

              return (
                <li
                  key={`${segment.index}-${segment.start}`}
                  className="flex items-start gap-3 px-3 py-2"
                >
                  <span
                    className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-border-strong"
                    aria-hidden
                  />
                  <p className="min-w-0 flex-1 break-words text-[13.5px] leading-relaxed text-muted-foreground">
                    {highlightMatches(segment.text, normalizedQuery)}
                  </p>
                </li>
              );
            })}
          </ol>
        ) : (
          <div className="flex flex-col items-center justify-center px-4 py-10 text-center">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-surface-muted text-muted-foreground">
              <SearchX className="h-5 w-5" aria-hidden />
            </span>
            <p className="mt-3 text-sm font-medium">
              No lines match “{query.trim()}”
            </p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Try a different word or clear the search to see the whole
              transcript.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setQuery("")}
              className="mt-4"
            >
              Clear search
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}
