import { it, expect } from "vitest";
import {
  classifyVerifiedQuestions,
  collectVerifiedQuestions,
} from "@/lib/ai/collect-verified-questions";
import type { GeneratedQuestion } from "@/lib/ai/generate-questions";
import type { AnswerVerdict } from "@/lib/ai/verify-answers";

function q(prompt: string): GeneratedQuestion {
  return { prompt, options: ["a", "b", "c", "d"], correctIndex: 0, difficulty: 4, factBlurb: "blurb here", photoQuery: "q" };
}
const ok = (i: number): AnswerVerdict => ({
  index: i,
  markedAnswerIsCorrect: true,
  ambiguous: false,
  factBlurbIsCorrect: true,
  answerableWithoutImage: true,
  fitsRequestedTopic: true,
});
const wrong = (i: number): AnswerVerdict => ({ ...ok(i), markedAnswerIsCorrect: false });
const ambig = (i: number): AnswerVerdict => ({ ...ok(i), ambiguous: true });
const badFact = (i: number): AnswerVerdict => ({ ...ok(i), factBlurbIsCorrect: false });
const needsImage = (i: number): AnswerVerdict => ({ ...ok(i), answerableWithoutImage: false });

it("keeps only correct, non-ambiguous questions", async () => {
  const batch = [q("k1"), q("wrong"), q("amb"), q("k2")];
  const out = await collectVerifiedQuestions({
    target: 10,
    maxRounds: 1,
    generate: async () => batch,
    verify: async () => [ok(0), wrong(1), ambig(2), ok(3)],
  });
  expect(out.map((x) => x.prompt)).toEqual(["k1", "k2"]);
});

it("reports verifier rejection reasons for a completed round", async () => {
  const events: Array<{
    round: number;
    requested: number;
    generated: number;
    accepted: number;
    rejected: Array<{ prompt: string; reasons: string[] }>;
  }> = [];
  const batch = [
    q("clean"),
    q("wrong"),
    q("ambiguous"),
    q("missing"),
    q("wrong and ambiguous"),
  ];

  const out = await collectVerifiedQuestions({
    target: 10,
    maxRounds: 1,
    verifyPasses: 1,
    generate: async () => batch,
    verify: async () => [
      ok(0),
      wrong(1),
      ambig(2),
      { ...ok(4), markedAnswerIsCorrect: false, ambiguous: true },
    ],
    onRoundComplete: (event) => {
      events.push(event);
    },
  });

  expect(out.map((x) => x.prompt)).toEqual(["clean"]);
  expect(events).toEqual([
    {
      round: 1,
      requested: 10,
      generated: 5,
      accepted: 1,
      rejected: [
        { prompt: "wrong", reasons: ["verifier_wrong"] },
        { prompt: "ambiguous", reasons: ["verifier_ambiguous"] },
        { prompt: "missing", reasons: ["missing_verdict"] },
        {
          prompt: "wrong and ambiguous",
          reasons: ["verifier_wrong", "verifier_ambiguous"],
        },
      ],
    },
  ]);
});

it("rejects a wrong fact blurb even when the marked answer is correct", async () => {
  const out = await collectVerifiedQuestions({
    target: 1,
    maxRounds: 1,
    verifyPasses: 1,
    generate: async () => [q("stable answer, bad fact")],
    verify: async () => [badFact(0)],
  });

  expect(out).toEqual([]);
});

it("rejects a question the verifier says needs an image", async () => {
  const out = await collectVerifiedQuestions({
    target: 1,
    maxRounds: 1,
    verifyPasses: 1,
    generate: async () => [q("What does the pictured sign mean?")],
    verify: async () => [needsImage(0)],
  });

  expect(out).toEqual([]);
});

it("rejects a venomous species question from the Non-venomous snakes category even when its answer is correct", async () => {
  const events: Array<{ rejected: Array<{ reasons: string[] }> }> = [];
  const out = await collectVerifiedQuestions({
    target: 1,
    maxRounds: 1,
    verifyPasses: 1,
    generate: async () => [q("Which venomous snake is native to the American Southwest?")],
    verify: async () => [{ ...ok(0), fitsRequestedTopic: false }],
    onRoundComplete: (event) => {
      events.push(event);
    },
  });

  expect(out).toEqual([]);
  expect(events[0]?.rejected[0]?.reasons).toContain("category_mismatch");
});

