import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

import type { Language, SummaryData } from "@/lib/types";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;

export function isVideoId(value: string): boolean {
  return VIDEO_ID_PATTERN.test(value);
}

export function parseYouTubeId(value: string): string | null {
  const raw = value.trim();
  if (!raw || /\s/.test(raw)) return null;

  let parsed: URL;
  try {
    const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw)
      ? raw
      : `https://${raw}`;
    parsed = new URL(withScheme);
  } catch {
    return null;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;

  const host = parsed.hostname
    .toLowerCase()
    .replace(/^(www\.|m\.|music\.)/, "");

  const parts = parsed.pathname.split("/").filter(Boolean);
  let videoId: string | null = null;

  if (host === "youtu.be") {
    videoId = parts[0] ?? null;
  } else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    if (parts[0] === "watch") {
      videoId = parsed.searchParams.get("v");
    } else if (
      parts.length >= 2 &&
      ["shorts", "embed", "live", "v"].includes(parts[0])
    ) {
      videoId = parts[1];
    }
  }

  return videoId && VIDEO_ID_PATTERN.test(videoId) ? videoId : null;
}

export function formatTime(seconds: number): string {
  const safe = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export const LANGUAGE_LABELS: Record<Language, string> = {
  en: "English",
  ta: "தமிழ்",
  hi: "हिंदी",
};

export const LANGUAGE_FULL_NAMES: Record<Language, string> = {
  en: "English",
  ta: "Tamil",
  hi: "Hindi",
};

export function makeId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

function timestampMarkdown(
  seconds: number,
  videoId: string | null,
  enabled: boolean,
): string {
  if (!enabled) return "";
  const label = formatTime(seconds);
  if (!videoId) return `**${label}** — `;
  const safeSeconds = Math.max(0, Math.floor(seconds));
  return `**[${label}](https://www.youtube.com/watch?v=${videoId}&t=${safeSeconds}s)** — `;
}

export function buildSummaryMarkdown({
  summary,
  language,
  title,
  hasTimestamps,
  videoId,
}: {
  summary: SummaryData;
  language: Language;
  title: string | null;
  hasTimestamps: boolean;
  videoId: string | null;
}): string {
  const lines: string[] = [
    `# ${title?.trim() || "Video summary"}`,
    "",
    `_Summary in ${LANGUAGE_FULL_NAMES[language]} · Made with VidGist_`,
    "",
    "## Overview",
    "",
    summary.overview.trim(),
    "",
    "## Key points",
    "",
  ];

  summary.points.forEach((point, index) => {
    const stamp = timestampMarkdown(point.t, videoId, hasTimestamps);
    lines.push(`${index + 1}. ${stamp}${point.text.trim()}`);
  });

  lines.push("", "## Chapters", "");
  summary.chapters.forEach((chapter) => {
    const stamp = timestampMarkdown(chapter.t, videoId, hasTimestamps);
    lines.push(`- ${stamp}${chapter.title.trim()}`);
  });

  lines.push(
    "",
    "---",
    "",
    videoId
      ? `Source: https://www.youtube.com/watch?v=${videoId}`
      : "Source: pasted transcript",
    "",
  );

  return lines.join("\n");
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the legacy path.
  }

  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand("copy");
    textarea.remove();
    return ok;
  } catch {
    return false;
  }
}

export function downloadTextFile(
  filename: string,
  text: string,
  mimeType: string,
): void {
  const blob = new Blob(["\uFEFF", text], { type: `${mimeType};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
