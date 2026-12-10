import { describe, it, expect, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { loadPastNight } from "@/lib/host/loadPastNight";
import type { NightRow } from "@/lib/supabase/types";

type Result = { data?: unknown; error?: { message: string } | null; count?: number };

function fakeAdmin(byTable: Record<string, Result>) {
  const calls: Array<unknown[]> = [];
  return {
    calls,
    admin: {
      from(table: string) {
        calls.push(["from", table]);
        const builder: Record<string, unknown> = {};
        for (const m of ["select", "eq", "in", "is", "order", "limit"]) {
          builder[m] = (...a: unknown[]) => {
            calls.push([table, m, ...a]);
            return builder;
          };
        }
        builder.then = (resolve: (v: unknown) => unknown) => {
          const r = byTable[table] ?? { data: [] };
          return resolve({ data: r.data ?? null, error: r.error ?? null, count: r.count ?? null });
        };
        return builder;
      },
    } as never,
  };
}

const night = {
  id: "N",
  venue_name: "Soul Fire",
  created_at: "2026-12-02T20:00:00Z",
  opened_at: "2026-12-02T23:30:00Z",
  scheduled_at: null,
  closed_at: null,
} as unknown as NightRow;

const games = [
  { id: "g1", night_id: "N", game_no: 1, state: "done", started_at: "x" },
  { id: "g2", night_id: "N", game_no: 2, state: "done", started_at: "x" },
];

function q(id: string, cat: string, pts: number, extra: Record<string, unknown> = {}) {
  return {
    id,
    category_id: cat,
    point_value: pts,
    prompt: `P${id}`,
    options: ["a", "b", "c", "d"],
    correct_index: 2,
    image_url: null,
    is_picked: true,
    ...extra,
  };
}

describe("loadPastNight", () => {
  it("maps games, topics, picked questions, top-3 standings and player count", async () => {
    const { admin, calls } = fakeAdmin({
      games: { data: games },
      categories: {
        data: [
          { id: "c1", game_id: "g1", position: 1, name: "Movies", state: "ready", created_at: "2026-12-01T00:00:00Z" },
          { id: "c2", game_id: "g2", position: 1, name: "Food", state: "ready", created_at: "2026-12-01T00:00:00Z" },
        ],
      },
      questions: { data: [q("q1", "c1", 100), q("q2", "c1", 200, { options: "bad" })] },
      game_scores: {
        data: [
          { game_id: "g1", display_name: "Ann", score: 100 },
          { game_id: "g1", display_name: "Bo", score: 4200 },
          { game_id: "g1", display_name: "Cy", score: 300 },
          { game_id: "g1", display_name: "Di", score: 50 },
        ],
      },
      players: { count: 17 },
    });
    const out = await loadPastNight(admin, night);
    expect(out.venue).toBe("Soul Fire");
    expect(out.nightId).toBe("N");
    expect(out.playedDay).toBe("Wed Dec 2");
    expect(out.playerCount).toBe(17);
    expect(out.games.map((g) => g.gameNo)).toEqual([1, 2]);
    expect(out.games[0].standings).toEqual([
      { displayName: "Bo", score: 4200 },
      { displayName: "Cy", score: 300 },
      { displayName: "Ann", score: 100 },
    ]);
    expect(out.games[1].standings).toEqual([]);
    expect(out.games[0].topics[0].name).toBe("Movies");
    expect(out.games[0].topics[0].questions[0]).toMatchObject({ id: "q1", correctIndex: 2, options: ["a", "b", "c", "d"] });
    expect(out.games[0].topics[0].questions[1].options).toEqual([]);
    expect(out.games[1].topics[0].questions).toEqual([]);
    expect(calls).toContainEqual(["questions", "eq", "is_picked", true]);
    expect(calls).toContainEqual(["questions", "order", "point_value", { ascending: true }]);
    expect(calls).toContainEqual(["players", "is", "removed_at", null]);
    expect(calls).toContainEqual(["players", "eq", "night_id", "N"]);
  });

  it("shows a doubled slot once, as the row that has picked questions", async () => {
    const { admin } = fakeAdmin({
      games: { data: games },
      categories: {
        data: [
          { id: "old", game_id: "g1", position: 1, name: "Ghosts", state: "ready", created_at: "2026-12-01T00:00:00Z" },
          { id: "new", game_id: "g1", position: 1, name: "ghosts", state: "review", created_at: "2026-12-01T01:00:00Z" },
        ],
      },
      questions: { data: [q("q1", "old", 100)] },
      players: { count: 0 },
    });
    const out = await loadPastNight(admin, night);
    expect(out.games[0].topics).toHaveLength(1);
    expect(out.games[0].topics[0].id).toBe("old");
    expect(out.games[0].topics[0].questions.map((x) => x.id)).toEqual(["q1"]);
  });

  it("rejects when a lookup fails", async () => {
    const { admin } = fakeAdmin({
      games: { data: games },
      categories: { error: { message: "boom" } },
    });
    await expect(loadPastNight(admin, night)).rejects.toThrow("categories lookup failed: boom");
  });
});
