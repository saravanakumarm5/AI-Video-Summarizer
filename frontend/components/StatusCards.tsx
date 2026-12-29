"use client";

import {
  AlertCircle,
  KeyRound,
  Loader2,
  RefreshCw,
  TimerReset,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import type { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";

export function Spinner({ className }: { className?: string }) {
  return (
    <Loader2
      className={cn("h-4 w-4 animate-spin", className)}
      aria-hidden
    />
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("skeleton rounded-lg", className)} />;
}

function errorHeading(error: ApiError): string {
  if (error.isRateLimit) return "Slow down for a moment";
  if (error.code === "AI_INVALID_RESPONSE") return "The AI reply wasn’t usable";
  if (
    ["SERVER_UNREACHABLE", "NETWORK_ERROR", "TIMEOUT", "SERVER_WAKING"].includes(
      error.code,
    )
  ) {
    return "Couldn’t reach the server";
  }
  return "Couldn’t finish that";
}

export function ErrorCard({
  error,
  onRetry,
  className,
}: {
  error: ApiError;
  onRetry?: () => void;
  className?: string;
}) {
  const rateLimited = error.isRateLimit;
  return (
    <div
      role="alert"
      className={cn(
        "rounded-card border p-5 sm:p-6",
        rateLimited
          ? "border-warning/30 bg-warning-soft"
          : "border-danger/25 bg-danger-soft",
        className,
      )}
    >
      <div className="flex items-start gap-3.5">
        <span
          className={cn(
            "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border bg-surface",
            rateLimited
              ? "border-warning/25 text-warning"
              : "border-danger/20 text-danger",
          )}
        >
          {rateLimited ? (
            <TimerReset className="h-5 w-5" aria-hidden />
          ) : (
            <AlertCircle className="h-5 w-5" aria-hidden />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-foreground">
            {errorHeading(error)}
          </p>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            {error.message}
          </p>
          {rateLimited && error.retryAfter ? (
            <p className="mt-1.5 text-xs text-muted-foreground">
              This should clear in about {Math.ceil(error.retryAfter)} seconds.
            </p>
          ) : null}
          {onRetry ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onRetry}
              className="mt-4"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden />
              Try again
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function NotConfiguredNotice({
  className,
  onRetry,
  retrying = false,
}: {
  className?: string;
  onRetry?: () => void;
  retrying?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-card border border-border bg-surface p-5 sm:p-6",
        className,
      )}
    >
      <div className="flex items-start gap-3.5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-muted text-foreground">
          <KeyRound className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">AI isn’t switched on yet</p>
          <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
            This server doesn’t have an AI key configured. Add{" "}
            <code className="rounded bg-surface-muted px-1.5 py-0.5 text-[0.82em] text-foreground">
              GEMINI_API_KEY
            </code>{" "}
            (and optionally{" "}
            <code className="rounded bg-surface-muted px-1.5 py-0.5 text-[0.82em] text-foreground">
              GROQ_API_KEY
            </code>
            ) to{" "}
            <code className="rounded bg-surface-muted px-1.5 py-0.5 text-[0.82em] text-foreground">
              backend/.env
            </code>
            , then restart the API. Transcripts and anything already cached
            will keep working.
          </p>
          {onRetry ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onRetry}
              disabled={retrying}
              className="mt-4"
            >
              {retrying ? (
                <Spinner />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" aria-hidden />
              )}
              {retrying ? "Checking…" : "Try again"}
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function LoadingStatus({
  message,
  className,
}: {
  message: string;
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "flex items-center gap-2.5 text-sm text-muted-foreground",
        className,
      )}
    >
      <Spinner className="text-foreground" />
      <span>{message}</span>
    </div>
  );
}

export function SummarySkeleton({ message }: { message: string }) {
  return (
    <div aria-busy="true" className="space-y-7">
      <LoadingStatus message={message} />

      <div className="space-y-3">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-3.5 w-full" />
        <Skeleton className="h-3.5 w-[94%]" />
        <Skeleton className="h-3.5 w-[72%]" />
      </div>

      <div className="space-y-4">
        <Skeleton className="h-3 w-28" />
        {["w-full", "w-[88%]", "w-[95%]", "w-[68%]"].map((widthClass) => (
          <div key={widthClass} className="flex items-start gap-3">
            <Skeleton className="mt-0.5 h-6 w-6 shrink-0 rounded-full" />
            <div className="flex-1">
              <Skeleton className={cn("h-3.5", widthClass)} />
            </div>
          </div>
        ))}
      </div>

      <div className="space-y-3">
        <Skeleton className="h-3 w-24" />
        <div className="flex flex-wrap gap-2">
          <Skeleton className="h-8 w-24 rounded-full" />
          <Skeleton className="h-8 w-32 rounded-full" />
          <Skeleton className="h-8 w-28 rounded-full" />
        </div>
      </div>
    </div>
  );
}

export function QuizSkeleton({ message }: { message: string }) {
  return (
    <div aria-busy="true" className="space-y-6">
      <LoadingStatus message={message} />
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-3 w-16" />
        </div>
        <Skeleton className="h-1.5 w-full rounded-full" />
      </div>
      {[0, 1, 2].map((index) => (
        <div
          key={index}
          className="space-y-3 rounded-card border border-border bg-surface p-4 sm:p-5"
        >
          <Skeleton className="h-3.5 w-[86%]" />
          <div className="grid gap-2.5 sm:grid-cols-2">
            {[0, 1, 2, 3].map((option) => (
              <Skeleton key={option} className="h-10 w-full rounded-xl" />
            ))}
          </div>
        </div>
      ))}
      <span className="sr-only">Loading quiz</span>
    </div>
  );
}
