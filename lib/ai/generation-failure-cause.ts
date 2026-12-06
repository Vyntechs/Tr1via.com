// Cause codes and their parser. Deliberately has NO imports so client code
// (host pages, hooks) can use it without pulling in server-only modules.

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
