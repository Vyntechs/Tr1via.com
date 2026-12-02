import { describe, expect, it } from "vitest";
import {
  DEC,
  DEC_BETWEEN_LAYOUT,
  DEC_BOARD_LAYOUT,
  DEC_FLOOR_Y,
  DEC_LOBBY_LAYOUT,
  DEC_PANEL_INSET,
  DEC_PANEL_STYLE,
  DEC_QUESTION_SIZES,
  DEC_WINNER_LAYOUT,
  DEC_WINNER_RAYS_BOX,
  decTimerColor,
  type Box,
} from "@/lib/experience/december/tvLook";
import { MOON } from "@/components/experience/december/art";
import { NEW_YEAR_SIGN_REACH } from "@/components/experience/december/DecemberTVWorld";
import { NOV_QUESTION_SIZES, NOV_WINNER_NAME_ZONE } from "@/lib/experience/november/tvLook";

const alpha = (rgba: string): number => Number(/rgba\([^)]*,\s*([\d.]+)\)/.exec(rgba)?.[1]);

describe("December TV look", () => {
  it("timer ring is warm bulb amber, red at five seconds and under", () => {
    expect(decTimerColor(25)).toBe(DEC.warm);
    expect(decTimerColor(6)).toBe(DEC.warm);
    expect(decTimerColor(5)).toBe(DEC.red);
    expect(decTimerColor(0)).toBe(DEC.red);
  });

  it("question uses November's sizes (52 px down to 32)", () => {
    expect([...DEC_QUESTION_SIZES]).toEqual([...NOV_QUESTION_SIZES]);
  });

  it("the panel is opaque enough that the moon only tints it (no grey disc beside the timer)", () => {
    // The moon sits behind the shared panel on question, reveal and
    // standings. At 86% its disc read as a grey circle and at 94% it still
    // lifted the panel ~11 levels; at 98% it is ~3 and the sky only tints.
    expect(alpha(DEC.panel)).toBeGreaterThanOrEqual(0.98);
    expect(DEC_PANEL_STYLE.background).toBe(DEC.panel);
    expect(JSON.stringify(DEC_PANEL_STYLE)).not.toMatch(/blur|backdrop/i);
  });

  for (const [name, layout] of [
    ["lobby", DEC_LOBBY_LAYOUT],
    ["board", DEC_BOARD_LAYOUT],
    ["between games", DEC_BETWEEN_LAYOUT],
  ] as const) {
    it(`${name}: every box ends above the block (stage y ${DEC_FLOOR_Y})`, () => {
      expect(DEC_FLOOR_Y).toBe(656);
      for (const [key, box] of Object.entries(layout)) {
        expect(box.y, `${name}.${key} top`).toBeGreaterThanOrEqual(0);
        expect(box.y + box.h, `${name}.${key} bottom`).toBeLessThanOrEqual(DEC_FLOOR_Y);
        expect(box.x + box.w, `${name}.${key} right`).toBeLessThanOrEqual(1600);
      }
    });
  }

  it("lobby: text stays on the panel, left of the QR (no badge: the world's sign is the countdown)", () => {
    expect(DEC_LOBBY_LAYOUT).not.toHaveProperty("badge");
    const { panel, qr, ...rest } = DEC_LOBBY_LAYOUT;
    for (const [key, box] of Object.entries(rest)) {
      expect(box.y, key).toBeGreaterThanOrEqual(panel.y);
      expect(box.y + box.h, key).toBeLessThanOrEqual(panel.y + panel.h);
      expect(box.x + box.w, key).toBeLessThanOrEqual(qr.x);
    }
    expect(qr.y + qr.h).toBeLessThanOrEqual(panel.y + panel.h);
  });

  it("lobby: rows do not overlap each other", () => {
    const { header, title, sub, stats, topics } = DEC_LOBBY_LAYOUT;
    const rows = [header, title, sub, stats, topics];
    for (let i = 1; i < rows.length; i++) expect(rows[i].y).toBeGreaterThanOrEqual(rows[i - 1].y + rows[i - 1].h);
  });

  // The moon is art, not a box: its disc must sit in open sky on the screens
  // that leave sky showing (lobby, between games, winner), and fully under
  // the shared panel everywhere else, never half-covered.
  const circleHitsBox = (c: { x: number; y: number; r: number }, b: Box): boolean => {
    const nx = Math.max(b.x, Math.min(c.x, b.x + b.w));
    const ny = Math.max(b.y, Math.min(c.y, b.y + b.h));
    return Math.hypot(c.x - nx, c.y - ny) < c.r;
  };
  const inside = (c: { x: number; y: number; r: number }, b: Box): boolean =>
    c.x - c.r >= b.x && c.x + c.r <= b.x + b.w && c.y - c.r >= b.y && c.y + c.r <= b.y + b.h;
  // A little air round the disc (its rim glow), so it reads as clear sky.
  const disc = { x: MOON.x, y: MOON.y, r: MOON.r + 8 };

  for (const [name, layout] of [
    ["lobby", DEC_LOBBY_LAYOUT],
    ["between games", DEC_BETWEEN_LAYOUT],
    ["winner", DEC_WINNER_LAYOUT],
  ] as const) {
    it(`${name}: the moon sits in open sky, clear of every box`, () => {
      for (const [key, box] of Object.entries(layout)) {
        expect(circleHitsBox(disc, box), `moon under ${name}.${key}`).toBe(false);
      }
      expect(disc.y - disc.r).toBeGreaterThanOrEqual(0);
      expect(disc.x + disc.r).toBeLessThanOrEqual(1600);
    });
  }

  // The New Year sign (Dec 26-31) drifts with the far skyline. Wherever the
  // drift takes it, each screen box either covers it whole or leaves it
  // whole: no sliver of sign peeking past a panel edge.
  const boxInside = (a: Box, b: Box) => a.x >= b.x && a.x + a.w <= b.x + b.w && a.y >= b.y && a.y + a.h <= b.y + b.h;
  const boxesMeet = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  for (const [name, layout] of [
    ["lobby", DEC_LOBBY_LAYOUT],
    ["between games", DEC_BETWEEN_LAYOUT],
  ] as const) {
    it(`${name}: the New Year sign is never half-covered`, () => {
      const sign = NEW_YEAR_SIGN_REACH;
      const panels = Object.entries(layout).filter(([key]) => ["panel", "left", "right"].includes(key));
      // Wholly behind a near-solid panel: hidden, whatever sits on top.
      if (panels.some(([, box]) => boxInside(sign, box))) return;
      for (const [key, box] of Object.entries(layout)) {
        const whole = boxInside(sign, box) || !boxesMeet(sign, box);
        expect(whole, `sign half under ${name}.${key}`).toBe(true);
      }
    });
  }

  it("on the shared panel (question, reveal, standings) and the board the moon is fully covered, not half", () => {
    const shared = { x: DEC_PANEL_INSET.side, y: DEC_PANEL_INSET.top, w: 1600 - 2 * DEC_PANEL_INSET.side, h: 680 - DEC_PANEL_INSET.top - DEC_PANEL_INSET.bottom };
    expect(inside(MOON, shared)).toBe(true);
    expect(inside(MOON, DEC_BOARD_LAYOUT.panel)).toBe(true);
  });

  it("the winner's rays sit behind the name zone and above the block", () => {
    const r = DEC_WINNER_RAYS_BOX;
    expect(r.x).toBeLessThanOrEqual(NOV_WINNER_NAME_ZONE.x + NOV_WINNER_NAME_ZONE.w / 2);
    expect(r.x + r.w).toBeGreaterThanOrEqual(NOV_WINNER_NAME_ZONE.x + NOV_WINNER_NAME_ZONE.w / 2);
    expect(r.y + r.h).toBeLessThanOrEqual(DEC_FLOOR_Y);
  });
});
