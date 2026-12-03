// /dev/tv/world's clock params: clock=<ISO or ms> pins the demo night's
// clock; now=YYYY-MM-DD pins December's wall date (noon in Chicago). Bad or
// missing values pin nothing, so the page renders exactly as before.

import { describe, expect, it } from "vitest";
import { previewClockMs, previewDateMs } from "@/app/dev/tv/world/previewClock";

describe("previewClockMs (clock=)", () => {
  it("reads an ISO time or epoch milliseconds", () => {
    expect(previewClockMs("2026-12-28T18:00:00Z")).toBe(Date.parse("2026-12-28T18:00:00Z"));
    expect(previewClockMs("1798480800000")).toBe(1798480800000);
  });
  it("pins nothing when missing or unreadable", () => {
    expect(previewClockMs(null)).toBeNull();
    expect(previewClockMs("")).toBeNull();
    expect(previewClockMs("soon")).toBeNull();
    expect(previewClockMs("Infinity")).toBeNull();
  });
});

describe("previewDateMs (now=)", () => {
  it("is noon in Chicago on that date", () => {
    expect(previewDateMs("2026-12-28")).toBe(Date.parse("2026-12-28T18:00:00Z"));
    expect(previewDateMs("2026-12-31")).toBe(Date.parse("2026-12-31T18:00:00Z"));
  });
  it("pins nothing when missing or not a date", () => {
    expect(previewDateMs(null)).toBeNull();
    expect(previewDateMs("2026-12")).toBeNull();
    expect(previewDateMs("2026-13-40")).toBeNull();
    expect(previewDateMs("Dec 28")).toBeNull();
  });
});
