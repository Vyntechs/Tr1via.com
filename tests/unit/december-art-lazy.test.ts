// December art builds nothing when its module is imported: each picture is
// drawn the first time its svg is read, once. Every month's phones import
// shared code, so an import must cost nothing.

import { describe, expect, it, vi } from "vitest";

describe("december art is lazy", () => {
  it("importing art.ts builds no SVG; reading sizes builds none; reading svg builds once", async () => {
    vi.resetModules();
    const art = await import("@/components/experience/december/art");
    expect(art.artBuildCount()).toBe(0);

    // Sizes are known without drawing.
    expect([art.SKY_ART.night.width, art.SKY_ART.night.height]).toEqual([1600, 900]);
    expect([art.SKYLINE_ART.width, art.SKYLINE_ART.height]).toEqual([1600, 300]);
    expect(art.TREE_ART.width).toBeGreaterThan(0);
    expect(art.STREET_ART.height).toBeGreaterThan(0);
    expect(art.NEW_YEAR_SIGN_ART.width).toBe(360);
    expect(art.artBuildCount()).toBe(0);

    const first = art.SKY_ART.night.svg;
    expect(first.startsWith("<svg")).toBe(true);
    expect(art.artBuildCount()).toBe(1);
    // Memoised: the same string, no second build.
    expect(art.SKY_ART.night.svg).toBe(first);
    expect(art.artBuildCount()).toBe(1);
    // Other pictures build only when read.
    void art.SKYLINE_ART.svg;
    expect(art.artBuildCount()).toBe(2);
  });
});
