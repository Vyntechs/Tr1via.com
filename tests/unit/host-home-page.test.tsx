// app/host/page.tsx: what the home page hands to HostHomeClient for past nights.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const nav = vi.hoisted(() => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
  notFound: vi.fn(() => {
    throw new Error("NOT_FOUND");
  }),
}));
vi.mock("next/navigation", () => nav);

vi.mock("@/app/host/HostHomeClient", () => ({
  HostHomeClient: () => null,
}));

vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServer: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
  }),
}));

vi.mock("@/lib/api/resetNightCounts", () => ({ fetchResetPreview: async () => null }));

const adminHolder = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock("@/lib/supabase/admin", () => ({ getSupabaseAdmin: () => adminHolder.admin }));

import HostHomePage from "@/app/host/page";
import { makeFakeAdmin, makeWorld, daysAgo, type NightSpec } from "./helpers/fake-host-admin";

type HomeProps = {
  tonight: { nightId: string; isToday: boolean; date: string } | null;
  previousGames: Array<{ nightId: string; topicsByGame: [string[], string[]]; date: string }>;
  inSetup: Array<{ nightId: string }>;
  pastNightTotal: number;
};

// The page returns <HostHomeClient .../>; read the element's props directly.
async function props(specs: NightSpec[]) {
  adminHolder.admin = makeFakeAdmin(makeWorld(specs));
  const el = (await HostHomePage()) as { props: HomeProps };
  return el.props;
}

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("host home: past nights", () => {
  it("a past night passes all 12 of its topics, 6 per game", async () => {
    const p = await props([
      { id: "new", created_at: daysAgo(0) },
      { id: "old", created_at: daysAgo(7), opened_at: daysAgo(7) },
    ]);
    expect(p.previousGames).toHaveLength(1);
    expect(p.previousGames[0].topicsByGame[0]).toHaveLength(6);
    expect(p.previousGames[0].topicsByGame[1]).toHaveLength(6);
    expect(p.previousGames[0].topicsByGame[1][0]).toBe("old cat 7");
  });

  it("shows 8 past nights and says how many exist in all", async () => {
    const specs: NightSpec[] = [{ id: "new", created_at: daysAgo(0) }];
    for (let i = 1; i <= 10; i++) {
      specs.push({ id: `old${i}`, created_at: daysAgo(i * 7), opened_at: daysAgo(i * 7) });
    }
    const p = await props(specs);
    expect(p.previousGames).toHaveLength(8);
    expect(p.pastNightTotal).toBe(10);
  });

  it("a past night's date is the night it was opened (Wed Dec 2), not when it was created", async () => {
    const p = await props([
      { id: "new", created_at: daysAgo(0) },
      {
        id: "old",
        created_at: "2026-11-28T14:53:43Z",
        opened_at: "2026-12-03T00:48:37Z",
      },
    ]);
    expect(p.previousGames[0].date).toBe("Wed Dec 2");
  });

  it("shows the 8 most recently played nights, even when creation order differs", async () => {
    const specs: NightSpec[] = [{ id: "new", created_at: daysAgo(0) }];
    for (let i = 1; i <= 10; i++) {
      specs.push({ id: `old${i}`, created_at: daysAgo(i * 7), opened_at: daysAgo(i * 7) });
    }
    // Created longest ago, but played yesterday: must lead the list.
    specs[10] = { id: "old10", created_at: daysAgo(70), opened_at: daysAgo(1) };
    const p = await props(specs);
    expect(p.previousGames.map((r) => r.nightId)).toEqual([
      "old10", "old1", "old2", "old3", "old4", "old5", "old6", "old7",
    ]);
  });

  it("never shows another host's night", async () => {
    const p = await props([
      { id: "other-live", hostId: "h2", created_at: daysAgo(0), opened_at: daysAgo(0) },
      { id: "other-setup", hostId: "h2", created_at: daysAgo(1) },
      { id: "mine-new", created_at: daysAgo(2) },
      { id: "mine-old", created_at: daysAgo(9), opened_at: daysAgo(9) },
    ]);
    expect(p.tonight?.nightId).toBe("mine-new");
    expect(p.previousGames.map((r) => r.nightId)).toEqual(["mine-old"]);
    expect(p.inSetup).toEqual([]);
    expect(p.pastNightTotal).toBe(1);
  });
});