it("rejects obviously visual-dependent wording before it can enter Original mode", async () => {
  const events: Array<{ rejected: Array<{ reasons: string[] }> }> = [];
  const out = await collectVerifiedQuestions({
    target: 1,
    maxRounds: 1,
    verifyPasses: 1,
    generate: async () => [q("What does this sign mean?")],
    verify: async () => [ok(0)],
    onRoundComplete: (event) => {
      events.push(event);
    },
  });

  expect(out).toEqual([]);
  expect(events[0]?.rejected[0]?.reasons).toContain("deterministic_risk");
});

it("reports empty generation rounds before stopping", async () => {
  const events: Array<{
    round: number;
    requested: number;
    generated: number;
    accepted: number;
    rejected: Array<{ prompt: string; reasons: string[] }>;
  }> = [];
  let verifyCalls = 0;

  const out = await collectVerifiedQuestions({
    target: 3,
    maxRounds: 5,
    generate: async () => [],
    verify: async () => {
      verifyCalls++;
      return [];
    },
    onRoundComplete: (event) => {
      events.push(event);
    },
  });

  expect(out).toEqual([]);
  expect(verifyCalls).toBe(0);
  expect(events).toEqual([
    {
      round: 1,
      requested: 3,
      generated: 0,
      accepted: 0,
      rejected: [],
    },
  ]);
});

it("regenerates avoiding seen prompts until target is reached", async () => {
  const seenByRound: string[][] = [];
  const out = await collectVerifiedQuestions({
    target: 2,
    maxRounds: 3,
    generate: async (avoid) => {
      seenByRound.push(avoid);
      const n = seenByRound.length;
      return [q(`r${n}-good`), q(`r${n}-bad`)];
    },
    verify: async () => [ok(0), wrong(1)],
  });
  expect(out.map((x) => x.prompt)).toEqual(["r1-good", "r2-good"]);
  expect(seenByRound[0]).toEqual([]);                       // round 1 avoids nothing
  expect(seenByRound[1]).toContain("r1-good");              // round 2 avoids round 1's prompts
  expect(seenByRound[1]).toContain("r1-bad");
});

it("emits fewer (never throws) when rounds are exhausted", async () => {
  const out = await collectVerifiedQuestions({
    target: 20,
    maxRounds: 2,
    generate: async () => [q("only-good"), q("only-bad")],
    verify: async () => [ok(0), wrong(1)],
  });
  expect(out).toHaveLength(2);                              // 1 good per round × 2 rounds
});

it("stops early when generation dries up", async () => {
  let calls = 0;
  const out = await collectVerifiedQuestions({
    target: 20,
    maxRounds: 5,
    generate: async () => { calls++; return calls === 1 ? [q("g")] : []; },
    verify: async () => [ok(0)],
  });
  expect(out).toHaveLength(1);
  expect(calls).toBe(2);                                    // round 2 returns empty → stop
});

it("refills only the shortfall — `need` shrinks to the remaining gap each round", async () => {
  // Each round returns `need` questions, exactly ONE of which is good. So the
  // gap closes by 1 per round and `need` should shrink: target → target-1 → …
  const needByRound: number[] = [];
  const out = await collectVerifiedQuestions({
    target: 4,
    maxRounds: 3,
    generate: async (_avoid, need) => {
      needByRound.push(need);
      const n = needByRound.length;
      const items: GeneratedQuestion[] = [q(`r${n}-good`)];
      for (let i = 1; i < need; i++) items.push(q(`r${n}-bad${i}`));
      return items;
    },
    verify: async (qs) =>
      qs.map((qq, i) => (qq.prompt.includes("-bad") ? wrong(i) : ok(i))),
  });
  expect(needByRound).toEqual([4, 3, 2]); // asks only the remaining gap, not a full batch
  expect(out.map((x) => x.prompt)).toEqual(["r1-good", "r2-good", "r3-good"]);
});

it("tops a verified-but-short batch back up to the full target", async () => {
  // Round 1: 4 questions, 1 rejected → 3 clean. Round 2 should refill the 1 gap.
  let round = 0;
  const out = await collectVerifiedQuestions({
    target: 4,
    maxRounds: 3,
    generate: async (_avoid, need) => {
      round++;
      if (round === 1) return [q("a"), q("b"), q("c"), q("bad")];
      return Array.from({ length: need }, (_, i) => q(`fill${i}`));
    },
    verify: async (qs) =>
      qs.map((qq, i) => (qq.prompt === "bad" ? wrong(i) : ok(i))),
  });
  expect(out).toHaveLength(4); // refilled to the full target
  expect(out.map((x) => x.prompt)).toEqual(["a", "b", "c", "fill0"]);
});

