// Client wrapper for the pick screen. Three big jobs:
//
//   1. Subscribe to `category:{id}` broadcasts during generation. As each
//      `question_added` or `photo_attached` event arrives we patch the
//      local questions list so HostGenLoading reflects the live progress.
//      When we receive `done`, we flip to the review state and load the
//      questions from Postgres to get the final canonical rows.
//
//   2. In review, render HostGenPick. The host clicks rows to toggle them
//      into the 7-slot board, with Edit / Swap-image / Regenerate hooks.
//
//   3. Three overlay panels — Edit, Image Swap, Image Upload — slide over
//      the pick workspace. Each is its own modal-style page rendered
//      conditionally above the workspace.

"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useMediaQuery } from "@/components/system/useMediaQuery";
import { PICK_LOCK_DESKTOP_CLEARANCE, PICK_LOCK_PHONE_BOTTOM, PICK_PHONE_QUERY } from "@/lib/host/lockBar";
import {
  HostGenLoading,
  HostGenPick,
  HostGenEdit,
  HostGenError,
  HostGenImageSwap,
  HostGenImageUpload,
  type DifficultyTarget,
  type HostGenEditValues,
  type HostGenLoadingQuestion,
  type HostGenPickQuestion,
  type HostGenPhotoCandidate,
} from "@/components/host/gen";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import type { QuestionRow, CategoryRow } from "@/lib/supabase/types";
import {
  GENERATION_STALL_TIMEOUT_MS,
  useGenerationStatus,
} from "@/lib/hooks/useGenerationStatus";
import type {
  CategoryDonePayload,
  CategoryProgressPayload,
  GenerationPhase,
} from "@/lib/api/broadcast";
import type { HostGenProgress } from "@/components/host/gen/genProgress";
import type { HostQuestionAuditSummary } from "@/lib/ai/question-generation-report";
import {
  deriveInitialGenerationCause,
  generationFailureCopy,
  hostFailureCause,
  type HostFailureCause,
} from "@/lib/host/generationFailureMessages";
import {
  parseGenerationFailureCause,
  type HostServerCause,
} from "@/lib/ai/generation-failure-cause";
import {
  canonicalPickedAfterRefetch,
  mergePickedAfterRefetch,
} from "@/lib/host/mergePickedAfterRefetch";
import { editQuestionEyebrow } from "@/lib/host/editQuestionEyebrow";
import {
  questionMeaningChanged,
  shouldRewriteFactBlurb,
} from "@/lib/host/factBlurbStaleness";
import { explainQuestionSaveError } from "@/lib/host/answerChoiceProblem";
import { shouldAutoResumeGeneration } from "@/lib/host/generationAutoResume";
import {
  explainLockFailure,
  explainPhotoSaveFailure,
  explainUploadFailure,
  pointValueChanged,
} from "@/lib/host/pickFlowMessages";
import type { ThemeKey } from "@/lib/theme/tokens";

// How long the page waits with no sign of life from the build (no fresh job
// row on a poll, no broadcast) before it gives the paused screen back. Stays
// under GENERATION_STALL_TIMEOUT_MS so it only catches the cases that hook
// cannot: a job row that vanished or cannot be read.
const GENERATION_SILENCE_LIMIT_MS = 300_000;

/** An exact server cause code, or null. Free text (legacy messages, raw
 *  errors) is never a cause and is never shown to the host. */
function parseHostServerCause(value: unknown): HostServerCause | null {
  if (value === "new_set_failed") return "new_set_failed";
  return typeof value === "string" ? parseGenerationFailureCause(value) : null;
}

/** The host looks offline: the browser says so, or the status checks keep failing. */
function looksOffline(offlineRef: { current: boolean }): boolean {
  return (
    (typeof navigator !== "undefined" && navigator.onLine === false) ||
    offlineRef.current
  );
}

export interface HostSetupPickClientProps {
  nightId: string;
  categoryId: string;
  categoryName: string;
  categoryTopic: string;
  initialState: CategoryRow["state"];
  initialQuestions: QuestionRow[];
  initialAuditSummary?: HostQuestionAuditSummary | null;
  themeKey: string;
}

type ModalState =
  | { kind: "none" }
  // `from` records where the host tapped Edit, only to label the panel.
  | { kind: "edit"; questionId: string; from?: "grid" | "board" }
  | { kind: "swap"; questionId: string }
  | { kind: "upload"; questionId: string };

type AuditReportRow = {
  accepted_count: number;
  generated_count: number;
  verify_passes: number;
  image_target_count: number;
  image_attached_count: number;
  risk_flag_count: number;
};

/** How long the photo screen waits for the library photos before it says
 *  the library is slow and offers Try again. */
const PHOTO_LOOKUP_TIMEOUT_MS = 8_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isHostQuestionAuditSummary(
  value: unknown,
): value is HostQuestionAuditSummary {
  if (!isRecord(value)) return false;
  return (
    isFiniteNumber(value.acceptedCount) &&
    isFiniteNumber(value.generatedCount) &&
    isFiniteNumber(value.verifyPasses) &&
    isFiniteNumber(value.imageTargetCount) &&
    isFiniteNumber(value.imageAttachedCount) &&
    isFiniteNumber(value.riskFlagCount)
  );
}

function auditSummaryFromReportRow(row: AuditReportRow): HostQuestionAuditSummary | null {
  const summary = {
    acceptedCount: row.accepted_count,
    generatedCount: row.generated_count,
    verifyPasses: row.verify_passes,
    imageTargetCount: row.image_target_count,
    imageAttachedCount: row.image_attached_count,
    riskFlagCount: row.risk_flag_count,
  };
  return isHostQuestionAuditSummary(summary) ? summary : null;
}

