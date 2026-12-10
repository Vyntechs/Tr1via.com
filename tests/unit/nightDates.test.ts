import { describe, expect, it } from "vitest";
import { formatNightDay, formatNightDayLong, nightPlayedAt } from "@/lib/host/nightDates";

describe("night dates", () => {
  const night = { created_at: "2026-11-28T14:53:43Z", opened_at: "2026-12-03T00:48:37Z", scheduled_at: null };

  it("played date is the opened time, shown in the show time zone", () => {
    expect(nightPlayedAt(night)).toBe("2026-12-03T00:48:37Z");
    expect(formatNightDay(nightPlayedAt(night))).toBe("Wed Dec 2");
    expect(formatNightDayLong(nightPlayedAt(night))).toBe("Wednesday night");
  });

  it("falls back to scheduled_at, then created_at, when never opened", () => {
    expect(nightPlayedAt({ ...night, opened_at: null, scheduled_at: "2026-12-05T01:00:00Z" })).toBe("2026-12-05T01:00:00Z");
    expect(nightPlayedAt({ ...night, opened_at: null })).toBe("2026-11-28T14:53:43Z");
  });
});
