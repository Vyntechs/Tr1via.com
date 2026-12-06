// Host-facing messaging for the question-generation pipeline.
//
//   generationFailureCopy({ cause, topic, found })
//     The owner-approved headline, lines and buttons for one failure cause.
//
//   hostFailureCause({ serverCause, fromTimeout, offline, fromRollback })
//     Picks the cause to show from however the page noticed the failure.
//
//   deriveInitialGenerationCause({ initialState, initialQuestionCount })
//     Seeds the failure screen on hydration for a rolled-back draft with
//     nothing saved, so a broadcast missed before subscribing can't strand
//     the host on the loading spinner.
//
// Pure (no React, no fetches). Raw error text never passes through here.

import type { CategoryRow } from "@/lib/supabase/types";
import type { HostServerCause } from "@/lib/ai/generation-failure-cause";

export interface DeriveInitialGenerationMessageInput {
  initialState: CategoryRow["state"];
  initialQuestionCount: number;
}

// ---- Plain-language copy per cause (owner-approved wording) ----

export type HostFailureCause = HostServerCause | "internet_dropped";

export interface FailureCopy {
  headline: string;
  lines: string[];
  buttons:
    | "bigger_topic_or_type"
    | "keep_or_bigger_topic"
    | "retry_only"
    | "retry_or_type"
    | "ok_only";
  /** Label for the Keep button; set only when buttons is "keep_or_bigger_topic". */
  keepLabel?: string;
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
        ...(found >= 1
          ? {
              buttons: "keep_or_bigger_topic" as const,
              // Owner-approved: same wording for 1 (no singular variant).
              keepLabel: `Keep these ${found} + write ${Math.max(0, BOARD_SIZE - found)} more`,
            }
          : { buttons: "bigger_topic_or_type" as const }),
      };
    }
    case "ai_busy":
      return {
        headline: "The AI company we use was too busy to answer.",
        lines: [
          "That's on their end \u2014 usually clears in a few minutes.",
          "Your questions so far are saved.",
        ],
        buttons: "retry_only",
      };
    case "ai_stopped":
      return {
        headline:
          "The AI stopped answering partway through, so we stopped waiting.",
        lines: ["Your questions so far are saved.", "Trying again usually works."],
        buttons: "retry_only",
      };
    case "save_failed":
      return {
        headline: "Your questions were made, but our system failed to save them.",
        lines: ["Nothing you already had was lost."],
        buttons: "retry_only",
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
