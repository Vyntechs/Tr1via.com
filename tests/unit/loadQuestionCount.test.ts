// loadQuestionCount: one bounded head-count request for a host's picked
// questions; null (and a server log) when it fails.

import { afterEach, describe, expect, it, vi } from "vitest";
import { loadQuestionCount } from "@/lib/host/loadQuestionCount";

function fakeAdmin(result: { count: number | null; error: { message: string } | null }) {
  const calls: Array<[string, ...unknown[]]> = [];
  const b: Record<string, unknown> = {};
  b.select = (...a: unknown[]) => (calls.push(["select", ...a]), b);
  b.eq = (...a: unknown[]) => (calls.push(["eq", ...a]), b);
  b.then = (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve);
  const from = vi.fn((t: string) => (calls.push(["from", t]), b));
  return { admin: { from } as never, calls };
}

afterEach(() => vi.restoreAllMocks());

describe("loadQuestionCount", () => {
  it("makes one head-count request filtered by the host through the joins", async () => {
    const { admin, calls } = fakeAdmin({ count: 321, error: null });
    expect(await loadQuestionCount(admin, "h1")).toBe(321);
    expect(calls).toEqual([
      ["from", "questions"],
      [
        "select",
        "id, categories!inner(games!inner(nights!inner(host_id)))",
        { count: "exact", head: true },
      ],
      ["eq", "is_picked", true],
      ["eq", "categories.games.nights.host_id", "h1"],
    ]);
  });

  it("returns null and logs when the request errors", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { admin } = fakeAdmin({ count: null, error: { message: "boom" } });
    expect(await loadQuestionCount(admin, "h1")).toBeNull();
    expect(spy).toHaveBeenCalled();
  });

  it("returns null when there is no count", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { admin } = fakeAdmin({ count: null, error: null });
    expect(await loadQuestionCount(admin, "h1")).toBeNull();
  });
});
