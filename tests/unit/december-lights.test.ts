import { describe, expect, it, vi } from "vitest";
import {
  blockScene,
  bulbLevels,
  isNewYearWeek,
  newYearLabel,
  sameBlockScene,
  skyFor,
  smokePopAt,
  treeProgress,
} from "@/lib/experience/december/lights";
import type { RowMood } from "@/lib/experience/shared/playerRow";
import type { TVMoment, TVMomentKind } from "@/lib/experience/tvMoment";
import type { TVGame, TVQuestion } from "@/lib/hooks/useTVRoom";

const moment = (kind: TVMomentKind): TVMoment => ({ kind, questionId: null, revealedAtMs: null, serverNowMs: null });

describe("December sky", () => {
  it("is dusk in the lobby and on game 1's board before any question", () => {
    expect(skyFor({ moment: "lobby", gameNo: null, gameStarted: false })).toBe("dusk");
    expect(skyFor({ moment: "board", gameNo: 1, gameStarted: false })).toBe("dusk");
  });
  it("is night through game 1", () => {
    expect(skyFor({ moment: "question", gameNo: 1, gameStarted: false })).toBe("night");
    expect(skyFor({ moment: "reveal", gameNo: 1, gameStarted: true })).toBe("night");
    expect(skyFor({ moment: "board", gameNo: 1, gameStarted: true })).toBe("night");
  });
  it("is deep between games, in game 2 and at the winner", () => {
    expect(skyFor({ moment: "between-games", gameNo: 1, gameStarted: true })).toBe("deep");
    expect(skyFor({ moment: "board", gameNo: 2, gameStarted: false })).toBe("deep");
    expect(skyFor({ moment: "question", gameNo: 2, gameStarted: true })).toBe("deep");
    expect(skyFor({ moment: "winner", gameNo: 2, gameStarted: true })).toBe("deep");
  });
});

describe("New Year week", () => {
  const at = (iso: string) => new Date(iso);
  it("starts Dec 26 and ends Dec 31 in Chicago", () => {
    expect(isNewYearWeek(at("2026-12-25T23:59:59-06:00"))).toBe(false);
    expect(isNewYearWeek(at("2026-12-26T00:00:00-06:00"))).toBe(true);
    expect(isNewYearWeek(at("2026-12-26T05:00:00Z"))).toBe(false);
    expect(isNewYearWeek(at("2026-12-31T23:59:59-06:00"))).toBe(true);
    expect(isNewYearWeek(at("2027-01-01T00:00:00-06:00"))).toBe(false);
  });
  it("uses the Chicago calendar day, not UTC or the TV's zone", () => {
    // Tokyo and UTC are already Dec 26 here; Chicago is still Dec 25.
    expect(isNewYearWeek(at("2026-12-25T15:30:00Z"))).toBe(false);
    // Chicago has just reached Dec 26 (UTC is also Dec 26, so use the other edge below).
    expect(isNewYearWeek(at("2026-12-26T06:30:00Z"))).toBe(true);
    // UTC is already Jan 1; Chicago is still Dec 31.
    expect(isNewYearWeek(at("2027-01-01T03:00:00Z"))).toBe(true);
  });
  it("labels the countdown with the coming year", () => {
    expect(newYearLabel(at("2026-12-28T12:00:00-06:00"))).toBe("Countdown to 2027");
    expect(newYearLabel(at("2030-12-28T12:00:00-06:00"))).toBe("Countdown to 2031");
  });
});

describe("treeProgress", () => {
  const game = (n: 1 | 2): TVGame => ({
    id: `g${n}`,
    gameNo: n,
    state: "live",
    startedAt: null,
    endedAt: null,
    categoryCount: 6,
    questionCount: 7,
  });
  const qs = (count: number): TVQuestion[] =>
    Array.from({ length: 84 }, (_, i) => ({ id: `q${i}`, finishedAt: i < count ? "2026-12-02T00:00:00Z" : null }) as TVQuestion);

  it("counts finished questions over categories x per-category questions, all games", () => {
    expect(treeProgress({ games: [game(1), game(2)], questions: qs(21) })).toBe(0.25);
    expect(treeProgress({ games: [game(1), game(2)], questions: qs(0) })).toBe(0);
    expect(treeProgress({ games: [game(1), game(2)], questions: qs(84) })).toBe(1);
  });
  it("is 0 with no games and is clamped to 1", () => {
    expect(treeProgress({ games: [], questions: qs(10) })).toBe(0);
    expect(treeProgress({ games: [game(1)], questions: qs(84) })).toBe(1);
  });
});

