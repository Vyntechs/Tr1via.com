import { describe, expect, it } from "vitest";
import { loadPlayerCountsByNight } from "@/lib/host/loadPlayerCounts";

type Admin = Parameters<typeof loadPlayerCountsByNight>[0];

// Fake admin that only answers head-count requests: select(cols, {count, head}).eq(night_id).is(removed_at)
function adminWith(
  respond: (nightId: string) => { count: number | null; error: { message: string } | null },
) {
  const requests: Array<{ cols: string; opts: unknown; nightId: string; removedIsNull: boolean }> = [];
  let inFlight = 0;
  let maxInFlight = 0;
  const admin = {
    from: (table: string) => {
      if (table !== "players") throw new Error(`unexpected table ${table}`);
      return {
        select: (cols: string, opts: unknown) => {
          const req = { cols, opts, nightId: "", removedIsNull: false };
          requests.push(req);
          const b = {
            eq: (col: string, v: string) => {
              if (col === "night_id") req.nightId = v;
              return b;
            },
            is: (col: string, v: unknown) => {
              req.removedIsNull = col === "removed_at" && v === null;
              return b;
            },
            then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) => {
              inFlight++;
              maxInFlight = Math.max(maxInFlight, inFlight);
              return new Promise((r) => setTimeout(r, 1))
                .then(() => {
                  inFlight--;
                  const { count, error } = respond(req.nightId);
                  return { data: null, count, error };
                })
                .then(resolve, reject);
            },
          };
          return b;
        },
      };
    },
  } as unknown as Admin;
  return { admin, requests, maxInFlight: () => maxInFlight };
}

describe("loadPlayerCountsByNight", () => {
  it("makes one head-count request per night, never more than 8 at once, never fetching rows", async () => {
    const ids = Array.from({ length: 120 }, (_, i) => `n${i}`);
    const { admin, requests, maxInFlight } = adminWith((id) => ({
      count: id === "n7" ? 31 : 2,
      error: null,
    }));
    const counts = await loadPlayerCountsByNight(admin, ids);
    expect(requests).toHaveLength(120);
    for (const r of requests) {
      expect(r.cols).toBe("id");
      expect(r.opts).toEqual({ count: "exact", head: true });
      expect(r.removedIsNull).toBe(true);
    }
    expect(maxInFlight()).toBeGreaterThan(1);
    expect(maxInFlight()).toBeLessThanOrEqual(8);
    expect(counts.n7).toBe(31);
    expect(counts.n0).toBe(2);
    expect(Object.keys(counts)).toHaveLength(120);
  });

  it("maps a night with no players to 0", async () => {
    const { admin } = adminWith(() => ({ count: null, error: null }));
    expect(await loadPlayerCountsByNight(admin, ["a"])).toEqual({ a: 0 });
  });

  it("throws instead of reporting zero players when a lookup fails", async () => {
    const { admin } = adminWith((id) =>
      id === "b" ? { count: null, error: { message: "boom" } } : { count: 1, error: null },
    );
    await expect(loadPlayerCountsByNight(admin, ["a", "b"])).rejects.toThrow(
      "players lookup failed: boom",
    );
  });

  it("makes no request for no nights", async () => {
    const { admin, requests } = adminWith(() => ({ count: 0, error: null }));
    expect(await loadPlayerCountsByNight(admin, [])).toEqual({});
    expect(requests).toHaveLength(0);
  });
});