describe("host home: tonight and player counts", () => {
  it("calls a night opened at 6:20pm Chicago 'today' when the date shown says Wed Dec 9", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T03:00:00Z"));
    const p = await props([
      { id: "tonight", created_at: "2026-12-05T15:00:00Z", opened_at: "2026-12-10T00:20:23Z" },
    ]);
    expect(p.tonight?.nightId).toBe("tonight");
    expect(p.tonight?.date).toBe("Wed Dec 9");
    expect(p.tonight?.isToday).toBe(true);
  });

  it("still shows the past nights, with the player count unknown (null), when the players lookup fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    adminHolder.admin = makeFakeAdmin(
      makeWorld([
        { id: "new", created_at: daysAgo(0) },
        { id: "old", created_at: daysAgo(7), opened_at: daysAgo(7) },
      ]),
      { errors: { players: { message: "players down" } } },
    );
    const el = (await HostHomePage()) as { props: { previousGames: Array<{ nightId: string; players: number | null }> } };
    expect(el.props.previousGames.map((r) => [r.nightId, r.players])).toEqual([["old", null]]);
    expect(console.error).toHaveBeenCalledWith("[host] player counts failed", "players lookup failed: players down");
  });
});

describe("host home: the live night is the big button", () => {
  const NOW = "2026-12-08T13:00:00Z";
  const minutesAgo = (m: number) => new Date(new Date(NOW).getTime() - m * 60_000).toISOString();
  type FullProps = HomeProps & { tonight: (NonNullable<HomeProps["tonight"]> & { status: string }) | null };

  async function fullProps(specs: NightSpec[]) {
    return (await props(specs)) as FullProps;
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(NOW));
  });

  const LIVE_NOW: NightSpec = {
    id: "live-now",
    created_at: daysAgo(3),
    opened_at: minutesAgo(20),
    games: [{ state: "live", started_at: minutesAgo(20) }],
  };
  const NEXT_WEEK: NightSpec = { id: "next-week", created_at: daysAgo(0) };

  it("a show running now stays on the big button even when a newer night was created after it", async () => {
    const p = await fullProps([NEXT_WEEK, LIVE_NOW]);
    expect(p.tonight?.nightId).toBe("live-now");
    expect(p.tonight?.status).toBe("live");
    expect(p.inSetup[0].nightId).toBe("next-week");
  });

  it("a finished night is not the big button; it is in the past nights", async () => {
    const p = await fullProps([
      {
        id: "finished",
        created_at: daysAgo(1),
        opened_at: daysAgo(1),
        games: [{ state: "done" }, { state: "done" }],
      },
    ]);
    expect(p.tonight).toBeNull();
    expect(p.previousGames[0].nightId).toBe("finished");
  });

  it("an old night abandoned mid-game does not take the big button from the newest unopened night", async () => {
    const p = await fullProps([
      { id: "newest", created_at: daysAgo(0) },
      {
        id: "abandoned",
        created_at: daysAgo(30),
        opened_at: daysAgo(30),
        games: [{ state: "live", started_at: daysAgo(30) }],
      },
    ]);
    expect(p.tonight?.nightId).toBe("newest");
    expect(p.tonight?.status).toBe("setup");
    expect(p.previousGames.map((r) => r.nightId)).toContain("abandoned");
  });

  it("counts every night past setup, including a live headliner, like /host/nights does", async () => {
    const p = await fullProps([NEXT_WEEK, LIVE_NOW]);
    expect(p.pastNightTotal).toBe(1);
  });

  it("a stale live night (3 days old, never finished) that is the only night is the live headliner", async () => {
    const p = await fullProps([
      {
        id: "stale",
        created_at: daysAgo(4),
        opened_at: minutesAgo(3 * 24 * 60),
        games: [{ state: "live", started_at: minutesAgo(3 * 24 * 60) }],
      },
    ]);
    expect(p.tonight?.nightId).toBe("stale");
    expect(p.tonight?.status).toBe("live");
    expect(p.previousGames).toEqual([]);
  });

  it("pastNightTotal counts a closed night that never ran (stage is finished, not setup)", async () => {
    const p = await fullProps([
      { id: "closed-unrun", created_at: daysAgo(5), closed_at: daysAgo(4) },
      NEXT_WEEK,
    ]);
    expect(p.pastNightTotal).toBe(1);
  });

  it("finale: the only night, opened today, game 2 done and not closed, is a past night, not tonight", async () => {
    const p = await fullProps([
      {
        id: "finale",
        created_at: daysAgo(1),
        opened_at: minutesAgo(120),
        closed_at: null,
        games: [{ state: "done", started_at: minutesAgo(110) }, { state: "done", started_at: minutesAgo(60) }],
      },
    ]);
    expect(p.tonight).toBeNull();
    expect(p.previousGames[0].nightId).toBe("finale");
  });

  it("a first-time host (flag false) with a fresh live night is recognised as returning, with the live headliner", async () => {
    adminHolder.admin = makeFakeAdmin(makeWorld([LIVE_NOW], { is_first_night_complete: false }));
    const p = ((await HostHomePage()) as { props: FullProps & { isFirstNightComplete: boolean } }).props;
    expect(p.isFirstNightComplete).toBe(true);
    expect(p.tonight?.status).toBe("live");
  });

  it("a first-timer with two same-venue setup twins made seconds apart gets the older one she built, not the newer empty one", async () => {
    const world = makeWorld(
      [
        { id: "empty-twin", created_at: "2026-12-08T11:00:07.000Z" },
        { id: "built", created_at: "2026-12-08T11:00:06.000Z" },
      ],
      { is_first_night_complete: false },
    );
    // A tap stores every night with these columns; the fake world omits them.
    for (const n of world.nights) {
      Object.assign(n, {
        theme_key: null,
        current_run_id: null,
        answer_engine: "legacy",
        answer_engine_latched_at: null,
        room_revision: 0,
        control_revision: 0,
      });
    }
    // Only the older twin has categories; the newer one is empty.
    world.categories = world.categories.filter((c) => !String(c.game_id).startsWith("empty-twin"));
    for (const g of world.games) {
      if (g.night_id === "empty-twin") Object.assign(g, { state: "draft", category_count: 6, question_count: 7 });
    }
    adminHolder.admin = makeFakeAdmin(world);
    const p = ((await HostHomePage()) as { props: FullProps }).props;
    expect(p.tonight?.nightId).toBe("built");
  });

  it("makes no games lookup of its own to decide whether the night is live", async () => {
    const notCalls: Array<[string, unknown[]]> = [];
    const admin = makeFakeAdmin(makeWorld([NEXT_WEEK, LIVE_NOW]));
    const realFrom = admin.from.bind(admin);
    admin.from = (table: string) => {
      const b = realFrom(table) as Record<string, unknown>;
      const realNot = b.not as (...a: unknown[]) => unknown;
      b.not = (...a: unknown[]) => {
        notCalls.push([table, a]);
        return realNot(...a);
      };
      return b as ReturnType<typeof realFrom>;
    };
    adminHolder.admin = admin;
    await HostHomePage();
    expect(notCalls.filter(([, a]) => a[0] === "started_at")).toEqual([]);
  });
});

