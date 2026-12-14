import { describe, it, expect, beforeEach, vi } from "vitest";
import { loadTopicRuns } from "@/lib/host/loadTopicHistory";

type Call = unknown[];
let calls: Call[] = [];
let reply: { data: unknown; error: { message: string } | null };
let rpcReply: unknown;
let withRpc = true;

function fakeAdmin() {
  const builder: Record<string, unknown> = {};
  let table = "";
  for (const m of ["select", "eq", "in"]) {
    builder[m] = (...a: unknown[]) => {
      calls.push([m, ...a]);
      return builder;
    };
  }
  builder.then = (resolve: (v: unknown) => unknown) =>
    resolve(table === "questions" ? { data: [], error: null } : reply);
  const admin: Record<string, unknown> = {
    from: (name: string) => {
      table = name;
      calls.push(["from", name]);
      return builder;
    },
  };
  if (withRpc) {
    admin.rpc = (fn: string, args: unknown) => {
      calls.push(["rpc", fn, args]);
      if (rpcReply instanceof Error) return Promise.reject(rpcReply);
      return Promise.resolve(rpcReply);
    };
  }
  return admin as unknown as Parameters<typeof loadTopicRuns>[0];
}

function cat(id: string, gameId: string, position: number, name = id, topic = `${id} topic`) {
  return { id, name, topic, game_id: gameId, position, state: "ready", created_at: "2026-01-01T00:00:00Z" };
}
function game(id: string, no: number, started: string | null, categories: unknown[]) {
  return { id, game_no: no, started_at: started, categories };
}
function night(id: string, openedAt: string | null, games?: unknown[]) {
  const n: Record<string, unknown> = {
    id,
    opened_at: openedAt,
    scheduled_at: null,
    created_at: "2026-01-01T00:00:00Z",
  };
  if (games) n.games = games;
  return n;
}

beforeEach(() => {
  calls = [];
  reply = { data: [], error: null };
  rpcReply = { data: {}, error: null };
  withRpc = true;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("loadTopicRuns", () => {
  it("makes one nested nights query filtered by host and calls the score rpc", async () => {
    await loadTopicRuns(fakeAdmin(), "H");
    expect(calls.filter((c) => c[0] === "from")).toEqual([["from", "nights"]]);
    const sel = calls.find((c) => c[0] === "select")![1] as string;
    expect(sel).toContain("topic");
    expect(sel).toContain("started_at");
    expect(calls).toContainEqual(["eq", "host_id", "H"]);
    expect(calls).toContainEqual(["rpc", "host_topic_scores", { p_host_id: "H" }]);
  });

  it("returns runs only for started games, with playedAt and scores", async () => {
    reply = {
      data: [
        night("n1", "2026-09-16T00:00:00Z", [
          game("g1", 1, "2026-09-16T01:00:00Z", [cat("c1", "g1", 1, "Sharks", "shark facts")]),
          game("g2", 2, null, [cat("c2", "g2", 1)]),
        ]),
        night("n2", null, [game("g3", 1, null, [cat("c3", "g3", 1)])]),
      ],
      error: null,
    };
    rpcReply = { data: { c1: { answered: 10, correct: 6 } }, error: null };
    const out = await loadTopicRuns(fakeAdmin(), "H");
    expect(out.runs).toEqual([
      { categoryId: "c1", name: "Sharks", topic: "shark facts", playedAt: "2026-09-16T00:00:00Z", answered: 10, correct: 6 },
    ]);
    expect(out.tonight).toEqual([]);
  });

  it("null scores for a category missing from the rpc result", async () => {
    reply = { data: [night("n1", "2026-09-16T00:00:00Z", [game("g1", 1, "x", [cat("c1", "g1", 1)])])], error: null };
    const out = await loadTopicRuns(fakeAdmin(), "H");
    expect(out.runs[0]).toMatchObject({ answered: null, correct: null });
  });

  it("current night goes to tonight, never runs; doubled slot collapses", async () => {
    reply = {
      data: [
        night("cur", "2026-09-16T00:00:00Z", [
          game("g1", 1, "x", [cat("a", "g1", 2, "Second"), cat("b", "g1", 1, "First"), cat("b2", "g1", 1, "First dup")]),
          game("g2", 2, null, [cat("d", "g2", 1, "Later")]),
        ]),
      ],
      error: null,
    };
    const out = await loadTopicRuns(fakeAdmin(), "H", { currentNightId: "cur" });
    expect(out.runs).toEqual([]);
    expect(out.tonight).toHaveLength(3);
    expect(out.tonight.slice(1)).toEqual(["Second", "Later"]);
  });

  it("a doubled slot in a past night yields one run", async () => {
    reply = {
      data: [night("n1", "2026-09-16T00:00:00Z", [game("g1", 1, "x", [cat("a", "g1", 1), cat("b", "g1", 1)])])],
      error: null,
    };
    const out = await loadTopicRuns(fakeAdmin(), "H");
    expect(out.runs).toHaveLength(1);
  });

  it("rpc error, throw, or missing rpc still returns runs and logs once", async () => {
    reply = { data: [night("n1", "2026-09-16T00:00:00Z", [game("g1", 1, "x", [cat("c1", "g1", 1)])])], error: null };
    for (const setup of [
      () => { rpcReply = { data: null, error: { message: "no function" } }; },
      () => { rpcReply = new Error("boom"); },
      () => { withRpc = false; },
    ]) {
      (console.error as unknown as ReturnType<typeof vi.fn>).mockClear();
      withRpc = true;
      setup();
      const out = await loadTopicRuns(fakeAdmin(), "H");
      expect(out.runs[0]).toMatchObject({ answered: null, correct: null });
      expect(console.error).toHaveBeenCalledTimes(1);
      expect((console.error as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0]).toContain("[host/topics]");
    }
  });

  it("treats a night without games as empty", async () => {
    reply = { data: [night("n1", "2026-09-16T00:00:00Z")], error: null };
    expect(await loadTopicRuns(fakeAdmin(), "H")).toEqual({ runs: [], tonight: [] });
  });

  it("throws when the nights query errors", async () => {
    reply = { data: null, error: { message: "db down" } };
    await expect(loadTopicRuns(fakeAdmin(), "H")).rejects.toThrow("db down");
  });
});
