// Maps any error thrown while building a category's questions to one of a few
// host-facing cause codes. Returns a code only: the error message is never
// read into the result, so nothing sensitive can leak through it.

import Anthropic from "@anthropic-ai/sdk";
import { StreamIdleTimeoutError } from "./generate-questions";
import {
  questionGenerationReportInsertFromSnapshot,
  type QuestionGenerationReportAccumulator,
  type QuestionGenerationReportContext,
  type QuestionGenerationReportInsert,
} from "./question-generation-report";

export type GenerationFailureCause =
  | "not_enough_good_questions"
  | "ai_busy"
  | "ai_stopped"
  | "save_failed"
  | "unknown";

export const GENERATION_FAILURE_CAUSES: readonly GenerationFailureCause[] = [
  "not_enough_good_questions",
  "ai_busy",
  "ai_stopped",
  "save_failed",
  "unknown",
];

/** The build ended with too few questions that passed the checks. */
export class NotEnoughQuestionsError extends Error {
  constructor(readonly found: number) {
    super(`Only ${found} verified questions were found`);
    this.name = "NotEnoughQuestionsError";
  }
}

/** Saving the build's result (a database call) failed. */
export class GenerationSaveError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GenerationSaveError";
  }
}

/** The writer ran out of its time budget. */
export class WriterTimeCapError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WriterTimeCapError";
  }
}

export function classifyGenerationFailure(err: unknown): GenerationFailureCause {
  if (err instanceof NotEnoughQuestionsError) return "not_enough_good_questions";
  if (err instanceof GenerationSaveError) return "save_failed";

  if (err instanceof Anthropic.RateLimitError) return "ai_busy";
  if (err instanceof Anthropic.APIError) {
    if (err.status === 429 || err.status === 529) return "ai_busy";
    if (err.type === "overloaded_error") return "ai_busy";
  }

  if (
    err instanceof Anthropic.APIConnectionError || // includes APIConnectionTimeoutError
    err instanceof StreamIdleTimeoutError ||
    err instanceof WriterTimeCapError
  ) {
    return "ai_stopped";
  }
  // A non-API SDK error with a cause: the stream dropped part-way.
  if (
    err instanceof Anthropic.AnthropicError &&
    !(err instanceof Anthropic.APIError) &&
    (err as { cause?: unknown }).cause != null
  ) {
    return "ai_stopped";
  }

  return "unknown";
}

/** Exact code match only; anything else (old free-text messages) is null. */
export function parseGenerationFailureCause(
  value: string | null | undefined,
): GenerationFailureCause | null {
  if (typeof value !== "string") return null;
  return GENERATION_FAILURE_CAUSES.find((c) => c === value) ?? null;
}

/** What the host is told: the cause, or "new_set_failed" for a reroll that
 *  came up short (the host's earlier set is still there). */
export type HostServerCause = GenerationFailureCause | "new_set_failed";

export interface GenerationJobFailureDeps {
  persistReport: (insert: QuestionGenerationReportInsert) => Promise<void>;
  failJob: (input: {
    categoryId: string;
    attempt: number;
    restoreState: "review" | null;
    error: string;
  }) => Promise<boolean>;
  broadcast: (payload: {
    serverNow: string;
    attempt: number;
    error: string;
    cause: HostServerCause;
  }) => Promise<void>;
  log: (line: string) => void;
  now: () => Date;
}

/**
 * Ends a failed build: stores a "failed" report (with the rejected questions
 * and the cause), marks the job failed with the cause code, then tells the
 * host. Only the cause code leaves this function; the error's message is
 * never read.
 */
export async function handleGenerationJobFailure(
  deps: GenerationJobFailureDeps,
  input: {
    err: unknown;
    categoryId: string;
    attempt: number;
    isReroll: boolean;
    report: QuestionGenerationReportAccumulator;
    reportContext: QuestionGenerationReportContext;
  },
): Promise<void> {
  const cause = classifyGenerationFailure(input.err);
  const hostCause: HostServerCause =
    input.isReroll && cause === "not_enough_good_questions"
      ? "new_set_failed"
      : cause;
  deps.log(`[generate] job failed: cause=${cause}`);

  // Best-effort: a lost report must never keep the job from being failed.
  try {
    const snapshot = input.report.snapshot("failed");
    await deps.persistReport(
      questionGenerationReportInsertFromSnapshot(input.reportContext, {
        ...snapshot,
        report: { ...snapshot.report, failureCause: cause },
      }),
    );
  } catch {
    /* best-effort */
  }

  // First-run failures stay resumable in `generating`: certified rows are
  // durable and the next click fills only the shortfall. Rerolls go back to
  // the host's complete, usable pool.
  let applied: boolean;
  try {
    applied = await deps.failJob({
      categoryId: input.categoryId,
      attempt: input.attempt,
      restoreState: input.isReroll ? "review" : null,
      error: hostCause,
    });
  } catch {
    return;
  }
  if (!applied) return;

  try {
    await deps.broadcast({
      serverNow: deps.now().toISOString(),
      attempt: input.attempt,
      error: hostCause,
      cause: hostCause,
    });
  } catch {
    /* best-effort */
  }
}
