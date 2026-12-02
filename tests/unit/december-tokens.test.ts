import { render } from "@testing-library/react";
import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { TR1VIA_THEMES } from "@/lib/theme/tokens";
import { contrastRatio } from "@/lib/theme/contrast";
import { weatherLabel } from "@/components/system/Weather";
import { Wordmark } from "@/components/system";
import { ROOM_MAGIC_PREVIEWS } from "@/components/marketing/ThemeCharacterBand";

const dec = TR1VIA_THEMES.december;

describe("December · Light the Block tokens", () => {
  it("matches the spec palette", () => {
    expect(dec).toEqual({
      name: "December · Light the Block",
      mode: "dark",
      paper: "#160F22",
      ink: "#F7EDDF",
      accent: "#FF5B4A",
      pop: "#FFC857",
      correct: "#C8E25E",
      wrong: "#FF9A8A",
    });
  });

  it("keeps readable contrast on paper", () => {
    expect(contrastRatio(dec.ink, dec.paper)).toBeGreaterThanOrEqual(7);
    for (const k of ["accent", "pop", "correct", "wrong"] as const) {
      expect(contrastRatio(dec[k], dec.paper), k).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("December on plain surfaces", () => {
  it("labels the weather lights + snow", () => {
    expect(weatherLabel("december")).toBe("lights + snow");
  });

  it("wordmark December draws a C9 bulb, not a tree", () => {
    const { container } = render(createElement(Wordmark, { seasonalKey: "december" }));
    expect(container.querySelector('[data-glyph="bulb"]')).toBeTruthy();
  });

  it("marketing band says Light the block", () => {
    expect(ROOM_MAGIC_PREVIEWS.december.effect).toBe("Light the block");
    expect(JSON.stringify(ROOM_MAGIC_PREVIEWS.december)).not.toMatch(/pine/i);
  });
});