type LooseProps = {
  isFirstNightComplete: boolean;
  lifetime: { nights: number; questions: number | null };
};

describe("host home: a returning host is recognised", () => {
  async function loose(specs: NightSpec[], host: Record<string, unknown>) {
    adminHolder.admin = makeFakeAdmin(makeWorld(specs, host));
    return ((await HostHomePage()) as { props: LooseProps }).props;
  }

  it("a host whose flag is false but who ran an older night is not a first-timer", async () => {
    const p = await loose(
      [
        { id: "new", created_at: daysAgo(0) },
        { id: "old", created_at: daysAgo(7), opened_at: daysAgo(7) },
      ],
      { is_first_night_complete: false },
    );
    expect(p.isFirstNightComplete).toBe(true);
  });

  it("a host whose flag is false and who never ran a night is a first-timer", async () => {
    const p = await loose([{ id: "built", created_at: daysAgo(0) }], { is_first_night_complete: false });
    expect(p.isFirstNightComplete).toBe(false);
  });

  it("a host whose first show just finished (flag never set) gets the dashboard, not the welcome screen", async () => {
    const p: any = await loose(
      [{ id: "first", created_at: daysAgo(1), opened_at: daysAgo(1), games: [{ state: "done" }, { state: "done" }] }],
      { is_first_night_complete: false },
    );
    expect(p.tonight).toBeNull();
    expect(p.isFirstNightComplete).toBe(true);
    expect(p.previousGames[0].nightId).toBe("first");
  });

  it("a host whose flag is true is not a first-timer", async () => {
    const p = await loose([], { is_first_night_complete: true });
    expect(p.isFirstNightComplete).toBe(true);
  });
});