describe("bulbLevels", () => {
  const opts = { still: false, seed: 1.3 };
  const lv = (mood: RowMood, t: number, phase: Parameters<typeof bulbLevels>[1] = "calm", n = 8, o = opts) =>
    bulbLevels(mood, phase, t, n, o);

  it("returns n levels in 0..1.3 for every mood, time and tier", () => {
    for (const mood of ["waiting", "lit", "blaze", "smoke", "toppled"] as RowMood[]) {
      for (const still of [false, true]) {
        for (const t of [0, 0.1, 0.34, 0.5, 1, 2.5, 10, 100]) {
          const a = lv(mood, t, "calm", 8, { still, seed: 2 });
          expect(a).toHaveLength(8);
          for (const v of a) {
            expect(v).toBeGreaterThanOrEqual(0);
            expect(v).toBeLessThanOrEqual(1.3);
          }
        }
      }
    }
    expect(lv("lit", 1, "calm", 0)).toEqual([]);
  });
  it("waiting is a faint glow, with a weak flicker in the final seconds", () => {
    expect(lv("waiting", 3).every((v) => v === 0.04)).toBe(true);
    let max = 0;
    let varied = false;
    for (let t = 0; t < 3; t += 0.05) {
      const a = lv("waiting", t, "final-seconds");
      for (const v of a) max = Math.max(max, v);
      if (new Set(a).size > 1) varied = true;
    }
    expect(max).toBeLessThanOrEqual(0.35);
    expect(max).toBeGreaterThan(0.04);
    expect(varied).toBe(true);
  });
  it("lit flickers on in 0.35 s, then settles from a 0.5 swell over 1.2 s", () => {
    const early = new Set<number>();
    for (let t = 0; t < 0.35; t += 0.02) lv("lit", t).forEach((v) => early.add(v));
    expect(early.size).toBeGreaterThan(2);
    expect(lv("lit", 0.35)[0]).toBeCloseTo(1.22, 5);
    expect(lv("lit", 0.35 + 0.6)[0]).toBeCloseTo(0.97, 5);
    expect(lv("lit", 0.35 + 1.2)[0]).toBeCloseTo(0.72, 5);
    expect(lv("lit", 30).every((v) => v === 0.72)).toBe(true);
  });
  it("blaze chases along the strand", () => {
    const t = 1.1;
    const a = lv("blaze", t);
    a.forEach((v, j) => expect(v).toBeCloseTo(0.55 + 0.75 * Math.max(0, Math.sin(6 * t - 0.9 * j)), 10));
    expect(new Set(a).size).toBeGreaterThan(1);
  });
  it("smoke pops bulb j at 0.5 + 0.14j s and ends near 0.05", () => {
    for (let j = 0; j < 8; j++) {
      const pop = 0.5 + 0.14 * j;
      expect(lv("smoke", pop - 0.01)[j]).toBeGreaterThan(0.5);
      expect(lv("smoke", pop + 0.01)[j]).toBeLessThan(0.2);
    }
    expect(lv("smoke", 5).every((v) => Math.abs(v - 0.05) < 0.001)).toBe(true);
  });
  it("smokePopAt(j) is the moment bulb j goes out (the art's spark timing)", () => {
    for (let j = 0; j < 8; j++) {
      expect(smokePopAt(j)).toBeCloseTo(0.5 + 0.14 * j, 10);
      expect(lv("smoke", smokePopAt(j) - 0.001)[j]).toBeGreaterThan(0.5);
      expect(lv("smoke", smokePopAt(j) + 0.001)[j]).toBeLessThan(0.2);
    }
  });
  it("toppled is 0.03", () => {
    expect(lv("toppled", 0).every((v) => v === 0.03)).toBe(true);
    expect(lv("toppled", 9).every((v) => v === 0.03)).toBe(true);
  });
  it("the still tier returns each mood's settled values and ignores time", () => {
    const still = { still: true, seed: 5 };
    const settled: Record<RowMood, number> = { waiting: 0.04, lit: 0.72, blaze: 0.9, smoke: 0.05, toppled: 0.03 };
    for (const mood of Object.keys(settled) as RowMood[]) {
      const a = lv(mood, 0.2, "final-seconds", 6, still);
      expect(a.every((v) => v === settled[mood])).toBe(true);
      expect(lv(mood, 7, "calm", 6, still)).toEqual(a);
    }
  });
  it("is deterministic for a seed", () => {
    expect(lv("lit", 0.1)).toEqual(lv("lit", 0.1));
  });
});

