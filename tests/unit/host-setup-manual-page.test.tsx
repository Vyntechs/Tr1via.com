// The manual page in keep mode (?keep=1) reads the paused build's questions
// with the service-role client (host sessions can't read correct_index),
// after ownership is confirmed, and hands them to the client as `initial`.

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

const auth = vi.hoisted(() => ({ requireOwnedCategory: vi.fn() }));
vi.mock("@/lib/api/auth", () => auth);

const db = vi.hoisted(() => ({
  calls: [] as Array<unknown[]>,
  rows: [] as unknown[],
}));
const admin = vi.hoisted(() => ({ getSupabaseAdmin: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => admin);

vi.mock("@/lib/theme/resolveTheme", () => ({ resolveTheme: () => "house" }));
vi.mock(
  "@/app/host/setup/[nightId]/pick/[categoryId]/manual/HostSetupManualClient",
  () => ({ HostSetupManualClient: () => null }),
);

import SetupManualPage from "@/app/host/setup/[nightId]/pick/[categoryId]/manual/page";

function fakeAdmin() {
  const builder: Record<string, unknown> = {};
  for (const m of ["select", "eq", "order", "limit"]) {
    builder[m] = (...a: unknown[]) => {
      db.calls.push([m, ...a]);
      return builder;
    };
  }
  builder.then = (resolve: (v: unknown) => unknown) =>
    resolve({ data: db.rows, error: null });
  return {
    from: (table: string) => {
      db.calls.push(["from", table]);
      return builder;
    },
  };
}

function owned(nightId = "N") {
  return {
    ok: true,
    category: { id: "C", name: "Cat", topic: "t", state: "generating" },
    night: { id: nightId },
    host: {},
  };
}

function call(keep?: string, nightId = "N") {
  return SetupManualPage({
    params: Promise.resolve({ nightId, categoryId: "C" }),
    searchParams: Promise.resolve(keep === undefined ? {} : { keep }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  db.calls = [];
  db.rows = [
    {
      id: "q1",
      prompt: "One?",
      options: ["a", "b", "c", "d"],
      correct_index: 3,
      image_url: "https://x/1.jpg",
    },
    {
      id: "q2",
      prompt: "Two?",
      options: ["e", "f", "g", "h"],
      correct_index: 1,
      image_url: null,
    },
  ];
  admin.getSupabaseAdmin.mockImplementation(fakeAdmin);
  auth.requireOwnedCategory.mockResolvedValue(owned());
});

describe("manual page keep mode", () => {
  it("keep=1 reads the kept questions with the admin client and keeps correctIndex", async () => {
    const el = (await call("1")) as unknown as { props: Record<string, unknown> };
    expect(auth.requireOwnedCategory).toHaveBeenCalledWith("C");
    expect(admin.getSupabaseAdmin).toHaveBeenCalled();
    expect(db.calls).toContainEqual(["from", "questions"]);
    expect(db.calls).toContainEqual(["eq", "category_id", "C"]);
    expect(db.calls).toContainEqual(["eq", "source", "ai"]);
    expect(db.calls).toContainEqual(["order", "difficulty", { ascending: true }]);
    expect(db.calls).toContainEqual(["order", "id", { ascending: true }]);
    expect(db.calls).toContainEqual(["limit", 7]);
    expect(el.props.initial).toEqual([
      {
        prompt: "One?",
        options: ["a", "b", "c", "d"],
        correctIndex: 3,
        imageUrl: "https://x/1.jpg",
      },
      { prompt: "Two?", options: ["e", "f", "g", "h"], correctIndex: 1, imageUrl: null },
    ]);
    expect(el.props.keptIds).toEqual(["q1", "q2"]);
  });

  it("without keep=1 it does not read questions and passes no initial", async () => {
    const el = (await call()) as unknown as { props: Record<string, unknown> };
    // The admin client is used only for the finished-night check (games).
    expect(db.calls).not.toContainEqual(["from", "questions"]);
    expect(el.props.initial).toBeUndefined();
    expect(el.props.keptIds).toBeUndefined();
  });

  it("does not read questions before ownership passes", async () => {
    auth.requireOwnedCategory.mockResolvedValue({ ok: false, status: 404 });
    await expect(call("1")).rejects.toThrow("NOT_FOUND");
    expect(admin.getSupabaseAdmin).not.toHaveBeenCalled();
  });

  it("keeps ?keep=1 on the wrong-night redirect", async () => {
    auth.requireOwnedCategory.mockResolvedValue(owned("REAL"));
    await expect(call("1", "N")).rejects.toThrow(
      "REDIRECT:/host/setup/REAL/pick/C/manual?keep=1",
    );
  });
});
