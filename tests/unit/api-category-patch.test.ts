// Route handler test — PATCH /api/categories/[id].
//
// Renaming a category updates `name` (the board label). When the category is
// not locked (`ready`) and has zero questions yet, `topic` also stays in sync
// so the next generation uses the corrected wording instead of the stale topic.

import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const adminMock = vi.hoisted(() => ({
  getSupabaseAdmin: vi.fn(),
}));
const authMock = vi.hoisted(() => ({
  requireOwnedCategory: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => adminMock);
vi.mock("@/lib/api/auth", () => authMock);

const CATEGORY_ID = "44444444-4444-4444-4444-444444444444";
const NIGHT_ID = "11111111-1111-1111-1111-111111111111";

function makeRequest(name: string) {
  return new NextRequest(`http://test/api/categories/${CATEGORY_ID}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name }),
  });
}

function makeCtx(categoryId = CATEGORY_ID) {
  return { params: Promise.resolve({ id: categoryId }) };
}

function makeAdmin(opts: { questionCount?: number; countError?: { message: string } | null } = {}) {
  const calls = {
    updates: [] as Array<Record<string, unknown>>,
    countedQuestions: false,
  };
  const client = {
    from: vi.fn((table: string) => {
      if (table === "questions") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => {
              calls.countedQuestions = true;
              return Promise.resolve({
                count: opts.questionCount ?? 0,
                error: opts.countError ?? null,
              });
            }),
          })),
        };
      }
      if (table === "categories") {
        return {
          update: vi.fn((patch: Record<string, unknown>) => {
            calls.updates.push(patch);
            return {
              eq: vi.fn(() => ({
                select: vi.fn(() => ({
                  single: vi.fn(() =>
                    Promise.resolve({
                      data: { id: CATEGORY_ID, name: String(patch.name) },
                      error: null,
                    }),
                  ),
                })),
              })),
            };
          }),
        };
      }
      throw new Error(`unexpected table ${table}`);
    }),
  };
  return { client, calls };
}

describe("PATCH /api/categories/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("syncs topic alongside name when category is draft and has 0 questions", async () => {
    authMock.requireOwnedCategory.mockResolvedValue({
      ok: true,
      host: { id: "h1" },
      night: { id: NIGHT_ID },
      category: { id: CATEGORY_ID, state: "draft" },
    });
    const { client, calls } = makeAdmin({ questionCount: 0 });
    adminMock.getSupabaseAdmin.mockReturnValue(client);

    const { PATCH } = await import("@/app/api/categories/[id]/route");
    const res = await PATCH(makeRequest("Christmas Songs Name That Tune"), makeCtx());

    expect(res.status).toBe(200);
    expect(calls.countedQuestions).toBe(true);
    expect(calls.updates).toEqual([
      {
        name: "Christmas Songs Name That Tune",
        topic: "Christmas Songs Name That Tune",
      },
    ]);
  });

  it("updates only name when category already has questions", async () => {
    authMock.requireOwnedCategory.mockResolvedValue({
      ok: true,
      host: { id: "h1" },
      night: { id: NIGHT_ID },
      category: { id: CATEGORY_ID, state: "review" },
    });
    const { client, calls } = makeAdmin({ questionCount: 20 });
    adminMock.getSupabaseAdmin.mockReturnValue(client);

    const { PATCH } = await import("@/app/api/categories/[id]/route");
    const res = await PATCH(makeRequest("Skirts"), makeCtx());

    expect(res.status).toBe(200);
    expect(calls.countedQuestions).toBe(true);
    expect(calls.updates).toEqual([{ name: "Skirts" }]);
  });

  it("updates only name without counting when category is ready", async () => {
    authMock.requireOwnedCategory.mockResolvedValue({
      ok: true,
      host: { id: "h1" },
      night: { id: NIGHT_ID },
      category: { id: CATEGORY_ID, state: "ready" },
    });
    const { client, calls } = makeAdmin({ questionCount: 0 });
    adminMock.getSupabaseAdmin.mockReturnValue(client);

    const { PATCH } = await import("@/app/api/categories/[id]/route");
    const res = await PATCH(makeRequest("Skirts"), makeCtx());

    expect(res.status).toBe(200);
    expect(calls.countedQuestions).toBe(false);
    expect(calls.updates).toEqual([{ name: "Skirts" }]);
  });
});
