import { describe, it, expect } from "vitest";

import ideas from "@/lib/host/topicIdeas.json";
import { CreateCategoryBodySchema } from "@/lib/api/schemas";

const LANES = ["double", "calendar", "texas", "popculture", "everyday"];
const GAME_ID = "123e4567-e89b-42d3-a456-426614174000";

type Idea = {
  name: string;
  topic: string;
  hook: string;
  months: number[];
  lane: string;
  star: boolean;
};

const list = ideas as Idea[];
const within = (s: unknown, max: number) =>
  typeof s === "string" && s.length >= 1 && s.length <= max;

describe("topicIdeas.json", () => {
  it("has 550 entries", () => {
    expect(list).toHaveLength(550);
  });

  it("every entry has the right shape", () => {
    const bad: string[] = [];
    for (const i of list) {
      const ok =
        within(i.name, 28) &&
        within(i.topic, 120) &&
        within(i.hook, 130) &&
        Array.isArray(i.months) &&
        i.months.every((m) => Number.isInteger(m) && m >= 1 && m <= 12) &&
        LANES.includes(i.lane) &&
        typeof i.star === "boolean";
      if (!ok) bad.push(String(i.name));
    }
    expect(bad, `bad entries: ${bad.join(", ")}`).toEqual([]);
  });

  it("has no names that match ignoring case", () => {
    const seen = new Set<string>();
    const dupes: string[] = [];
    for (const i of list) {
      const k = i.name.toLowerCase();
      if (seen.has(k)) dupes.push(i.name);
      seen.add(k);
    }
    expect(dupes, `duplicate names: ${dupes.join(", ")}`).toEqual([]);
  });

  it("every entry is accepted by the create-category route schema", () => {
    const bad = list
      .filter(
        (i) =>
          !CreateCategoryBodySchema.safeParse({
            gameId: GAME_ID,
            name: i.name,
            topic: i.topic,
            position: 1,
          }).success,
      )
      .map((i) => i.name);
    expect(bad, `rejected: ${bad.join(", ")}`).toEqual([]);
  });
});
