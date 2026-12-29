"use client";

import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowUpRight,
  FileText,
  ListChecks,
  MessagesSquare,
  PlayCircle,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";

import { Brand } from "@/components/Brand";
import { Reveal } from "@/components/Reveal";
import { SiteHeader } from "@/components/SiteHeader";
import { UrlForm } from "@/components/UrlForm";
import { Button } from "@/components/ui/button";
import {
  AUTHOR_NAME,
  GITHUB_URL,
  SAMPLE_VIDEO_ID,
  SITE_TAGLINE,
} from "@/lib/site";

interface Feature {
  icon: LucideIcon;
  title: string;
  description: string;
}

const FEATURES: Feature[] = [
  {
    icon: FileText,
    title: "Timestamped summaries",
    description:
      "A three-sentence overview, the key points and chapter markers. Click any timestamp to jump straight to that moment.",
  },
  {
    icon: ListChecks,
    title: "10-question quizzes",
    description:
      "Multiple-choice questions spread across the whole video, with instant scoring and a clear reason for every answer.",
  },
  {
    icon: MessagesSquare,
    title: "Chat that stays grounded",
    description:
      "Ask follow-up questions and get answers from the transcript, with timestamps — or a clear “not covered” when it isn’t there.",
  },
];

const STEPS = [
  {
    title: "Drop in a YouTube link",
    description:
      "We read the video’s captions — or paste your own transcript if captions aren’t available.",
  },
  {
    title: "Let AI do the reading",
    description:
      "One pass turns the transcript into a summary, chapter markers and a quiz, in English, Tamil or Hindi.",
  },
  {
    title: "Study, test and ask",
    description:
      "Jump to the moments that matter, check your score with explanations, then ask follow-up questions.",
  },
];

