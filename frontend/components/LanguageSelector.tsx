"use client";

import { LANGUAGES, type Language } from "@/lib/types";
import { LANGUAGE_LABELS, cn } from "@/lib/utils";

export function LanguageSelector({
  value,
  onChange,
  disabled = false,
}: {
  value: Language;
  onChange: (language: Language) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <span className="hidden text-xs font-medium text-muted-foreground sm:inline">
        Language
      </span>
      <div
        role="group"
        aria-label="Summary, quiz and chat language"
        className="inline-flex rounded-xl border border-border bg-surface p-0.5 shadow-sm"
      >
        {LANGUAGES.map((code) => {
          const active = value === code;
          return (
            <button
              key={code}
              type="button"
              onClick={() => onChange(code)}
              disabled={disabled}
              aria-pressed={active}
              title={
                disabled
                  ? "Wait for the current AI request to finish"
                  : `Use ${LANGUAGE_LABELS[code]}`
              }
              className={cn(
                "h-8 rounded-[10px] px-3 text-xs font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60",
                active
                  ? "bg-foreground text-background shadow-sm"
                  : "text-muted-foreground hover:bg-surface-muted hover:text-foreground",
              )}
            >
              {LANGUAGE_LABELS[code]}
            </button>
          );
        })}
      </div>
    </div>
  );
}
