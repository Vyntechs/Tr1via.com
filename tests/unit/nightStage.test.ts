import { describe, expect, it } from "vitest";
import {
  bucketNights,
  nightJustEnded,
  nightStage,
  type StageGame,
  type StageNight,
} from "@/lib/host/nightStage";

function night(over: Partial<StageNight> & { id: string }): StageNight {
  return { created_at: "2026-12-01T12:00:00Z", opened_at: null, closed_at: null, ...over };
}
function game(
  game_no: number,
  state: string,
  started_at: string | null = null,
  ended_at: string | null = null,
): StageGame {
  return { game_no, state, started_at, ended_at };
}

describe("nightStage", () => {
  it("closed night is finished", () => {
    expect(nightStage(night({ id: "a", opened_at: "2026-12-01T20:00:00Z", closed_at: "2026-12-01T23:00:00Z" }), [])).toBe("finished");
  });
  it("game 2 done is finished", () => {
    expect(nightStage(night({ id: "a", opened_at: "2026-12-01T20:00:00Z" }), [game(1, "done"), game(2, "done")])).toBe("finished");
  });
  it("game 1 done with no game 2 is finished", () => {
    expect(nightStage(night({ id: "a", opened_at: "2026-12-01T20:00:00Z" }), [game(1, "done")])).toBe("finished");
  });
  it("game 1 done but game 2 still going is live", () => {
    expect(nightStage(night({ id: "a", opened_at: "2026-12-01T20:00:00Z" }), [game(1, "done"), game(2, "live", "2026-12-01T21:00:00Z")])).toBe("live");
  });
  it("opened with game 2 live is live", () => {
    expect(nightStage(night({ id: "a", opened_at: "2026-12-01T20:00:00Z" }), [game(1, "done"), game(2, "live")])).toBe("live");
  });
  it("unopened but a game has started is live", () => {
    expect(nightStage(night({ id: "a" }), [game(1, "live", "2026-12-01T20:00:00Z")])).toBe("live");
  });
  it("untouched night is setup", () => {
    expect(nightStage(night({ id: "a" }), [game(1, "setup")])).toBe("setup");
  });
});

