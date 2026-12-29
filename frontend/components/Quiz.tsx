"use client";

import { Check, RotateCcw, X } from "lucide-react";
import { useRef, useState } from "react";

import {
  ErrorCard,
  NotConfiguredNotice,
  QuizSkeleton,
} from "@/components/StatusCards";
import { TimestampButton } from "@/components/TimestampButton";
import { Button } from "@/components/ui/button";
import type { ApiError } from "@/lib/api";
import type { Language, QuizData } from "@/lib/types";
import { LANGUAGE_FULL_NAMES, cn, formatTime } from "@/lib/utils";

interface QuizProps {
  data: QuizData | null;
  language: Language;
  hasTimestamps: boolean;
  loadingMessage: string;
  error: ApiError | null;
  aiConfigured: boolean | null;
  retrying: boolean;
  onRetry: () => void;
  onSeek: (seconds: number) => void;
}

function resultMessage(score: number, total: number): string {
  if (score === total) return "Perfect score — you know this video.";
  if (score >= total * 0.7) {
    return "Nice work. Review the ones you missed below.";
  }
  if (score >= total * 0.4) {
    return "A solid start. Read the explanations and try again.";
  }
  return "Worth another watch. The explanations below will help.";
}

export function Quiz({
  data,
  language,
  hasTimestamps,
  loadingMessage,
  error,
  aiConfigured,
  retrying,
  onRetry,
  onSeek,
}: QuizProps) {
  const [answers, setAnswers] = useState<(number | null)[]>(() =>
    Array.from({ length: 10 }, () => null),
  );
  const [submitted, setSubmitted] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  if (!data) {
    const notConfigured =
      error?.code === "AI_NOT_CONFIGURED" ||
      (aiConfigured === false && !error);
    if (notConfigured) {
      return <NotConfiguredNotice onRetry={onRetry} retrying={retrying} />;
    }
    if (error) {
      return <ErrorCard error={error} onRetry={onRetry} />;
    }
    return (
      <section className="scrollbar-thin rounded-card border border-border bg-surface p-4 shadow-[var(--shadow-card)] sm:p-5 lg:h-full lg:overflow-y-auto lg:p-6">
        <QuizSkeleton message={loadingMessage} />
      </section>
    );
  }

  const total = data.questions.length;
  const answeredCount = data.questions.reduce(
    (count, _question, index) => count + (answers[index] !== null ? 1 : 0),
    0,
  );
  const allAnswered = answeredCount === total;
  const score = data.questions.reduce(
    (count, question, index) =>
      count + (answers[index] === question.answer ? 1 : 0),
    0,
  );

  function selectAnswer(questionIndex: number, optionIndex: number) {
    if (submitted) return;
    setAnswers((previous) =>
      previous.map((value, index) =>
        index === questionIndex ? optionIndex : value,
      ),
    );
  }

  function scrollToTop() {
    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    scrollRef.current?.scrollTo({
      top: 0,
      behavior: reduceMotion ? "auto" : "smooth",
    });
  }

  function handleSubmit() {
    if (!data || !allAnswered) return;
    setSubmitted(true);
    scrollToTop();
  }

  function handleRetake() {
    if (!data) return;
    setAnswers(Array.from({ length: data.questions.length }, () => null));
    setSubmitted(false);
    scrollToTop();
  }

  return (
    <section
      aria-label={`${LANGUAGE_FULL_NAMES[language]} quiz`}
      className="overflow-hidden rounded-card border border-border bg-surface shadow-[var(--shadow-card)] lg:flex lg:h-full lg:min-h-0 lg:flex-col"
    >
      <div
        ref={scrollRef}
        className="scrollbar-thin p-4 sm:p-5 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:p-6"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
              Quiz · {LANGUAGE_FULL_NAMES[language]}
            </p>
            <h2 className="mt-1 text-lg font-semibold tracking-tight">
              {submitted ? "Your result" : "Check your understanding"}
            </h2>
          </div>
          {!submitted ? (
            <span className="w-fit rounded-full border border-border bg-surface-muted px-2.5 py-1 text-xs font-medium tabular-nums text-muted-foreground">
              {answeredCount} / {total} answered
            </span>
          ) : null}
        </div>

        {submitted ? (
          <div className="mt-4 flex items-start gap-3 rounded-xl border border-border bg-surface-muted/60 p-4">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-foreground text-sm font-semibold tabular-nums text-background">
              {score}
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold">
                You scored {score} out of {total}
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                {resultMessage(score, total)}
              </p>
            </div>
          </div>
        ) : (
          <div className="mt-5 space-y-2">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Progress</span>
              <span className="tabular-nums">
                {answeredCount} of {total}
              </span>
            </div>
            <div
              role="progressbar"
              aria-label="Quiz progress"
              aria-valuemin={0}
              aria-valuemax={total}
              aria-valuenow={answeredCount}
              className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted"
            >
              <div
                className="h-full rounded-full bg-foreground transition-[width] duration-200"
                style={{ width: `${(answeredCount / total) * 100}%` }}
              />
            </div>
          </div>
        )}

        <ol className="mt-5 space-y-3.5">
          {data.questions.map((question, questionIndex) => {
            const selectedAnswer = answers[questionIndex];
            const isCorrect = selectedAnswer === question.answer;

            return (
              <li
                key={`${questionIndex}-${question.t}`}
                className={cn(
                  "rounded-card border bg-surface p-4 transition-colors duration-200 sm:p-5",
                  submitted
                    ? isCorrect
                      ? "border-success/40"
                      : "border-danger/30"
                    : "border-border",
                )}
              >
                <fieldset disabled={submitted} className="min-w-0">
                  <legend className="sr-only">
                    Question {questionIndex + 1}
                  </legend>
                  <div className="flex items-start gap-3">
                    <span
                      className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-border bg-surface-muted text-[11px] font-semibold tabular-nums text-muted-foreground"
                      aria-hidden
                    >
                      {questionIndex + 1}
                    </span>
                    <p className="min-w-0 flex-1 text-pretty text-sm font-medium leading-relaxed text-foreground">
                      {question.q}
                    </p>
                  </div>

                  <div className="mt-3 grid gap-2 sm:grid-cols-2 sm:pl-9">
                    {question.options.map((option, optionIndex) => {
                      const selected = selectedAnswer === optionIndex;
                      const isCorrectOption = optionIndex === question.answer;
                      const showCorrect = submitted && isCorrectOption;
                      const showWrong = submitted && selected && !isCorrectOption;

                      return (
                        <label
                          key={optionIndex}
                          className={cn(
                            "relative flex min-w-0 items-start gap-2.5 rounded-xl border px-3 py-2.5 text-sm transition-colors duration-200 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-background",
                            submitted
                              ? showCorrect
                                ? "border-success/50 bg-success-soft text-foreground"
                                : showWrong
                                  ? "border-danger/40 bg-danger-soft text-foreground"
                                  : "border-border bg-background/40 text-muted-foreground"
                              : selected
                                ? "border-foreground bg-surface-muted text-foreground"
                                : "cursor-pointer border-border bg-background/40 text-foreground hover:border-border-strong hover:bg-surface-muted/60",
                            submitted ? "cursor-default" : "",
                          )}
                        >
                          <input
                            type="radio"
                            name={`quiz-${language}-${questionIndex}`}
                            value={optionIndex}
                            checked={selected}
                            onChange={() =>
                              selectAnswer(questionIndex, optionIndex)
                            }
                            className="sr-only"
                          />
                          <span
                            aria-hidden
                            className={cn(
                              "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors duration-200",
                              showCorrect
                                ? "border-success bg-success text-background"
                                : showWrong
                                  ? "border-danger bg-danger text-background"
                                  : selected
                                    ? "border-foreground bg-foreground text-background"
                                    : "border-border-strong bg-surface text-transparent",
                            )}
                          >
                            {showWrong ? (
                              <X className="h-2.5 w-2.5" strokeWidth={3} />
                            ) : (
                              <Check className="h-2.5 w-2.5" strokeWidth={3} />
                            )}
                          </span>
                          <span className="min-w-0 flex-1 break-words leading-relaxed">
                            {option}
                          </span>
                          {showWrong ? (
                            <X
                              className="mt-1 h-3.5 w-3.5 shrink-0 text-danger"
                              aria-hidden
                            />
                          ) : null}
                          {submitted ? (
                            <span className="sr-only">
                              {isCorrectOption
                                ? " — correct answer"
                                : selected
                                  ? " — your answer, incorrect"
                                  : ""}
                            </span>
                          ) : null}
                        </label>
                      );
                    })}
                  </div>

                  {submitted ? (
                    <div
                      className={cn(
                        "mt-3 rounded-xl border p-3.5 sm:ml-9",
                        isCorrect
                          ? "border-success/25 bg-success-soft"
                          : "border-danger/25 bg-danger-soft",
                      )}
                    >
                      <p className="flex items-start gap-2 text-sm font-medium leading-relaxed text-foreground">
                        <span
                          className={cn(
                            "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-background",
                            isCorrect ? "bg-success" : "bg-danger",
                          )}
                          aria-hidden
                        >
                          {isCorrect ? (
                            <Check className="h-2.5 w-2.5" strokeWidth={3} />
                          ) : (
                            <X className="h-2.5 w-2.5" strokeWidth={3} />
                          )}
                        </span>
                        <span>
                          {isCorrect
                            ? "Correct"
                            : `Not quite — the correct answer is “${question.options[question.answer]}”.`}
                        </span>
                      </p>
                      <p className="mt-2 text-pretty text-sm leading-relaxed text-muted-foreground">
                        {question.why}
                      </p>
                      {hasTimestamps ? (
                        <div className="mt-3">
                          <TimestampButton
                            seconds={question.t}
                            onSeek={onSeek}
                            ariaLabel={`Review this answer at ${formatTime(question.t)}`}
                          />
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </fieldset>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="border-t border-border bg-surface px-4 py-3 sm:px-5 lg:shrink-0 lg:px-6">
        {submitted ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              You scored{" "}
              <span className="font-semibold tabular-nums text-foreground">
                {score} / {total}
              </span>
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleRetake}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden />
              Retake quiz
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs leading-relaxed text-muted-foreground">
              {allAnswered
                ? "All set — submit to see your score and explanations."
                : `Answer all ${total} questions to see your score.`}
            </p>
            <Button
              type="button"
              size="sm"
              onClick={handleSubmit}
              disabled={!allAnswered}
              className="w-full sm:w-auto"
            >
              <Check className="h-3.5 w-3.5" aria-hidden />
              Submit answers
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}
