import { describe, expect, it } from "vitest";
import {
  buildTopicHistory,
  findRepeat,
  formatRunDate,
  repeatHeadsUp,
  topicKey,
  type TopicRun,
} from "@/lib/host/topicHistory";

const now = new Date("2026-12-13T18:00:00Z");

function run(name: string, playedAt: string, answered: number | null, correct: number | null, topic = name): TopicRun {
  return { categoryId: `${name}-${playedAt}`, name, topic, playedAt, answered, correct };
}

describe("topicKey", () => {
  it.each([
    ["  Sharks!! ", "shark"],
    ["Famous Mustaches", "famou mustache"],
    ["Bass", "bass"],
    ["Gas", "gas"],
    ["90's Cartoons", "90s cartoon"],
    ["Rock & Roll", "rock roll"],
    ["The Periodic Table", "periodic table"],
    ["Periodic tables", "periodic table"],
    ["The solar system", "solar system"],
    ["The", "the"],
    ["  the   ", "the"],
  ])("%j -> %j", (input, out) => {
    expect(topicKey(input)).toBe(out);
  });
});

describe("formatRunDate", () => {
  it("formats same-year dates in Chicago time", () => {
    expect(formatRunDate("2026-09-16T23:30:00Z", now)).toBe("Sep 16");
    expect(formatRunDate("2026-09-17T03:30:00Z", now)).toBe("Sep 16");
  });
  it("adds the year when it differs", () => {
    expect(formatRunDate("2025-12-10T23:00:00Z", now)).toBe("Dec 10, 2025");
  });
});

const runs = [
  run("sharks", "2026-06-17T23:00:00Z", 100, 64),
  run("Sharks", "2026-09-16T23:00:00Z", 100, 58, "Shark facts"),
  run("Pizza", "2026-10-21T23:00:00Z", null, null),
  run("   ", "2026-10-22T23:00:00Z", 10, 5),
];

describe("buildTopicHistory", () => {
  const h = buildTopicHistory(runs, now);
  it("groups and orders newest first", () => {
    expect(h.map((e) => e.name)).toEqual(["Pizza", "Sharks"]);
    const s = h[1];
    expect(s.topic).toBe("Shark facts");
    expect(s.runs).toEqual([
      { date: "Sep 16", playedAt: "2026-09-16T23:00:00Z", percentRight: 58 },
      { date: "Jun 17", playedAt: "2026-06-17T23:00:00Z", percentRight: 64 },
    ]);
    expect(s.keys.sort()).toEqual(["shark", "shark fact"].sort());
  });
  it("gives null percent when unknown or zero answered", () => {
    expect(h[0].runs[0].percentRight).toBeNull();
    const z = buildTopicHistory([run("Zero", "2026-09-16T23:00:00Z", 0, 0)], now);
    expect(z[0].runs[0].percentRight).toBeNull();
  });
});

describe("findRepeat", () => {
  const h = buildTopicHistory(runs, now);
  it("matches despite case, punctuation and plurals", () => {
    expect(findRepeat("SHARKS", h)?.name).toBe("Sharks");
    expect(findRepeat("shark", h)?.name).toBe("Sharks");
    expect(findRepeat("sharks!", h)?.name).toBe("Sharks");
  });
  it("matches a past topic text", () => {
    expect(findRepeat("Shark facts", h)?.name).toBe("Sharks");
  });
  it("returns null for blank or unknown", () => {
    expect(findRepeat("   ", h)).toBeNull();
    expect(findRepeat("Tacos", h)).toBeNull();
  });
});

describe("repeatHeadsUp", () => {
  const e = (dates: string[]) => ({
    name: "X",
    topic: "X",
    keys: [],
    runs: dates.map((date) => ({ date, playedAt: "", percentRight: null })),
  });
  it("lists dates oldest to newest", () => {
    const h = buildTopicHistory(runs, now);
    expect(repeatHeadsUp(h[1])).toBe("You ran Sharks on Jun 17 and Sep 16.");
    expect(repeatHeadsUp(h[0])).toBe("You ran Pizza on Oct 21.");
    expect(repeatHeadsUp(e(["Sep 16", "Jun 17", "Mar 4"]))).toBe("You ran X on Mar 4, Jun 17 and Sep 16.");
  });
});

describe("leading 'the'", () => {
  const h = buildTopicHistory(
    [run("Periodic tables", "2026-05-27T23:00:00Z", 100, 60), run("The Periodic Table", "2026-12-09T23:00:00Z", 100, 70)],
    now,
  );
  it("groups both spellings into one entry with 2 runs", () => {
    expect(h).toHaveLength(1);
    expect(h[0].runs).toHaveLength(2);
  });
  it("finds the repeat and lists both dates", () => {
    const e = findRepeat("the periodic table", h);
    expect(e).toBe(h[0]);
    expect(repeatHeadsUp(e!)).toBe(`You ran ${e!.name} on May 27 and Dec 9.`);
  });
});
