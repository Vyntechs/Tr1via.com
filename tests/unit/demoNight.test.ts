// The dev pages' demo night has the production shape: a game's
// questionCount is PER CATEGORY (games.question_count, default 7), so
// categoryCount × questionCount is the game's whole board. December's town
// tree reads it.

import { describe, expect, it } from "vitest";
import { demoNight } from "@/lib/experience/demoNight";
import { treeProgress } from "@/lib/experience/december/lights";

describe("demoNight", () => {
  it("each game's categoryCount × questionCount is that game's real board", () => {
    const { snapshot } = demoNight({ moment: "board", nowMs: Date.parse("2026-12-20T02:00:00Z") });
    for (const game of snapshot.games) {
      const cats = snapshot.categories.filter((c) => c.gameId === game.id);
      const rows = snapshot.questions.filter((q) => cats.some((c) => c.id === q.categoryId));
      expect(game.categoryCount).toBe(cats.length);
      expect(game.categoryCount * game.questionCount).toBe(rows.length);
    }
  });

  it("between games the town tree reads half the night (all of game 1 played)", () => {
    const { snapshot } = demoNight({ moment: "between-games", nowMs: Date.parse("2026-12-20T02:00:00Z") });
    expect(treeProgress(snapshot)).toBe(0.5);
  });
});
