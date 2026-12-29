"use client";

import {
  AlertCircle,
  ClipboardPaste,
  FileText,
  RefreshCw,
} from "lucide-react";
import { useState, type FormEvent } from "react";

import { Spinner } from "@/components/StatusCards";
import { Button } from "@/components/ui/button";
import {
  ensureServerReady,
  requestTranscript,
  toApiError,
  type ApiError,
} from "@/lib/api";
import { LANGUAGES, type Language, type TranscriptData } from "@/lib/types";
import { LANGUAGE_LABELS, cn } from "@/lib/utils";

const MAX_PASTE_CHARS = 80_000;

type Phase = "idle" | "connecting" | "waking" | "reading";

const PHASE_LABELS: Record<Exclude<Phase, "idle">, string> = {
  connecting: "Connecting…",
  waking: "Starting server…",
  reading: "Reading transcript…",
};

const PHASE_TEXT: Record<Exclude<Phase, "idle">, string> = {
  connecting: "Checking the server…",
  waking: "Starting the server, this can take about a minute.",
  reading: "Reading the pasted transcript…",
};

export function CaptionFallback({
  initialError,
  onRetryFetch,
  onPasted,
}: {
  initialError: ApiError;
  onRetryFetch: () => void;
  onPasted: (transcript: TranscriptData) => void;
}) {
  const [text, setText] = useState("");
  const [language, setLanguage] = useState<Language>("en");
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");

  const submitting = phase !== "idle";
  const tooLong = text.trim().length > MAX_PASTE_CHARS;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const cleaned = text.trim();
    if (!cleaned) {
      setError("Paste a transcript first.");
      return;
    }
    if (cleaned.length > MAX_PASTE_CHARS) {
      setError("Transcript is too long. The limit is 80,000 characters.");
      return;
    }

    setError(null);
    setPhase("connecting");
    try {
      await ensureServerReady(() => setPhase("waking"));
      setPhase("reading");
      const transcript = await requestTranscript({ text: cleaned, language });
      onPasted(transcript);
    } catch (caught) {
      setError(toApiError(caught).message);
      setPhase("idle");
    }
  }

  return (
    <section className="rounded-card border border-border bg-surface p-5 shadow-[var(--shadow-card)] sm:p-6">
      <div className="flex items-start gap-3.5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-muted text-foreground">
          <FileText className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 className="text-base font-semibold tracking-tight">
            No captions available for this video
          </h2>
          <p className="mt-1 text-pretty text-sm leading-relaxed text-muted-foreground">
            {initialError.message}
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-3">
        <div>
          <label
            htmlFor="fallback-transcript"
            className="text-sm font-medium text-foreground"
          >
            Paste the transcript
          </label>
          <p
            id="fallback-help"
            className="mt-1 text-pretty text-xs leading-relaxed text-muted-foreground"
          >
            On YouTube, open the video’s description and choose “Show
            transcript”, then copy the text here.
          </p>
        </div>

        <textarea
          id="fallback-transcript"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            if (error) setError(null);
          }}
          rows={7}
          disabled={submitting}
          placeholder="Paste the transcript text…"
          aria-describedby="fallback-help fallback-count"
          aria-invalid={tooLong || error ? true : undefined}
          className="min-h-44 w-full resize-y rounded-xl border border-border bg-background px-3.5 py-3 text-sm leading-relaxed text-foreground outline-none transition-colors duration-200 placeholder:text-muted-foreground focus:border-border-strong focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-70"
        />

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <label
              htmlFor="fallback-language"
              className="text-xs font-medium text-muted-foreground"
            >
              Summary language
            </label>
            <select
              id="fallback-language"
              value={language}
              onChange={(event) =>
                setLanguage(event.target.value as Language)
              }
              disabled={submitting}
              className="h-9 rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-70"
            >
              {LANGUAGES.map((code) => (
                <option key={code} value={code}>
                  {LANGUAGE_LABELS[code]}
                </option>
              ))}
            </select>
            <span
              id="fallback-count"
              className={cn(
                "text-xs tabular-nums",
                tooLong ? "text-danger" : "text-muted-foreground",
              )}
            >
              {text.trim().length.toLocaleString("en-US")} / 80,000
            </span>
          </div>

          <Button
            type="submit"
            disabled={submitting}
            className="w-full sm:w-auto"
          >
            {submitting ? (
              <>
                <Spinner />
                {PHASE_LABELS[phase]}
              </>
            ) : (
              <>
                <ClipboardPaste className="h-4 w-4" aria-hidden />
                Use this transcript
              </>
            )}
          </Button>
        </div>
      </form>

      <div aria-live="polite" className="min-h-5">
        {error ? (
          <p
            role="alert"
            className="mt-3 flex items-start gap-2 text-sm text-danger"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>{error}</span>
          </p>
        ) : null}
        {!error && submitting ? (
          <p
            role="status"
            className="mt-3 flex items-center gap-2 text-sm text-muted-foreground"
          >
            <Spinner />
            {PHASE_TEXT[phase]}
          </p>
        ) : null}
      </div>

      <div className="mt-4 border-t border-border pt-4">
        <button
          type="button"
          onClick={onRetryFetch}
          disabled={submitting}
          className="inline-flex items-center gap-2 rounded-lg text-sm font-medium text-muted-foreground underline decoration-border-strong underline-offset-4 transition-colors duration-200 hover:text-foreground hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden />
          Try fetching captions again
        </button>
      </div>
    </section>
  );
}
