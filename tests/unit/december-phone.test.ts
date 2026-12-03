// December · "your strand" rules on the phone (lib/experience/december/phone.ts).

import { describe, expect, it } from "vitest";
import {
  DEC_PHONE,
  STRAND_BULBS,
  STRAND_COLORS,
  decemberCategoryBar,
  isDecemberPhone,
  phoneFieldCss,
  phoneGameSky,
  phoneStrandCopy,
  phoneStrandMood,
  strandLayout,
  STRAND_SIZES,
  type StrandCopyScreen,
  type StrandMood,
} from "@/lib/experience/december/phone";
import { contrastRatio } from "@/lib/theme/contrast";

describe("december phone strand rules", () => {
  it("only December dresses the phone", () => {
    expect(isDecemberPhone("december")).toBe(true);
    for (const k of ["october", "november", "september", "house"] as const) expect(isDecemberPhone(k)).toBe(false);
    expect(isDecemberPhone(undefined)).toBe(false);
  });

  it("maps send states to moods: lit only once the server says yes", () => {
    expect(phoneStrandMood("locked")).toBe("lit");
    for (const s of ["sending", "retrying", "unconfirmed", "rejected", undefined, null, "anything"]) {
      expect(phoneStrandMood(s)).toBe("waiting");
    }
  });

  it("follows the TV's sky per game: night in game 1, deep in game 2", () => {
    expect(phoneGameSky(1)).toBe("night");
    expect(phoneGameSky(2)).toBe("deep");
    expect(phoneGameSky(null)).toBe("night");
    expect(phoneGameSky(undefined)).toBe("night");
  });

  it("has the spec's copy per screen and mood", () => {
    expect(phoneStrandCopy("lobby", "arrive", { won: false })).toEqual({
      head: "Your lights are up on the block.",
      line: "Find your name on the block.",
    });
    expect(phoneStrandCopy("locked", "lit", { won: false }).line).toBe("Your lights are on.");
    expect(phoneStrandCopy("reveal", "blaze", { won: false }).line).toBe("Your strand is chasing on the TV.");
    expect(phoneStrandCopy("reveal", "smoke", { won: false }).line).toBe("A bulb blew. Swap it next question.");
    expect(phoneStrandCopy("reveal", "toppled", { won: false }).line).toBe("Plug in next question.");
    expect(phoneStrandCopy("between-games", "lit", { won: false }).line).toBe("Game 2 lights up soon.");
    expect(phoneStrandCopy("finale", "blaze", { won: true }).line).toBe("Your house is the brightest on the block.");
    expect(phoneStrandCopy("winner-card", "blaze", { won: true }).line).toBe("Your house is the brightest on the block.");
  });

  it("no line ever says team, colour or color", () => {
    const screens: StrandCopyScreen[] = ["lobby", "question", "locked", "reveal", "between-games", "finale", "winner-card"];
    const moods: StrandMood[] = ["arrive", "waiting", "lit", "blaze", "smoke", "toppled"];
    for (const s of screens)
      for (const m of moods)
        for (const won of [true, false]) {
          const c = phoneStrandCopy(s, m, { won });
          const text = `${c.head ?? ""} ${c.line}`.toLowerCase();
          expect(c.line.length).toBeGreaterThan(0);
          expect(text).not.toMatch(/team|colou?r/);
        }
  });

  it("draws 7 bulbs in the multicolour C9 set", () => {
    expect(STRAND_BULBS).toBe(7);
    expect(STRAND_COLORS).toEqual(["#FF5B4A", "#FFC857", "#4FD18B", "#5BB8FF", "#FF8AD8"]);
    for (const v of ["strand", "house"] as const) {
      const l = strandLayout(v, 120);
      expect(l.bulbs).toHaveLength(7);
      for (const b of l.bulbs) expect(STRAND_COLORS).toContain(b.color);
    }
    // The winner's strand burns gold.
    for (const b of strandLayout("strand", 120, { winner: true }).bulbs) expect(["#FFC857", "#FFE9B8"]).toContain(b.color);
  });

  it("strand fits at 375x667: every size a screen uses is <= 343 wide and <= 120 tall", () => {
    for (const [name, s] of Object.entries(STRAND_SIZES)) {
      const l = strandLayout(s.variant, s.width);
      expect(l.width, name).toBeLessThanOrEqual(375 - 32);
      expect(l.height, name).toBeLessThanOrEqual(120);
      expect(l.width, name).toBeGreaterThan(0);
    }
    // A bad width draws nothing rather than a broken box.
    expect(strandLayout("strand", Number.NaN).width).toBe(0);
  });

  it("the field rule paints sky + skyline under a veil, only for its own sky", () => {
    const css = phoneFieldCss("night", { sky: "data:image/svg+xml;charset=utf-8,s", skyline: "data:image/svg+xml;charset=utf-8,k" });
    expect(css).toContain('[data-block-sky="night"]');
    expect(css).toContain("background-image:");
    expect(css).toContain('url("data:image/svg+xml;charset=utf-8,k")');
    expect(css).toContain('url("data:image/svg+xml;charset=utf-8,s")');
    expect(() => phoneFieldCss("noon" as never, { sky: "data:x", skyline: "data:y" })).toThrow();
    // Only inline pictures: never a download.
    expect(() => phoneFieldCss("night", { sky: "/themes/december/sky.webp", skyline: "data:y" })).toThrow();
  });

  it("panels and the picked card read in cream ink", () => {
    expect(contrastRatio(DEC_PHONE.ink, DEC_PHONE.paper)).toBeGreaterThanOrEqual(7);
    expect(contrastRatio(DEC_PHONE.ink, DEC_PHONE.picked)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(DEC_PHONE.accent, DEC_PHONE.paper)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(DEC_PHONE.paper, DEC_PHONE.pop)).toBeGreaterThanOrEqual(4.5);
  });

  it("the category bar is a dark panel on December", () => {
    const bar = decemberCategoryBar();
    expect(bar.ink).toBe(DEC_PHONE.ink);
    expect(bar.eyebrow).toBe(DEC_PHONE.accent);
    expect(bar.tagColor).toBe(DEC_PHONE.pop);
    expect(bar.tagInk).toBe(DEC_PHONE.paper);
  });
});
