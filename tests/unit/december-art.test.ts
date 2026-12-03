import { describe, expect, it } from "vitest";
import {
  artUrl,
  bulbArt,
  BULB_COLORS,
  glowArt,
  houseArt,
  HOUSE_ART_TOP,
  HOUSE_WIDTHS,
  NEW_YEAR_SIGN_ART,
  NEW_YEAR_SIGN_TEXT,
  signArt,
  SKY_ART,
  SKYLINE_ART,
  STREET_ART,
  TREE_ART,
  type BlockArt,
} from "@/components/experience/december/art";
import { blockLayout, HOUSE_H, HOUSE_STYLES, TREE_BOX } from "@/lib/experience/december/block";
import { PLAYER_PALETTE } from "@/lib/player/playerColor";

const STYLES = [0, 1, 2, 3] as const;

function signWidths(): number[] {
  const ws = new Set<number>();
  for (const n of [18, 60, 90]) for (const h of blockLayout(n).houses) ws.add(h.sign.w);
  return [...ws];
}

/** Every piece of art the module makes, by name. */
function allArts(): [string, BlockArt][] {
  const out: [string, BlockArt][] = [];
  for (const s of STYLES) for (const w of HOUSE_WIDTHS) out.push([`house ${s} @${w}`, houseArt(s, w)]);
  for (const w of signWidths()) out.push([`sign @${w}`, signArt(w)]);
  out.push(["tree", TREE_ART], ["street", STREET_ART], ["skyline", SKYLINE_ART], ["new-year", NEW_YEAR_SIGN_ART]);
  for (const k of ["dusk", "night", "deep"] as const) out.push([`sky ${k}`, SKY_ART[k]]);
  for (const c of BULB_COLORS) {
    out.push([`glow ${c}`, glowArt(c)], [`bulb ${c} lit`, bulbArt(c, true)], [`bulb ${c} unlit`, bulbArt(c, false)]);
  }
  return out;
}

function parse(svg: string): Document {
  return new DOMParser().parseFromString(svg, "image/svg+xml");
}

function nums(s: string | null): number[] {
  return (s ?? "").match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
}

function close(actual: number[], expected: number[]) {
  expect(actual.length).toBe(expected.length);
  actual.forEach((a, i) => expect(a).toBeCloseTo(expected[i], 1));
}

