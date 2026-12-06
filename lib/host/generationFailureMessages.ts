// Host-facing messaging for the question-generation pipeline.
//
// Two pure helpers:
//
//   explainGenerationFailure({ broadcastMessage, fromTimeout, fromRollback })
//     Translates the various failure paths (server broadcast, client
//     polling timeout, DB rollback detected by polling) into one
//     human-readable line the host sees on the failure screen.
//
//   deriveInitialGenerationMessage({ initialState, initialQuestionCount })
//     Decides whether the host's pick page should mount straight into the
//     failure UI based on the server-rendered initial state. This closes
//     the race where a rolled-back generation broadcasts 'error' BEFORE
//     the host's browser has subscribed to the channel — without this,
//     the page renders the loading spinner forever on refresh because the
//     polling fallback only engages while state='generating'.
//
// Pure (no React, no fetches) so HostSetupPickClient + tests can call them.
//
// Tests: tests/unit/deriveInitialGenerationMessage.test.ts

import type { CategoryRow } from "@/lib/supabase/types";
import type { HostServerCause } from "@/lib/ai/generation-failure";

export interface ExplainGenerationFailureInput {
  /** The error string forwarded from the server's `error` broadcast, if any. */
  broadcastMessage: string | null;
  /** True when the client-side polling hook hit its safety timeout. */
  fromTimeout: boolean;
  /** True when the polling hook detected the DB state was rolled back to 'draft'. */
  fromRollback: boolean;
}

/**
 * Map a failure signal to the line the host reads on the error screen.
 * Internal stack traces and HTTP detail are abstracted away — the host
 * cares whether to retry or to bail to manual entry.
 */
export function explainGenerationFailure(
  input: ExplainGenerationFailureInput,
): string {
  if (input.broadcastMessage && input.broadcastMessage.trim().length > 0) {
    return input.broadcastMessage;
  }
  if (input.fromRollback) {
    return "The generator gave up partway through. A retry usually works.";
  }
  if (input.fromTimeout) {
    return "The question builder stopped responding. Give it another go, or type your seven by hand.";
  }
  return "Something went sideways while pulling your questions.";
}

export interface DeriveInitialGenerationMessageInput {
  initialState: CategoryRow["state"];
  initialQuestionCount: number;
}

/**
 * On page hydration, decide whether to seed the failure message so the
 * host lands directly on the retry / manual-entry UI instead of the
 * loading spinner.
 *
 * The only case we treat as "stranded": the DB says 'draft' AND zero
 * questions exist. That can only happen when the generation job ran,
 * threw, and rolled the row back — but the client wasn't subscribed in
 * time to catch the `error` broadcast.
 *
 * If state='draft' but questions exist (e.g. a regenerate that did some
 * work before failing, or a manual-entry session), let the pick UI
 * render whatever's there. The host can salvage instead of being
 * stranded on an error screen.
 */
export function deriveInitialGenerationMessage(
  input: DeriveInitialGenerationMessageInput,
): string | null {
  if (input.initialState === "draft" && input.initialQuestionCount === 0) {
    return explainGenerationFailure({
      broadcastMessage: null,
      fromTimeout: false,
      fromRollback: true,
    });
  }
  return null;
}

// ---- Plain-language copy per cause (owner-approved wording) ----

export type HostFailureCause = HostServerCause | "internet_dropped";

export interface FailureCopy {
  headline: string;
  lines: string[];
  buttons: "bigger_topic_or_type" | "retry_only" | "retry_or_type" | "ok_only";
}

const BOARD_SIZE = 7;

export function generationFailureCopy(input: {
  cause: HostFailureCause;
  topic: string;
  found: number;
}): FailureCopy {
  const { cause, topic, found } = input;
  switch (cause) {
    case "not_enough_good_questions": {
      const noun = found === 1 ? "1 good question" : `${found} good questions`;
      return {
        headline: `We only found ${noun} about "${topic}."`,
        lines: [
          "Why: there aren't many well-known facts on this topic. We couldn't confirm the rest were true, so we threw them out.",
          `The board needs ${BOARD_SIZE}. You have ${found}.`,
        ],
        buttons: "bigger_topic_or_type",
      };
    }
    case "ai_busy":
      return {
        headline: "The AI company we use was too busy to answer.",
        lines: [
          "That's on their end \u2014 usually clears in a few minutes.",
          "Your questions so far are saved.",
        ],
        buttons: "retry_or_type",
      };
    case "ai_stopped":
      return {
        headline:
          "The AI stopped answering partway through, so we stopped waiting.",
        lines: ["Your questions so far are saved.", "Trying again usually works."],
        buttons: "retry_or_type",
      };
    case "save_failed":
      return {
        headline: "Your questions were made, but our system failed to save them.",
        lines: ["Nothing you already had was lost."],
        buttons: "retry_or_type",
      };
    case "internet_dropped":
      return {
        headline: "Your internet dropped.",
        lines: [
          "Your questions are saved.",
          "Press Try again when you're back online.",
        ],
        buttons: "retry_only",
      };
    case "new_set_failed":
      return {
        headline:
          "We couldn't find enough new good questions that are different from the ones you already have.",
        lines: ["Your current questions are still here and ready to play."],
        buttons: "ok_only",
      };
    case "unknown":
    default:
      return {
        headline: "Something failed that we didn't expect.",
        lines: [
          "We've been sent the details and will look into it.",
          "Your questions so far are saved.",
        ],
        buttons: "retry_or_type",
      };
  }
}

/**
 * Pick the cause to show. The server's recorded cause always wins; otherwise
 * infer from how the client noticed the failure. Never returns "unknown"
 * unless the server itself said "unknown".
 */
export function hostFailureCause(input: {
  serverCause: HostServerCause | null;
  fromTimeout: boolean;
  offline: boolean;
  fromRollback: boolean;
}): HostFailureCause {
  if (input.serverCause) return input.serverCause;
  if (input.fromTimeout && input.offline) return "internet_dropped";
  return "ai_stopped";
}

/** Cause to seed on hydration (rolled-back draft with nothing saved), else null. */
export function deriveInitialGenerationCause(
  input: DeriveInitialGenerationMessageInput,
): HostFailureCause | null {
  if (input.initialState === "draft" && input.initialQuestionCount === 0) {
    return hostFailureCause({
      serverCause: null,
      fromTimeout: false,
      offline: false,
      fromRollback: true,
    });
  }
  return null;
}
