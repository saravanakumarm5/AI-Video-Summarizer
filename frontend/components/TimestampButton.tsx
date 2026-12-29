"use client";

import { Clock3 } from "lucide-react";

import { cn, formatTime } from "@/lib/utils";

export function TimestampButton({
  seconds,
  onSeek,
  className,
  ariaLabel,
}: {
  seconds: number;
  onSeek: (seconds: number) => void;
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <button
      type="button"
      onClick={() => onSeek(seconds)}
      aria-label={ariaLabel ?? `Jump to ${formatTime(seconds)}`}
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 text-xs font-medium tabular-nums text-muted-foreground transition-colors duration-200 hover:border-border-strong hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      <Clock3 className="h-3 w-3" aria-hidden />
      {formatTime(seconds)}
    </button>
  );
}
