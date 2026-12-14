import { describe, expect, it } from "vitest";
import rawIdeas from "@/lib/host/topicIdeas.json";
import { buildTopicHistory, type TopicHistoryEntry } from "@/lib/host/topicHistory";
import {
  IDEA_LIMIT,
  inSeason,
  pickTopicIdeas,
  sameIdea,
  type IdeaLane,
  type TopicIdea,
} from "@/lib/host/pickTopicIdeas";

const now = new Date("2026-12-13T18:00:00Z");
const DAY = 86_400_000;

function idea(name: string, o: Partial<TopicIdea> = {}): TopicIdea {
  return { name, topic: `${name} questions`, hook: `About ${name}.`, months: [], lane: "everyday", star: false, ...o };
}

function entry(name: string, daysAgo: number, pct: number | null, date = "Mar 4"): TopicHistoryEntry {
  return {
    name,
    topic: `${name} stuff`,
    keys: [name.toLowerCase(), `${name.toLowerCase()} stuff`],
    runs: [{ date, playedAt: new Date(now.getTime() - daysAgo * DAY).toISOString(), percentRight: pct }],
  };
}

const base = { history: [], tonight: [], hostId: "host-1", now };

describe("inSeason", () => {
  it("covers this month and next, null for any-time", () => {
    expect(inSeason([12], now)).toBe(true);
    expect(inSeason([1], now)).toBe(true);
    expect(inSeason([2], now)).toBe(false);
    expect(inSeason([], now)).toBeNull();
  });
  it("reads the month in Chicago", () => {
    const edge = new Date("2026-12-01T05:00:00Z");
    expect(inSeason([11], edge)).toBe(true);
    expect(inSeason([1], edge)).toBe(false);
  });
});

describe("sameIdea", () => {
  it("matches near-duplicates only", () => {
    expect(sameIdea("90s Cartoons", "Cartoons of the 90s")).toBe(true);
    expect(sameIdea("Christmas Lights", "Christmas Movies")).toBe(false);
    expect(sameIdea("Famous Mustache", "Famous Mustaches")).toBe(true);
    expect(sameIdea("Wings", "Chicken Wings")).toBe(false);
  });
});

