import { describe, expect, it } from "vitest";
import { gameStarted, leaderKey } from "@/lib/experience/shared/scene";
import * as harvest from "@/lib/experience/november/harvest";

const scores = [
  { player_key: "a", score: 300 },
  { player_key: "b", score: 900 },
];

describe("leaderKey", () => {
  it("the one clear top scorer, only on the board, standings, between-games and winner screens", () => {
    expect(leaderKey("board", scores)).toBe("b");
    expect(leaderKey("winner", scores)).toBe("b");
    expect(leaderKey("standings", scores)).toBe("b");
    expect(leaderKey("between-games", scores)).toBe("b");
    expect(leaderKey("question", scores)).toBeNull();
  });
  it("a tie is null", () => {
    expect(leaderKey("board", [...scores, { player_key: "c", score: 900 }])).toBeNull();
  });
  it("zero scores is null", () => {
    expect(leaderKey("board", [{ player_key: "a", score: 0 }])).toBeNull();
    expect(leaderKey("board", [])).toBeNull();
  });
  it("a single scorer above zero leads", () => {
    expect(leaderKey("board", [{ player_key: "a", score: 5 }])).toBe("a");
  });
});

describe("gameStarted", () => {
  it("true by a reveal event for the current game", () => {
    expect(gameStarted({ currentGameId: "g1", reveals: [{ gameId: "g1", event: "reveal" }], scores: [] })).toBe(true);
  });
  it("ignores another game's reveal and non-reveal events", () => {
    expect(gameStarted({ currentGameId: "g1", reveals: [{ gameId: "g2", event: "reveal" }], scores: [] })).toBe(false);
    expect(gameStarted({ currentGameId: "g1", reveals: [{ gameId: "g1", event: "open" }], scores: [] })).toBe(false);
  });
  it("true by an answer or a score", () => {
    expect(gameStarted({ currentGameId: null, reveals: [], scores: [{ score: 0, answered_count: 1 }] })).toBe(true);
    expect(gameStarted({ currentGameId: null, reveals: [], scores: [{ score: 10 }] })).toBe(true);
  });
  it("false with nothing yet", () => {
    expect(gameStarted({ currentGameId: "g1", reveals: [], scores: [{ score: 0 }] })).toBe(false);
  });
});

describe("November harvest keeps re-exporting the shared rules", () => {
  it("same functions", () => {
    expect(harvest.leaderKey).toBe(leaderKey);
    expect(harvest.gameStarted).toBe(gameStarted);
  });
});