describe("blockScene", () => {
  const base = {
    secondsLeft: null,
    players: [
      { key: "a", name: "A" },
      { key: "b", name: "B" },
    ],
    answers: [],
    gameNo: 1 as const,
    gameStarted: true,
    tree: 0.4,
    now: new Date("2026-12-02T18:00:00Z"),
  };
  const scene = (kind: TVMomentKind, scores: { player_key: string; score: number }[], over = {}) =>
    blockScene({ ...base, moment: moment(kind), scores, ...over });

  it("shows the leader only at leader moments, and not on a tie", () => {
    const scores = [
      { player_key: "a", score: 300 },
      { player_key: "b", score: 100 },
    ];
    expect(scene("board", scores).leader).toBe("a");
    expect(scene("winner", scores).leader).toBe("a");
    expect(scene("question", scores).leader).toBeNull();
    expect(scene("lobby", scores).leader).toBeNull();
    expect(scene("board", [{ player_key: "a", score: 200 }, { player_key: "b", score: 200 }]).leader).toBeNull();
  });
  it("names a winner only at the winner moment", () => {
    const scores = [{ player_key: "b", score: 900 }, { player_key: "a", score: 100 }];
    expect(scene("winner", scores).winner).toBe("b");
    expect(scene("board", scores).winner).toBeNull();
    expect(scene("winner", [{ player_key: "a", score: 5 }, { player_key: "b", score: 5 }]).winner).toBeNull();
  });
  it("carries the sky, tree and shared row fields", () => {
    const s = scene("question", [], { secondsLeft: 3 });
    expect(s.sky).toBe("night");
    expect(s.tree).toBe(0.4);
    expect(s.phase).toBe("final-seconds");
    expect(Object.keys(s.moods).sort()).toEqual(["a", "b"]);
  });
  it("uses the injected clock for new year week (no Date.now inside)", () => {
    const spy = vi.spyOn(Date, "now").mockImplementation(() => {
      throw new Error("Date.now called");
    });
    try {
      const wk = scene("board", [], { now: new Date("2026-12-27T12:00:00-06:00") });
      expect(wk.newYear).toBe(true);
      expect(wk.newYearText).toBe("Countdown to 2027");
      expect(scene("board", [], { now: new Date("2026-12-02T12:00:00-06:00") }).newYear).toBe(false);
    } finally {
      spy.mockRestore();
    }
  });
});

describe("sameBlockScene", () => {
  const input = {
    moment: moment("board"),
    secondsLeft: null,
    players: [{ key: "a", name: "A" }],
    answers: [],
    gameNo: 1 as const,
    gameStarted: true,
    scores: [{ player_key: "a", score: 100 }],
    tree: 0.5,
    now: new Date("2026-12-02T18:00:00Z"),
  };
  const mk = (over: Partial<typeof input> = {}) => blockScene({ ...input, ...over });
  it("is true for equal scenes and false when any field differs", () => {
    expect(sameBlockScene(mk(), mk())).toBe(true);
    expect(sameBlockScene(mk(), mk({ tree: 0.6 }))).toBe(false);
    expect(sameBlockScene(mk(), mk({ gameStarted: false }))).toBe(false);
    expect(sameBlockScene(mk(), mk({ now: new Date("2026-12-27T18:00:00Z") }))).toBe(false);
    expect(sameBlockScene(mk(), mk({ moment: moment("lobby") }))).toBe(false);
    expect(sameBlockScene(mk(), mk({ scores: [{ player_key: "a", score: 0 }] }))).toBe(false);
  });
  it("is false when only moods, winner, sky or newYear differ", () => {
    const base = mk();
    expect(sameBlockScene(base, { ...base, moods: { a: "blaze" } })).toBe(false);
    expect(sameBlockScene(base, { ...base, winner: "a" })).toBe(false);
    expect(sameBlockScene(base, { ...base, sky: "deep" })).toBe(false);
    expect(sameBlockScene(base, { ...base, newYear: !base.newYear })).toBe(false);
  });
});
