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
