// @vitest-environment node
import { describe, expect, it } from "vitest";
import Anthropic from "@anthropic-ai/sdk";
import {
  GenerationSaveError,
  NotEnoughQuestionsError,
  WriterTimeCapError,
  handleGenerationJobFailure,
  type GenerationFailureCause,
} from "@/lib/ai/generation-failure";
import {
  createQuestionGenerationReportAccumulator,
  type QuestionGenerationReportContext,
  type QuestionGenerationReportInsert,
  type QuestionGenerationReportJson,
} from "@/lib/ai/question-generation-report";

const H = new Headers();
const NOW = new Date("2026-12-06T12:00:00.000Z");

const reportContext: QuestionGenerationReportContext = {
  categoryId: "cat-1",
  gameId: "game-1",
  nightId: "night-1",
  hostId: "host-1",
  categoryName: "Sample",
  topic: "Sample topic",
  mode: "initial",
};

function fakeDeps(opts: { persistRejects?: boolean; failJobApplied?: boolean } = {}) {
  const calls = {
    persistReport: [] as QuestionGenerationReportInsert[],
    failJob: [] as Array<{
      categoryId: string;
      attempt: number;
      restoreState: "review" | null;
      error: string;
    }>,
    broadcast: [] as Array<{ serverNow: string; attempt: number; error: string; cause: string }>,
    log: [] as string[],
    order: [] as string[],
  };
  const deps = {
    persistReport: async (insert: QuestionGenerationReportInsert) => {
      calls.order.push("persistReport");
      calls.persistReport.push(insert);
      if (opts.persistRejects) throw new Error("db down");
    },
    failJob: async (input: (typeof calls.failJob)[number]) => {
      calls.order.push("failJob");
      calls.failJob.push(input);
      return opts.failJobApplied ?? true;
    },
    broadcast: async (payload: (typeof calls.broadcast)[number]) => {
      calls.order.push("broadcast");
      calls.broadcast.push(payload);
    },
    log: (line: string) => {
      calls.log.push(line);
    },
    now: () => NOW,
  };
  return { deps, calls };
}

function newReport() {
  return createQuestionGenerationReportAccumulator({ requestedCount: 20, verifyPasses: 2 });
}

const CASES: Array<[GenerationFailureCause, unknown]> = [
  ["not_enough_good_questions", new NotEnoughQuestionsError(4)],
  ["ai_busy", new Anthropic.RateLimitError(429, {}, "x", H)],
  ["ai_stopped", new WriterTimeCapError("x")],
  ["save_failed", new GenerationSaveError("x")],
  ["unknown", new Error("x")],
];

