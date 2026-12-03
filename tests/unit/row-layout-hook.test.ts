// The shared player row lets a month's art place its own slots (art.layout),
// and falls back to the standard row layout when it doesn't.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { render, waitFor } from "@testing-library/react";
import { PlayerRowCanvas } from "@/components/experience/shared/PlayerRowCanvas";
import type { RowArt, RowRenderer, RowSlotState } from "@/components/experience/shared/rowArt";
import { ROW_GEOMETRY, rowLayout, type RowScene, type RowSlot } from "@/lib/experience/shared/playerRow";

function fakeContext() {
  const state: Record<string, unknown> = {};
  return new Proxy(state, {
    get(target, prop: string) {
      if (prop in target) return target[prop];
      if (prop === "measureText") return (text: string) => ({ width: String(text).length * 7 });
      if (prop === "createRadialGradient" || prop === "createLinearGradient") {
        return () => ({ addColorStop: () => {} });
      }
      return () => {};
    },
    set(target, prop: string, value) {
      target[prop] = value;
      return true;
    },
  });
}

const realGetContext = HTMLCanvasElement.prototype.getContext;
beforeEach(() => {
  HTMLCanvasElement.prototype.getContext = function () {
    return fakeContext() as unknown as CanvasRenderingContext2D;
  } as unknown as HTMLCanvasElement["getContext"];
  vi.spyOn(HTMLCanvasElement.prototype, "getBoundingClientRect").mockReturnValue({
    width: 1600, height: 900, top: 0, left: 0, right: 1600, bottom: 900, x: 0, y: 0, toJSON: () => ({}),
  } as DOMRect);
});
afterEach(() => {
  HTMLCanvasElement.prototype.getContext = realGetContext;
  vi.restoreAllMocks();
});

const slot = (cx: number): RowSlot => ({
  cx, top: 700, w: 80, h: 100, row: 0, stakeTop: 810, stakeH: 20, stakeFont: 14, stakeMaxW: 90,
});

function makeArt(drawn: number[], layout?: (count: number) => RowSlot[]): RowArt<RowScene, unknown> {
  return {
    name: "test:row",
    testId: "test-row",
    geometry: ROW_GEOMETRY,
    sprites: {},
    newFx: () => ({}),
    ...(layout ? { layout } : null),
    create: (): RowRenderer<RowScene, unknown> => ({
      drawSlot: (rt: RowSlotState<unknown>) => {
        drawn.push(rt.slot.cx);
      },
      drawLabel: () => {},
    }),
  };
}

const scene = { phase: "lobby", moods: {}, showNames: true } as unknown as RowScene;
const inputsFor = (n: number) => ({
  players: Array.from({ length: n }, (_, i) => ({ key: `p${i}`, name: `Player ${i}` })),
  scene,
  secondsLeftNow: () => null,
  colorFor: () => "#fff",
});

describe("PlayerRowCanvas layout hook", () => {
  it("uses art.layout when provided", async () => {
    const drawn: number[] = [];
    const art = makeArt(drawn, (count) => [slot(111), slot(222)].slice(0, count));
    render(createElement(PlayerRowCanvas, { art, inputs: inputsFor(2), tier: "still", onFail: vi.fn() }));
    await waitFor(() => expect(drawn.length).toBeGreaterThanOrEqual(2));
    expect(new Set(drawn)).toEqual(new Set([111, 222]));
  });

  it("falls back to rowLayout", async () => {
    const drawn: number[] = [];
    const art = makeArt(drawn);
    render(createElement(PlayerRowCanvas, { art, inputs: inputsFor(3), tier: "still", onFail: vi.fn() }));
    await waitFor(() => expect(drawn.length).toBeGreaterThanOrEqual(3));
    expect(new Set(drawn)).toEqual(new Set(rowLayout(3).map((s) => s.cx)));
  });

  it("tells drawBack and drawFront the row count it laid out, including right after a join", async () => {
    const counts: { back: number; front: number; slots: number }[] = [];
    let slotsThisFrame = 0;
    const art: RowArt<RowScene, unknown> = {
      name: "test:row",
      testId: "test-row",
      geometry: ROW_GEOMETRY,
      sprites: {},
      newFx: () => ({}),
      create: (): RowRenderer<RowScene, unknown> => {
        let back = -1;
        return {
          drawBack: (_now, _scene, rowCount) => {
            back = rowCount;
            slotsThisFrame = 0;
          },
          drawSlot: () => {
            slotsThisFrame++;
          },
          drawLabel: () => {},
          drawFront: (_now, _scene, rowCount) => {
            counts.push({ back, front: rowCount, slots: slotsThisFrame });
          },
        };
      },
    };
    const view = render(createElement(PlayerRowCanvas, { art, inputs: inputsFor(3), tier: "still", onFail: vi.fn() }));
    await waitFor(() => expect(counts.length).toBeGreaterThanOrEqual(1));
    expect(counts.at(-1)).toEqual({ back: 3, front: 3, slots: 3 });
    counts.length = 0;
    view.rerender(createElement(PlayerRowCanvas, { art, inputs: inputsFor(4), tier: "still", onFail: vi.fn() }));
    await waitFor(() => expect(counts.length).toBeGreaterThanOrEqual(1));
    // The very first frame after the join already carries the new count.
    expect(counts[0]).toEqual({ back: 4, front: 4, slots: 4 });
  });
});
