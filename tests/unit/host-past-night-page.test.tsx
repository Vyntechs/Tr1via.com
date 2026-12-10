import { describe, it, expect, vi, beforeEach } from "vitest";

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

const auth = vi.hoisted(() => ({ requireOwnedNight: vi.fn() }));
vi.mock("@/lib/api/auth", () => auth);

const gamesResult = vi.hoisted(() => ({ rows: [] as unknown[], error: null as null | { message: string } }));
vi.mock("@/lib/supabase/admin", () => ({
  getSupabaseAdmin: () => ({
    from: () => {
      const b: Record<string, unknown> = {};
      for (const m of ["select", "eq", "order"]) b[m] = () => b;
      b.then = (resolve: (v: unknown) => unknown) =>
        resolve({ data: gamesResult.rows, error: gamesResult.error });
      return b;
    },
  }),
}));

const loader = vi.hoisted(() => ({ loadPastNight: vi.fn() }));
vi.mock("@/lib/host/loadPastNight", () => loader);
vi.mock("@/lib/theme/resolveTheme", () => ({ resolveTheme: () => "june" }));
vi.mock("@/components/host/HostPastNight", () => ({ HostPastNight: () => null }));

import PastNightPage from "@/app/host/nights/[nightId]/page";

const night = { id: "N", created_at: "2026-12-01T00:00:00Z", opened_at: null, closed_at: null };
const call = () => PastNightPage({ params: Promise.resolve({ nightId: "N" }) });

beforeEach(() => {
  vi.clearAllMocks();
  gamesResult.rows = [];
  gamesResult.error = null;
  auth.requireOwnedNight.mockResolvedValue({ ok: true, night, host: {} });
  loader.loadPastNight.mockResolvedValue({ nightId: "N", venue: "V", playedDay: "Wed Dec 2", playerCount: 3, games: [] });
});

describe("past night page", () => {
  it("is not found when the night is not owned", async () => {
    auth.requireOwnedNight.mockResolvedValue({ ok: false, status: 404 });
    await expect(call()).rejects.toThrow("NOT_FOUND");
    expect(loader.loadPastNight).not.toHaveBeenCalled();
  });

  it("sends a signed-out host to login", async () => {
    auth.requireOwnedNight.mockResolvedValue({ ok: false, status: 401 });
    await expect(call()).rejects.toThrow("REDIRECT:/login");
  });

  it("sends a night still in setup to its setup page", async () => {
    gamesResult.rows = [{ game_no: 1, state: "draft", started_at: null }];
    await expect(call()).rejects.toThrow("REDIRECT:/host/setup/N");
    expect(loader.loadPastNight).not.toHaveBeenCalled();
  });

  it("renders a finished night with the loader's result and the resolved theme", async () => {
    gamesResult.rows = [{ game_no: 1, state: "done", started_at: "x" }];
    const el = (await call()) as unknown as { props: Record<string, unknown> };
    expect(el.props.night).toMatchObject({ nightId: "N", venue: "V" });
    expect(el.props.themeKey).toBe("june");
  });

  it("renders a live night too", async () => {
    auth.requireOwnedNight.mockResolvedValue({
      ok: true,
      night: { ...night, opened_at: "2026-12-02T00:00:00Z" },
      host: {},
    });
    gamesResult.rows = [{ game_no: 1, state: "live", started_at: "x" }];
    await expect(call()).resolves.toBeTruthy();
    expect(loader.loadPastNight).toHaveBeenCalled();
  });
});
