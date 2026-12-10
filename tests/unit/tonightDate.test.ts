// isNightToday — decides whether a night's date is actually "today", so the
// dashboard only says "TONIGHT" when it means it. Uses fixed UTC instants and
// compares calendar days in America/Chicago, so results do not depend on the
// test runner's time zone.

import { describe, expect, it } from "vitest";
import { isNightToday } from "@/lib/host/tonightDate";

describe("isNightToday", () => {
  it("true when the night's date is the same Chicago day as now", () => {
    expect(isNightToday("2026-06-03T14:00:00Z", new Date("2026-06-03T21:58:00Z"))).toBe(true);
  });

  it("false when the night is a previous day (a stale, never-closed night)", () => {
    // The exact prod situation: a May-31 test night still open on June 3.
    expect(isNightToday("2026-06-01T01:28:00Z", new Date("2026-06-03T21:58:00Z"))).toBe(false);
  });

  it("false when the night is scheduled for a future day", () => {
    expect(isNightToday("2026-06-10T23:00:00Z", new Date("2026-06-03T21:58:00Z"))).toBe(false);
  });

  it("accepts a Date as well as an ISO string", () => {
    expect(isNightToday(new Date("2026-06-03T14:00:00Z"), new Date("2026-06-03T21:58:00Z"))).toBe(true);
  });

  it("does not treat the same day-of-month in a different month as today", () => {
    expect(isNightToday("2026-05-03T14:00:00Z", new Date("2026-06-03T21:58:00Z"))).toBe(false);
  });

  it("an evening show still counts as tonight after UTC midnight", () => {
    expect(isNightToday("2026-12-10T00:20:23Z", new Date("2026-12-10T03:00:00Z"))).toBe(true);
  });

  it("is no longer tonight once the Chicago day has rolled over", () => {
    expect(isNightToday("2026-12-10T00:20:23Z", new Date("2026-12-10T07:00:00Z"))).toBe(false);
  });
});