it("requires ALL verify passes to agree — drops a question one pass flags (verifyPasses default 2)", async () => {
  let call = 0;
  const out = await collectVerifiedQuestions({
    target: 10,
    maxRounds: 1,
    generate: async () => [q("agree"), q("split")],
    // Two concurrent passes: one says both clean, the other flags "split" (index 1).
    verify: async () => {
      call++;
      return call === 1 ? [ok(0), ok(1)] : [ok(0), wrong(1)];
    },
  });
  expect(out.map((x) => x.prompt)).toEqual(["agree"]); // "split" dropped — passes disagreed
});

it("passes verification identity and rejects the rattlesnake fixture when the adversarial pass finds kingsnakes also fit", async () => {
  const passIndexes: number[] = [];
  const easternIndigo: GeneratedQuestion = {
    ...q("Which North American non-venomous snake is known for pursuing and eating rattlesnakes?"),
    options: ["Eastern indigo snake", "Garter snake", "Corn snake", "Rat snake"],
    factBlurb: "Eastern indigo snakes actively pursue and eat rattlesnakes.",
  };

  const out = await collectVerifiedQuestions({
    target: 1,
    maxRounds: 1,
    generate: async () => [easternIndigo],
    verify: async (_questions, passIndex) => {
      passIndexes.push(passIndex);
      return passIndex === 0
        ? [ok(0)]
        : [{ ...ok(0), ambiguous: true }];
    },
  });

  expect(passIndexes.sort()).toEqual([0, 1]);
  expect(out).toEqual([]);
});

it("classifies resumed legacy candidates so only twice-certified rows stay clean", () => {
  const persisted = [
    { id: "keep-id", q: q("safe persisted row"), hasImage: true },
    { id: "delete-id", q: q("disputed persisted row"), hasImage: true },
  ];
  const classification = classifyVerifiedQuestions(persisted.map((row) => row.q), [
    [ok(0), wrong(1)],
    [ok(0), ok(1)],
  ]);
  const acceptedIndexes = new Set(classification.acceptedIndexes);
  const preserved = persisted.filter((_, index) => acceptedIndexes.has(index));
  const rejectedIds = classification.rejected.map(({ index }) => persisted[index]!.id);

  expect(classification.acceptedIndexes).toEqual([0]);
  expect(preserved).toEqual([persisted[0]]);
  expect(rejectedIds).toEqual(["delete-id"]);
  expect(classification.rejected).toEqual([
    {
      index: 1,
      prompt: "disputed persisted row",
      reasons: ["verifier_wrong"],
    },
  ]);
});

it("resumes from already-certified choices and requests only the shortfall", async () => {
  const needs: number[] = [];
  const avoids: string[][] = [];
  const saved = q("already safe");
  const out = await collectVerifiedQuestions({
    target: 2,
    maxRounds: 2,
    initialClean: [saved],
    generate: async (avoid, need) => {
      avoids.push(avoid);
      needs.push(need);
      return [q("new safe")];
    },
    verify: async () => [ok(0)],
  });

  expect(needs).toEqual([1]);
  expect(avoids[0]).toContain("already safe");
  expect(out.map((item) => item.prompt)).toEqual(["already safe", "new safe"]);
});

it("reports each newly certified batch so callers can persist it immediately", async () => {
  const acceptedBatches: string[][] = [];
  await collectVerifiedQuestions({
    target: 2,
    maxRounds: 2,
    generate: async (_avoid, need) =>
      Array.from({ length: need }, (_, index) => q(`safe-${index}`)),
    verify: async (items) => items.map((_, index) => ok(index)),
    onAccepted: async (items) => {
      acceptedBatches.push(items.map((item) => item.prompt));
    },
  });

  expect(acceptedBatches).toEqual([["safe-0", "safe-1"]]);
});

it("waits for async round observers before the collection result settles", async () => {
  let observerFinished = false;
  await collectVerifiedQuestions({
    target: 1,
    maxRounds: 1,
    generate: async () => [q("safe")],
    verify: async () => [ok(0)],
    onRoundComplete: async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      observerFinished = true;
    },
  });

  expect(observerFinished).toBe(true);
});