describe("December art: every svg is well formed", () => {
  const arts = allArts();

  it("parses as XML in the svg namespace with no parsererror", () => {
    for (const [name, a] of arts) {
      const doc = parse(a.svg);
      expect(doc.getElementsByTagName("parsererror").length, name).toBe(0);
      expect(doc.documentElement.tagName, name).toBe("svg");
      expect(doc.documentElement.getAttribute("xmlns"), name).toBe("http://www.w3.org/2000/svg");
    }
  });

  it("width and height attributes match the fields", () => {
    for (const [name, a] of arts) {
      const root = parse(a.svg).documentElement;
      expect(Number(root.getAttribute("width")), name).toBeCloseTo(a.width, 2);
      expect(Number(root.getAttribute("height")), name).toBeCloseTo(a.height, 2);
    }
  });

  it("every url(#x) and href=#x resolves to an id in the same svg", () => {
    for (const [name, a] of arts) {
      const ids = new Set([...a.svg.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
      const refs = [
        ...[...a.svg.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1]),
        ...[...a.svg.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]),
      ];
      for (const r of refs) expect(ids.has(r), `${name}: #${r}`).toBe(true);
    }
  });

  it("ids are unique across all arts", () => {
    const seen = new Map<string, string>();
    for (const [name, a] of arts) {
      for (const m of a.svg.matchAll(/\sid="([^"]+)"/g)) {
        expect(seen.get(m[1]), `id ${m[1]} in ${name}`).toBeUndefined();
        seen.set(m[1], name);
      }
    }
  });

  it("has no script, no remote href, no foreignObject, no text, no filter", () => {
    for (const [name, a] of arts) {
      expect(a.svg, name).not.toMatch(/<script/i);
      expect(a.svg, name).not.toMatch(/href="https?:/i);
      expect(a.svg, name).not.toMatch(/foreignObject/i);
      expect(a.svg, name).not.toMatch(/<text/i);
      expect(a.svg, name).not.toMatch(/<filter/i);
    }
  });

  it("uses no pure black: no colour darker than #0B0712, and the root fill is none", () => {
    for (const [name, a] of arts) {
      expect(a.svg, name).not.toMatch(/black|rgb\(0/i);
      expect(parse(a.svg).documentElement.getAttribute("fill"), name).toBe("none");
      for (const m of a.svg.matchAll(/#([0-9a-fA-F]{6})\b/g)) {
        const v = parseInt(m[1], 16);
        const lum = ((v >> 16) & 255) + ((v >> 8) & 255) + (v & 255);
        expect(lum, `${name}: #${m[1]}`).toBeGreaterThanOrEqual(0x0b + 0x07 + 0x12);
      }
      expect(a.svg, name).not.toMatch(/#000\b/);
    }
  });

  it("artUrl round-trips", () => {
    for (const [, a] of arts) {
      const url = artUrl(a);
      expect(url.startsWith("data:image/svg+xml;charset=utf-8,")).toBe(true);
      expect(decodeURIComponent(url.slice("data:image/svg+xml;charset=utf-8,".length))).toBe(a.svg);
    }
  });

  it("stays within the size budgets", () => {
    for (const s of STYLES) for (const w of HOUSE_WIDTHS) expect(houseArt(s, w).svg.length).toBeLessThan(12_000);
    for (const k of ["dusk", "night", "deep"] as const) expect(SKY_ART[k].svg.length).toBeLessThan(40_000);
    expect(SKYLINE_ART.svg.length).toBeLessThan(40_000);
  });
});

describe("December art: inputs are validated", () => {
  it("glowArt and bulbArt reject anything but a #RRGGBB colour", () => {
    for (const bad of ['"/><script>', "#FFF", "red", "#GGGGGG", ""]) {
      expect(() => glowArt(bad)).toThrow();
      expect(() => bulbArt(bad, true)).toThrow();
      expect(() => bulbArt(bad, false)).toThrow();
    }
  });

  it("houseArt and signArt reject a width that is not a finite positive number", () => {
    for (const bad of [NaN, Infinity, -Infinity, 0, -10]) {
      expect(() => houseArt(0, bad)).toThrow();
      expect(() => signArt(bad)).toThrow();
    }
  });
});

describe("December art: sizes", () => {
  it("house widths are the distinct widths blockLayout makes for 6, 7 and 8 houses", () => {
    const want = new Set<number>();
    for (const n of [18, 56, 64]) for (const h of blockLayout(n).houses) want.add(h.w);
    expect(new Set(HOUSE_WIDTHS)).toEqual(want);
    expect(HOUSE_WIDTHS).toHaveLength(3);
  });

  it("a house is its width wide and HOUSE_H plus the top pad tall", () => {
    for (const s of STYLES) {
      for (const w of HOUSE_WIDTHS) {
        const a = houseArt(s, w);
        expect(a.width).toBe(w);
        expect(a.height).toBe(HOUSE_H + HOUSE_ART_TOP);
      }
    }
  });

  it("the sign is the sign rect, the tree is the tree box, the sky is the stage", () => {
    const s = blockLayout(18).houses[0].sign;
    expect([signArt(s.w).width, signArt(s.w).height]).toEqual([s.w, s.h]);
    expect([TREE_ART.width, TREE_ART.height]).toEqual([TREE_BOX.w, TREE_BOX.bottom - TREE_BOX.top]);
    for (const k of ["dusk", "night", "deep"] as const) expect([SKY_ART[k].width, SKY_ART[k].height]).toEqual([1600, 900]);
    expect([SKYLINE_ART.width, SKYLINE_ART.height]).toEqual([1600, 300]);
  });

  it("the new-year text box sits inside the marquee board", () => {
    const t = NEW_YEAR_SIGN_TEXT;
    expect(t.x).toBeGreaterThan(0);
    expect(t.y).toBeGreaterThan(0);
    expect(t.x + t.w).toBeLessThan(NEW_YEAR_SIGN_ART.width);
    expect(t.y + t.h).toBeLessThan(NEW_YEAR_SIGN_ART.height);
  });

  it("glow and bulb sprites exist for every player colour plus warm white and gold", () => {
    expect(BULB_COLORS).toEqual([...PLAYER_PALETTE, "#FFE9B8", "#FFD98A"]);
    for (const c of BULB_COLORS) {
      expect([glowArt(c).width, glowArt(c).height]).toEqual([64, 64]);
      expect([bulbArt(c, true).width, bulbArt(c, true).height]).toEqual([14, 20]);
      expect(bulbArt(c, true).svg).not.toBe(bulbArt(c, false).svg);
      expect(glowArt(c).svg.toUpperCase()).toContain(c.toUpperCase());
    }
  });
});

describe("December art: the house parts sit where the strands hang", () => {
  // Converts house-local (u, v) into art pixels.
  const px = (w: number, u: number, v: number) => [u * w, v + HOUSE_ART_TOP];

  function part(svg: string, name: string): Element {
    const el = parse(svg).querySelector(`[data-part="${name}"]`);
    expect(el, name).not.toBeNull();
    return el as Element;
  }

  for (const s of STYLES) {
    for (const w of [HOUSE_WIDTHS[0], HOUSE_WIDTHS[HOUSE_WIDTHS.length - 1]]) {
      it(`style ${s} at width ${w}`, () => {
        const g = HOUSE_STYLES[s];
        const { svg } = houseArt(s, w);
        const roof = g.spots["roof-left"].pts[0];
        const roofR = g.spots["roof-right"].pts[1];
        close(nums(part(svg, "roofline").getAttribute("d")), [
          ...px(w, roof.u, roof.v),
          ...px(w, g.peak.u, g.peak.v),
          ...px(w, roofR.u, roofR.v),
        ]);
        close(nums(part(svg, "eave").getAttribute("d")), g.spots.eave.pts.flatMap((p) => px(w, p.u, p.v)));
        close(nums(part(svg, "porch").getAttribute("d")), g.spots.porch.pts.flatMap((p) => px(w, p.u, p.v)));
        close(
          nums(part(svg, "fence").getAttribute("d")),
          [...g.spots.fence.pts].sort((a, b) => a.u - b.u).flatMap((p) => px(w, p.u, p.v)),
        );
        close(
          nums(part(svg, "bush").getAttribute("d")),
          [...g.spots.bush.pts].sort((a, b) => a.u - b.u).flatMap((p) => px(w, p.u, p.v)),
        );
        for (const win of ["window-left", "window-right"] as const) {
          const [a, , c] = g.spots[win].pts;
          const el = part(svg, win);
          close(
            ["x", "y", "width", "height"].map((k) => Number(el.getAttribute(k))),
            [a.u * w, a.v + HOUSE_ART_TOP, (c.u - a.u) * w, c.v - a.v],
          );
        }
      });
    }
  }
});
