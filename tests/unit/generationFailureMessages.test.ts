import { describe, expect, it } from "vitest";
import {
  generationFailureCopy,
  hostFailureCause,
  type HostFailureCause,
} from "@/lib/host/generationFailureMessages";

const topic = "Christmas World Records";
const ALL: HostFailureCause[] = [
  "not_enough_good_questions",
  "ai_busy",
  "ai_stopped",
  "save_failed",
  "unknown",
  "internet_dropped",
  "new_set_failed",
];

describe("generationFailureCopy (approved wording)", () => {
  const c = (cause: HostFailureCause, found = 4) =>
    generationFailureCopy({ cause, topic, found });

  it("not_enough_good_questions", () => {
    expect(c("not_enough_good_questions")).toEqual({
      headline: 'We only found 4 good questions about "Christmas World Records."',
      lines: [
        "Why: there aren't many well-known facts on this topic. We couldn't confirm the rest were true, so we threw them out.",
        "The board needs 7. You have 4.",
      ],
      buttons: "keep_or_bigger_topic",
      keepLabel: "Keep these 4 + write 3 more",
    });
  });
  it("not_enough_good_questions with 1 found: same Keep wording, no singular variant", () => {
    const copy = c("not_enough_good_questions", 1);
    expect(copy.buttons).toBe("keep_or_bigger_topic");
    expect(copy.keepLabel).toBe("Keep these 1 + write 6 more");
  });
  it("not_enough_good_questions with 0 found: no Keep, Type them myself stays", () => {
    const copy = c("not_enough_good_questions", 0);
    expect(copy.buttons).toBe("bigger_topic_or_type");
    expect(copy.keepLabel).toBeUndefined();
  });
  it("singular when found = 1", () => {
    const copy = c("not_enough_good_questions", 1);
    expect(copy.headline).toBe(
      'We only found 1 good question about "Christmas World Records."',
    );
    expect(copy.lines[1]).toBe("The board needs 7. You have 1.");
  });
  it("ai_busy", () => {
    expect(c("ai_busy")).toEqual({
      headline: "The AI company we use was too busy to answer.",
      lines: [
        "That's on their end — usually clears in a few minutes.",
        "Your questions so far are saved.",
      ],
      buttons: "retry_only",
    });
  });
  it("ai_stopped", () => {
    expect(c("ai_stopped")).toEqual({
      headline: "The AI stopped answering partway through, so we stopped waiting.",
      lines: ["Your questions so far are saved.", "Trying again usually works."],
      buttons: "retry_only",
    });
  });
  it("save_failed", () => {
    expect(c("save_failed")).toEqual({
      headline: "Your questions were made, but our system failed to save them.",
      lines: ["Nothing you already had was lost."],
      buttons: "retry_only",
    });
  });
  it("unknown", () => {
    expect(c("unknown")).toEqual({
      headline: "Something failed that we didn't expect.",
      lines: [
        "We've been sent the details and will look into it.",
        "Your questions so far are saved.",
      ],
      buttons: "retry_or_type",
    });
  });
  it("internet_dropped", () => {
    expect(c("internet_dropped")).toEqual({
      headline: "Your internet dropped.",
      lines: [
        "Your questions are saved.",
        "Press Try again when you're back online.",
      ],
      buttons: "retry_only",
    });
  });
  it("new_set_failed", () => {
    expect(c("new_set_failed")).toEqual({
      headline:
        "We couldn't find enough new good questions that are different from the ones you already have.",
      lines: ["Your current questions are still here and ready to play."],
      buttons: "ok_only",
    });
  });
  it("never uses internal jargon", () => {
    for (const cause of ALL) {
      const text = JSON.stringify(c(cause)).toLowerCase();
      expect(text).not.toMatch(/certified|builder|generation/);
    }
  });
});

describe("hostFailureCause", () => {
  const base = {
    serverCause: null,
    fromTimeout: false,
    offline: false,
    fromRollback: false,
  } as const;
  it("server cause wins", () => {
    expect(
      hostFailureCause({ ...base, serverCause: "ai_busy", fromTimeout: true, offline: true }),
    ).toBe("ai_busy");
    expect(hostFailureCause({ ...base, serverCause: "new_set_failed" })).toBe(
      "new_set_failed",
    );
  });
  it("timeout while online -> ai_stopped", () => {
    expect(hostFailureCause({ ...base, fromTimeout: true })).toBe("ai_stopped");
  });
  it("timeout while offline -> internet_dropped", () => {
    expect(hostFailureCause({ ...base, fromTimeout: true, offline: true })).toBe(
      "internet_dropped",
    );
  });
  it("rollback -> ai_stopped", () => {
    expect(hostFailureCause({ ...base, fromRollback: true })).toBe("ai_stopped");
  });
  it("never unknown without a server cause", () => {
    for (const fromTimeout of [true, false])
      for (const offline of [true, false])
        for (const fromRollback of [true, false])
          expect(
            hostFailureCause({ serverCause: null, fromTimeout, offline, fromRollback }),
          ).not.toBe("unknown");
    expect(hostFailureCause({ ...base, serverCause: "unknown" })).toBe("unknown");
  });
});
