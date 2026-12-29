"use client";

import { ExternalLink, Play } from "lucide-react";
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";

import { Spinner } from "@/components/StatusCards";

export interface PlayerHandle {
  seekTo: (seconds: number) => void;
}

interface PlayerProps {
  videoId: string;
  title?: string | null;
  onTimeUpdate?: (seconds: number) => void;
}

interface YouTubePlayer {
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  getCurrentTime: () => number;
  destroy: () => void;
}

interface YouTubePlayerEvent {
  data: number;
  target: YouTubePlayer;
}

interface YouTubePlayerOptions {
  videoId: string;
  playerVars?: Record<string, string | number>;
  events?: {
    onReady?: (event: YouTubePlayerEvent) => void;
    onStateChange?: (event: YouTubePlayerEvent) => void;
    onError?: (event: YouTubePlayerEvent) => void;
  };
}

interface YouTubeApi {
  Player: new (
    element: HTMLElement,
    options: YouTubePlayerOptions,
  ) => YouTubePlayer;
  PlayerState?: {
    PLAYING?: number;
  };
}

declare global {
  interface Window {
    YT?: YouTubeApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiPromise: Promise<YouTubeApi> | null = null;

function loadYouTubeApi(): Promise<YouTubeApi> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("YouTube API requires a browser."));
  }
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (apiPromise) return apiPromise;

  apiPromise = new Promise<YouTubeApi>((resolve, reject) => {
    const startedAt = Date.now();
    const previousCallback = window.onYouTubeIframeAPIReady;
    let settled = false;

    const finish = (api: YouTubeApi | null) => {
      if (settled) return;
      settled = true;
      window.clearInterval(poll);
      if (api) {
        resolve(api);
      } else {
        apiPromise = null;
        reject(new Error("The YouTube player could not load."));
      }
    };

    const poll = window.setInterval(() => {
      if (window.YT?.Player) {
        finish(window.YT);
        return;
      }
      if (Date.now() - startedAt > 15_000) finish(null);
    }, 150);

    window.onYouTubeIframeAPIReady = () => {
      previousCallback?.();
      if (window.YT?.Player) finish(window.YT);
    };

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]',
    );
    if (!existing) {
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      script.onerror = () => finish(null);
      document.head.appendChild(script);
    }
  });

  return apiPromise;
}

type PlayerStatus = "loading" | "ready" | "error";

export const Player = forwardRef<PlayerHandle, PlayerProps>(function Player(
  { videoId, title, onTimeUpdate },
  ref,
) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YouTubePlayer | null>(null);
  const pollRef = useRef<number | null>(null);
  const pendingSeekRef = useRef<number | null>(null);
  const onTimeUpdateRef = useRef(onTimeUpdate);
  const titleRef = useRef(title);
  const [status, setStatus] = useState<PlayerStatus>("loading");

  useEffect(() => {
    onTimeUpdateRef.current = onTimeUpdate;
    titleRef.current = title;
  }, [onTimeUpdate, title]);

  useImperativeHandle(
    ref,
    () => ({
      seekTo(seconds: number) {
        const target = Math.max(0, Math.floor(seconds));
        const player = playerRef.current;
        if (status === "ready" && player) {
          try {
            player.seekTo(target, true);
            onTimeUpdateRef.current?.(target);
          } catch {
            // The player can be torn down while a click is being handled.
          }
        } else if (status === "loading") {
          pendingSeekRef.current = target;
        }
      },
    }),
    [status],
  );

  useEffect(() => {
    let cancelled = false;
    let host: HTMLDivElement | null = null;

    const stopPolling = () => {
      if (pollRef.current !== null) {
        window.clearInterval(pollRef.current);
        pollRef.current = null;
      }
    };

    const reportTime = () => {
      const player = playerRef.current;
      if (!player) return;
      try {
        const seconds = player.getCurrentTime();
        if (Number.isFinite(seconds)) onTimeUpdateRef.current?.(seconds);
      } catch {
        // The player can reject calls while it is being destroyed.
      }
    };

    const startPolling = () => {
      stopPolling();
      pollRef.current = window.setInterval(reportTime, 500);
    };

    loadYouTubeApi()
      .then((YT) => {
        if (cancelled || !wrapperRef.current) return;

        host = document.createElement("div");
        wrapperRef.current.appendChild(host);

        const player = new YT.Player(host, {
          videoId,
          playerVars: {
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
          },
          events: {
            onReady: (event) => {
              if (cancelled) return;
              playerRef.current = event.target;
              const iframe = wrapperRef.current?.querySelector("iframe");
              if (iframe) {
                iframe.title = titleRef.current
                  ? `Video player: ${titleRef.current}`
                  : "YouTube video player";
              }
              setStatus("ready");
              if (pendingSeekRef.current !== null) {
                const target = pendingSeekRef.current;
                pendingSeekRef.current = null;
                event.target.seekTo(target, true);
                onTimeUpdateRef.current?.(target);
              }
            },
            onStateChange: (event) => {
              if (cancelled) return;
              const playingState = YT.PlayerState?.PLAYING ?? 1;
              if (event.data === playingState) {
                reportTime();
                startPolling();
              } else {
                stopPolling();
                reportTime();
              }
            },
            onError: () => {
              if (cancelled) return;
              stopPolling();
              setStatus("error");
            },
          },
        });

        playerRef.current = player;
      })
      .catch(() => {
        if (!cancelled) setStatus("error");
      });

    return () => {
      cancelled = true;
      stopPolling();
      const player = playerRef.current;
      playerRef.current = null;
      try {
        player?.destroy();
      } catch {
        // Nothing to clean up if the player never initialised.
      }
      host?.remove();
      host = null;
    };
  }, [videoId]);

  const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;

  return (
    <div className="yt-frame relative aspect-video w-full shrink-0 overflow-hidden rounded-card border border-border bg-black shadow-[var(--shadow-card)]">
      <div ref={wrapperRef} className="absolute inset-0" />

      {status === "loading" ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-[#0b0f19] text-slate-300">
          <Spinner className="h-5 w-5" />
          <p className="text-sm">Loading player…</p>
        </div>
      ) : null}

      {status === "error" ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#0b0f19] px-6 text-center text-slate-200">
          <span className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-white/5">
            <Play className="h-4 w-4 translate-x-px fill-current" aria-hidden />
          </span>
          <p className="text-sm font-medium">
            The embedded player couldn’t load.
          </p>
          <a
            href={watchUrl}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex items-center gap-1.5 rounded-lg text-sm font-medium text-slate-100 underline decoration-white/30 underline-offset-4 transition-colors hover:decoration-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
          >
            Watch on YouTube
            <ExternalLink className="h-3.5 w-3.5" aria-hidden />
          </a>
        </div>
      ) : null}
    </div>
  );
});