export function LandingPage() {
  const reduceMotion = useReducedMotion();
  const duration = reduceMotion ? 0 : 0.2;
  const delay = (seconds: number) => (reduceMotion ? 0 : seconds);

  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip">
      <SiteHeader />

      <main className="flex-1">
        <section className="relative isolate overflow-hidden">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
          >
            <div className="hero-grid absolute inset-x-0 top-0 h-[620px] opacity-60 dark:opacity-40" />
            <div className="absolute left-1/2 top-[-19rem] h-[36rem] w-[54rem] -translate-x-1/2 rounded-full bg-[#7C3AED]/20 blur-3xl dark:bg-[#7C3AED]/25" />
            <div className="absolute right-[4%] top-24 h-72 w-72 rounded-full bg-[#06B6D4]/15 blur-3xl dark:bg-[#06B6D4]/20" />
            <div className="absolute inset-x-0 bottom-0 h-48 bg-[linear-gradient(to_bottom,transparent,var(--background))]" />
          </div>

          <div className="mx-auto max-w-6xl px-4 pb-16 pt-16 text-center sm:px-6 sm:pt-24 lg:px-8 lg:pb-24 lg:pt-28">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration, ease: "easeOut" }}
              className="mx-auto inline-flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 rounded-full border border-border bg-surface/70 px-4 py-1.5 text-xs font-medium text-muted-foreground shadow-sm backdrop-blur sm:text-sm"
            >
              <span
                aria-hidden
                className="accent-gradient h-1.5 w-1.5 shrink-0 rounded-full"
              />
              Free to try · No sign-up · English, Tamil &amp; Hindi
            </motion.div>

            <motion.h1
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration, delay: delay(0.05), ease: "easeOut" }}
              className="mx-auto mt-6 max-w-4xl text-balance text-[2.65rem] font-semibold leading-[1.04] tracking-[-0.04em] sm:text-6xl lg:text-7xl"
            >
              Understand any video
              <span className="text-gradient mt-1 block pb-2 leading-[1.04]">
                in minutes.
              </span>
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration, delay: delay(0.1), ease: "easeOut" }}
              className="mx-auto mt-5 max-w-2xl text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg"
            >
              Paste a YouTube link and get a timestamped summary, a
              10-question quiz and a chat that sticks to what the video
              actually says.
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration, delay: delay(0.15), ease: "easeOut" }}
              className="mt-9"
            >
              <UrlForm />
            </motion.div>
          </div>
        </section>

        <section
          id="features"
          aria-labelledby="features-heading"
          className="border-t border-border/70 py-20 sm:py-24"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <Reveal className="mx-auto max-w-2xl text-center">
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                Three ways to study smarter
              </p>
              <h2
                id="features-heading"
                className="mt-3 text-balance text-3xl font-semibold tracking-tight sm:text-4xl"
              >
                Everything you need from one video
              </h2>
              <p className="mt-4 text-pretty text-muted-foreground sm:text-lg">
                Stop scrubbing through timelines. Get the big picture, test
                yourself and ask follow-up questions in one place.
              </p>
            </Reveal>

            <div className="mt-12 grid gap-5 md:grid-cols-3">
              {FEATURES.map((feature, index) => {
                const Icon = feature.icon;
                return (
                  <Reveal
                    key={feature.title}
                    delay={0.05 * index}
                    className="h-full"
                  >
                    <article className="group flex h-full flex-col rounded-card border border-border bg-surface p-6 shadow-[var(--shadow-card)] transition-[transform,border-color] duration-200 hover:-translate-y-1 hover:border-border-strong">
                      <div className="flex items-center justify-between">
                        <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-surface-muted text-foreground transition-colors duration-200 group-hover:bg-background">
                          <Icon className="h-5 w-5" aria-hidden />
                        </span>
                        <span className="text-xs font-medium tabular-nums tracking-[0.18em] text-muted-foreground">
                          0{index + 1}
                        </span>
                      </div>
                      <h3 className="mt-5 text-lg font-semibold tracking-tight">
                        {feature.title}
                      </h3>
                      <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
                        {feature.description}
                      </p>
                    </article>
                  </Reveal>
                );
              })}
            </div>
          </div>
        </section>

        <section
          id="how-it-works"
          aria-labelledby="how-heading"
          className="border-t border-border/70 bg-surface/30 py-20 sm:py-24"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <Reveal className="mx-auto max-w-2xl text-center">
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                How it works
              </p>
              <h2
                id="how-heading"
                className="mt-3 text-balance text-3xl font-semibold tracking-tight sm:text-4xl"
              >
                From link to notes in three steps
              </h2>
              <p className="mt-4 text-pretty text-muted-foreground sm:text-lg">
                No account, no downloads and no database. Your transcript and
                results stay in your browser.
              </p>
            </Reveal>

            <ol className="mt-12 grid gap-5 md:grid-cols-3">
              {STEPS.map((step, index) => (
                <li key={step.title} className="h-full">
                  <Reveal delay={0.05 * index} className="h-full">
                    <div className="flex h-full flex-col rounded-card border border-border/80 bg-surface/80 p-6 backdrop-blur">
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-foreground text-sm font-semibold text-background">
                          {index + 1}
                        </span>
                        <span className="h-px flex-1 bg-border" aria-hidden />
                        <span className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">
                          Step {index + 1}
                        </span>
                      </div>
                      <h3 className="mt-5 text-lg font-semibold tracking-tight">
                        {step.title}
                      </h3>
                      <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
                        {step.description}
                      </p>
                    </div>
                  </Reveal>
                </li>
              ))}
            </ol>

            <Reveal className="mt-10 flex justify-center">
              <Button asChild variant="outline" size="lg">
                <Link href={`/watch/${SAMPLE_VIDEO_ID}`}>
                  <PlayCircle className="h-4 w-4" aria-hidden />
                  Try a sample video
                  <ArrowUpRight className="h-4 w-4" aria-hidden />
                </Link>
              </Button>
            </Reveal>
          </div>
        </section>
      </main>

      <footer className="border-t border-border/70">
        <div className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div className="space-y-2">
            <Brand />
            <p className="text-sm text-muted-foreground">{SITE_TAGLINE}</p>
          </div>
          <div className="flex flex-col gap-2 text-sm text-muted-foreground sm:items-end">
            <nav
              aria-label="Footer"
              className="flex flex-wrap items-center gap-x-5 gap-y-2"
            >
              <a
                href="#features"
                className="transition-colors duration-200 hover:text-foreground"
              >
                Features
              </a>
              <a
                href="#how-it-works"
                className="transition-colors duration-200 hover:text-foreground"
              >
                How it works
              </a>
              <a
                href={GITHUB_URL}
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex items-center gap-1 transition-colors duration-200 hover:text-foreground"
              >
                GitHub
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
              </a>
            </nav>
            <p>Built by {AUTHOR_NAME}</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
