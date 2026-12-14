import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";

const navigation = vi.hoisted(() => ({
  notFound: vi.fn(() => {
    throw new Error("notFound");
  }),
  redirect: vi.fn((to: string) => {
    throw new Error(`redirect:${to}`);
  }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  notFound: navigation.notFound,
  redirect: navigation.redirect,
}));
const authMock = vi.hoisted(() => ({ requireOwnedNight: vi.fn() }));
vi.mock("@/lib/api/auth", () => authMock);
const adminMock = vi.hoisted(() => ({ getSupabaseAdmin: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => adminMock);
const loadMock = vi.hoisted(() => ({ loadTopicRuns: vi.fn() }));
vi.mock("@/lib/host/loadTopicHistory", () => loadMock);

function query(list: unknown, single: unknown = null) {
  const builder: Record<string, unknown> = {};
  for (const m of ["select", "eq", "neq", "in", "is", "order", "limit"]) builder[m] = () => builder;
  builder.maybeSingle = async () => ({ data: single, error: null });
  builder.then = (res: (v: unknown) => unknown, rej: (r: unknown) => unknown) =>
    Promise.resolve({ data: list, error: null }).then(res, rej);
  return builder;
}

type Props = { history: unknown[]; ideas: unknown[]; topicsHref: string };

async function loadPage() {
  const { default: Page } = await import("@/app/host/setup/[nightId]/topic/page");
  return (await Page({
    params: Promise.resolve({ nightId: "night-tonight" }),
    searchParams: Promise.resolve({ game: "game-1", position: "3" }),
  })) as ReactElement<Props>;
}

beforeEach(() => {
  loadMock.loadTopicRuns.mockReset();
  authMock.requireOwnedNight.mockResolvedValue({
    ok: true,
    host: { id: "host-heather", default_theme_key: "house" },
    night: { id: "night-tonight", host_id: "host-heather", theme_key: "house" },
  });
  adminMock.getSupabaseAdmin.mockReturnValue({
    from: (table: string) =>
      table === "games" ? query([], { id: "game-1", night_id: "night-tonight", game_no: 1 }) : query([]),
  });
});

describe("topic page · history and ideas", () => {
  it("passes history, up to 36 ideas and the topics link to the client", async () => {
    loadMock.loadTopicRuns.mockResolvedValue({
      runs: [
        {
          categoryId: "c1",
          name: "Sharks",
          topic: "Sharks",
          playedAt: "2026-09-16T23:00:00Z",
          answered: 10,
          correct: 6,
        },
      ],
      tonight: [],
    });
    const el = await loadPage();
    expect(loadMock.loadTopicRuns).toHaveBeenCalledWith(expect.anything(), "host-heather", {
      currentNightId: "night-tonight",
    });
    expect(el.props.topicsHref).toBe("/host/topics");
    expect(el.props.history).toHaveLength(1);
    expect(el.props.history[0]).toMatchObject({ name: "Sharks" });
    expect(el.props.ideas.length).toBeGreaterThan(0);
    expect(el.props.ideas.length).toBeLessThanOrEqual(36);
  });

  it("still renders with empty history and ideas when the history load fails", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    loadMock.loadTopicRuns.mockRejectedValue(new Error("boom"));
    const el = await loadPage();
    expect(el.props.history).toEqual([]);
    expect(el.props.ideas.length).toBeGreaterThan(0);
    expect(spy).toHaveBeenCalledWith("[host/setup/topic] could not load topic history", expect.any(Error));
    spy.mockRestore();
  });
});
