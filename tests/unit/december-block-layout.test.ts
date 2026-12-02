import { describe, it, expect } from "vitest";
import { blockLayout, BLOCK_GEOMETRY, type BlockSlot } from "@/lib/experience/december/block";

const COUNTS = [0, 1, 18, 24, 25, 40, 48, 49, 60, 64, 65, 96, 97, 150];

function expectedHouses(n: number) {
  return n <= 48 ? 6 : Math.min(8, Math.ceil(n / 8));
}

/** Points along a polyline, about 1 unit apart. */
function dense(path: { x: number; y: number }[]) {
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < path.length; i++) {
    out.push(path[i]);
    if (i === 0) continue;
    const a = path[i - 1];
    const b = path[i];
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y));
    for (let s = 1; s < steps; s++) {
      out.push({ x: a.x + ((b.x - a.x) * s) / steps, y: a.y + ((b.y - a.y) * s) / steps });
    }
  }
  return out;
}

function minGap(a: BlockSlot, b: BlockSlot) {
  const pa = dense(a.path);
  const pb = dense(b.path);
  let m = Infinity;
  for (const p of pa) for (const q of pb) m = Math.min(m, Math.hypot(p.x - q.x, p.y - q.y));
  return m;
}

describe("blockLayout", () => {
  it("exposes the engine strip box", () => {
    expect(BLOCK_GEOMETRY.box).toEqual({ x: 56, y: 660, w: 1488, h: 230 });
  });

  for (const n of COUNTS) {
    describe(`${n} players`, () => {
      const L = blockLayout(n);

      it("house count, slot count, tree overflow", () => {
        expect(L.houses.length).toBe(expectedHouses(n));
        expect(L.slots.length).toBe(Math.min(n, 96));
        expect(L.onTree).toBe(Math.max(0, n - 96));
        expect(L.signOverflow.length).toBe(L.houses.length);
      });

      it("round-robin across houses", () => {
        L.slots.forEach((s, i) => expect(s.house).toBe(i % L.houses.length));
      });

      it("every box and path point stays inside the band", () => {
        for (const s of L.slots) {
          expect(s.path.length).toBeGreaterThan(1);
          expect(s.cx - s.w / 2).toBeGreaterThanOrEqual(56);
          expect(s.cx + s.w / 2).toBeLessThanOrEqual(1544);
          expect(s.top).toBeGreaterThanOrEqual(660);
          expect(s.top + s.h).toBeLessThanOrEqual(890);
          for (const p of s.path) {
            expect(p.x).toBeGreaterThanOrEqual(56);
            expect(p.x).toBeLessThanOrEqual(1544);
            expect(p.y).toBeGreaterThanOrEqual(660);
            expect(p.y).toBeLessThanOrEqual(890);
          }
        }
      });

      it("no two strands come within 6 units", () => {
        for (let i = 0; i < L.slots.length; i++) {
          for (let j = i + 1; j < L.slots.length; j++) {
            const a = L.slots[i];
            const b = L.slots[j];
            // Skip pairs whose boxes are clearly apart (keeps this fast).
            if (
              Math.abs(a.cx - b.cx) > (a.w + b.w) / 2 + 6 ||
              Math.abs(a.top + a.h / 2 - (b.top + b.h / 2)) > (a.h + b.h) / 2 + 6
            ) {
              continue;
            }
            expect(minGap(a, b), `slots ${i} and ${j}`).toBeGreaterThanOrEqual(6);
          }
        }
      });

      it("label box sits inside its house's sign rect", () => {
        for (const s of L.slots) {
          if (s.signRow < 0) continue;
          const h = L.houses[s.house];
          expect(s.labelX).toBeGreaterThanOrEqual(h.x);
          expect(s.labelX + s.labelMaxW).toBeLessThanOrEqual(h.x + h.w);
          expect(s.labelY).toBeGreaterThanOrEqual(806);
          expect(s.labelY + 19).toBeLessThanOrEqual(886);
          expect(s.labelX).toBeGreaterThanOrEqual(h.sign.x);
          expect(s.labelX + s.labelMaxW).toBeLessThanOrEqual(h.sign.x + h.sign.w);
          if (L.signCols === 1) expect(s.labelMaxW).toBeGreaterThanOrEqual(200);
        }
      });

      it("sign cells are unique per house and overflow is counted", () => {
        const cells = new Set<string>();
        const perHouse = new Array(L.houses.length).fill(0);
        for (const s of L.slots) {
          perHouse[s.house]++;
          if (s.signRow >= 0) {
            const key = `${s.house}:${s.signCol}:${s.signRow}`;
            expect(cells.has(key)).toBe(false);
            cells.add(key);
          }
        }
        perHouse.forEach((c, h) => expect(L.signOverflow[h]).toBe(Math.max(0, c - 8)));
      });
    });
  }

  it("strands stay put when a later player joins (house count unchanged)", () => {
    for (let n = 0; n <= 47; n++) {
      const a = blockLayout(n);
      const b = blockLayout(n + 1);
      expect(b.houses.length).toBe(a.houses.length);
      a.slots.forEach((s, i) => {
        const t = b.slots[i];
        expect({ cx: t.cx, top: t.top, w: t.w, h: t.h, path: t.path, house: t.house, spot: t.spot }).toEqual({
          cx: s.cx,
          top: s.top,
          w: s.w,
          h: s.h,
          path: s.path,
          house: s.house,
          spot: s.spot,
        });
      });
    }
  });

  it("spots within a house are distinct, and past 64 follow the 12-spot order", () => {
    for (const n of COUNTS) {
      const L = blockLayout(n);
      const seen = new Set<string>();
      for (const s of L.slots) {
        const key = `${s.house}:${s.spot}`;
        expect(seen.has(key), key).toBe(false);
        seen.add(key);
      }
    }
    const order = [
      "eave-a", "eave-b", "roof-left-a", "roof-left-b", "roof-right-a", "roof-right-b",
      "porch", "window-left", "window-right", "bush", "fence-a", "fence-b",
    ];
    for (const n of [65, 96]) {
      const spots = blockLayout(n).slots.filter((s) => s.house === 0).map((s) => s.spot);
      expect(spots).toEqual(order.slice(0, spots.length));
    }
    expect(blockLayout(96).slots.filter((s) => s.house === 0).length).toBe(12);
  });

  it("clamps absurd counts without throwing", () => {
    const a = blockLayout(Infinity);
    expect(a.houses.length).toBe(8);
    expect(a.slots.length).toBe(96);
    expect(a.onTree).toBe(10_000 - 96);
    expect(blockLayout(10_000)).toBe(a);
    expect(blockLayout(NaN).slots.length).toBe(0);
  });

  it("one sign column up to 24 players, two from 25", () => {
    expect(blockLayout(24).signCols).toBe(1);
    expect(blockLayout(25).signCols).toBe(2);
  });

  it("the tree sits between houses 3 and 4", () => {
    const L = blockLayout(18);
    const left = L.houses[2];
    const right = L.houses[3];
    expect(L.treeX).toBeGreaterThan(left.x + left.w);
    expect(L.treeX).toBeLessThan(right.x);
  });

  it("is memoized by count", () => {
    expect(blockLayout(40)).toBe(blockLayout(40));
  });
});
