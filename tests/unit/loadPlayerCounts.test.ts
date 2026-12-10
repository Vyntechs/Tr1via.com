import { describe, expect, it } from "vitest";
import { loadPlayerCountsByNight } from "@/lib/host/loadPlayerCounts";

type Admin = Parameters<typeof loadPlayerCountsByNight>[0];

function adminWith(respond: (ids: string[]) => { data: unknown; error: { message: string } | null }) {
  const calls: string[][] = [];
  const admin = {
    from: () => ({
      select: () => ({
        in: (_col: string, ids: string[]) => {
          calls.push(ids);
          return { is: async () => respond(ids) };
        },
      }),
    }),
  } as unknown as Admin;
  return { admin, calls };
}

describe("loadPlayerCountsByNight", () => {
  it("asks for 50 nights at a time and adds the counts up", async () => {
    const ids = Array.from({ length: 120 }, (_, i) => `n${i}`);
    const { admin, calls } = adminWith((chunk) => ({
      data: [{ id: "p", night_id: chunk[0] }, { id: "q", night_id: chunk[0] }],
      error: null,
    }));
    const counts = await loadPlayerCountsByNight(admin, ids);
    expect(calls.map((c) => c.length)).toEqual([50, 50, 20]);
    expect(counts).toEqual({ n0: 2, n50: 2, n100: 2 });
  });

  it("throws instead of reporting zero players when the lookup fails", async () => {
    const { admin } = adminWith(() => ({ data: null, error: { message: "boom" } }));
    await expect(loadPlayerCountsByNight(admin, ["a"])).rejects.toThrow("players lookup failed: boom");
  });

  it("makes no request for no nights", async () => {
    const { admin, calls } = adminWith(() => ({ data: [], error: null }));
    expect(await loadPlayerCountsByNight(admin, [])).toEqual({});
    expect(calls).toHaveLength(0);
  });
});
