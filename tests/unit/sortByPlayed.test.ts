import { describe, expect, it } from "vitest";
import { sortNewestPlayedFirst } from "@/lib/host/sortByPlayed";

const n = (id: string, opened_at: string | null, created_at = "2026-01-01T00:00:00Z") => ({
  id,
  opened_at,
  scheduled_at: null,
  created_at,
});

describe("sortNewestPlayedFirst", () => {
  it("orders by the real instant, not the text", () => {
    // "09:00-05:00" is 14:00Z, later than 12:00Z, though it sorts lower as text.
    const rows = [n("noon", "2026-12-02T12:00:00Z"), n("nine-est", "2026-12-02T09:00:00-05:00")];
    expect(sortNewestPlayedFirst(rows).map((r) => r.id)).toEqual(["nine-est", "noon"]);
  });
});