export function HostSetupPickClient({
  nightId,
  categoryId,
  categoryName: initialCategoryName,
  categoryTopic,
  initialState,
  initialQuestions,
  initialAuditSummary = null,
  themeKey,
}: HostSetupPickClientProps) {
  const router = useRouter();
  // Same switch as HostGenPick's phone layout; moves the notes above Lock.
  const phoneLayout = useMediaQuery(PICK_PHONE_QUERY);
  const [questions, setQuestions] = useState<QuestionRow[]>(initialQuestions);
  const [state, setState] = useState<CategoryRow["state"]>(initialState);
  const [auditSummary, setAuditSummary] = useState<HostQuestionAuditSummary | null>(
    initialAuditSummary,
  );
  // Local mirror of the category's display label so the inline rename
  // can update the header + modal eyebrows without a hard reload. The
  // server is the source of truth on refresh.
  const [categoryName, setCategoryName] = useState(initialCategoryName);
  const [renaming, setRenaming] = useState(false);
  const [pickedIds, setPickedIds] = useState<Set<string>>(
    () => new Set(initialQuestions.filter((q) => q.is_picked).map((q) => q.id)),
  );
  // True while a regenerate ("↻ Another 20") is in flight, even though the
  // category is technically in 'generating' state on the server. We stay
  // on the pick view so the host can see her existing picks survive the
  // refetch — without this flag the page would swap to HostGenLoading.
  const [regenerating, setRegenerating] = useState(false);
  // The Realtime broadcast handler is registered once in a useEffect that
  // closes over `regenerating`. Mirror the value in a ref so the handler
  // can read the current state without re-subscribing on every flip.
  const regeneratingRef = useRef(false);
  useEffect(() => {
    regeneratingRef.current = regenerating;
  }, [regenerating]);
  const [modal, setModal] = useState<ModalState>({ kind: "none" });
  // Mirror modal in a ref so refetchQuestions (a stable useCallback) can
  // read the current value without adding `modal` to its deps and
  // re-subscribing the broadcast channel on every modal state change.
  const modalRef = useRef<ModalState>({ kind: "none" });
  useEffect(() => {
    modalRef.current = modal;
  }, [modal]);
  const [difficulty, setDifficulty] = useState<DifficultyTarget>("normal");
  const [flavor, setFlavor] = useState<string[]>([]);
  const [locking, setLocking] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [rewritingFact, setRewritingFact] = useState(false);
  const [savingPhoto, setSavingPhoto] = useState(false);
  const [uploadState, setUploadState] = useState<"idle" | "uploading">("idle");
  // Name of the file being sent, shown on the upload screen while it goes.
  const [uploadFilename, setUploadFilename] = useState<string | undefined>(undefined);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [photoCandidates, setPhotoCandidates] = useState<HostGenPhotoCandidate[]>([]);
  // Which question the library photos above were found for. The photo
  // screen only shows them for that question, so it can never offer one
  // question's photos on another.
  const [photoCandidatesFor, setPhotoCandidatesFor] = useState<string | null>(null);
  const [photoLookupError, setPhotoLookupError] = useState<string | null>(null);
  const [photosLoading, setPhotosLoading] = useState(false);
  // Only the newest library lookup may fill the screen; an older, slower
  // reply for a question she already left is dropped.
  const photoLookupSeqRef = useRef(0);
  // Lets a newer lookup (or the 8-second limit) cancel the one in flight.
  const photoLookupAbortRef = useRef<AbortController | null>(null);
  const [error, setError] = useState<string | null>(null);
  // A point-slot PATCH is not fully reconciled until the authoritative rows
  // have replaced local picks. Keep this outside the modal lifecycle so a
  // host who closes the editor cannot lock stale pre-swap assignments.
  const boardSyncRequiredRef = useRef(false);
  const [boardSyncRequired, setBoardSyncRequired] = useState(false);
  // Last sign of life from the background job — a `progress` heartbeat or an
  // inserted/updated question. Feeds useGenerationStatus so the safety timer is
  // measured from real activity (the write+verify run legitimately takes
  // minutes) instead of from a fixed 60s after start, which false-alarmed.
  const [lastActivityAt, setLastActivityAt] = useState<number>(() => Date.now());
  // Current job phase, surfaced as a live status line on the loading screen.
  const [genPhase, setGenPhase] = useState<GenerationPhase | null>(null);
  // Real counts from the latest `progress` broadcast for the current attempt
  // (written / checked / certified). Feeds the loading screen's tracker.
  const [liveCounts, setLiveCounts] = useState<
    (CategoryProgressPayload & { attempt: number }) | null
  >(null);
  // Last REAL sign of life (a broadcast, or a job-row heartbeat that moved),
  // local clock. Unlike lastActivityAt this starts null: mounting the page
  // is not evidence the server is working.
  const [lastSignalAt, setLastSignalAt] = useState<number | null>(null);
  const [buildStartedAt, setBuildStartedAt] = useState<number>(() => Date.now());
  // null = not known yet; decided on the first real count we see.
  const [joinedMidway, setJoinedMidway] = useState<boolean | null>(() =>
    initialState === "generating" && initialQuestions.length > 0 ? true : null,
  );
  const lastHeartbeatSeenRef = useRef<string | null>(null);
  // A fresh build starts its own clock and forgets the previous attempt's
  // counts and signals. An automatic resume is the same build carrying on,
  // so it keeps the clock: restarting it read "0:04 so far" next to a build
  // that had been running for minutes.
  const startFreshBuild = useCallback((opts?: { keepClock?: boolean }) => {
    setLiveCounts(null);
    setLastSignalAt(null);
    // Forget the old attempt's phase too: for the few seconds before the new
    // attempt's first update it showed "Fact-checking answers" ticked at
    // 0/20, or "Build paused".
    setGenPhase(null);
    if (!opts?.keepClock) {
      setBuildStartedAt(Date.now());
      setJoinedMidway(false);
    }
    lastHeartbeatSeenRef.current = null;
  }, []);
  // The attempt that picked a paused build back up, and how many checked
  // questions the server had saved at the pause (0 = starting over). Only
  // used while that attempt is the current one.
  const [resumedAttempt, setResumedAttempt] = useState<
    { attempt: number; saved: number } | null
  >(null);
  // Seed the failure message from the server-rendered state so a refresh
  // into a rolled-back category surfaces the retry / manual-entry UI
  // instead of stranding on the loading spinner. Without this seed the
  // broadcast that fired before the browser subscribed is lost forever.
  const [failureCause, setFailureCause] = useState<HostFailureCause | null>(
    () =>
      deriveInitialGenerationCause({
        initialState,
        initialQuestionCount: initialQuestions.length,
      }),
  );
  // Kept current by useGenerationStatus: true when the status checks keep
  // failing. Read together with navigator.onLine when the page's own timers
  // decide between "your internet dropped" and "the AI stopped".
  const offlineRef = useRef(false);
  // Latest topic name and saved-question count, for the reroll banner built
  // inside the (category-scoped) broadcast subscription.
  const categoryNameRef = useRef(initialCategoryName);
  const certifiedRef = useRef(0);
  // Which build attempt the failure message above came from (0 = unknown or
  // seeded from the server render). A newer attempt that is alive supersedes
  // it, so an old "paused" message can never sit on top of a healthy build.
  const [failureAttempt, setFailureAttempt] = useState(0);
  const failureAttemptRef = useRef(0);
  const [retrying, setRetrying] = useState(false);
  // Durable attempts, not component renders, bound automatic recovery. A
  // stale poll can repeat many times while the resume POST is in flight.
  const autoResumedAttemptsRef = useRef(new Set<number>());
  const currentGenerationAttemptRef = useRef(0);

  const raiseGenerationFailure = useCallback(
    (cause: HostFailureCause, attempt: number = currentGenerationAttemptRef.current) => {
      failureAttemptRef.current = attempt;
      setFailureAttempt(attempt);
      setFailureCause(cause);
    },
    [],
  );
  // A sign of life from a NEWER attempt than the one that failed (the server
  // auto-restarts a stopped job) means the build is healthy again.
  const clearSupersededFailure = useCallback((aliveAttempt: number) => {
    if (aliveAttempt > failureAttemptRef.current) {
      setFailureCause(null);
    }
  }, []);

  const refetchQuestions = useCallback(async (
    reconciliation: "merge" | "canonical" = "merge",
  ): Promise<QuestionRow[] | null> => {
    // Query Supabase directly via the browser client (RLS allows the host
    // to read questions under their own category).
    const supa = getSupabaseBrowser();
    const { data, error: refetchError } = await supa
      .from("questions")
      .select("*")
      .eq("category_id", categoryId);
    if (refetchError || !data) {
      if (reconciliation === "canonical") {
        throw new Error(
          "Your edit was saved, but the board could not refresh. Keep this panel open and try again before locking.",
        );
      }
      return null;
    }
    const rows = data as QuestionRow[];
    setQuestions(rows);
    // Ordinary generation refetches merge in-progress local picks. A
    // slot-changing edit is different: swap_point_value may have displaced a
    // second row, so only its authoritative refetch may change pick state.
    // This also keeps the recovery Lock reachable instead of merging to 8.
    if (reconciliation === "canonical") {
      setPickedIds(canonicalPickedAfterRefetch(rows));
    } else if (!boardSyncRequiredRef.current) {
      setPickedIds((prev) => mergePickedAfterRefetch(prev, rows));
    }
    // If the host had an edit/swap/upload panel open for a question that was
    // just deleted by the reroll, close the modal and surface a recoverable
    // message — otherwise she'd hit Save and get a confusing 404.
    const openModal = modalRef.current;
    if (openModal.kind !== "none" && !rows.some((r) => r.id === openModal.questionId)) {
      setModal({ kind: "none" });
      setError("That question was replaced by a regeneration. Close and pick a fresh one from the new batch.");
    }
    return rows;
  }, [categoryId]);

  const reconcileBoardAuthoritatively = useCallback(async () => {
    await refetchQuestions("canonical");
    boardSyncRequiredRef.current = false;
    setBoardSyncRequired(false);
  }, [refetchQuestions]);

  const refetchAuditSummary = useCallback(async () => {
    const supa = getSupabaseBrowser();
    const { data } = await supa
      .from("question_generation_reports")
      .select(
        "accepted_count, generated_count, verify_passes, image_target_count, image_attached_count, risk_flag_count",
      )
      .eq("category_id", categoryId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    setAuditSummary(data ? auditSummaryFromReportRow(data as AuditReportRow) : null);
  }, [categoryId]);

  const isCurrentTerminalAttempt = useCallback(
    async (attempt: unknown, phase: "ready" | "needs_attention") => {
      if (typeof attempt !== "number") return false;
      const supa = getSupabaseBrowser();
      const { data, error } = await supa
        .from("question_generation_jobs")
        .select("attempt, phase")
        .eq("category_id", categoryId)
        .maybeSingle();
      if (error || !data) return false;
      const job = data as { attempt?: number; phase?: string };
      return job.attempt === attempt && job.phase === phase;
    },
    [categoryId],
  );

  // ── live subscription ────────────────────────────────────────────────
  useEffect(() => {
    const supa = getSupabaseBrowser();
    let cancelled = false;
    const channel = supa
      .channel(`category:${categoryId}`)
      .on("broadcast", { event: "progress" }, (msg) => {
        if (cancelled) return;
        // Heartbeat while writing / fact-checking, before any row exists.
        // Records activity (keeps the safety timer armed) and drives the live
        // status line so the longer run never looks frozen or "timed out".
        const payload = msg.payload as Partial<CategoryProgressPayload>;
        if (
          typeof payload.attempt === "number" &&
          payload.attempt < currentGenerationAttemptRef.current
        ) return;
        if (typeof payload.attempt === "number") {
          currentGenerationAttemptRef.current = payload.attempt;
        }
        setLastActivityAt(Date.now());
        setLastSignalAt(Date.now());
        if (typeof payload.attempt === "number") {
          clearSupersededFailure(payload.attempt);
        }
        if (payload.phase) setGenPhase(payload.phase);
        // A refill is starting. On a resume the server just deleted stored
        // questions that failed the re-check; reload the cards so they leave
        // the screen (nothing else announces a removal).
        if (payload.phase === "repairing") void refetchQuestions();
        if (payload.phase) {
          // Whole-payload replace: a new attempt never inherits old counts.
          setLiveCounts({
            ...(payload as CategoryProgressPayload),
            attempt:
              typeof payload.attempt === "number"
                ? payload.attempt
                : currentGenerationAttemptRef.current,
          });
        }
      })
      .on("broadcast", { event: "question_added" }, (msg) => {
        if (cancelled) return;
        const payload = msg.payload as { attempt?: number };
        if (
          typeof payload.attempt === "number" &&
          payload.attempt < currentGenerationAttemptRef.current
        ) return;
        if (typeof payload.attempt === "number") {
          currentGenerationAttemptRef.current = payload.attempt;
        }
        setLastActivityAt(Date.now());
        setLastSignalAt(Date.now());
        if (typeof payload.attempt === "number") {
          clearSupersededFailure(payload.attempt);
        }
        // Refetch the question list to absorb the new row.
        void refetchQuestions();
      })
      .on("broadcast", { event: "photo_attached" }, (msg) => {
        if (cancelled) return;
        const payload = msg.payload as {
          attempt?: number;
          questionId?: string;
          imageUrl?: string;
          attribution?: string | null;
        };
        if (
          typeof payload.attempt === "number" &&
          payload.attempt < currentGenerationAttemptRef.current
        ) return;
        if (typeof payload.attempt === "number") {
          currentGenerationAttemptRef.current = payload.attempt;
        }
        setLastActivityAt(Date.now());
        setLastSignalAt(Date.now());
        if (!payload.questionId) return;
        setQuestions((prev) =>
          prev.map((q) => {
            // This event is emitted only for automatic generation photos.
            // Mirror the database authority rule: a late event may hydrate an
            // untouched row, but never repaint a host upload, manual choice,
            // or deliberate no-image sentinel already known by the client.
            if (
              q.id !== payload.questionId ||
              q.image_url !== null ||
              q.image_source !== null ||
              !payload.imageUrl
            ) {
              return q;
            }
            return {
              ...q,
              image_url: payload.imageUrl,
              image_attribution: payload.attribution ?? null,
              image_source: "pexels",
            };
          }),
        );
      })
      .on("broadcast", { event: "done" }, async (msg) => {
        if (cancelled) return;
        const payload = msg.payload as CategoryDonePayload;
        if (payload.attempt < currentGenerationAttemptRef.current) return;
        if (!(await isCurrentTerminalAttempt(payload.attempt, "ready"))) return;
        if (cancelled) return;
        if (typeof payload.attempt === "number") {
          currentGenerationAttemptRef.current = payload.attempt;
        }
        const nextAuditSummary = isHostQuestionAuditSummary(payload.auditSummary)
          ? payload.auditSummary
          : null;
        if (nextAuditSummary) {
          setAuditSummary(nextAuditSummary);
        } else {
          void refetchAuditSummary();
        }
        setGenPhase(null);
        setLiveCounts(null);
        setState("review");
        setRegenerating(false);
        void refetchQuestions();
      })
      .on("broadcast", { event: "error" }, async (msg) => {
        if (cancelled) return;
        const payload = msg.payload as {
          attempt?: number;
          error?: unknown;
          cause?: unknown;
        };
        // Only an exact cause code counts; any other text is ignored, never shown.
        const serverCause =
          parseHostServerCause(payload.cause) ?? parseHostServerCause(payload.error);
        if (
          typeof payload.attempt === "number" &&
          payload.attempt < currentGenerationAttemptRef.current
        ) return;
        if (!(await isCurrentTerminalAttempt(payload.attempt, "needs_attention"))) return;
        if (cancelled) return;
        if (typeof payload.attempt === "number") {
          currentGenerationAttemptRef.current = payload.attempt;
        }
        const wasInPlaceRegenerate = regeneratingRef.current;
        if (wasInPlaceRegenerate) {
          // Regenerate failed but we already have 20 candidates from the
          // previous run. Surface a transient toast and let the host
          // continue picking from what she already has — flipping to the
          // full failure UI would lose her workspace for no good reason.
          const copy = generationFailureCopy({
            cause: serverCause ?? "new_set_failed",
            topic: categoryNameRef.current,
            found: certifiedRef.current,
          });
          setError([copy.headline, ...copy.lines].join(" "));
          setRegenerating(false);
          // The server rolled the category back to 'review'; bump it back
          // locally so the pick view stays mounted. Refetch so any questions
          // the job deleted before failing are purged from the client list —
          // without this, stale IDs stay visible and PATCH them → 404.
          setState("review");
          void refetchQuestions();
          return;
        }
        // First-time generation failed — show the persistent failure UI.
        raiseGenerationFailure(
          hostFailureCause({
            serverCause,
            fromTimeout: false,
            offline: false,
            fromRollback: true,
          }),
          typeof payload.attempt === "number"
            ? payload.attempt
            : currentGenerationAttemptRef.current,
        );
        setRegenerating(false);
      })
      .subscribe();
    return () => {
      cancelled = true;
      void supa.removeChannel(channel);
    };
    // Subscription lifetime is category-scoped; callbacks are stable.
  }, [categoryId, isCurrentTerminalAttempt, refetchAuditSummary, refetchQuestions, raiseGenerationFailure, clearSupersededFailure]);

  // Re-fetch on mount when we're already in review (covers reload during pick).
  useEffect(() => {
    if (initialState === "generating") {
      // Nothing to do — wait for the channel to fire.
      return;
    }
    const id = window.setTimeout(() => void refetchQuestions(), 0);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Safety net for in-place regenerates: if the `done` broadcast is missed
  // (Realtime flakiness), poll the DB every 5 s while `regenerating` is true.
  // useGenerationStatus only watches state==='generating', which never fires
  // for rerolls — this fills that gap. Once the DB confirms 'review'/'ready',
  // refetch so stale (possibly deleted) question IDs are purged from the list.
  useEffect(() => {
    if (!regenerating) return;
    const supa = getSupabaseBrowser();
    let cancelled = false;
    const interval = window.setInterval(async () => {
      const { data } = await supa
        .from("categories")
        .select("state")
        .eq("id", categoryId)
        .maybeSingle();
      if (cancelled) return;
      const dbState = (data as { state?: string } | null)?.state;
      if (dbState === "review" || dbState === "ready") {
        void refetchQuestions();
        void refetchAuditSummary();
        setRegenerating(false);
      }
    }, 5_000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [regenerating, categoryId, refetchQuestions, refetchAuditSummary]);

  // ── safety net: timeout + DB-polling fallback for the broadcast ──────
  const watchStatus = useGenerationStatus({
    categoryId,
    state,
    loadedCount: questions.length,
    // Idle-based: only fires after this many ms with no heartbeat AND no
    // question landed. The server heartbeats every ~12s while writing/checking,
    // so a healthy slow run stays armed; a dead worker still surfaces.
    lastActivityAt,
    timeoutMs: GENERATION_STALL_TIMEOUT_MS,
    pollIntervalMs: 5_000,
    offlineRef,
  });

  // A fresh build (first load into 'generating', a retry, a regenerate from
  // draft) starts its own clock and forgets the previous attempt's counts.
  const prevStateRef = useRef<CategoryRow["state"] | null>(null);
  useEffect(() => {
    const prev = prevStateRef.current;
    prevStateRef.current = state;
    if (state !== "generating" || prev === null || prev === "generating") return;
    startFreshBuild();
  }, [state, startFreshBuild]);

  // The polled job row is the fallback sign of life (e.g. after a reload,
  // before any broadcast). Only a heartbeat that MOVED counts, measured on
  // the local clock; the first one seen uses its own time (capped at now).
  const polledProgress =
    watchStatus.kind === "progress" || watchStatus.kind === "needs-attention"
      ? watchStatus.progress
      : null;
  const polledHeartbeatAt = polledProgress?.heartbeatAt ?? null;
  useEffect(() => {
    if (!polledHeartbeatAt) return;
    const prev = lastHeartbeatSeenRef.current;
    if (prev === polledHeartbeatAt) return;
    lastHeartbeatSeenRef.current = polledHeartbeatAt;
    const nowMs = Date.now();
    const seenAt =
      prev === null
        ? Math.min(nowMs, Date.parse(polledHeartbeatAt) || 0)
        : nowMs;
    if (seenAt > 0) setLastSignalAt((cur) => Math.max(cur ?? 0, seenAt));
  }, [polledHeartbeatAt]);

  useEffect(() => {
    if (
      (watchStatus.kind === "progress" || watchStatus.kind === "needs-attention") &&
      watchStatus.progress.attempt > currentGenerationAttemptRef.current
    ) {
      currentGenerationAttemptRef.current = watchStatus.progress.attempt;
    }
    if (watchStatus.kind === "progress") {
      // The job is alive (fresh heartbeat, not stopped). If an older attempt's
      // failure is still on screen, drop it: the build is healthy.
      clearSupersededFailure(watchStatus.progress.attempt);
    }
    if (watchStatus.kind === "completed") {
      const id = window.setTimeout(() => {
        setFailureCause(null);
        setGenPhase(null);
        setLiveCounts(null);
        setState(watchStatus.state);
        setRegenerating(false);
        void refetchQuestions();
        void refetchAuditSummary();
      }, 0);
      return () => window.clearTimeout(id);
    }
    if (watchStatus.kind === "needs-attention") {
      if (
        shouldAutoResumeGeneration(watchStatus.progress) &&
        !autoResumedAttemptsRef.current.has(watchStatus.progress.attempt)
      ) {
        autoResumedAttemptsRef.current.add(watchStatus.progress.attempt);
        const id = window.setTimeout(() => {
          void handleRetryGeneration({
            auto: true,
            saved: watchStatus.progress.certifiedCount,
          });
        }, 0);
        return () => window.clearTimeout(id);
      }
      const id = window.setTimeout(() => {
        // The job row's recorded cause; an older row without one reads as
        // "the AI stopped".
        raiseGenerationFailure(
          watchStatus.progress.failureCause ?? "ai_stopped",
          watchStatus.progress.attempt,
        );
        setGenPhase("needs_attention");
      }, 0);
      return () => window.clearTimeout(id);
    }
    const nextCause: HostFailureCause | null =
      watchStatus.kind === "timeout" && !failureCause
        ? hostFailureCause({
            serverCause: null,
            fromTimeout: true,
            offline: watchStatus.offline || looksOffline(offlineRef),
            fromRollback: false,
          })
        : watchStatus.kind === "rolled-back" && !failureCause
          ? hostFailureCause({
              serverCause: null,
              fromTimeout: false,
              offline: false,
              fromRollback: true,
            })
          : null;
    if (!nextCause) return;
    const id = window.setTimeout(() => {
      raiseGenerationFailure(nextCause);
      setState("draft");
    }, 0);
    return () => window.clearTimeout(id);
    // `watchStatus` is the state-machine input. Retry/refetch callbacks are
    // intentionally invoked from the queued transition without rearming it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watchStatus]);

  // ── silence guard ────────────────────────────────────────────────────
  // The calm "Still building your questions…" text rests on the last job row
  // we managed to read. If that row later goes missing or unreadable, or the
  // worker goes quiet, the status hook keeps its last "progress" value and
  // nothing would ever bring the real paused screen back. So: every sign of
  // life (a fresh, non-stale job row on a poll, or a broadcast) restarts a
  // timer; if it runs out, raise the paused screen. A healthy attempt keeps
  // restarting it. "Alive" is the same notion as the job row's own check
  // (heartbeat within the last 90 seconds): a stale row is already reported
  // as needs-attention by the status hook, never as progress.
  const silenceFailureRef = useRef(false);
  useEffect(() => {
    if (watchStatus.kind !== "progress" || state !== "generating") return;
    // A new sign of life after a silence alarm means the build is back.
    const wasSilent = silenceFailureRef.current;
    silenceFailureRef.current = false;
    const clearId = wasSilent
      ? window.setTimeout(() => setFailureCause(null), 0)
      : null;
    if (watchStatus.progress.ready) {
      return () => {
        if (clearId !== null) window.clearTimeout(clearId);
      };
    }
    const attempt = watchStatus.progress.attempt;
    const id = window.setTimeout(() => {
      silenceFailureRef.current = true;
      // Offline is read when the alarm fires, not when it was armed.
      raiseGenerationFailure(
        hostFailureCause({
          serverCause: null,
          fromTimeout: true,
          offline: looksOffline(offlineRef),
          fromRollback: false,
        }),
        attempt,
      );
    }, GENERATION_SILENCE_LIMIT_MS);
    return () => {
      window.clearTimeout(id);
      if (clearId !== null) window.clearTimeout(clearId);
    };
  }, [watchStatus, lastActivityAt, state, raiseGenerationFailure]);

  // ── pick toggling ────────────────────────────────────────────────────
  function togglePick(questionId: string) {
    const wasPicked = pickedIds.has(questionId);
    // Enforce the 7-pick cap before touching state so we only persist
    // toggles that actually happen (avoids a PATCH for a blocked add).
    if (!wasPicked && pickedIds.size >= 7) return;
    setPickedIds((prev) => {
      const next = new Set(prev);
      if (wasPicked) {
        next.delete(questionId);
      } else {
        next.add(questionId);
      }
      return next;
    });
    // Persist the pick so it survives a page refresh. The UI updated
    // optimistically above; on a failed write (e.g. the row was rerolled away
    // → 404) silently resync rather than swallow it — refetchQuestions keeps
    // the host's still-valid picks (mergePickedAfterRefetch) and drops the
    // dead one, so the board can't drift out of sync with the DB.
    void fetch(`/api/questions/${questionId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isPicked: !wasPicked }),
    })
      .then((res) => {
        if (!res.ok) void refetchQuestions();
      })
      .catch(() => {
        void refetchQuestions();
      });
  }

  // ── lock category (POST /api/categories/[id]/pick) ───────────────────
  async function handleLock(
    assignments: Array<{ id: string; pointValue: number }>,
  ) {
    // Recovery is deliberately a separate click. The assignments passed to
    // this invocation were computed from the stale render, so they must never
    // be reused even after the canonical read succeeds.
    if (boardSyncRequiredRef.current) {
      setLocking(true);
      setError(null);
      try {
        await reconcileBoardAuthoritatively();
        setError(
          "Your board was refreshed from the saved edit. Review it, then press Lock again.",
        );
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "The board could not refresh. Try Lock again when you are connected.",
        );
      } finally {
        setLocking(false);
      }
      return;
    }
    if (
      pickedIds.size !== 7 ||
      assignments.length !== 7 ||
      assignments.some((assignment) => !pickedIds.has(assignment.id))
    ) return;
    setLocking(true);
    setError(null);
    try {
      const res = await fetch(`/api/categories/${categoryId}/pick`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assignments }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        // A stale picked id — a pick a reroll deleted before the client
        // refetched — makes the server reject the whole set with a raw count
        // ("found 6"). Resync so the dead id is purged from the board, and
        // show a re-pick instruction instead of the Postgres-adjacent string.
        void refetchQuestions();
        throw new Error(explainLockFailure(res.status, body.error));
      }
      router.push(`/host/setup/${nightId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not lock the category.");
      setLocking(false);
    }
  }

  // ── reorder board (POST /api/categories/[id]/reorder) ────────────────
  // The host dragged the YOUR BOARD sidebar. Optimistically stamp the new
  // point_values onto local state so the board re-renders in the new order
  // immediately, then persist. On failure, revert to the pre-drag snapshot
  // and refetch so the UI reconciles with the DB. No broadcast: picks/edits
  // during setup aren't pushed to players — the board isn't shown until the
  // game runs.
  async function handleReorder(
    assignments: Array<{ id: string; pointValue: number }>,
  ) {
    const snapshot = questions;
    const byId = new Map(assignments.map((a) => [a.id, a.pointValue]));
    setQuestions((cur) =>
      cur.map((q) => {
        const pv = byId.get(q.id);
        return pv === undefined
          ? q
          : { ...q, point_value: pv as QuestionRow["point_value"] };
      }),
    );
    setError(null);
    try {
      const res = await fetch(`/api/categories/${categoryId}/reorder`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assignments }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? "could not save the new order");
      }
    } catch (err) {
      setQuestions(snapshot);
      setError(
        err instanceof Error ? err.message : "Could not save the new order.",
      );
      void refetchQuestions();
    }
  }

  // ── regenerate / flavor tweaks ───────────────────────────────────────
  // When the host already has 20 candidates loaded and taps "↻ Another 20",
  // we stay on the pick screen — the server just appends 20 fresh rows to
  // the same category, the broadcast handler refetches, and the picks the
  // host has already made stay highlighted. Without `regenerating` here
  // the state flip to 'generating' would swap the whole screen out for
  // HostGenLoading and the host would lose sight of her picks.
  async function handleRegenerate(input: {
    difficulty: DifficultyTarget;
    flavor: string[];
  }) {
    setDifficulty(input.difficulty);
    setFlavor(input.flavor);
    setError(null);
    const isInPlaceRegenerate = state === "review" || state === "ready";
    if (isInPlaceRegenerate) {
      setAuditSummary(null);
      setRegenerating(true);
    }
    // A start that failed. The route's error text (raw database messages)
    // and the browser's network error are never shown: the host sees the
    // approved copy for "your internet dropped" or "the AI stopped".
    const startFailed = (cause: HostFailureCause) => {
      if (isInPlaceRegenerate) {
        const copy = generationFailureCopy({
          cause,
          topic: categoryName,
          found: durableProgress?.certifiedCount ?? 0,
        });
        setError([copy.headline, ...copy.lines].join(" "));
        setRegenerating(false);
      } else {
        raiseGenerationFailure(cause);
      }
    };
    try {
      const res = await fetch(`/api/categories/${categoryId}/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          difficulty: input.difficulty,
          flavor: input.flavor.length > 0 ? input.flavor : undefined,
          // On an in-place reroll, tell the server which picks to keep so it
          // can swap out the rest and avoid repeats. First-gen sends nothing.
          keptIds: isInPlaceRegenerate ? Array.from(pickedIds) : undefined,
        }),
      });
      if (!res.ok && res.status !== 202 && res.status !== 409) {
        // The server answered, so the internet is up: the build didn't start.
        startFailed("ai_stopped");
        return;
      }
      if (res.status === 202) {
        const body = (await res.json().catch(() => ({}))) as { attempt?: number };
        if (typeof body.attempt === "number") {
          currentGenerationAttemptRef.current = Math.max(
            currentGenerationAttemptRef.current,
            body.attempt,
          );
        }
      }
      if (res.status === 202 && !isInPlaceRegenerate) {
        // First-time generation (category was in 'draft') — show the
        // loading screen the way we did before.
        setState("generating");
      }
    } catch {
      startFailed(
        hostFailureCause({
          serverCause: null,
          fromTimeout: true,
          offline: looksOffline(offlineRef),
          fromRollback: false,
        }),
      );
    }
  }

  // ── edit (PATCH /api/questions/[id]) ─────────────────────────────────
  // `persistEdit` is the raw save call — shared by the "Save · this
  // question" button AND by the Swap-image hand-off. The latter MUST save
  // first; without it, `HostGenEdit`'s local form state evaporates when
  // the swap modal mounts and the host's text/options/correct-mark/point
  // edits never reach the DB. Returns the updated row on success, null
  // on failure (error already surfaced to the modal).
  async function persistEdit(
    values: HostGenEditValues,
    questionId: string,
  ): Promise<QuestionRow | null> {
    setSavingEdit(true);
    setError(null);
    try {
      // A Save retry is also a recovery boundary. Do not send another PATCH
      // until the previous successful slot mutation has been reconciled.
      if (boardSyncRequiredRef.current) {
        await reconcileBoardAuthoritatively();
      }
      // Snapshot the slot before the save: if it changes, the server's
      // swap_point_value RPC may have displaced whatever row held the target
      // slot (a second row we never saw change), so we must refetch to keep the
      // board preview from drifting (two cards rendered at the same value).
      const previousPointValue =
        questions.find((q) => q.id === questionId)?.point_value ?? null;
      const res = await fetch(`/api/questions/${questionId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: values.prompt,
          options: values.options,
          correctIndex: values.correctIndex,
          // Empty → null, which CLEARS the row's blurb. Omitting the key
          // instead would leave the previous question's fun fact attached to
          // freshly rewritten text — the 2026-07-29 bug this fixes.
          factBlurb: values.factBlurb.trim() || null,
          pointValue: values.pointValue,
        }),
      });
      if (res.status === 404) {
        throw new Error(
          "This question was replaced by a regeneration — close this panel and pick a fresh one.",
        );
      }
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(explainQuestionSaveError(body.error ?? "could not save edit"));
      }
      const { question } = (await res.json()) as { question: QuestionRow };
      setQuestions((prev) => prev.map((q) => (q.id === question.id ? question : q)));
      if (pointValueChanged(previousPointValue, question.point_value)) {
        boardSyncRequiredRef.current = true;
        setBoardSyncRequired(true);
        await reconcileBoardAuthoritatively();
      }
      return question;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
      return null;
    } finally {
      setSavingEdit(false);
    }
  }

  /** Ask the server to rewrite the fun fact for the question as it now reads,
   *  then fold the saved row back into local state so the host sees it. */
  async function rewriteFactBlurb(questionId: string): Promise<boolean> {
    setRewritingFact(true);
    try {
      const res = await fetch(`/api/questions/${questionId}/fact-blurb`, {
        method: "POST",
      });
      if (!res.ok) {
        // Non-fatal by design: her edit is already saved and the stale fact
        // already cleared, so the question simply has no fun fact. Say so
        // plainly rather than failing the save she already completed.
        setError(
          "Saved — but the fun fact couldn't be rewritten. Type one yourself, or try Rewrite again.",
        );
        return false;
      }
      const { question, blurb } = (await res.json()) as {
        question: QuestionRow;
        blurb?: string | null;
      };
      setQuestions((prev) =>
        prev.map((q) => (q.id === question.id ? question : q)),
      );
      // The route answers 200 with `blurb: null` when the AI gave back
      // nothing usable; it saves the question with no fun fact. Say so —
      // otherwise the box just goes empty and the button looks broken.
      if (!blurb || !blurb.trim()) {
        setError(
          "We couldn't write a fun fact for this question. Type one yourself, or try Rewrite again.",
        );
        return false;
      }
      return true;
    } catch {
      setError(
        "Saved — but the fun fact couldn't be rewritten. Type one yourself, or try Rewrite again.",
      );
      return false;
    } finally {
      setRewritingFact(false);
    }
  }

  async function handleSaveEdit(values: HostGenEditValues) {
    if (modal.kind !== "edit") return;
    const questionId = modal.questionId;
    const before = questions.find((q) => q.id === questionId);

    // The host should never have to retype the fun fact just because she
    // rewrote the question. If she left the fact alone and the question now
    // asks something different, the old fact is wrong — so we CLEAR it as
    // part of this save (a wrong fact read aloud is the bug; an empty one is
    // merely quiet) and then have Claude write one that matches.
    const shouldRewriteFact =
      !!before &&
      shouldRewriteFactBlurb({
        next: { ...values, options: values.options },
        before: {
          prompt: before.prompt,
          options: (before.options ?? []) as string[],
          correctIndex: before.correct_index,
          factBlurb: before.fact_blurb,
        },
      });

    const saved = await persistEdit(
      shouldRewriteFact ? { ...values, factBlurb: "" } : values,
      questionId,
    );
    if (!saved) return;
    setModal({ kind: "none" });
    if (shouldRewriteFact) await rewriteFactBlurb(questionId);
  }

  async function handleSaveEditAndOpenSwap(values: HostGenEditValues) {
    if (modal.kind !== "edit") return;
    const questionId = modal.questionId;
    const saved = await persistEdit(values, questionId);
    // openSwap, not a bare modal switch: it is what loads the library
    // photos. Without it this screen offered only "Upload your own".
    if (saved) void openSwap(questionId);
  }

  /** "Rewrite to match" inside the edit panel. Saves first — the route reads
   *  the question from the database, so unsaved text in the form would
   *  otherwise produce a fact for the OLD wording. Same reason
   *  `onSwapImage` persists before handing off. */
  async function handleRewriteFact(values: HostGenEditValues) {
    if (modal.kind !== "edit") return;
    const questionId = modal.questionId;
    const before = questions.find((q) => q.id === questionId);
    // If she changed what the question asks, the fun fact on screen was
    // written for the OLD question. Clear it in this save, exactly as Save
    // does, so a failed or slow rewrite leaves no fun fact rather than the
    // old one (2026-11-07: a Planes, Trains and Automobiles fact under her
    // new Free Birds question). If the question didn't change, the current
    // fact is still true, so it stays until the new one arrives.
    const meaningChanged =
      !!before &&
      questionMeaningChanged(values, {
        prompt: before.prompt,
        options: (before.options ?? []) as string[],
        correctIndex: before.correct_index,
      });
    const saved = await persistEdit(
      meaningChanged ? { ...values, factBlurb: "" } : values,
      questionId,
    );
    if (!saved) return;
    await rewriteFactBlurb(questionId);
  }

  // ── photo swap (GET /api/questions/[id]/photos + PATCH photo) ───────
  /**
   * Translate a Pexels failure status into a host-actionable inline
   * message. The host doesn't care about HTTP codes — she needs to know
   * "wait a bit and retry" vs "no results — type your own description."
   */
  function explainPhotoLookupFailure(
    rawMessage: string | undefined,
    status: number,
  ) {
    if (status === 503) {
      return "Pexels is being slow right now. Wait a few seconds and try again, or upload your own photo instead.";
    }
    if (status === 401 || status === 403) {
      return "Image search isn't reachable from your account. Upload a photo instead.";
    }
    if (status >= 500 || status === 0) {
      return "Image search hit a hiccup. Retry, or upload your own photo.";
    }
    return rawMessage?.trim()
      ? rawMessage
      : "Couldn't load alternative photos. Try again or upload your own.";
  }

  async function openSwap(questionId: string) {
    const seq = ++photoLookupSeqRef.current;
    const isCurrent = () => photoLookupSeqRef.current === seq;
    setModal({ kind: "swap", questionId });
    setPhotoCandidates([]);
    setPhotoCandidatesFor(questionId);
    setPhotoLookupError(null);
    setPhotosLoading(true);
    // A slow library must not leave "Finding photos…" up for a minute.
    // After 8 seconds give up, say so, and offer Try again; Upload your
    // own and No image stay usable the whole time.
    photoLookupAbortRef.current?.abort();
    const controller = new AbortController();
    photoLookupAbortRef.current = controller;
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, PHOTO_LOOKUP_TIMEOUT_MS);
    try {
      const res = await fetch(`/api/questions/${questionId}/photos`, {
        signal: controller.signal,
      });
      if (!isCurrent()) return;
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        if (!isCurrent()) return;
        setPhotoLookupError(explainPhotoLookupFailure(body.error, res.status));
        return;
      }
      interface PexelsPhoto {
        id: number;
        src?: { large?: string; medium?: string };
        photographer?: string;
      }
      const body = (await res.json()) as { photos?: PexelsPhoto[] };
      if (!isCurrent()) return;
      const candidates: HostGenPhotoCandidate[] = (body.photos ?? []).map((p) => ({
        id: String(p.id),
        url: p.src?.large ?? p.src?.medium ?? "",
        attribution: p.photographer,
      }));
      if (candidates.length === 0) {
        setPhotoLookupError(
          "Pexels didn't find any matches for this question. Upload your own photo or skip the image.",
        );
        return;
      }
      setPhotoCandidates(candidates);
    } catch (err) {
      if (!isCurrent()) return;
      if (timedOut) {
        setPhotoLookupError(
          "The photo library is taking too long to answer. Tap Try again, or upload your own photo.",
        );
        return;
      }
      setPhotoLookupError(
        explainPhotoLookupFailure(
          err instanceof Error ? err.message : undefined,
          0,
        ),
      );
    } finally {
      clearTimeout(timer);
      if (photoLookupAbortRef.current === controller) {
        photoLookupAbortRef.current = null;
      }
      if (isCurrent()) setPhotosLoading(false);
    }
  }

  async function handleChoosePhoto(candidate: HostGenPhotoCandidate) {
    if (modal.kind !== "swap") return;
    setSavingPhoto(true);
    setError(null);
    try {
      const res = await fetch(`/api/questions/${modal.questionId}/photo`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: candidate.url,
          attribution: candidate.attribution,
          source: "pexels",
        }),
      });
      if (!res.ok) {
        // A 404 means the question was rerolled away; a 409 means another
        // image choice won the CAS. Close and resync either way so the host
        // reviews the authoritative row before trying another change.
        if (res.status === 404 || res.status === 409) {
          setModal({ kind: "none" });
          void refetchQuestions();
        }
        throw new Error(explainPhotoSaveFailure(res.status));
      }
      const { question } = (await res.json()) as { question: Partial<QuestionRow> };
      setQuestions((prev) =>
        prev.map((q) => (q.id === modal.questionId ? { ...q, ...question } : q)),
      );
      setModal({ kind: "none" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not swap photo.");
    } finally {
      setSavingPhoto(false);
    }
  }

  async function handleClearPhoto() {
    if (modal.kind !== "swap") return;
    const questionId = modal.questionId;
    setSavingPhoto(true);
    setError(null);
    try {
      const res = await fetch(`/api/questions/${questionId}/photo`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (!res.ok) {
        if (res.status === 404 || res.status === 409) {
          setModal({ kind: "none" });
          void refetchQuestions();
        }
        throw new Error(explainPhotoSaveFailure(res.status));
      }
      const { question } = (await res.json()) as {
        question: Partial<QuestionRow>;
      };
      setQuestions((prev) =>
        prev.map((row) =>
          row.id === questionId ? { ...row, ...question } : row,
        ),
      );
      setModal({ kind: "none" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove photo.");
    } finally {
      setSavingPhoto(false);
    }
  }

  // ── photo upload (POST /api/images/upload) ───────────────────────────
  // The upload error→message mapping (Storage codes + a deleted-question 404)
  // lives in lib/host/pickFlowMessages so it's unit-tested.

  async function handleUploadFile(file: File) {
    if (modal.kind !== "upload") return;
    setUploadFilename(file.name);
    setUploadState("uploading");
    setError(null);
    setUploadError(null);
    // Client-side belt: catch the obvious too-large file BEFORE we burn
    // a round-trip. The server enforces this too.
    if (file.size > 10 * 1024 * 1024) {
      setUploadError(
        "That file is over 10 MB. Try a smaller export or compress it first.",
      );
      setUploadState("idle");
      setUploadFilename(undefined);
      return;
    }
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("questionId", modal.questionId);
      const res = await fetch("/api/images/upload", {
        method: "POST",
        body: form,
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        // A reroll (404) or a newer image choice (409) requires a resync. The
        // upload panel is closing, so surface recovery on the top-level toast.
        if (res.status === 404 || res.status === 409) {
          setModal({ kind: "none" });
          void refetchQuestions();
          setError(explainUploadFailure(body.error, res.status));
          return;
        }
        setUploadError(explainUploadFailure(body.error, res.status));
        return;
      }
      const { question } = (await res.json()) as { question: Partial<QuestionRow> };
      setQuestions((prev) =>
        prev.map((q) => (q.id === modal.questionId ? { ...q, ...question } : q)),
      );
      setModal({ kind: "none" });
    } catch (err) {
      // Network-layer failure (fetch rejected). Treat as a transient.
      setUploadError(
        explainUploadFailure(
          err instanceof Error ? err.message : undefined,
          0,
        ),
      );
    } finally {
      setUploadState("idle");
      setUploadFilename(undefined);
    }
  }

  // ── recovery: retry generation or bail to manual entry ───────────────
  async function handleRetryGeneration(opts?: {
    /** Started by the screen itself, not the host's Retry tap. */
    auto?: boolean;
    /** Checked questions the paused attempt had saved, when known. */
    saved?: number;
  }) {
    setRetrying(true);
    setFailureCause(null);
    try {
      const res = await fetch(`/api/categories/${categoryId}/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          difficulty,
          flavor: flavor.length > 0 ? flavor : undefined,
        }),
      });
      if (res.status === 409) {
        // Still paused on the server: the AI stopped, try again later.
        raiseGenerationFailure("ai_stopped");
        return;
      }
      if (!res.ok && res.status !== 202) {
        const body = (await res.json().catch(() => ({}))) as { error?: unknown };
        raiseGenerationFailure(
          hostFailureCause({
            serverCause: parseHostServerCause(body.error),
            fromTimeout: false,
            offline: false,
            fromRollback: true,
          }),
        );
        return;
      }
      if (res.status === 202) {
        const body = (await res.json().catch(() => ({}))) as { attempt?: number };
        if (typeof body.attempt === "number") {
          currentGenerationAttemptRef.current = Math.max(
            currentGenerationAttemptRef.current,
            body.attempt,
          );
        }
        if (typeof body.attempt === "number" && typeof opts?.saved === "number") {
          setResumedAttempt({ attempt: body.attempt, saved: opts.saved });
        }
        startFreshBuild({ keepClock: opts?.auto === true });
        setState("generating");
      }
    } catch {
      // The request never reached the server. Its error text is never shown;
      // offline reads as "your internet dropped", otherwise "the AI stopped".
      raiseGenerationFailure(
        hostFailureCause({
          serverCause: null,
          fromTimeout: true,
          offline: looksOffline(offlineRef),
          fromRollback: false,
        }),
      );
    } finally {
      setRetrying(false);
    }
  }

  function handleEnterManually() {
    router.push(
      `/host/setup/${nightId}/pick/${categoryId}/manual`,
    );
  }

  // Keep the questions the paused build already made and type only the rest.
  function handleKeep() {
    router.push(
      `/host/setup/${nightId}/pick/${categoryId}/manual?keep=1`,
    );
  }

  // ── rename (PATCH /api/categories/[id]) ─────────────────────────────
  // Renaming is allowed in any state — draft, generating, review, ready.
  // The mutation only touches `categories.name`; `categories.topic` (the
  // original Claude prompt) is preserved server-side.
  const handleRename = useCallback(
    async (next: string): Promise<void> => {
      setRenaming(true);
      setError(null);
      try {
        const res = await fetch(`/api/categories/${categoryId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: next }),
        });
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(body.error ?? "could not rename category");
        }
        const { category } = (await res.json()) as {
          category: { id: string; name: string };
        };
        setCategoryName(category.name);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Could not rename.";
        setError(msg);
        // Re-throw so the inline editor knows the commit failed and can
        // keep the input open + restore focus with the unsaved value.
        throw err;
      } finally {
        setRenaming(false);
      }
    },
    [categoryId],
  );

  const durableProgress =
    watchStatus.kind === "progress" || watchStatus.kind === "needs-attention"
      ? watchStatus.progress
      : null;
  const durableCertified = durableProgress?.certifiedCount ?? 0;
  useEffect(() => {
    categoryNameRef.current = categoryName;
    certifiedRef.current = durableCertified;
  }, [categoryName, durableCertified]);
  // Only a job that is truly stopped gets the "paused" screen. A newer attempt
  // that is alive (the server auto-restarts a stopped job) hides the old
  // attempt's message right away, without waiting for the next effect pass.
  const failureSuperseded =
    watchStatus.kind === "progress" && watchStatus.progress.attempt > failureAttempt;
  const showGenerationFailure =
    failureCause !== null &&
    !failureSuperseded &&
    state !== "review" &&
    state !== "ready";
  const autoResumeLoading =
    durableProgress !== null &&
    shouldAutoResumeGeneration(durableProgress) &&
    autoResumedAttemptsRef.current.has(durableProgress.attempt) &&
    failureCause === null;
  // Same words as the tracker's headline once the new attempt reports, so
  // the line doesn't change its story at the handoff.
  const autoResumeStatusLine = autoResumeLoading
    ? durableProgress!.certifiedCount === 0
      ? `Starting over after a pause. ${durableProgress!.remainingCount} still needed`
      : `Picking up after a pause: ${durableProgress!.certifiedCount} saved, ${durableProgress!.remainingCount} still needed`
    : null;

  // ── live tracker counts: broadcast first, polled job row as fallback ──
  // Right after Retry the poll can still return the old attempt's row
  // ("needs attention", old counts); ignore it until it catches up.
  const trackerDurable =
    durableProgress !== null &&
    durableProgress.attempt >= currentGenerationAttemptRef.current
      ? durableProgress
      : null;
  const currentLive =
    liveCounts && liveCounts.attempt >= (trackerDurable?.attempt ?? 0)
      ? liveCounts
      : null;
  const liveServerMs = currentLive ? Date.parse(currentLive.serverNow) : NaN;
  const durableServerMs = trackerDurable?.heartbeatAt
    ? Date.parse(trackerDurable.heartbeatAt)
    : NaN;
  const num = (n: unknown) =>
    typeof n === "number" && Number.isFinite(n) ? n : undefined;
  // Whichever source the server stamped more recently sets the phase. In the
  // same phase the counts only climb, so take the higher of the two.
  const durableIsNewer =
    trackerDurable !== null &&
    (currentLive === null ||
      (Number.isFinite(durableServerMs) &&
        (!Number.isFinite(liveServerMs) || durableServerMs > liveServerMs)));
  const trackerTarget =
    num(currentLive?.target) ?? num(trackerDurable?.targetCount) ?? 20;
  const trackerPhase: GenerationPhase =
    (durableIsNewer ? trackerDurable?.phase : currentLive?.phase) ??
    genPhase ??
    "queued";
  const samePhase =
    currentLive !== null &&
    trackerDurable !== null &&
    currentLive.phase === trackerDurable.phase;
  const pickCount = (live: unknown, durable: unknown) =>
    samePhase
      ? Math.max(num(live) ?? 0, num(durable) ?? 0)
      : ((durableIsNewer ? num(durable) : num(live)) ?? num(durable) ?? 0);
  const trackerWritten = pickCount(currentLive?.written, trackerDurable?.writtenCount);
  const serverCertified = pickCount(
    currentLive?.certified,
    trackerDurable?.certifiedCount,
  );
  // On a first run, cards only land once certified, so the card count is a
  // floor. But on an "Another 20" reroll the OLD cards stay until the single
  // swap at the end, so after a reload they'd read as "checking done 20/20"
  // while the new batch is still being written. Only trust the cards once
  // the server says this attempt has certified something.
  const trackerCertified =
    serverCertified >= 1 ? Math.max(serverCertified, questions.length) : 0;
  const trackerPhotos = Math.max(
    num(trackerDurable?.imageCount) ?? 0,
    serverCertified >= 1 ? questions.filter((q) => q.image_url).length : 0,
  );
  const sawRealCounts = currentLive !== null || trackerDurable !== null;
  useEffect(() => {
    if (joinedMidway !== null || !sawRealCounts) return;
    setJoinedMidway(
      trackerWritten > 2 ||
        trackerCertified > 0 ||
        (trackerPhase !== "queued" && trackerPhase !== "writing"),
    );
  }, [joinedMidway, sawRealCounts, trackerWritten, trackerCertified, trackerPhase]);
  // Did this screen see the current attempt write a full first batch before
  // anything passed? Then every later gap is questions that failed the
  // check. After a reload mid-resume it can't know (some were never
  // written), so the headline won't claim failures.
  const [fullRoundSeenAttempt, setFullRoundSeenAttempt] = useState<number | null>(null);
  const liveClean = num(currentLive?.clean);
  const sawFullFirstRound =
    (trackerPhase === "writing" || trackerPhase === "checking") &&
    trackerWritten >= trackerTarget &&
    serverCertified === 0 &&
    // A live update must confirm nothing is clean yet: on a reroll the
    // cards read 0 the whole way, so after a reload into a refill round the
    // polled row alone (written 20, certified 0) looked like round one.
    liveClean === 0;
  useEffect(() => {
    if (sawFullFirstRound) setFullRoundSeenAttempt(currentGenerationAttemptRef.current);
  }, [sawFullFirstRound]);
  const genProgress: HostGenProgress = {
    phase: trackerPhase,
    target: trackerTarget,
    written: trackerWritten,
    certified: trackerCertified,
    // The server's honest clean count (broadcast only). It only climbs within
    // an attempt, so a broadcast from the previous phase is still right.
    clean: num(currentLive?.clean),
    photos: trackerPhotos,
    // Pass counts only exist on the broadcast, and only mean anything while
    // that broadcast's phase is the one on screen.
    ...(currentLive && currentLive.phase === trackerPhase
      ? {
          checked: num(currentLive.checked),
          checkTotal: num(currentLive.checkTotal),
          // The server's own count of how many failed the round that last
          // finished. The screen never works this out itself.
          failedLastRound: num(currentLive.failedLastRound),
        }
      : {}),
    startedAt: buildStartedAt,
    joinedMidway: joinedMidway === true,
    lastSignalAt,
    ...(resumedAttempt &&
    resumedAttempt.attempt === currentGenerationAttemptRef.current
      ? { resumedWith: resumedAttempt.saved }
      : {}),
    // New engine only (the server sends it): "this can take a few minutes".
    ...(currentLive?.longWrite === true ? { longWrite: true } : {}),
    // Picks "Some failed the check" over "Writing N more"; never a number.
    failuresKnown:
      sawFullFirstRound || fullRoundSeenAttempt === currentGenerationAttemptRef.current,
  };

  // ── mapped data for the components ───────────────────────────────────
  const loadingList = useMemo<HostGenLoadingQuestion[]>(
    () =>
      questions
        .sort((a, b) => a.id.localeCompare(b.id))
        .map((q) => ({
          id: q.id,
          prompt: q.prompt,
          difficulty: q.difficulty,
          imageUrl: q.image_url,
        })),
    [questions],
  );
  const pickList = useMemo<HostGenPickQuestion[]>(
    () =>
      questions.map((q) => ({
        id: q.id,
        prompt: q.prompt,
        options: q.options,
        correctIndex: q.correct_index,
        difficulty: q.difficulty,
        // Surfaces any host-set point_value (from the Edit panel's
        // POINT VALUE picker) so YOUR BOARD respects it.
        pointValue: q.point_value,
        edited: q.source === "host-edit",
        imageUrl: q.image_url,
      })),
    [questions],
  );

  const editingQuestion =
    modal.kind === "edit" ? questions.find((q) => q.id === modal.questionId) ?? null : null;
  const swapQuestion =
    modal.kind === "swap" ? questions.find((q) => q.id === modal.questionId) ?? null : null;
  const uploadQuestion =
    modal.kind === "upload" ? questions.find((q) => q.id === modal.questionId) ?? null : null;
  // From a card: "N OF M" = that card's position in the grid she's looking
  // at. From the YOUR BOARD list the grid position means nothing to her, so
  // just "EDIT QUESTION".
  const editEyebrow =
    editingQuestion && modal.kind === "edit" && modal.from !== "board"
      ? editQuestionEyebrow(pickList.map((q) => q.id), editingQuestion.id)
      : undefined;

  return (
    <>
      {showGenerationFailure && !autoResumeLoading ? (
        <HostGenError
          themeKey={themeKey as ThemeKey}
          shellTitle={`questions · ${categoryName.toLowerCase()}`}
          topic={categoryName}
          copy={generationFailureCopy({
            cause: failureCause ?? "ai_stopped",
            topic: categoryName,
            found: durableProgress?.certifiedCount ?? 0,
          })}
          onRetry={() =>
            void handleRetryGeneration({
              saved:
                durableProgress?.phase === "needs_attention"
                  ? durableProgress.certifiedCount
                  : undefined,
            })
          }
          onEnterManually={handleEnterManually}
          onKeep={handleKeep}
          onBack={() => router.push(`/host/setup/${nightId}`)}
          isRetrying={retrying}
        />
      ) : state !== "review" && state !== "ready" && !regenerating ? (
        <HostGenLoading
          themeKey={themeKey as ThemeKey}
          shellTitle={`pulling questions · ${categoryName.toLowerCase()}`}
          topic={categoryName}
          loaded={loadingList}
          total={20}
          progress={genProgress}
          statusLine={
            autoResumeStatusLine ??
            (durableProgress?.phase === "needs_attention"
              ? durableProgress.statusLine
              : undefined)
          }
          onCancel={() => router.push(`/host/setup/${nightId}`)}
          onBack={() => router.push(`/host/setup/${nightId}`)}
        />
      ) : (
        <HostGenPick
          themeKey={themeKey as ThemeKey}
          shellTitle={`pick 7 · ${categoryName.toLowerCase()}`}
          topic={categoryName}
          questions={pickList}
          pickedIds={pickedIds}
          difficulty={difficulty}
          flavor={flavor}
          onTogglePick={togglePick}
          onEdit={(id, from) => setModal({ kind: "edit", questionId: id, from })}
          onSwapImage={(id) => void openSwap(id)}
          onReorder={handleReorder}
          onLock={handleLock}
          onRegenerate={handleRegenerate}
          onRename={handleRename}
          onBack={() => router.push(`/host/setup/${nightId}`)}
          isRenaming={renaming}
          isLocking={locking}
          isRegenerating={regenerating}
          auditSummary={auditSummary}
        />
      )}

      {editingQuestion && (
        <ModalOverlay onDismiss={() => setModal({ kind: "none" })}>
          <HostGenEdit
            themeKey={themeKey as ThemeKey}
            shellTitle={`edit · ${categoryName.toLowerCase()}`}
            topic={categoryName}
            eyebrow={editEyebrow}
            initial={{
              prompt: editingQuestion.prompt,
              options: editingQuestion.options,
              correctIndex: editingQuestion.correct_index,
              factBlurb: editingQuestion.fact_blurb ?? "",
              pointValue: editingQuestion.point_value,
            }}
            // Remount when the stored fun fact changes so the textarea
            // re-seeds from the row a rewrite just saved. Everything else in
            // the form was persisted immediately before that call, so nothing
            // is lost by re-seeding.
            key={`${editingQuestion.id}:${editingQuestion.fact_blurb ?? ""}`}
            imageSeed={editingQuestion.image_url ?? categoryTopic}
            imageUrl={editingQuestion.image_url}
            imageSource={editingQuestion.image_source}
            onSave={handleSaveEdit}
            onClose={() => setModal({ kind: "none" })}
            onSwapImage={handleSaveEditAndOpenSwap}
            onRewriteFact={handleRewriteFact}
            isSaving={savingEdit}
            isRewritingFact={rewritingFact}
          />
        </ModalOverlay>
      )}
      {swapQuestion && (
        <ModalOverlay onDismiss={() => setModal({ kind: "none" })}>
          <HostGenImageSwap
            themeKey={themeKey as ThemeKey}
            shellTitle={`image · ${categoryName.toLowerCase()}`}
            topic={categoryName}
            prompt={swapQuestion.prompt}
            pointValue={swapQuestion.point_value ?? swapQuestion.difficulty * 100}
            currentImageUrl={swapQuestion.image_url}
            candidates={
              photoCandidatesFor === swapQuestion.id ? photoCandidates : []
            }
            isLoadingCandidates={photosLoading}
            onChoose={handleChoosePhoto}
            onClear={handleClearPhoto}
            onOpenUpload={() => {
              setUploadError(null);
              setModal({ kind: "upload", questionId: swapQuestion.id });
            }}
            onBack={() => setModal({ kind: "none" })}
            isSaving={savingPhoto}
            errorMessage={photoLookupError}
            onErrorRetry={() => void openSwap(swapQuestion.id)}
          />
        </ModalOverlay>
      )}
      {uploadQuestion && (
        <ModalOverlay onDismiss={() => setModal({ kind: "none" })}>
          <HostGenImageUpload
            themeKey={themeKey as ThemeKey}
            shellTitle={`upload · ${categoryName.toLowerCase()}`}
            topic={categoryName}
            prompt={uploadQuestion.prompt}
            state={uploadState}
            uploadFilename={uploadFilename}
            onFileChosen={(file) => void handleUploadFile(file)}
            onBack={() => {
              setUploadError(null);
              // Same question's library photos already loaded: go straight
              // back to them. Otherwise look them up.
              if (photoCandidatesFor === uploadQuestion.id) {
                setModal({ kind: "swap", questionId: uploadQuestion.id });
              } else {
                void openSwap(uploadQuestion.id);
              }
            }}
            errorMessage={uploadError}
            onErrorRetry={() => setUploadError(null)}
          />
        </ModalOverlay>
      )}

      {boardSyncRequired && (
        <div
          role="status"
          data-testid="host-board-sync-required"
          style={{
            // Phone: above the pinned Lock bar, not on top of it.
            position: "fixed",
            left: 20,
            bottom: phoneLayout ? PICK_LOCK_PHONE_BOTTOM : 20,
            zIndex: 60,
            padding: "10px 14px",
            borderRadius: 10,
            background: "rgba(123,82,20,.96)",
            color: "#FFF",
            fontFamily: "var(--font-sans)",
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          Saved edit needs a board refresh before Lock.
        </div>
      )}

      {error && (
        <div
          role="alert"
          style={{
            // Above the Lock button: the phone's pinned bar, or the desktop
            // sidebar foot (same bottom-right corner as this toast).
            position: "fixed",
            right: 20,
            bottom: phoneLayout ? PICK_LOCK_PHONE_BOTTOM : PICK_LOCK_DESKTOP_CLEARANCE,
            zIndex: 60,
            padding: "12px 16px",
            borderRadius: 10,
            background: "rgba(156,47,47,.95)",
            color: "#FFF",
            fontFamily: "var(--font-sans)",
            fontSize: 13,
            fontWeight: 500,
            display: "flex",
            gap: 12,
            alignItems: "center",
          }}
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            style={{
              background: "transparent",
              color: "#FFF",
              border: "1px solid rgba(255,255,255,.4)",
              padding: "4px 10px",
              borderRadius: 6,
              fontSize: 11,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Dismiss
          </button>
        </div>
      )}
    </>
  );
}

function ModalOverlay({
  children,
  onDismiss,
}: {
  children: React.ReactNode;
  onDismiss: () => void;
}) {
  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 50,
        background: "rgba(0,0,0,.55)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onDismiss();
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 1400,
          maxHeight: "90vh",
          background: "var(--paper)",
          borderRadius: 16,
          overflow: "auto",
          boxShadow: "0 40px 80px -20px rgba(0,0,0,.6)",
        }}
      >
        {children}
      </div>
    </div>
  );
}