describe("handleGenerationJobFailure", () => {
  for (const [cause, err] of CASES) {
    it(`${cause}: records a failed report with the cause and fails the job with the code`, async () => {
      const { deps, calls } = fakeDeps();
      await handleGenerationJobFailure(deps, {
        err,
        categoryId: "cat-1",
        attempt: 3,
        isReroll: false,
        report: newReport(),
        reportContext,
      });

      expect(calls.persistReport).toHaveLength(1);
      const insert = calls.persistReport[0]!;
      expect(insert.status).toBe("failed");
      const reportJson = insert.report as unknown as QuestionGenerationReportJson;
      expect(reportJson.failureCause).toBe(cause);
      expect(reportJson.failureDetail?.errorClass).toBeTruthy();
      expect(insert.category_id).toBe("cat-1");

      expect(calls.failJob).toEqual([
        { categoryId: "cat-1", attempt: 3, restoreState: null, error: cause },
      ]);
      expect(calls.broadcast).toEqual([
        { serverNow: NOW.toISOString(), attempt: 3, error: cause, cause },
      ]);
      expect(calls.log).toEqual([`[generate] job failed: cause=${cause}`]);
      expect(calls.order).toEqual(["persistReport", "failJob", "broadcast"]);
    });
  }

  it("keeps the rejected questions in the stored report", async () => {
    const report = newReport();
    report.recordRound({
      round: 1,
      requested: 20,
      generated: 20,
      accepted: 4,
      rejected: [{ prompt: "Q1", reasons: ["verifier_wrong"] }],
    });
    const { deps, calls } = fakeDeps();
    await handleGenerationJobFailure(deps, {
      err: new NotEnoughQuestionsError(4),
      categoryId: "cat-1",
      attempt: 1,
      isReroll: false,
      report,
      reportContext,
    });
    const json = calls.persistReport[0]!.report as unknown as QuestionGenerationReportJson;
    expect(json.rounds[0]!.rejected).toEqual([{ prompt: "Q1", reasons: ["verifier_wrong"] }]);
    expect(json.failureCause).toBe("not_enough_good_questions");
  });

  it("reroll with too few questions restores review and says new_set_failed", async () => {
    const { deps, calls } = fakeDeps();
    await handleGenerationJobFailure(deps, {
      err: new NotEnoughQuestionsError(2),
      categoryId: "cat-1",
      attempt: 2,
      isReroll: true,
      report: newReport(),
      reportContext: { ...reportContext, mode: "reroll" },
    });
    expect(calls.failJob).toEqual([
      { categoryId: "cat-1", attempt: 2, restoreState: "review", error: "new_set_failed" },
    ]);
    expect(calls.broadcast[0]).toMatchObject({ error: "new_set_failed", cause: "new_set_failed" });
    // The stored report keeps the real cause.
    expect(
      (calls.persistReport[0]!.report as unknown as QuestionGenerationReportJson).failureCause,
    ).toBe("not_enough_good_questions");
  });

  it("reroll hit by a rate limit says ai_busy", async () => {
    const { deps, calls } = fakeDeps();
    await handleGenerationJobFailure(deps, {
      err: new Anthropic.RateLimitError(429, {}, "x", H),
      categoryId: "cat-1",
      attempt: 2,
      isReroll: true,
      report: newReport(),
      reportContext,
    });
    expect(calls.failJob).toEqual([
      { categoryId: "cat-1", attempt: 2, restoreState: "review", error: "ai_busy" },
    ]);
    expect(calls.broadcast[0]).toMatchObject({ error: "ai_busy", cause: "ai_busy" });
  });

  it("a failed report write still fails the job and tells the host", async () => {
    const { deps, calls } = fakeDeps({ persistRejects: true });
    await expect(
      handleGenerationJobFailure(deps, {
        err: new GenerationSaveError("x"),
        categoryId: "cat-1",
        attempt: 1,
        isReroll: false,
        report: newReport(),
        reportContext,
      }),
    ).resolves.toBeUndefined();
    expect(calls.failJob).toEqual([
      { categoryId: "cat-1", attempt: 1, restoreState: null, error: "save_failed" },
    ]);
    expect(calls.broadcast).toEqual([
      { serverNow: NOW.toISOString(), attempt: 1, error: "save_failed", cause: "save_failed" },
    ]);
  });

  it("does not broadcast when the job update did not apply", async () => {
    const { deps, calls } = fakeDeps({ failJobApplied: false });
    await handleGenerationJobFailure(deps, {
      err: new NotEnoughQuestionsError(1),
      categoryId: "cat-1",
      attempt: 1,
      isReroll: false,
      report: newReport(),
      reportContext,
    });
    expect(calls.failJob).toHaveLength(1);
    expect(calls.broadcast).toHaveLength(0);
  });

  const SECRET_ERRORS: Array<[string, unknown]> = [
    ["plain error", new Error("sk-ant-FAKEKEY123")],
    ["save error", new GenerationSaveError("sk-ant-FAKEKEY123")],
    ["rate limit", new Anthropic.RateLimitError(429, {}, "sk-ant-FAKEKEY123", H)],
    ["string thrown", "sk-ant-FAKEKEY123"],
  ];
  for (const [label, err] of SECRET_ERRORS) {
    it(`never copies the error message anywhere (${label})`, async () => {
      const { deps, calls } = fakeDeps();
      await handleGenerationJobFailure(deps, {
        err,
        categoryId: "cat-1",
        attempt: 1,
        isReroll: false,
        report: newReport(),
        reportContext,
      });
      expect(calls.persistReport).toHaveLength(1);
      expect(calls.failJob).toHaveLength(1);
      expect(calls.broadcast).toHaveLength(1);
      const everything = JSON.stringify({
        persist: calls.persistReport,
        failJob: calls.failJob,
        broadcast: calls.broadcast,
        log: calls.log,
      });
      expect(everything).not.toContain("FAKEKEY");
    });
  }
});
