// app/host/page.tsx: what the home page hands to HostHomeClient for past nights.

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
  previousGames: Array<{ topicsByGame: [string[], string[]]; date: string }>;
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
});