describe("bucketNights", () => {
  const now = new Date("2026-12-10T01:00:00Z");
  const nextWeek = night({ id: "next-week", created_at: "2026-12-08T15:00:00Z" });
  const tonight = night({ id: "tonight", created_at: "2026-12-02T15:00:00Z", opened_at: "2026-12-10T00:20:23Z" });

  it("fresh live night is the headliner; unopened night waits in setup", () => {
    const games = new Map([["tonight", [game(1, "live", "2026-12-10T00:30:00Z")]]]);
    const b = bucketNights([nextWeek, tonight], games, now);
    expect(b.headliner?.id).toBe("tonight");
    expect(b.headlinerStage).toBe("live");
    expect(b.inSetup.map((n) => n.id)).toEqual(["next-week"]);
    expect(b.past).toEqual([]);
  });

  it("once tonight is finished, the next unfinished night headlines and tonight is past", () => {
    const games = new Map([["tonight", [game(1, "done"), game(2, "done")]]]);
    const b = bucketNights([nextWeek, tonight], games, now);
    expect(b.headliner?.id).toBe("next-week");
    expect(b.headlinerStage).toBe("setup");
    expect(b.past.map((n) => n.id)).toEqual(["tonight"]);
  });

  it("no headliner when the only night is finished", () => {
    const games = new Map([["tonight", [game(1, "done"), game(2, "done")]]]);
    const b = bucketNights([tonight], games, now);
    expect(b.headliner).toBeNull();
    expect(b.headlinerStage).toBeNull();
    expect(b.past).toHaveLength(1);
  });

  it("an abandoned old live night does not beat the newest unopened night", () => {
    const old = night({ id: "old", created_at: "2026-07-20T12:00:00Z", opened_at: "2026-07-22T00:00:00Z" });
    const games = new Map([["old", [game(1, "done"), game(2, "live", "2026-07-22T01:00:00Z")]]]);
    const b = bucketNights([nextWeek, old], games, now);
    expect(b.headliner?.id).toBe("next-week");
    expect(b.past.map((n) => n.id)).toEqual(["old"]);
  });

  it("a live night opened 3 days ago is still the headliner when nothing else is unfinished", () => {
    const stale = night({ id: "stale", opened_at: "2026-12-07T00:00:00Z" });
    const games = new Map([["stale", [game(1, "live", "2026-12-07T00:30:00Z")]]]);
    const b = bucketNights([stale], games, now);
    expect(b.headliner?.id).toBe("stale");
    expect(b.headlinerStage).toBe("live");
  });

  it("past is newest played first, setup is newest created first", () => {
    const a = night({ id: "a", created_at: "2026-11-01T00:00:00Z", opened_at: "2026-11-05T00:00:00Z", closed_at: "2026-11-05T03:00:00Z" });
    const c = night({ id: "c", created_at: "2026-10-01T00:00:00Z", opened_at: "2026-11-20T00:00:00Z", closed_at: "2026-11-20T03:00:00Z" });
    const s1 = night({ id: "s1", created_at: "2026-12-05T00:00:00Z" });
    const s2 = night({ id: "s2", created_at: "2026-12-06T00:00:00Z" });
    const b = bucketNights([s2, s1, a, c], new Map(), now);
    expect(b.headliner?.id).toBe("s2");
    expect(b.inSetup.map((n) => n.id)).toEqual(["s1"]);
    expect(b.past.map((n) => n.id)).toEqual(["c", "a"]);
  });

  it("a never-opened night whose game started 10 minutes ago headlines over a newer unopened night", () => {
    const started = night({ id: "started", created_at: "2026-12-02T15:00:00Z" });
    const games = new Map([["started", [game(1, "live", "2026-12-10T00:50:00Z")]]]);
    const b = bucketNights([nextWeek, started], games, now);
    expect(b.headliner?.id).toBe("started");
    expect(b.headlinerStage).toBe("live");
    expect(b.inSetup.map((n) => n.id)).toEqual(["next-week"]);
  });

  it("a never-opened night with finished started games is past, not setup", () => {
    const done = night({ id: "done", created_at: "2026-12-02T15:00:00Z" });
    const games = new Map([["done", [game(1, "done", "2026-12-03T01:00:00Z"), game(2, "done", "2026-12-03T02:00:00Z")]]]);
    const b = bucketNights([nextWeek, done], games, now);
    expect(b.headliner?.id).toBe("next-week");
    expect(b.past.map((n) => n.id)).toEqual(["done"]);
    expect(b.inSetup).toEqual([]);
  });

  it("of two fresh live nights, the one with the later activity headlines", () => {
    const early = night({ id: "early", created_at: "2026-12-09T10:00:00Z", opened_at: "2026-12-09T20:00:00Z" });
    const late = night({ id: "late", created_at: "2026-12-01T10:00:00Z", opened_at: "2026-12-09T19:00:00Z" });
    const games = new Map([
      ["early", [game(1, "live", "2026-12-09T20:05:00Z")]],
      ["late", [game(1, "live", "2026-12-10T00:40:00Z")]],
    ]);
    const b = bucketNights([early, late], games, now);
    expect(b.headliner?.id).toBe("late");
    expect(b.past.map((n) => n.id)).toEqual(["early"]);
  });

  it("a closed night that never ran is past, not setup", () => {
    const closed = night({ id: "closed", created_at: "2026-12-02T15:00:00Z", closed_at: "2026-12-03T00:00:00Z" });
    const games = new Map([["closed", [game(1, "ready"), game(2, "ready")]]]);
    const b = bucketNights([nextWeek, closed], games, now);
    expect(b.headliner?.id).toBe("next-week");
    expect(b.past.map((n) => n.id)).toEqual(["closed"]);
    expect(b.inSetup).toEqual([]);
  });
});

describe("nightJustEnded", () => {
  const now = new Date("2026-12-09T02:00:00Z");
  const opened = night({ id: "a", opened_at: "2026-12-09T00:30:00Z" });
  it("is true for a finished, unclosed night that ended 10 minutes ago", () => {
    const games = [
      game(1, "done", "2026-12-09T00:40:00Z", "2026-12-09T01:20:00Z"),
      game(2, "done", "2026-12-09T01:30:00Z", "2026-12-09T01:50:00Z"),
    ];
    expect(nightJustEnded(opened, games, now)).toBe(true);
  });
  it("is false when it ended 3 days ago", () => {
    const o = night({ id: "a", opened_at: "2026-12-06T00:30:00Z" });
    const games = [
      game(1, "done", "2026-12-06T00:40:00Z", "2026-12-06T01:20:00Z"),
      game(2, "done", "2026-12-06T01:30:00Z", "2026-12-06T01:50:00Z"),
    ];
    expect(nightJustEnded(o, games, now)).toBe(false);
  });
  it("is false once the night is closed", () => {
    const c = night({ id: "a", opened_at: "2026-12-09T00:30:00Z", closed_at: "2026-12-09T01:55:00Z" });
    const games = [game(1, "done", "2026-12-09T00:40:00Z"), game(2, "done", "2026-12-09T01:30:00Z", "2026-12-09T01:50:00Z")];
    expect(nightJustEnded(c, games, now)).toBe(false);
  });
  it("is false while the night is still live", () => {
    const games = [game(1, "done", "2026-12-09T00:40:00Z"), game(2, "live", "2026-12-09T01:30:00Z")];
    expect(nightJustEnded(opened, games, now)).toBe(false);
  });
});
