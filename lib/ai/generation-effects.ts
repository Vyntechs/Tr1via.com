import "server-only";

import type { Json } from "@/lib/supabase/types";
import type { GeneratedQuestion } from "./generate-questions";
import type { QuestionGenerationJobRow } from "./generation-job";
import type { QuestionGenerationReportInsert } from "./question-generation-report";
import { GenerationSaveError } from "./generation-failure";
import { shuffleChoices } from "./shuffle-choices";

interface GenerationRpcError {
  message: string;
}

export interface GenerationRpcClient {
  rpc(
    name: string,
    args: Record<string, unknown>,
  ): PromiseLike<{ data: unknown; error: GenerationRpcError | null }>;
}

interface EffectEnvelope {
  applied: boolean;
  code: "applied" | "host_override" | "stale" | "conflict";
  job?: QuestionGenerationJobRow;
}

function envelope(data: unknown, operation: string): EffectEnvelope {
  if (!data || typeof data !== "object") {
    throw new Error(`${operation} returned no result`);
  }
  const value = data as Partial<EffectEnvelope>;
  if (typeof value.applied !== "boolean" || typeof value.code !== "string") {
    throw new Error(`${operation} returned an invalid result`);
  }
  return value as EffectEnvelope;
}

async function call(
  client: GenerationRpcClient,
  name: string,
  args: Record<string, unknown>,
): Promise<EffectEnvelope> {
  const { data, error } = await client.rpc(name, args);
  if (error) throw new GenerationSaveError(`${name} failed: ${error.message}`);
  return envelope(data, name);
}

export async function beginQuestionGeneration(
  client: GenerationRpcClient,
  input: {
    categoryId: string;
    targetCount: number;
    flavor: Json;
  },
): Promise<QuestionGenerationJobRow | null> {
  const result = await call(client, "begin_question_generation", {
    p_category_id: input.categoryId,
    p_target_count: input.targetCount,
    p_flavor: input.flavor,
  });
  return result.applied && result.job ? result.job : null;
}

export async function claimQuestionGenerationResume(
  client: GenerationRpcClient,
  input: {
    categoryId: string;
    observedAttempt: number;
    observedPhase: string;
    observedHeartbeatAt: string;
    flavor: Json;
  },
): Promise<QuestionGenerationJobRow | null> {
  const result = await call(client, "claim_question_generation_resume", {
    p_category_id: input.categoryId,
    p_observed_attempt: input.observedAttempt,
    p_observed_phase: input.observedPhase,
    p_observed_heartbeat_at: input.observedHeartbeatAt,
    p_flavor: input.flavor,
  });
  return result.applied && result.job ? result.job : null;
}

export interface PersistedGeneratedQuestion {
  id: string;
  q: GeneratedQuestion;
  imageUrl: null;
}

export async function commitGenerationQuestions(
  client: GenerationRpcClient,
  input: {
    categoryId: string;
    attempt: number;
    questions: GeneratedQuestion[];
    deleteIds?: string[];
    /** Test hook for the choice shuffle; production uses Math.random. */
    random?: () => number;
  },
): Promise<PersistedGeneratedQuestion[] | null> {
  // This is the one door every AI-written question passes through on its way
  // into the database (first build, refill rounds, and "Another 20"), and it
  // runs after both fact-check passes. Shuffle the four choices here so the
  // stored order (what the TV shows) never leaks which slot the writer
  // favours. Host-typed questions (manual route) keep the host's own order.
  const rows = input.questions.map((q) => ({
    id: crypto.randomUUID(),
    ...shuffleChoices(q, input.random),
  }));
  const result = await call(client, "commit_generation_questions", {
    p_category_id: input.categoryId,
    p_attempt: input.attempt,
    p_questions: rows,
    p_delete_ids: input.deleteIds ?? [],
  });
  if (!result.applied) return null;
  return rows.map(({ id, ...q }) => ({
    id,
    q: q as GeneratedQuestion,
    imageUrl: null,
  }));
}

export async function commitGenerationPhoto(
  client: GenerationRpcClient,
  input: {
    categoryId: string;
    attempt: number;
    questionId: string;
    imageUrl: string;
    attribution: string | null;
    source: string;
  },
): Promise<GenerationPhotoCommitOutcome> {
  const result = await call(client, "commit_generation_photo", {
    p_category_id: input.categoryId,
    p_attempt: input.attempt,
    p_question_id: input.questionId,
    p_image_url: input.imageUrl,
    p_image_attribution: input.attribution,
    p_image_source: input.source,
  });
  if (
    result.code !== "applied" &&
    result.code !== "host_override" &&
    result.code !== "stale"
  ) {
    throw new Error(`commit_generation_photo returned unexpected code: ${result.code}`);
  }
  return result.code;
}

export type GenerationPhotoCommitOutcome =
  | "applied"
  | "host_override"
  | "stale";

/**
 * Apply the non-SQL effects for one automatic photo result. A host override
 * still fences the worker attempt, but intentionally records and broadcasts
 * nothing. `false` tells the caller that the attempt itself became stale.
 */
export async function settleGenerationPhotoCommit(
  outcome: GenerationPhotoCommitOutcome,
  effects: {
    onApplied(): void | Promise<void>;
    fence(): Promise<void>;
    broadcast(): Promise<void>;
  },
): Promise<boolean> {
  if (outcome === "stale") return false;
  if (outcome === "applied") await effects.onApplied();
  await effects.fence();
  if (outcome === "applied") await effects.broadcast();
  return true;
}

export async function completeQuestionGeneration(
  client: GenerationRpcClient,
  input: {
    categoryId: string;
    attempt: number;
    report: QuestionGenerationReportInsert;
    assignments: Array<{ id: string; pointValue: number }> | null;
    categoryState: "review" | "ready";
    writtenCount: number;
    certifiedCount: number;
    imageCount: number;
  },
): Promise<boolean> {
  const result = await call(client, "complete_question_generation", {
    p_category_id: input.categoryId,
    p_attempt: input.attempt,
    p_report: input.report,
    p_assignments: input.assignments,
    p_category_state: input.categoryState,
    p_written_count: input.writtenCount,
    p_certified_count: input.certifiedCount,
    p_image_count: input.imageCount,
  });
  return result.applied;
}

export async function failQuestionGeneration(
  client: GenerationRpcClient,
  input: {
    categoryId: string;
    attempt: number;
    restoreState: "review" | null;
    error: string;
  },
): Promise<boolean> {
  const result = await call(client, "fail_question_generation", {
    p_category_id: input.categoryId,
    p_attempt: input.attempt,
    p_restore_state: input.restoreState,
    p_error: input.error,
  });
  return result.applied;
}
