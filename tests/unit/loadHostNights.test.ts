import { describe, it, expect, beforeEach, vi } from "vitest";
import { loadHostNights } from "@/lib/host/loadHostNights";

type Call = unknown[];
let calls: Call[] = [];
let reply: { data: unknown; error: { message: string } | null };
let pickedRows: Array<{ category_id: string }> = [];

function fakeAdmin() {
  const builder: Record<string, unknown> = {};
  let table = "";
  for (const m of ["select", "eq", "in", "order", "limit"]) {
    builder[m] = (...a: unknown[]) => {
      calls.push([m, ...a]);
      return builder;
    };
  }
  builder.then = (resolve: (v: unknown) => unknown) => resolve(table === "questions" ? { data: pickedRows, error: null } : reply);
  return {
    from: (name: string) => {
      table = name;
      calls.push(["from", name]);
      return builder;
    },
  } as unknown as Parameters<typeof loadHostNights>[0];
}

function cat(id: string, gameId: string, position: number, name = id) {
  return {
    id,
    name,
    game_id: gameId,
    position,
    state: "ready",
    created_at: "2026-01-01T00:00:00Z",
  };
}

function game(id: string, gameNo: number, categories: unknown[]) {
  return { id, game_no: gameNo, state: "ended", started_at: null, ended_at: null, categories };
}

function night(id: string, createdAt: string, games: unknown[]) {
  return { id, host_id: "H", created_at: createdAt, games };
}

beforeEach(() => {
  calls = [];
  reply = { data: [], error: null };
  pickedRows = [];
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("loadHostNights", () => {
  it("makes one request to nights with the nested select and no .in filter", async () => {
    await loadHostNights(fakeAdmin(), "H");
    expect(calls.filter((c) => c[0] === "from")).toEqual([["from", "nights"]]);
    expect(calls).toContainEqual([
      "select",
      "*, games(id, game_no, state, started_at, ended_at, categories(id, name, game_id, position, state, created_at))",
    ]);
    expect(calls).toContainEqual(["eq", "host_id", "H"]);
    expect(calls).toContainEqual(["order", "created_at", { ascending: false }]);
    expect(calls.some((c) => c[0] === "in")).toBe(false);
  });

  it("rejects when Supabase replies with an error", async () => {
    reply = { data: null, error: { message: "boom" } };
    await expect(loadHostNights(fakeAdmin(), "H")).rejects.toThrow("boom");
  });

  it("returns nights in the order the database gave them (newest created first)", async () => {
    reply = {
      data: [
        night("n3", "2026-03-01T00:00:00Z", []),
        night("n2", "2026-02-01T00:00:00Z", []),
        night("n1", "2026-01-01T00:00:00Z", []),
      ],
      error: null,
    };
    const out = await loadHostNights(fakeAdmin(), "H");
    expect(out.map((s) => s.night.id)).toEqual(["n3", "n2", "n1"]);
  });

  it("lists names per game in position order, game 1 then game 2, and [] for a missing game", async () => {
    reply = {
      data: [
        night("n1", "2026-01-01T00:00:00Z", [
          game("g2", 2, [cat("c4", "g2", 1, "Four")]),
          game("g1", 1, [cat("c3", "g1", 2, "Two"), cat("c2", "g1", 1, "One")]),
        ]),
        night("n2", "2026-01-02T00:00:00Z", [game("g3", 1, [])]),
      ],
      error: null,
    };
    const [a, b] = await loadHostNights(fakeAdmin(), "H");
    expect(a.topicsByGame).toEqual([["One", "Two"], ["Four"]]);
    expect(a.games.map((g) => g.game_no)).toEqual([1, 2]);
    expect(a.games[0]).not.toHaveProperty("categories");
    expect(b.topicsByGame).toEqual([[], []]);
  });

  it("shows a doubled slot once, keeping 12 topics for 12 slots", async () => {
    const g1 = [1, 2, 3, 4, 5, 6].map((p) => cat(`a${p}`, "g1", p));
    const g2 = [1, 2, 3, 4, 5, 6].map((p) => cat(`b${p}`, "g2", p));
    g1.push({ ...cat("a1-dup", "g1", 1), state: "draft" });
    reply = {
      data: [
        night("n3", "2026-03-01T00:00:00Z", []),
        night("n2", "2026-02-01T00:00:00Z", [game("g1", 1, g1), game("g2", 2, g2)]),
        night("n1", "2026-01-01T00:00:00Z", []),
      ],
      error: null,
    };
    const out = await loadHostNights(fakeAdmin(), "H");
    const mid = out[1];
    expect(mid.topicsByGame[0].length + mid.topicsByGame[1].length).toBe(12);
    expect(mid.topicsByGame[0]).not.toContain("a1-dup");
  });

  it("lets picked questions decide a doubled slot, asking only about that night's rows", async () => {
    const g1 = [cat("a1", "g1", 1, "Old"), { ...cat("a1-new", "g1", 1, "New"), state: "ready" }];
    reply = { data: [night("n1", "2026-01-01T00:00:00Z", [game("g1", 1, g1)])], error: null };
    pickedRows = [{ category_id: "a1" }];
    const [only] = await loadHostNights(fakeAdmin(), "H");
    expect(only.topicsByGame[0]).toEqual(["Old"]);
    expect(calls).toContainEqual(["in", "category_id", ["a1", "a1-new"]]);
  });
});
