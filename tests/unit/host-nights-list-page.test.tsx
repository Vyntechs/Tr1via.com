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
});