describe("host home: honest failures and bounded requests", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("a failed host lookup throws and does not send her to onboarding", async () => {
    adminHolder.admin = makeFakeAdmin(makeWorld([]), { errors: { hosts: { message: "db down" } } });
    await expect(HostHomePage()).rejects.toThrow("host lookup failed");
    expect(nav.redirect).not.toHaveBeenCalled();
  });

  it("no host row (and no error) still goes to onboarding", async () => {
    adminHolder.admin = makeFakeAdmin({ ...makeWorld([]), hosts: [] });
    await expect(HostHomePage()).rejects.toThrow("REDIRECT:/host/onboarding");
  });

  it("a host with 40 nights makes no request with more than 60 values in .in()", async () => {
    const specs: NightSpec[] = [];
    for (let i = 0; i < 40; i++) {
      specs.push({ id: `n${i}`, created_at: daysAgo(i * 7), opened_at: daysAgo(i * 7) });
    }
    const inCalls: Array<{ table: string; col: string; size: number }> = [];
    adminHolder.admin = makeFakeAdmin(makeWorld(specs), { inCalls });
    await HostHomePage();
    expect(Math.max(0, ...inCalls.map((c) => c.size))).toBeLessThanOrEqual(60);
  });

  it("lifetime nights is how many of her nights ran, with no extra nights request", async () => {
    const calls: string[] = [];
    const world = makeWorld([
      { id: "new", created_at: daysAgo(0) },
      { id: "a", created_at: daysAgo(7), opened_at: daysAgo(7) },
      { id: "b", created_at: daysAgo(14), games: [{ state: "done", started_at: daysAgo(14) }] },
    ]);
    const admin = makeFakeAdmin(world);
    adminHolder.admin = {
      from(t: string) {
        calls.push(t);
        return admin.from(t);
      },
    };
    const p = ((await HostHomePage()) as { props: LooseProps }).props;
    expect(p.lifetime.nights).toBe(2);
    expect(calls.filter((t) => t === "nights")).toHaveLength(1);
  });

  it("lifetime questions is null, and the page still renders, when the question count fails", async () => {
    adminHolder.admin = makeFakeAdmin(
      makeWorld([{ id: "a", created_at: daysAgo(7), opened_at: daysAgo(7) }]),
      { errors: { questions: { message: "count down" } } },
    );
    const p = ((await HostHomePage()) as { props: LooseProps }).props;
    expect(p.lifetime.questions).toBeNull();
    expect(p.lifetime.nights).toBe(1);
  });
});
