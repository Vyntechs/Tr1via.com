import { describe, expect, it } from "vitest";
import {
  DEC,
  DEC_BETWEEN_LAYOUT,
  DEC_BOARD_LAYOUT,
  DEC_FLOOR_Y,
  DEC_LOBBY_LAYOUT,
  DEC_PANEL_STYLE,
  DEC_QUESTION_SIZES,
  DEC_WINNER_RAYS_BOX,
  decTimerColor,
} from "@/lib/experience/december/tvLook";
import { MOON } from "@/components/experience/december/art";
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
    // The moon (1392, 214) sits behind the question's timer ring and the
    // lobby QR. At 86% its disc read as a grey circle and at 94% it still
    // lifted the panel ~11 levels; at 98% it is ~4 and the sky only tints.
    expect(MOON.x).toBeGreaterThan(1040);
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

  it("lobby: text and the New Year badge stay on the panel, left of the QR", () => {
    const { panel, qr, ...rest } = DEC_LOBBY_LAYOUT;
    for (const [key, box] of Object.entries(rest)) {
      expect(box.y, key).toBeGreaterThanOrEqual(panel.y);
      expect(box.y + box.h, key).toBeLessThanOrEqual(panel.y + panel.h);
      expect(box.x + box.w, key).toBeLessThanOrEqual(qr.x);
    }
    expect(qr.y + qr.h).toBeLessThanOrEqual(panel.y + panel.h);
  });

  it("lobby: rows do not overlap each other", () => {
    const { header, title, sub, badge, stats, topics } = DEC_LOBBY_LAYOUT;
    const rows = [header, title, sub, badge, stats, topics];
    for (let i = 1; i < rows.length; i++) expect(rows[i].y).toBeGreaterThanOrEqual(rows[i - 1].y + rows[i - 1].h);
  });

  it("the winner's rays sit behind the name zone and above the block", () => {
    const r = DEC_WINNER_RAYS_BOX;
    expect(r.x).toBeLessThanOrEqual(NOV_WINNER_NAME_ZONE.x + NOV_WINNER_NAME_ZONE.w / 2);
    expect(r.x + r.w).toBeGreaterThanOrEqual(NOV_WINNER_NAME_ZONE.x + NOV_WINNER_NAME_ZONE.w / 2);
    expect(r.y + r.h).toBeLessThanOrEqual(DEC_FLOOR_Y);
  });
});