describe("pickTopicIdeas", () => {
  it("hides out-of-season ideas, keeps any-time and in-season", () => {
    const ideas = [idea("Winter", { months: [12] }), idea("Summer", { months: [6] }), idea("Always")];
    const names = pickTopicIdeas({ ...base, ideas }).map((c) => c.name).sort();
    expect(names).toEqual(["Always", "Winter"]);
  });

  it("returns cards with no history and no tonight", () => {
    const out = pickTopicIdeas({ ...base, ideas: [idea("A one"), idea("B two", { months: [12] })] });
    expect(out).toHaveLength(2);
    expect(out.find((c) => c.name === "B two")!.tag).toEqual({ kind: "season", label: "In season" });
    expect(out.find((c) => c.name === "A one")!.tag).toEqual({ kind: "lane", label: "Everyday" });
  });

  it("hides ideas matching history names, history keys or tonight", () => {
    const ideas = [idea("Cartoons of the 90s"), idea("Pizza"), idea("Sharks"), idea("Tacos", { topic: "Space rockets" }), idea("Kept")];
    const history: TopicHistoryEntry[] = [
      entry("90s Cartoons", 10, null),
      { name: "Other", topic: "x", keys: ["other", "pizza"], runs: [] },
      entry("Space Rockets", 10, null),
    ];
    const out = pickTopicIdeas({ ...base, ideas, history, tonight: ["Shark"] });
    expect(out.map((c) => c.name)).toEqual(["Kept"]);
  });

  it("offers bring-back cards for old, well-scored topics", () => {
    const out = pickTopicIdeas({ ...base, ideas: [], history: [entry("Dinosaurs", 284, 71)] });
    expect(out).toEqual([
      {
        key: "back:dinosaur",
        name: "Dinosaurs",
        topic: "Dinosaurs stuff",
        hook: "Your room got 71% right when you ran it on Mar 4.",
        lane: "back",
        tag: { kind: "back", label: "Bring back · last run Mar 4" },
        bringBack: true,
      },
    ]);
  });

  it("does not bring back low, unknown, recent, or tonight topics", () => {
    const history = [entry("Low", 300, 49), entry("Unknown", 300, null), entry("Recent", 100, 90), entry("Tonight", 300, 90), entry("Edge", 182, 50)];
    const out = pickTopicIdeas({ ...base, ideas: [], history, tonight: ["tonight"] });
    expect(out.map((c) => c.name)).toEqual(["Edge"]);
  });

  it("bring-back card replaces the same curated idea", () => {
    const out = pickTopicIdeas({ ...base, ideas: [idea("Dinosaur")], history: [entry("Dinosaurs", 300, 80)] });
    expect(out).toHaveLength(1);
    expect(out[0].bringBack).toBe(true);
  });

  it("mixes each block of 6 with caps and respects limit", () => {
    const ideas = [
      ...Array.from({ length: 10 }, (_, i) => idea(`Seasonal${i}x`, { months: [12] })),
      ...Array.from({ length: 25 }, (_, i) => idea(`Plain${i}y`)),
    ];
    const history = Array.from({ length: 5 }, (_, i) => entry(`Oldie${i}z`, 300, 90));
    const out = pickTopicIdeas({ ...base, ideas, history });
    expect(out).toHaveLength(IDEA_LIMIT);
    for (const b of [0, 6]) {
      const kinds = out.slice(b, b + 6).map((c) => c.tag.kind);
      expect(kinds.filter((k) => k === "season")).toHaveLength(3);
      expect(kinds.filter((k) => k === "back")).toHaveLength(2);
      expect(kinds.filter((k) => k === "lane")).toHaveLength(1);
    }
    expect(pickTopicIdeas({ ...base, ideas, history, limit: 5 })).toHaveLength(5);
    expect(pickTopicIdeas({ ...base, ideas: ideas.slice(0, 3), history: [] })).toHaveLength(3);
  });

  it("keeps same-lane cards apart inside a block", () => {
    const lanes: IdeaLane[] = ["double", "texas", "everyday", "everyday"];
    const ideas = lanes.map((lane, i) => idea(`Item${i}q`, { lane }));
    for (const hostId of ["a", "b", "c", "d", "e", "f"]) {
      const out = pickTopicIdeas({ ...base, hostId, ideas });
      expect(out).toHaveLength(4);
      for (let i = 1; i < out.length; i++) expect(out[i].lane).not.toBe(out[i - 1].lane);
    }
  });

  it("spaces lanes across real data whenever a block allows it", () => {
    const ideas = rawIdeas as TopicIdea[];
    for (const hostId of ["h1", "h2", "h3"]) {
      const out = pickTopicIdeas({ ...base, hostId, ideas });
      for (let b = 0; b < out.length; b += 6) {
        const block = out.slice(b, b + 6);
        const counts = new Map<string, number>();
        block.forEach((c) => counts.set(c.lane, (counts.get(c.lane) ?? 0) + 1));
        if (Math.max(...counts.values()) <= Math.ceil(block.length / 2)) {
          for (let i = 1; i < block.length; i++) expect(block[i].lane).not.toBe(block[i - 1].lane);
        }
      }
    }
  });

  it("is stable per host and week, different otherwise", () => {
    const ideas = rawIdeas as TopicIdea[];
    const a = pickTopicIdeas({ ...base, ideas });
    expect(pickTopicIdeas({ ...base, ideas, now: new Date(now.getTime() + 60_000) })).toEqual(a);
    expect(pickTopicIdeas({ ...base, ideas, now: new Date(now.getTime() + 7 * DAY) }).map((c) => c.key)).not.toEqual(a.map((c) => c.key));
    expect(pickTopicIdeas({ ...base, ideas, hostId: "host-2" }).map((c) => c.key)).not.toEqual(a.map((c) => c.key));
  });

  it("never repeats a key", () => {
    const ideas = [...(rawIdeas as TopicIdea[]), idea("Blue")];
    const history = [entry("Dinosaurs", 300, 80), entry("Dinosaurs again", 300, 80)];
    const keys = pickTopicIdeas({ ...base, ideas, history }).map((c) => c.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("is fast on 550 ideas vs 400 history entries", () => {
    const ideas = rawIdeas as TopicIdea[];
    const history: TopicHistoryEntry[] = Array.from({ length: 400 }, (_, i) => ({
      name: `The history topic number ${i} of the night`,
      topic: `Words about history ${i} include several things`,
      keys: [`history topic ${i}`, `words about history ${i}`, `things ${i}`],
      runs: [{ date: "Mar 4", playedAt: new Date(now.getTime() - (200 + i) * DAY).toISOString(), percentRight: 60 }],
    }));
    const tonight = Array.from({ length: 12 }, (_, i) => `Tonight board ${i}`);
    const t0 = performance.now();
    pickTopicIdeas({ ...base, ideas, history, tonight });
    expect(performance.now() - t0).toBeLessThan(200);
  });

  it("does not offer a bring-back for a topic re-run days ago under another spelling", () => {
    const history = buildTopicHistory(
      [
        { categoryId: "a", name: "Periodic tables", topic: "Periodic tables", playedAt: "2026-05-27T23:00:00Z", answered: 100, correct: 70 },
        { categoryId: "b", name: "The Periodic Table", topic: "The Periodic Table", playedAt: "2026-12-09T23:00:00Z", answered: 100, correct: 70 },
      ],
      now,
    );
    const out = pickTopicIdeas({ ...base, ideas: [idea("Other")], history });
    expect(out.filter((c) => c.bringBack)).toEqual([]);
  });

  it("keeps the others in the same order when one idea is used", () => {
    const ideas = Array.from({ length: 30 }, (_, i) => idea(`Alpha${i} Beta${i} Gamma${i}`));
    const first = pickTopicIdeas({ ...base, ideas, limit: 30 }).map((c) => c.key);
    const used = first[4];
    const second = pickTopicIdeas({ ...base, ideas, limit: 30, tonight: [used.replace("idea:", "")] }).map((c) => c.key);
    expect(second).toEqual(first.filter((k) => k !== used));
  });
});
