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

const hostRes = vi.hoisted(() => ({
  value: { data: { id: "h1" } as unknown, error: null as unknown },
}));
const admin = vi.hoisted(() => ({
  from: () => ({
    select: () => ({ eq: () => ({ maybeSingle: async () => hostRes.value }) }),
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({ getSupabaseAdmin: () => admin }));

const loader = vi.hoisted(() => ({ loadTopicRuns: vi.fn() }));
vi.mock("@/lib/host/loadTopicHistory", () => loader);

import HostTopicsPage from "@/app/host/topics/page";

beforeEach(() => {
  vi.clearAllMocks();
  auth.user = { id: "u1" };
  hostRes.value = { data: { id: "h1" }, error: null };
  loader.loadTopicRuns.mockResolvedValue({
    runs: [
      { categoryId: "c1", name: "Sharks", topic: "Sharks", playedAt: "2026-09-16T18:00:00Z", answered: 100, correct: 58 },
      { categoryId: "c2", name: "Pizza", topic: "Pizza", playedAt: "2026-10-21T18:00:00Z", answered: null, correct: null },
    ],
    tonight: [],
  });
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

describe("/host/topics", () => {
  it("redirects to login when signed out", async () => {
    auth.user = null;
    await expect(HostTopicsPage()).rejects.toThrow("REDIRECT:/login");
  });

  it("redirects to onboarding when there is no host row", async () => {
    hostRes.value = { data: null, error: null };
    await expect(HostTopicsPage()).rejects.toThrow("REDIRECT:/host/onboarding");
  });

  it("throws on a host lookup error", async () => {
    hostRes.value = { data: null, error: { message: "boom" } };
    await expect(HostTopicsPage()).rejects.toThrow("host lookup failed");
  });

  it("renders the history built from her runs, newest first", async () => {
    render(await HostTopicsPage());
    expect(loader.loadTopicRuns).toHaveBeenCalledWith(admin, "h1");
    const rows = screen.getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain("Pizza");
    expect(rows[1].textContent).toContain("58% right");
  });
});