it("never persists a model buffer beyond the requested target", async () => {
  const acceptedBatches: string[][] = [];
  const out = await collectVerifiedQuestions({
    target: 2,
    maxRounds: 1,
    generate: async () => [q("safe-1"), q("safe-2"), q("buffer")],
    verify: async (items) => items.map((_, index) => ok(index)),
    onAccepted: (items) => {
      acceptedBatches.push(items.map((item) => item.prompt));
    },
  });

  expect(out.map((item) => item.prompt)).toEqual(["safe-1", "safe-2"]);
  expect(acceptedBatches).toEqual([["safe-1", "safe-2"]]);
});

it("reports live writing counts that continue from what is already certified, and labels check passes", async () => {
  const written: number[] = [];
  const checked: Array<[number, number, number]> = [];
  let round = 0;
  const out = await collectVerifiedQuestions({
    target: 4,
    maxRounds: 2,
    generate: async (_avoid, need, progress) => {
      round += 1;
      const batch = Array.from({ length: need }, (_, i) => q(`r${round}-${i}`));
      for (let i = 1; i <= batch.length; i++) progress.onWritten(i);
      return batch;
    },
    verify: async (batch, passIndex, progress) => {
      progress.onChecked(batch.length, batch.length);
      // Round 1 rejects the last question; round 2 accepts everything.
      return batch.map((_, i) => (round === 1 && i === batch.length - 1 ? wrong(i) : ok(i)));
    },
    onWritten: (count) => written.push(count),
    onChecked: (c, t, pass) => checked.push([c, t, pass]),
  });
  expect(out).toHaveLength(4);
  // Round 1 writes 1..4; round 2 (3 certified) writes one more and reports 4, never a drop.
  expect(written).toEqual([1, 2, 3, 4, 4]);
  expect(checked).toEqual([
    [4, 4, 1],
    [4, 4, 2],
    [1, 1, 1],
    [1, 1, 2],
  ]);
});

it("returns already-certified questions when a refill round throws and enough are kept", async () => {
  const refillErrors: Array<{ round: number; keptCount: number; error: unknown }> = [];
  let round = 0;
  const out = await collectVerifiedQuestions({
    target: 10,
    maxRounds: 3,
    verifyPasses: 1,
    minAcceptableOnRefillError: 7,
    generate: async (_avoid, need) => {
      round += 1;
      if (round === 1) {
        return Array.from({ length: need }, (_, i) => q(`r1-${i}`));
      }
      throw new Error("content filter blocked refill");
    },
    verify: async (batch) =>
      batch.map((_, i) => (i < 8 ? ok(i) : wrong(i))),
    onRefillError: (event) => refillErrors.push(event),
  });

  expect(out).toHaveLength(8);
  expect(refillErrors).toHaveLength(1);
  expect(refillErrors[0]).toMatchObject({ round: 2, keptCount: 8 });
});

it("still throws on refill error when fewer than minAcceptableOnRefillError are kept", async () => {
  let round = 0;
  await expect(
    collectVerifiedQuestions({
      target: 10,
      maxRounds: 3,
      verifyPasses: 1,
      minAcceptableOnRefillError: 7,
      generate: async (_avoid, need) => {
        round += 1;
        if (round === 1) {
          return Array.from({ length: need }, (_, i) => q(`r1-${i}`));
        }
        throw new Error("content filter blocked refill");
      },
      verify: async (batch) =>
        batch.map((_, i) => (i < 4 ? ok(i) : wrong(i))),
    }),
  ).rejects.toThrow("content filter blocked refill");
});

it("rethrows refill errors flagged by shouldRethrowOnRefillError even when enough are kept", async () => {
  class SupersededError extends Error {}
  let round = 0;
  await expect(
    collectVerifiedQuestions({
      target: 10,
      maxRounds: 3,
      verifyPasses: 1,
      minAcceptableOnRefillError: 7,
      shouldRethrowOnRefillError: (err) => err instanceof SupersededError,
      generate: async (_avoid, need) => {
        round += 1;
        if (round === 1) {
          return Array.from({ length: need }, (_, i) => q(`r1-${i}`));
        }
        throw new SupersededError("fenced out");
      },
      verify: async (batch) =>
        batch.map((_, i) => (i < 8 ? ok(i) : wrong(i))),
    }),
  ).rejects.toThrow("fenced out");
});

