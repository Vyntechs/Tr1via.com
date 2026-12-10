// A finished night (both games done, or closed) has no editor: all four setup
// pages send it to the read-only page. A night that is live or in setup is
// left exactly as it was.
import { beforeEach, describe, expect, it, vi } from "vitest";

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

const auth = vi.hoisted(() => ({ requireOwnedNight: vi.fn(), requireOwnedCategory: vi.fn() }));
vi.mock("@/lib/api/auth", () => auth);

const adminHolder = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock("@/lib/supabase/admin", () => ({ getSupabaseAdmin: () => adminHolder.admin }));
vi.mock("@/lib/theme/resolveTheme", () => ({ resolveTheme: () => "house" }));

vi.mock("@/app/host/setup/[nightId]/HostSetupOverviewClient", () => ({ HostSetupOverviewClient: () => null }));
vi.mock("@/app/host/setup/[nightId]/topic/HostSetupTopicClient", () => ({ HostSetupTopicClient: () => null }));
vi.mock("@/app/host/setup/[nightId]/pick/[categoryId]/HostSetupPickClient", () => ({ HostSetupPickClient: () => null }));
vi.mock("@/app/host/setup/[nightId]/pick/[categoryId]/manual/HostSetupManualClient", () => ({
  HostSetupManualClient: () => null,
}));

import SetupOverviewPage from "@/app/host/setup/[nightId]/page";
import SetupTopicPage from "@/app/host/setup/[nightId]/topic/page";
import SetupPickPage from "@/app/host/setup/[nightId]/pick/[categoryId]/page";
import SetupManualPage from "@/app/host/setup/[nightId]/pick/[categoryId]/manual/page";

type Row = Record<string, unknown>;

// Minimal in-memory admin: eq / in filters; order, limit, select are no-ops.
function fakeAdmin(tables: Record<string, Row[]>, failing: string[] = []) {
  return {
    from(table: string) {
      const filters: Array<(r: Row) => boolean> = [];
      const b: Record<string, unknown> = {};
      const rows = () => (tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
      b.select = () => b;
      b.order = () => b;
      b.limit = () => b;
      b.neq = (c: string, v: unknown) => (filters.push((r) => r[c] !== v), b);
      b.eq = (c: string, v: unknown) => (filters.push((r) => r[c] === v), b);
      b.in = (c: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[c])), b);
      b.is = (c: string, v: unknown) => (filters.push((r) => (r[c] ?? null) === v), b);
      b.maybeSingle = async () => ({ data: rows()[0] ?? null, error: null });
      b.then = (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) =>
        Promise.resolve(
          failing.includes(table) ? { data: null, error: { message: `${table} down` } } : { data: rows(), error: null },
        ).then(res, rej);
      return b;
    },
  };
}

const NIGHT = {
  id: "n1",
  host_id: "h1",
  created_at: "2026-10-01T00:00:00Z",
  opened_at: "2026-10-01T00:00:00Z",
  closed_at: null,
  venue_name: "X",
  theme_key: null,
  room_magic_enabled: false,
};
const HOST = { id: "h1", default_theme_key: null };
const done = { state: "done", started_at: "2026-10-01T01:00:00Z" };

function world(games: Array<{ state: string; started_at: string | null }>, failing: string[] = []) {
  adminHolder.admin = fakeAdmin({
    games: games.map((g, i) => ({ id: `g${i + 1}`, night_id: "n1", game_no: i + 1, ...g })),
    categories: [],
    nights: [NIGHT],
    players: [],
    topic_suggestions: [],
    questions: [],
  }, failing);
  auth.requireOwnedNight.mockResolvedValue({ ok: true, night: NIGHT, host: HOST });
  auth.requireOwnedCategory.mockResolvedValue({
    ok: true,
    night: NIGHT,
    host: HOST,
    category: { id: "c1", game_id: "g1", name: "Cat", topic: "t", state: "generating" },
  });
}

const pages: Array<[string, () => Promise<unknown>]> = [
  ["overview", () => SetupOverviewPage({ params: Promise.resolve({ nightId: "n1" }) })],
  [
    "topic",
    () =>
      SetupTopicPage({
        params: Promise.resolve({ nightId: "n1" }),
        searchParams: Promise.resolve({ game: "g1", position: "1" }),
      }),
  ],
  ["pick", () => SetupPickPage({ params: Promise.resolve({ nightId: "n1", categoryId: "c1" }) })],
  [
    "manual",
    () =>
      SetupManualPage({
        params: Promise.resolve({ nightId: "n1", categoryId: "c1" }),
        searchParams: Promise.resolve({}),
      }),
  ],
];

beforeEach(() => vi.clearAllMocks());

describe.each(pages)("%s page", (_name, render) => {
  it("sends a finished night to its read-only page", async () => {
    world([done, done]);
    await expect(render()).rejects.toThrow("REDIRECT:/host/nights/n1");
  });

  it("sends a closed night to its read-only page", async () => {
    world([{ state: "draft", started_at: null }, { state: "draft", started_at: null }]);
    auth.requireOwnedNight.mockResolvedValue({
      ok: true,
      night: { ...NIGHT, closed_at: "2026-10-02T00:00:00Z" },
      host: HOST,
    });
    auth.requireOwnedCategory.mockResolvedValue({
      ok: true,
      night: { ...NIGHT, closed_at: "2026-10-02T00:00:00Z" },
      host: HOST,
      category: { id: "c1", game_id: "g1", name: "Cat", topic: "t", state: "generating" },
    });
    await expect(render()).rejects.toThrow("REDIRECT:/host/nights/n1");
  });

  it("still renders for a night with game 1 live", async () => {
    world([{ state: "live", started_at: "2026-10-01T01:00:00Z" }, { state: "draft", started_at: null }]);
    await expect(render()).resolves.toBeTruthy();
    expect(nav.redirect).not.toHaveBeenCalled();
  });
});

describe("when the games lookup fails, the pages still open", () => {
  it.each(pages)("%s page renders, no redirect", async (name, render) => {
    world([done, done], ["games"]);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await expect(render()).resolves.toBeTruthy();
      expect(nav.redirect).not.toHaveBeenCalled();
      if (name !== "overview") {
        expect(errorSpy).toHaveBeenCalledWith("[redirectIfNightFinished] games lookup failed", "games down");
      }
    } finally {
      errorSpy.mockRestore();
    }
  });
});
