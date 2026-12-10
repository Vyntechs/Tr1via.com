// app/host/nights/page.tsx: every night she ran, newest played first, each a link.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("server-only", () => ({}));

const nav = vi.hoisted(() => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));
vi.mock("next/navigation", () => nav);

const auth = vi.hoisted(() => ({ user: { id: "u1" } as { id: string } | null }));
vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServer: async () => ({
    auth: { getUser: async () => ({ data: { user: auth.user } }) },
  }),
}));

const adminHolder = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock("@/lib/supabase/admin", () => ({ getSupabaseAdmin: () => adminHolder.admin }));

import HostNightsPage from "@/app/host/nights/page";
import { makeFakeAdmin, makeWorld, daysAgo, type NightSpec } from "./helpers/fake-host-admin";

beforeEach(() => {
  vi.clearAllMocks();
  auth.user = { id: "u1" };
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({
      matches: false, media: "", onchange: null,
      addListener: vi.fn(), removeListener: vi.fn(),
      addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
    })),
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("/host/nights", () => {
  it("lists all 10 past nights, newest played first, each a link", async () => {
    const specs: NightSpec[] = [{ id: "new", created_at: daysAgo(0) }];
    for (let i = 1; i <= 10; i++) {
      specs.push({ id: `old${i}`, created_at: daysAgo(i * 7), opened_at: daysAgo(i * 7) });
    }
    // Played order differs from created order: old10 was opened most recently.
    specs[10] = { id: "old10", created_at: daysAgo(70), opened_at: daysAgo(0.5) };
    adminHolder.admin = makeFakeAdmin(makeWorld(specs));

    render(await HostNightsPage());

    const links = screen
      .getAllByRole("link")
      .filter((l) => l.getAttribute("data-testid")?.startsWith("past-night-"));
    expect(links).toHaveLength(10);
    expect(links[0].getAttribute("href")).toBe("/host/nights/old10");
    expect(links[1].getAttribute("href")).toBe("/host/nights/old1");
    expect(links[9].getAttribute("href")).toBe("/host/nights/old9");
    expect(screen.getByText("10 nights")).toBeDefined();
    expect(screen.getByRole("link", { name: /back to home/i }).getAttribute("href")).toBe("/host");
  });

  it("says so when she has not run a night yet", async () => {
    adminHolder.admin = makeFakeAdmin(makeWorld([{ id: "new", created_at: daysAgo(0) }]));
    render(await HostNightsPage());
    expect(screen.getByText("Nights you run will show up here.")).toBeDefined();
  });

  it("lists a host's only night when it is finished", async () => {
    adminHolder.admin = makeFakeAdmin(
      makeWorld([
        {
          id: "done",
          created_at: daysAgo(2),
          opened_at: daysAgo(2),
          games: [{ state: "done", started_at: daysAgo(2) }],
        },
      ]),
    );
    render(await HostNightsPage());
    expect(screen.getByTestId("past-night-done").getAttribute("href")).toBe("/host/nights/done");
    expect(screen.getByText("1 night")).toBeDefined();
  });

  it("lists the newest night too when it is live and fresh", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-08T12:00:00Z"));
    adminHolder.admin = makeFakeAdmin(
      makeWorld([
        { id: "tonight", created_at: daysAgo(3), opened_at: "2026-12-08T10:00:00Z" },
        { id: "older", created_at: daysAgo(9), opened_at: daysAgo(9) },
      ]),
    );
    render(await HostNightsPage());
    const ids = screen
      .getAllByRole("link")
      .map((l) => l.getAttribute("data-testid"))
      .filter((t) => t?.startsWith("past-night-"));
    expect(ids).toEqual(["past-night-tonight", "past-night-older"]);
    expect(screen.getByTestId("past-night-tonight").getAttribute("href")).toBe(
      "/host/nights/tonight",
    );
  });

  it("does not list a night that was never opened", async () => {
    adminHolder.admin = makeFakeAdmin(
      makeWorld([
        { id: "unopened", created_at: daysAgo(1) },
        { id: "ran", created_at: daysAgo(8), opened_at: daysAgo(8) },
      ]),
    );
    render(await HostNightsPage());
    expect(screen.queryByTestId("past-night-unopened")).toBeNull();
    expect(screen.getByTestId("past-night-ran")).toBeDefined();
  });

  it("still lists the nights, with no player count, when the players lookup fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    adminHolder.admin = makeFakeAdmin(
      makeWorld([{ id: "ran", created_at: daysAgo(8), opened_at: daysAgo(8) }]),
      { errors: { players: { message: "players down" } } },
    );
    render(await HostNightsPage());
    const row = screen.getByTestId("past-night-ran");
    expect(row.textContent).not.toMatch(/player/i);
    expect(console.error).toHaveBeenCalledWith("[host] player counts failed", "players lookup failed: players down");
    vi.restoreAllMocks();
  });

  it("shows the player count when the lookup works", async () => {
    adminHolder.admin = makeFakeAdmin({
      ...makeWorld([{ id: "ran", created_at: daysAgo(8), opened_at: daysAgo(8) }]),
      players: [
        { id: "p1", night_id: "ran", removed_at: null },
        { id: "p2", night_id: "ran", removed_at: null },
      ],
    });
    render(await HostNightsPage());
    expect(screen.getByTestId("past-night-ran").textContent).toMatch(/2\s*players/);
  });

  it("never lists another host's night", async () => {
    adminHolder.admin = makeFakeAdmin(
      makeWorld([
        { id: "theirs", hostId: "h2", created_at: daysAgo(3), opened_at: daysAgo(3) },
        { id: "mine", created_at: daysAgo(5), opened_at: daysAgo(5) },
        { id: "mine-new", created_at: daysAgo(0) },
      ]),
    );
    render(await HostNightsPage());
    expect(screen.queryByTestId("past-night-theirs")).toBeNull();
    expect(screen.getByTestId("past-night-mine")).toBeDefined();
    expect(screen.getByText("1 night")).toBeDefined();
  });

  it("sends a signed-in user with no host row to onboarding", async () => {
    adminHolder.admin = makeFakeAdmin({ ...makeWorld([]), hosts: [] });
    await expect(HostNightsPage()).rejects.toThrow("REDIRECT:/host/onboarding");
  });

  it("sends a signed-out visitor to log in", async () => {
    auth.user = null;
    adminHolder.admin = makeFakeAdmin(makeWorld([]));
    await expect(HostNightsPage()).rejects.toThrow("REDIRECT:/login");
  });

  it("a failed host lookup throws and does not send her to onboarding", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    adminHolder.admin = makeFakeAdmin(makeWorld([]), { errors: { hosts: { message: "db down" } } });
    await expect(HostNightsPage()).rejects.toThrow("host lookup failed");
    expect(nav.redirect).not.toHaveBeenCalled();
  });
});
