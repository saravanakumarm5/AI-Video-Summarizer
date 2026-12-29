"use client";

import {
  AlertCircle,
  ArrowRight,
  ClipboardPaste,
  Link2,
  PlayCircle,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Spinner } from "@/components/StatusCards";
import { Button } from "@/components/ui/button";
import { ensureServerReady, requestTranscript, toApiError } from "@/lib/api";
import { SAMPLE_VIDEO_ID } from "@/lib/site";
import { savePendingPaste } from "@/lib/storage";
import { LANGUAGES, type Language } from "@/lib/types";
import { LANGUAGE_LABELS, cn, parseYouTubeId } from "@/lib/utils";

const MAX_PASTE_CHARS = 80_000;

type Mode = "url" | "paste";
type Phase = "idle" | "connecting" | "waking" | "reading";

const PHASE_LABELS: Record<Exclude<Phase, "idle">, string> = {
  connecting: "Connecting…",
  waking: "Starting server…",
  reading: "Reading transcript…",
};

const PHASE_TEXT: Record<Exclude<Phase, "idle">, string> = {
  connecting: "Checking the server…",
  waking: "Starting the server, this can take about a minute.",
  reading: "Reading the transcript and opening your workspace…",
};

export function UrlForm() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("url");
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [language, setLanguage] = useState<Language>("en");
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");

  const submitting = phase !== "idle";
  const tooLong = text.trim().length > MAX_PASTE_CHARS;

  function switchMode(nextMode: Mode) {
    if (submitting) return;
    setMode(nextMode);
    setError(null);
  }

  function handleUrlSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const videoId = parseYouTubeId(url);
    if (!videoId) {
      setError("Enter a YouTube video link.");
      return;
    }

    setError(null);
    router.push(`/watch/${videoId}`);
  }

  async function handlePasteSubmit(event: FormEvent<HTMLFormElement>) {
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
      savePendingPaste(transcript);
      router.push("/watch/pasted");
    } catch (caught) {
      setError(toApiError(caught).message);
      setPhase("idle");
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl">
      {mode === "url" ? (
        <form
          onSubmit={handleUrlSubmit}
          noValidate
          className="rounded-card border border-border bg-surface p-2 text-left shadow-[var(--shadow-card)]"
        >
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="flex min-w-0 flex-1 items-center gap-2.5 px-3">
              <Link2
                className="h-4 w-4 shrink-0 text-muted-foreground"
                aria-hidden
              />
              <label htmlFor="youtube-url" className="sr-only">
                YouTube video link
              </label>
              <input
                id="youtube-url"
                name="url"
                type="text"
                inputMode="url"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="Paste a YouTube link…"
                value={url}
                onChange={(event) => {
                  setUrl(event.target.value);
                  if (error) setError(null);
                }}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "landing-form-error" : undefined}
                className="h-12 w-full min-w-0 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground sm:text-[15px]"
              />
            </div>
            <Button
              type="submit"
              variant="gradient"
              size="lg"
              className="w-full shrink-0 sm:w-auto"
              disabled={submitting}
            >
              Summarize
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Button>
          </div>
        </form>
      ) : (
        <form
          onSubmit={handlePasteSubmit}
          noValidate
          className="rounded-card border border-border bg-surface p-3 text-left shadow-[var(--shadow-card)] sm:p-4"
        >
          <label htmlFor="paste-transcript" className="sr-only">
            Paste transcript
          </label>
          <textarea
            id="paste-transcript"
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              if (error) setError(null);
            }}
            rows={6}
            placeholder="Paste the video transcript here…"
            aria-invalid={tooLong || error ? true : undefined}
            className="min-h-36 w-full resize-y rounded-xl border border-border bg-background px-3.5 py-3 text-[15px] leading-relaxed text-foreground outline-none transition-colors duration-200 placeholder:text-muted-foreground focus:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <label
                htmlFor="paste-language"
                className="text-xs font-medium text-muted-foreground"
              >
                Summary language
              </label>
              <select
                id="paste-language"
                value={language}
                onChange={(event) =>
                  setLanguage(event.target.value as Language)
                }
                className="h-9 rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {LANGUAGES.map((code) => (
                  <option key={code} value={code}>
                    {LANGUAGE_LABELS[code]}
                  </option>
                ))}
              </select>
              <span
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
              variant="gradient"
              size="lg"
              className="w-full sm:w-auto"
              disabled={submitting}
            >
              {submitting ? (
                <>
                  <Spinner />
                  {PHASE_LABELS[phase as Exclude<Phase, "idle">]}
                </>
              ) : (
                <>
                  Summarize
                  <ArrowRight className="h-4 w-4" aria-hidden />
                </>
              )}
            </Button>
          </div>
        </form>
      )}

      <div aria-live="polite" className="min-h-6">
        {error ? (
          <p
            id="landing-form-error"
            role="alert"
            className="mt-3 flex items-start justify-center gap-2 text-sm text-danger"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>{error}</span>
          </p>
        ) : null}
        {mode === "paste" && phase !== "idle" && !error ? (
          <p
            role="status"
            className="mt-3 flex items-center justify-center gap-2 text-sm text-muted-foreground"
          >
            <Spinner />
            {PHASE_TEXT[phase]}
          </p>
        ) : null}
      </div>

      <div className="mt-4 flex flex-col items-center justify-center gap-2.5 text-sm sm:flex-row sm:gap-6">
        <Link
          href={`/watch/${SAMPLE_VIDEO_ID}`}
          className="group inline-flex items-center gap-2 rounded-lg px-2 py-1 font-medium text-foreground underline decoration-border-strong underline-offset-4 transition-colors duration-200 hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <PlayCircle
            className="h-4 w-4 text-muted-foreground transition-transform duration-200 group-hover:scale-110"
            aria-hidden
          />
          Try a sample video
        </Link>
        <button
          type="button"
          onClick={() => switchMode(mode === "url" ? "paste" : "url")}
          disabled={submitting}
          className="inline-flex items-center gap-2 rounded-lg px-2 py-1 text-muted-foreground transition-colors duration-200 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
        >
          <ClipboardPaste className="h-4 w-4" aria-hidden />
          {mode === "url"
            ? "Paste a transcript instead"
            : "Use a YouTube link instead"}
        </button>
      </div>
    </div>
  );
}
