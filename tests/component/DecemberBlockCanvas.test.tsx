// December's block canvas actually drawing: every mood in every phase runs
// through the real shared row (PlayerRowCanvas) against a recording stand-in
// for the browser's 2D canvas (jsdom has none). The art is wrapped so each
// sprite it draws straight onto the row is logged by key; and every canvas
// (the row's, the pre-drawn sprites', any layer the art keeps offscreen)
// remembers what it holds, so the tests can see which pictures end up on the
// row each frame, where, and how bright, however the art layers them.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, waitFor } from "@testing-library/react";
import { PlayerRowCanvas } from "@/components/experience/shared/PlayerRowCanvas";
import { BLOCK_ROW_ART } from "@/components/experience/december/blockRowArt";
import { BULB_COLORS, TREE_TIERS } from "@/components/experience/december/art";
import type { RowKit, RowSlotState } from "@/components/experience/shared/rowArt";
import { blockLayout, type BlockSlot } from "@/lib/experience/december/block";
import { bulbLevels, type BlockScene } from "@/lib/experience/december/lights";
import type { RowMood, RowPhase, RowPlayer } from "@/lib/experience/shared/playerRow";
import { PLAYER_PALETTE } from "@/lib/player/playerColor";

// ── recording 2D context ───────────────────────────────────────────────────

type Calls = Record<string, unknown[][]>;
interface SeqEntry {
  op: string;
  args: unknown[];
  strokeStyle: unknown;
  fillStyle: unknown;
  canvas: object;
}

/** One picture as it ends up on a canvas: a sprite (by key) or a filled
 *  rectangle (`rect:<fill>`), in that canvas's pixels. */
interface Leaf {
  key: string;
  x: number;
  y: number;
  w: number;
  h: number;
  alpha: number;
  lighter: boolean;
}

const MEASURE = 7; // fake text width per character
let calls: Calls;
let seq: SeqEntry[];
let logSeq: boolean;
let explodeOn: string | undefined;
/** What each canvas holds now (cleared by clearRect). */
let contents: WeakMap<object, Leaf[]>;
/** The row canvas's finished frames (a clearRect on it starts the next). */
let rowFrames: Leaf[][];
let rowCanvas: object | null;
const URL_KEY = new Map(Object.entries(BLOCK_ROW_ART.sprites).map(([k, s]) => [s.url, k]));
const isRow = (c: object) => (c as Element).getAttribute?.("data-testid") === BLOCK_ROW_ART.testId;

const SAVED = ["globalAlpha", "globalCompositeOperation", "fillStyle", "strokeStyle", "lineWidth", "font", "textAlign", "textBaseline"];

class InstantImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  decoding = "async";
  width = 64;
  height = 64;
  private url = "";
  get src() {
    return this.url;
  }
  set src(value: string) {
    this.url = value;
    setTimeout(() => this.onload?.(), 0);
  }
}

function recordingContext(canvas: object = {}) {
  const state: Record<string, unknown> = { globalAlpha: 1, globalCompositeOperation: "source-over" };
  let tx = 0;
  let ty = 0;
  // A clip (a rectangle traced with moveTo/lineTo, then clip()) keeps only
  // pictures centred inside it; a clearRect removes those centred inside it.
  type Box = { x: number; y: number; w: number; h: number };
  let clip: Box | null = null;
  let pathRect: Box | null = null;
  let pathPoints: [number, number][] = [];
  const inside = (l: Leaf, b: Box) => {
    const cx = l.x + l.w / 2;
    const cy = l.y + l.h / 2;
    return cx >= b.x && cx < b.x + b.w && cy >= b.y && cy < b.y + b.h;
  };
  const stack: { s: Record<string, unknown>; tx: number; ty: number; clip: Box | null }[] = [];
  const add = (leaf: Leaf) => {
    if (clip && !inside(leaf, clip)) return;
    const into = contents.get(canvas) ?? [];
    into.push(leaf);
    contents.set(canvas, into);
  };
  const clear = (b: Box) => {
    const el = canvas as { width?: number; height?: number };
    const all = b.x <= 0 && b.y <= 0 && b.x + b.w >= (el.width ?? Infinity) && b.y + b.h >= (el.height ?? Infinity);
    contents.set(canvas, all ? [] : (contents.get(canvas) ?? []).filter((l) => !inside(l, b)));
  };
  const paint = (args: unknown[]) => {
    const src = args[0] as { width: number; height: number };
    const r = args.slice(1) as number[];
    let [sx, sy, sw, sh] = [0, 0, src.width, src.height];
    let [dx, dy, dw, dh] = [r[0], r[1], src.width, src.height];
    if (r.length === 4) [dx, dy, dw, dh] = r;
    if (r.length === 8) [sx, sy, sw, sh, dx, dy, dw, dh] = r;
    const kids: Leaf[] =
      src instanceof InstantImage
        ? [{ key: URL_KEY.get(src.src) ?? "?", x: 0, y: 0, w: sw, h: sh, alpha: 1, lighter: false }]
        : contents.get(src) ?? [];
    const kx = dw / sw;
    const ky = dh / sh;
    const alpha = Number(state.globalAlpha);
    const lighter = state.globalCompositeOperation === "lighter";
    for (const l of kids) {
      add({
        key: l.key,
        x: tx + dx + (l.x - sx) * kx,
        y: ty + dy + (l.y - sy) * ky,
        w: l.w * kx,
        h: l.h * ky,
        alpha: alpha * l.alpha,
        lighter: lighter || l.lighter,
      });
    }
  };
  return new Proxy(state, {
    get(target, prop: string) {
      if (prop === "canvas") return canvas;
      if (prop in target) return target[prop];
      if (prop === "measureText") return (text: string) => ({ width: String(text).length * MEASURE });
      if (prop === "createRadialGradient" || prop === "createLinearGradient") {
        return (...args: unknown[]) => {
          (calls[prop] ??= []).push(args);
          return { addColorStop: () => {} };
        };
      }
      return (...args: unknown[]) => {
        if (prop === explodeOn) throw new Error(`${prop} exploded`);
        (calls[prop] ??= []).push(args);
        if (logSeq) seq.push({ op: prop, args, strokeStyle: target.strokeStyle, fillStyle: target.fillStyle, canvas });
        if (prop === "save") stack.push({ s: Object.fromEntries(SAVED.map((k) => [k, target[k]])), tx, ty, clip });
        else if (prop === "restore") {
          const top = stack.pop();
          if (top) {
            Object.assign(target, top.s);
            ({ tx, ty, clip } = top);
          }
        } else if (prop === "translate") {
          tx += Number(args[0]);
          ty += Number(args[1]);
        } else if (prop === "setTransform") {
          tx = Number(args[4] ?? 0);
          ty = Number(args[5] ?? 0);
        } else if (prop === "beginPath") {
          pathRect = null;
          pathPoints = [];
        } else if (prop === "moveTo" || prop === "lineTo") {
          pathPoints.push([tx + Number(args[0]), ty + Number(args[1])]);
          const xs = pathPoints.map((p) => p[0]);
          const ys = pathPoints.map((p) => p[1]);
          const x = Math.min(...xs);
          const y = Math.min(...ys);
          pathRect = { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
        } else if (prop === "clip" && pathRect) {
          const c = clip ?? pathRect;
          const x = Math.max(c.x, pathRect.x);
          const y = Math.max(c.y, pathRect.y);
          clip = { x, y, w: Math.min(c.x + c.w, pathRect.x + pathRect.w) - x, h: Math.min(c.y + c.h, pathRect.y + pathRect.h) - y };
        } else if (prop === "clearRect") {
          if (isRow(canvas)) {
            if (rowCanvas) rowFrames.push(contents.get(canvas) ?? []);
            rowCanvas = canvas;
          }
          const [x, y, w, h] = args as number[];
          clear({ x: tx + x, y: ty + y, w, h });
        } else if (prop === "drawImage") paint(args);
        else if (prop === "fillRect") {
          const [x, y, w, h] = args as number[];
          add({ key: `rect:${String(target.fillStyle)}`, x: tx + x, y: ty + y, w, h, alpha: Number(target.globalAlpha), lighter: false });
        }
      };
    },
    set(target, prop: string, value) {
      target[prop] = value;
      return true;
    },
  });
}

// ── the art, wrapped so every sprite it draws on the row is logged by key ──

interface SpriteDraw {
  key: string;
  cx: number;
  top: number;
  w: number;
  h: number;
  alpha: number;
  frame: number;
  lighter?: boolean;
}
let sprites: SpriteDraw[];
/** Frames drawn on the row canvas so far (each starts with a clearRect). */
const frames = () => (rowCanvas ? rowFrames.length + 1 : 0);

/** Every picture shown on the row, in stage units (the test canvas is
 *  1600x900 CSS px at a device pixel ratio of 1, so a pixel is a stage
 *  unit): from every frame, `frame` its number (1 = the first). */
function shown(): SpriteDraw[] {
  const out: SpriteDraw[] = [];
  if (!rowCanvas) return out;
  [...rowFrames, contents.get(rowCanvas) ?? []].forEach((leaves, i) => {
    for (const l of leaves) {
      out.push({ key: l.key, cx: l.x + l.w / 2, top: l.y, w: l.w, h: l.h, alpha: l.alpha, frame: i + 1, lighter: l.lighter });
    }
  });
  return out;
}
/** The pictures on the row now (the latest frame, always whole between awaits). */
const onRow = (): SpriteDraw[] => shown().filter((d) => d.frame === frames());
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;
const atPoint = (d: SpriteDraw, p: { x: number; y: number }) => near(d.cx, p.x) && near(d.top, p.y);
const pointKey = (x: number, y: number) => `${x.toFixed(4)}|${y.toFixed(4)}`;
/** Forget the row's frames (before mounting a fresh canvas in one test). */
const resetRow = () => {
  rowFrames = [];
  rowCanvas = null;
};

const ART: typeof BLOCK_ROW_ART = {
  ...BLOCK_ROW_ART,
  create: (kit: RowKit) =>
    BLOCK_ROW_ART.create({
      ...kit,
      drawSprite: (key, cx, top, w, h, alpha, ...rest) => {
        sprites.push({ key, cx, top, w, h, alpha, frame: frames() });
        kit.drawSprite(key, cx, top, w, h, alpha, ...rest);
      },
    }),
};

const realGetContext = HTMLCanvasElement.prototype.getContext;
const RealImage = window.Image;

beforeEach(() => {
  calls = {};
  seq = [];
  sprites = [];
  logSeq = false;
  explodeOn = undefined;
  contents = new WeakMap();
  rowFrames = [];
  rowCanvas = null;
  const contexts = new WeakMap<object, unknown>();
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement) {
    if (!contexts.has(this)) contexts.set(this, recordingContext(this));
    return contexts.get(this) as CanvasRenderingContext2D;
  } as unknown as HTMLCanvasElement["getContext"];
  (window as unknown as { Image: unknown }).Image = InstantImage;
  vi.spyOn(HTMLCanvasElement.prototype, "getBoundingClientRect").mockReturnValue({
    width: 1600, height: 900, top: 0, left: 0, right: 1600, bottom: 900, x: 0, y: 0, toJSON: () => ({}),
  } as DOMRect);
});

afterEach(() => {
  HTMLCanvasElement.prototype.getContext = realGetContext;
  (window as unknown as { Image: unknown }).Image = RealImage;
  vi.restoreAllMocks();
});

// ── scenes ─────────────────────────────────────────────────────────────────

const MOODS: RowMood[] = ["waiting", "lit", "blaze", "smoke", "toppled"];
const PHASES: RowPhase[] = ["calm", "asking", "final-seconds", "times-up", "reveal", "winner"];
const GOLD = "#FFD98A";
const WARM = "#FFE9B8";

function playersOf(n: number, names?: readonly string[]): RowPlayer[] {
  return Array.from({ length: n }, (_, i) => ({ key: `p${i}`, name: names ? names[i % names.length] : `Name${i}` }));
}

function sceneOf(
  players: readonly RowPlayer[],
  phase: RowPhase,
  opts: Partial<BlockScene> & { moodOf?: (i: number) => RowMood } = {},
): BlockScene {
  const moods: Record<string, RowMood> = {};
  players.forEach((p, i) => {
    moods[p.key] = opts.moodOf ? opts.moodOf(i) : "lit";
  });
  return {
    phase,
    moods,
    showNames: opts.showNames ?? (phase !== "reveal" && phase !== "times-up"),
    sky: "night",
    leader: opts.leader ?? null,
    winner: opts.winner ?? null,
    tree: opts.tree ?? 0.4,
    newYear: opts.newYear ?? false,
    newYearText: "Countdown to 2027",
  };
}

const paletteColor = (key: string) => PLAYER_PALETTE[Number(key.slice(1)) % PLAYER_PALETTE.length];

function mount(
  players: readonly RowPlayer[],
  scene: BlockScene,
  opts: { tier?: "full" | "still"; colorFor?: (k: string) => string; onLite?: () => void } = {},
) {
  const onFail = vi.fn();
  const inputs = (p: readonly RowPlayer[], s: BlockScene) => ({
    players: p,
    scene: s,
    secondsLeftNow: () => null,
    colorFor: opts.colorFor ?? paletteColor,
  });
  const view = render(
    <PlayerRowCanvas art={ART} inputs={inputs(players, scene)} tier={opts.tier ?? "full"} onFail={onFail} onLite={opts.onLite} />,
  );
  const update = (p: readonly RowPlayer[], s: BlockScene) =>
    view.rerender(
      <PlayerRowCanvas art={ART} inputs={inputs(p, s)} tier={opts.tier ?? "full"} onFail={onFail} onLite={opts.onLite} />,
    );
  return { onFail, update, view };
}

const waitFrames = async (n: number, timeout = 3000) => {
  const target = frames() + n;
  await waitFor(() => expect(frames()).toBeGreaterThanOrEqual(target), { timeout });
};

const isBulb = (k: string) => k.startsWith("bulb-");
const fillTexts = () => (calls.fillText ?? []).map((a) => ({ text: String(a[0]), x: Number(a[1]), y: Number(a[2]) }));

/** Calls per frame (a clearRect on the row starts a frame) that match
 *  `pick`, on the row canvas only, or with `everyCanvas` on every canvas
 *  (offscreen layers included). A frame is drawn in one synchronous pass, so
 *  the last one logged is always whole; calls logged before the first frame
 *  (picture loading) are skipped. */
function perFrame(
  pick: (e: SeqEntry, frameSeq: SeqEntry[], i: number) => number,
  opts: { everyCanvas?: boolean } = {},
): number[] {
  const counts: number[] = [];
  let frame: SeqEntry[] | null = null;
  const close = (f: SeqEntry[]) => counts.push(f.reduce((n, x, i) => n + pick(x, f, i), 0));
  for (const e of seq) {
    const row = isRow(e.canvas);
    if (!row && !opts.everyCanvas) continue;
    if (row && e.op === "clearRect") {
      if (frame) close(frame);
      frame = [];
    }
    frame?.push(e);
  }
  if (frame) close(frame);
  return counts;
}

// ── tests ──────────────────────────────────────────────────────────────────

describe("December block row art: sprites", () => {
  it("registers every house, sign, tree, street and bulb picture it draws, at its own width", () => {
    const s = BLOCK_ROW_ART.sprites;
    for (const n of [1, 49, 57]) {
      const layout = blockLayout(n);
      const count = layout.houses.length;
      for (const style of [0, 1, 2, 3]) expect(s[`house-${style}-${count}`]?.designW).toBe(layout.houses[0].w);
      expect(s[`sign-${count}`]?.designW).toBe(layout.houses[0].sign.w);
    }
    expect(s.tree?.designW).toBe(80);
    expect(s.street?.designW).toBe(1600);
    for (const hex of BULB_COLORS) {
      for (const k of [`glow-${hex}`, `bulb-on-${hex}`, `bulb-off-${hex}`]) expect(s[k], k).toBeDefined();
    }
    for (const sprite of Object.values(s)) expect(sprite.designW).toBeGreaterThan(0);
    // Every startWith key is a real sprite (a typo would be silently dropped).
    expect(BLOCK_ROW_ART.startWith?.length).toBeGreaterThan(0);
    for (const k of BLOCK_ROW_ART.startWith ?? []) expect(s[k], k).toBeDefined();
    expect(BLOCK_ROW_ART.startWith).toEqual(expect.arrayContaining(["street", "tree", "sign-6", "house-0-6", "house-3-6"]));
  });
});

describe("December block canvas", () => {
  for (const n of [18, 40, 150]) {
    for (const phase of PHASES) {
      it(`draws every mood at ${n} players in the ${phase} phase without throwing`, async () => {
        const players = playersOf(n);
        const scene = sceneOf(players, phase, {
          moodOf: (i) => MOODS[i % MOODS.length],
          leader: phase === "calm" || phase === "winner" ? "p1" : null,
          winner: phase === "winner" ? "p1" : null,
          newYear: phase === "winner",
        });
        const { onFail } = mount(players, scene);
        await waitFrames(4);
        expect(shown().some((d) => isBulb(d.key))).toBe(true);
        expect(shown().some((d) => d.key === "street")).toBe(true);
        expect(onFail).not.toHaveBeenCalled();
      });
    }
  }

  it("puts every bulb on its strand's path and every house and sign at its layout spot", async () => {
    const players = playersOf(18);
    const { onFail } = mount(players, sceneOf(players, "calm"), { tier: "still" });
    await waitFor(() => expect(shown().some((d) => isBulb(d.key))).toBe(true));
    const layout = blockLayout(18);
    const points = new Set(layout.slots.flatMap((s) => s.path.map((p) => pointKey(p.x, p.y))));
    const bulbs = shown().filter((d) => isBulb(d.key));
    expect(bulbs.length).toBeGreaterThan(0);
    for (const b of bulbs) expect(points.has(pointKey(b.cx, b.top)), `${b.cx},${b.top}`).toBe(true);
    // Every path point got a bulb.
    const drawn = new Set(bulbs.map((b) => pointKey(b.cx, b.top)));
    for (const p of points) expect(drawn.has(p), p).toBe(true);
    for (const h of layout.houses) {
      expect(shown().some((d) => d.key === `house-${h.style}-6` && near(d.cx, h.x + h.w / 2) && near(d.w, h.w))).toBe(true);
      expect(shown().some((d) => d.key === "sign-6" && near(d.cx, h.sign.x + h.sign.w / 2) && near(d.top, h.sign.y))).toBe(true);
    }
    expect(onFail).not.toHaveBeenCalled();
  });

  it("full tier winner snows (60 flakes) and throws gold confetti in New Year week, within caps", async () => {
    logSeq = true;
    const players = playersOf(150);
    const scene = sceneOf(players, "winner", {
      moodOf: () => "blaze",
      winner: "p3",
      leader: "p3",
      newYear: true,
      showNames: false,
    });
    const { onFail } = mount(players, scene);
    await waitFrames(6);
    const arcs = perFrame((e) => (e.op === "arc" ? 1 : 0)).slice(1);
    const rects = perFrame((e) => (e.op === "fillRect" ? 1 : 0)).slice(1);
    expect(Math.min(...arcs)).toBeGreaterThanOrEqual(60);
    expect(Math.max(...rects)).toBeGreaterThan(0);
    expect(Math.max(...rects)).toBeLessThanOrEqual(90);
    expect(onFail).not.toHaveBeenCalled();
  });

  it("no confetti outside New Year week", async () => {
    logSeq = true;
    const players = playersOf(18);
    mount(players, sceneOf(players, "winner", { moodOf: () => "blaze", winner: "p3", showNames: false }));
    await waitFrames(5);
    expect(perFrame((e) => (e.op === "fillRect" ? 1 : 0)).every((c) => c === 0)).toBe(true);
  });

  it("lite draws every mood without snow or confetti", async () => {
    logSeq = true;
    let ts = 0;
    vi.spyOn(window, "requestAnimationFrame").mockImplementation(
      (cb: FrameRequestCallback) => window.setTimeout(() => cb((ts += 40)), 0) as unknown as number,
    );
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id: number) => window.clearTimeout(id));
    const onLite = vi.fn();
    const players = playersOf(40);
    // Names stay hidden throughout, so every arc would be a snowflake.
    const { onFail, update } = mount(players, sceneOf(players, "reveal", { moodOf: (i) => MOODS[2 + (i % 3)] }), {
      onLite,
    });
    await waitFor(() => expect(onLite).toHaveBeenCalledTimes(1), { timeout: 8000 });
    update(players, sceneOf(players, "times-up", { moodOf: (i) => MOODS[i % 2] }));
    await waitFrames(3);
    seq = [];
    update(players, sceneOf(players, "winner", { moodOf: () => "blaze", winner: "p0", newYear: true, showNames: false }));
    const before = frames();
    await waitFrames(6);
    expect(frames()).toBeGreaterThan(before); // still drawing
    expect(seq.filter((e) => isRow(e.canvas) && e.op === "arc")).toHaveLength(0);
    expect(seq.filter((e) => isRow(e.canvas) && e.op === "fillRect")).toHaveLength(0);
    expect(onFail).not.toHaveBeenCalled();
  }, 15000);

  it("still draws without an animation loop, and without snow", async () => {
    logSeq = true;
    const raf = vi.spyOn(window, "requestAnimationFrame");
    const players = playersOf(18);
    const { onFail } = mount(
      players,
      sceneOf(players, "winner", { moodOf: () => "blaze", winner: "p0", newYear: true, showNames: false }),
      { tier: "still" },
    );
    await waitFor(() => expect(frames()).toBeGreaterThanOrEqual(1));
    await new Promise((r) => setTimeout(r, 60));
    expect(shown().some((d) => isBulb(d.key))).toBe(true);
    expect(raf).not.toHaveBeenCalled();
    expect(seq.filter((e) => isRow(e.canvas) && (e.op === "arc" || e.op === "fillRect"))).toHaveLength(0);
    expect(onFail).not.toHaveBeenCalled();
  });

  describe("sign labels fit and never overflow", () => {
    const NAMES = ["", "W".repeat(24), "🎄🎅🤶✨🎁🦌⛄️🔔", "عبد الرحمن بن محمد الحسيني", "constructor", "__proto__"];
    for (const n of [18, 40, 60, 96, 150]) {
      it(`at ${n} players`, async () => {
        logSeq = true;
        const players = playersOf(n, NAMES);
        const layout = blockLayout(n);
        const { onFail } = mount(players, sceneOf(players, "calm", { leader: "p1" }), { tier: "still" });
        const labelled = layout.slots.filter((s) => s.signRow >= 0 && players[layout.slots.indexOf(s)].name !== "");
        await waitFor(() => expect(fillTexts().length).toBeGreaterThanOrEqual(labelled.length));
        const texts = fillTexts();
        let onSigns = 0;
        for (const t of texts) {
          // The tree's plaque and its "+N on the tree" sit in the tree's gap.
          if (t.text.startsWith("The block") || t.text.endsWith("on the tree")) continue;
          const house = layout.houses.find((h) => t.x >= h.sign.x && t.x < h.sign.x + h.sign.w);
          if (!house) continue;
          onSigns++;
          expect(t.x + t.text.length * MEASURE, t.text).toBeLessThanOrEqual(house.x + house.w);
          expect(t.y).toBeGreaterThan(house.sign.y);
          expect(t.y).toBeLessThan(house.sign.y + house.sign.h);
        }
        expect(onSigns).toBeGreaterThanOrEqual(labelled.length);
        // Each pass names exactly the players with a sign cell (past a
        // sign's 8 names a player is counted in "+N", not written over).
        const isLabel = (t: string) => !t.startsWith("The block") && !t.startsWith("+");
        const namesPerPass = perFrame((e) => (e.op === "fillText" && isLabel(String(e.args[0])) ? 1 : 0));
        expect(namesPerPass.length).toBeGreaterThan(0);
        for (const c of namesPerPass) expect(c).toBe(labelled.length);
        // Over a sign's 8 names: "+N" per house, and "+N on the tree" past 96.
        const over = layout.signOverflow.filter((c) => c > 0);
        for (const c of over) expect(texts.some((t) => t.text === `+${c}`)).toBe(true);
        if (layout.onTree > 0) expect(texts.some((t) => t.text === `+${layout.onTree} on the tree`)).toBe(true);
        else expect(texts.some((t) => t.text.endsWith("on the tree"))).toBe(false);
        expect(texts.some((t) => /^The block · \d+% lit$/.test(t.text))).toBe(true);
        expect(onFail).not.toHaveBeenCalled();
      });
    }
  });

  it("leader strand uses gold, winner warm white", async () => {
    const players = playersOf(5);
    const keysAt = (slot: BlockSlot) => {
      const pts = new Set(slot.path.map((p) => pointKey(p.x, p.y)));
      return shown().filter((d) => isBulb(d.key) && pts.has(pointKey(d.cx, d.top))).map((d) => d.key);
    };
    const slot0 = blockLayout(5).slots[0];

    // No leader: p0's own colour, no gold anywhere.
    const a = mount(players, sceneOf(players, "calm"), { tier: "still" });
    await waitFor(() => expect(keysAt(slot0).length).toBeGreaterThan(0));
    expect(keysAt(slot0).every((k) => k.endsWith(PLAYER_PALETTE[0]))).toBe(true);
    expect(shown().some((d) => d.key === `bulb-on-${GOLD}`)).toBe(false);
    a.view.unmount();

    resetRow();
    const b = mount(players, sceneOf(players, "calm", { leader: "p0" }), { tier: "still" });
    await waitFor(() => expect(keysAt(slot0).length).toBeGreaterThan(0));
    expect(keysAt(slot0).every((k) => k.endsWith(GOLD))).toBe(true);
    expect(keysAt(slot0)).toContain(`bulb-on-${GOLD}`);
    expect(keysAt(blockLayout(5).slots[1]).every((k) => k.endsWith(PLAYER_PALETTE[1]))).toBe(true);
    b.view.unmount();

    resetRow();
    mount(players, sceneOf(players, "winner", { moodOf: () => "blaze", leader: "p0", winner: "p0" }), { tier: "still" });
    await waitFor(() => expect(keysAt(slot0).length).toBeGreaterThan(0));
    expect(keysAt(slot0).every((k) => k.endsWith(WARM))).toBe(true);
    expect(keysAt(slot0)).toContain(`bulb-on-${WARM}`);
    expect(shown().some((d) => d.key === `bulb-on-${GOLD}`)).toBe(false);
  });

  it("a colour outside the bulb set falls back to a registered bulb instead of throwing", async () => {
    const players = playersOf(4);
    const odd: Record<string, string> = { p0: "#123456", p1: "not-a-colour", p2: "", p3: "#f2a02d" };
    const { onFail } = mount(players, sceneOf(players, "calm"), { tier: "still", colorFor: (k) => odd[k] });
    await waitFor(() => expect(shown().filter((d) => isBulb(d.key)).length).toBeGreaterThan(10));
    for (const d of [...sprites, ...shown()]) {
      if (!d.key.startsWith("rect:")) expect(BLOCK_ROW_ART.sprites[d.key], d.key).toBeDefined();
    }
    const slots = blockLayout(4).slots;
    const at = (i: number) =>
      shown().filter((d) => isBulb(d.key) && slots[i].path.some((p) => atPoint(d, p))).map((d) => d.key);
    expect(at(1).every((k) => k.endsWith(WARM))).toBe(true);
    expect(at(3).every((k) => k.endsWith("#F2A02D"))).toBe(true);
    expect(onFail).not.toHaveBeenCalled();
  });

  it("departed player's strand disappears, others keep moods", async () => {
    const players = playersOf(5);
    const moodOf = (i: number): RowMood => (i % 2 ? "waiting" : "lit");
    const { onFail, update } = mount(players, sceneOf(players, "asking", { moodOf }));
    await waitFrames(3);
    await new Promise((r) => setTimeout(r, 450)); // past the lock-in flicker
    expect(shown().some((d) => isBulb(d.key) && d.key.endsWith(PLAYER_PALETTE[2]))).toBe(true);

    const remaining = players.filter((p) => p.key !== "p2");
    const moods = (k: string) => moodOf(Number(k.slice(1)));
    update(remaining, sceneOf(remaining, "asking", { moodOf: (i) => moods(remaining[i].key) }));
    const from = frames() + 1;
    await waitFrames(6);
    const after = shown().filter((d) => d.frame > from);
    // (The tree's lights reuse palette glows, so look at strand bulbs.)
    expect(after.some((d) => isBulb(d.key) && d.key.endsWith(PLAYER_PALETTE[2]))).toBe(false);
    const maxOn = (hex: string) => Math.max(0, ...after.filter((d) => d.key === `bulb-on-${hex}`).map((d) => d.alpha));
    // Locked in: bright. Still waiting: unlit glass, at most a faint glow.
    expect(maxOn(PLAYER_PALETTE[0])).toBeGreaterThanOrEqual(0.7);
    expect(maxOn(PLAYER_PALETTE[4])).toBeGreaterThanOrEqual(0.7);
    expect(after.some((d) => d.key === `bulb-off-${PLAYER_PALETTE[1]}`)).toBe(true);
    expect(maxOn(PLAYER_PALETTE[1])).toBeLessThanOrEqual(0.35);
    expect(after.some((d) => d.key === `bulb-off-${PLAYER_PALETTE[3]}`)).toBe(true);
    expect(onFail).not.toHaveBeenCalled();
  });

  describe("names", () => {
    const players = playersOf(18);
    const isName = (t: string) => t.startsWith("Name");

    it("show while a question is up", async () => {
      mount(players, sceneOf(players, "asking", { moodOf: (i) => MOODS[i % 2] }));
      await waitFor(() => expect(fillTexts().filter((t) => isName(t.text)).length).toBeGreaterThanOrEqual(18));
    });

    for (const phase of ["times-up", "reveal"] as const) {
      it(`are hidden at ${phase}`, async () => {
        const { onFail } = mount(players, sceneOf(players, phase, { moodOf: (i) => MOODS[i % MOODS.length] }));
        await waitFrames(8);
        expect(fillTexts().length).toBeGreaterThan(0); // the tree's plaque still shows
        expect(fillTexts().filter((t) => isName(t.text))).toHaveLength(0);
        expect(onFail).not.toHaveBeenCalled();
      });
    }
  });

  it("smoke sparks stay within 60 lines a frame", async () => {
    logSeq = true;
    const players = playersOf(150);
    const { onFail } = mount(players, sceneOf(players, "reveal", { moodOf: () => "smoke" }));
    const sparkLines = () =>
      perFrame((e, f, i) => {
        if (e.op !== "stroke" || e.strokeStyle !== "#FFF1C9") return 0;
        let n = 0;
        for (let j = i - 1; j >= 0 && f[j].op !== "beginPath"; j--) if (f[j].op === "moveTo") n++;
        return n;
      });
    await waitFor(() => expect(Math.max(0, ...sparkLines())).toBe(60), { timeout: 4000 });
    expect(Math.max(...sparkLines())).toBeLessThanOrEqual(60);
    expect(onFail).not.toHaveBeenCalled();
  }, 10000);

  describe("the town tree", () => {
    const players = playersOf(6);
    const treeX = blockLayout(6).treeX;
    // Garland lights are the small glows; the star is the gold glow on the tree's centre line.
    const treeLights = () => onRow().filter((d) => d.key.startsWith("glow-") && near(d.w, 9)).length;
    const starLit = () => onRow().some((d) => d.key === `glow-${GOLD}` && near(d.cx, treeX));
    const cases: [string, BlockScene, number, boolean, string][] = [
      ["a quarter played", sceneOf(players, "calm", { tree: 0.25 }), 9, false, "The block · 25% lit"],
      ["just under half", sceneOf(players, "calm", { tree: 0.49 }), 18, false, "The block · 49% lit"],
      ["half played", sceneOf(players, "calm", { tree: 0.5 }), 18, true, "The block · 50% lit"],
      ["the winner", sceneOf(players, "winner", { tree: 0.1, moodOf: () => "blaze", winner: "p0" }), 36, true, "The block · 100% lit"],
    ];
    for (const [label, scene, lights, star, plaque] of cases) {
      it(`${label}: ${lights} lights, star ${star ? "lit" : "dark"}, "${plaque}"`, async () => {
        const { onFail } = mount(players, scene, { tier: "still" });
        await waitFor(() => expect(treeLights()).toBe(lights));
        expect(starLit()).toBe(star);
        expect(fillTexts().some((t) => t.text === plaque)).toBe(true);
        expect(onFail).not.toHaveBeenCalled();
      });
    }
  });

  it("the leader's name is gold on the sign; the others are not", async () => {
    logSeq = true;
    const players = playersOf(6);
    mount(players, sceneOf(players, "calm", { leader: "p2" }), { tier: "still" });
    await waitFor(() => expect(fillTexts().filter((t) => t.text.startsWith("Name")).length).toBeGreaterThanOrEqual(6));
    const names = seq.filter((e) => e.op === "fillText" && String(e.args[0]).startsWith("Name"));
    for (const e of names) expect(e.fillStyle, String(e.args[0])).toBe(e.args[0] === "Name2" ? "#FFC857" : "#F3E6CF");
  });

  it("the winner's house gets the spotlight; a winner with no strand gets none, and nothing breaks", async () => {
    const players = playersOf(150);
    const layout = blockLayout(150);
    const pool = (h: (typeof layout.houses)[number]) =>
      sprites.some((d) => d.key === `glow-${WARM}` && d.w === h.w && d.cx === h.x + h.w / 2);
    const a = mount(players, sceneOf(players, "winner", { moodOf: () => "blaze", winner: "p5" }), { tier: "still" });
    await waitFor(() => expect(shown().some((d) => isBulb(d.key))).toBe(true));
    const house = layout.houses[layout.slots[5].house];
    expect(pool(house)).toBe(true);
    expect(layout.houses.filter((h) => h !== house).some(pool)).toBe(false);
    a.view.unmount();

    sprites = [];
    resetRow();
    const b = mount(players, sceneOf(players, "winner", { moodOf: () => "blaze", winner: "p120" }), { tier: "still" });
    await waitFor(() => expect(shown().some((d) => isBulb(d.key))).toBe(true));
    expect(layout.houses.some(pool)).toBe(false);
    expect(b.onFail).not.toHaveBeenCalled();
  });

  it("a toppled strand hangs its plug (3 pieces each); nothing else does", async () => {
    logSeq = true;
    const players = playersOf(6);
    const toppled = new Set([1, 4]);
    mount(players, sceneOf(players, "reveal", { moodOf: (i) => (toppled.has(i) ? "toppled" : "smoke") }), {
      tier: "still",
    });
    await waitFor(() => expect(shown().some((d) => isBulb(d.key))).toBe(true));
    // The plug's pieces, as they show on the row each frame.
    const rects = Array.from({ length: frames() }, (_, i) => shown().filter((d) => d.frame === i + 1 && d.key.startsWith("rect:")).length);
    expect(rects.length).toBeGreaterThan(0);
    for (const c of rects) expect(c).toBe(3 * toppled.size);
  });

  it("an empty room still draws the street, houses, signs and tree", async () => {
    const { onFail } = mount([], sceneOf([], "calm"));
    await waitFrames(3);
    for (const key of ["street", "tree", "sign-6", "house-0-6", "house-1-6", "house-2-6", "house-3-6"]) {
      expect(shown().some((d) => d.key === key), key).toBe(true);
    }
    expect(shown().some((d) => isBulb(d.key))).toBe(false);
    expect(onFail).not.toHaveBeenCalled();
  });

  it("draws the layout the row laid out, even when the scene's moods lag a join (49 players, 48 moods)", async () => {
    const players = playersOf(49);
    const layout = blockLayout(49);
    expect(layout.houses).toHaveLength(7); // 49 players -> 7 houses (48 would be 6)
    const { onFail } = mount(players, sceneOf(players.slice(0, 48), "calm"), { tier: "still" });
    await waitFor(() => expect(shown().some((d) => isBulb(d.key))).toBe(true));
    const houses = shown().filter((d) => d.key.startsWith("house-"));
    expect(houses.length).toBeGreaterThan(0);
    expect(houses.every((d) => d.key.endsWith("-7"))).toBe(true);
    for (const h of layout.houses) {
      expect(shown().some((d) => d.key === "sign-7" && near(d.cx, h.sign.x + h.sign.w / 2))).toBe(true);
    }
    const points = new Set(layout.slots.flatMap((sl) => sl.path.map((p) => pointKey(p.x, p.y))));
    for (const b of shown().filter((d) => isBulb(d.key))) expect(points.has(pointKey(b.cx, b.top))).toBe(true);
    expect(onFail).not.toHaveBeenCalled();
  });

  it("every tree light sits inside the tree's drawn tiers", async () => {
    const players = playersOf(6);
    const treeX = blockLayout(6).treeX;
    mount(players, sceneOf(players, "winner", { moodOf: () => "blaze", winner: "p0" }), { tier: "still" });
    await waitFor(() => expect(onRow().filter((d) => d.key.startsWith("glow-") && near(d.w, 9)).length).toBe(36));
    const lights = onRow().filter((d) => d.key.startsWith("glow-") && near(d.w, 9));
    expect(lights.length).toBeGreaterThanOrEqual(36);
    // A tier's side is a quadratic from (0, top) via (0.35*hw, 0.55*H) to (hw, bot):
    // at parameter s, y = H(1.1s - 0.1s^2) and half-width = hw(0.7s + 0.3s^2).
    const inside = (x: number, y: number) =>
      TREE_TIERS.some(([top, bot, hw]) => {
        const H = bot - top;
        const f = (y - top) / H;
        if (f < 0 || f > 1) return false;
        const s = (1.1 - Math.sqrt(1.21 - 0.4 * f)) / 0.2;
        return Math.abs(x) <= hw * (0.7 * s + 0.3 * s * s);
      });
    for (const d of lights) {
      const x = d.cx - treeX;
      const y = d.top + d.h / 2 - 662;
      expect(inside(x, y), `${x},${y}`).toBe(true);
    }
  });

  it("a new strand's label dot is in its own colour even before the strand has shown", () => {
    logSeq = true;
    const ctx = recordingContext() as unknown as CanvasRenderingContext2D;
    const id = (v: number) => v;
    const kit: RowKit = {
      ctx,
      still: false,
      isLite: () => false,
      toX: id,
      toY: id,
      toS: id,
      drawSprite: () => {},
      drawSpriteFrame: () => {},
      sprite: () => undefined,
      fitLabel: (name) => name,
      fontFamily: () => "sans-serif",
      secondsLeftNow: () => null,
      colorFor: paletteColor,
    };
    const renderer = BLOCK_ROW_ART.create(kit);
    const players = playersOf(4);
    const scene = sceneOf(players, "calm");
    const slot = blockLayout(4).slots[3];
    const rt: RowSlotState<ReturnType<typeof BLOCK_ROW_ART.newFx>> = {
      key: "p3",
      name: "Name3",
      x: slot.cx,
      top: slot.top,
      w: slot.w,
      h: slot.h,
      slot,
      mood: "lit",
      prevMood: "waiting",
      changedAt: 0,
      delay: 0,
      appearedAt: 0,
      seed: 1,
      fx: BLOCK_ROW_ART.newFx(0),
    };
    renderer.drawBack?.(0, scene, 4);
    renderer.drawSlot(rt, { now: 0, p: 0, e: 0, top: slot.top, born: 0 }, scene);
    renderer.drawLabel(rt, 1);
    const dots = seq.filter((e) => e.op === "arc");
    expect(dots).toHaveLength(1);
    expect(dots[0].fillStyle).toBe(PLAYER_PALETTE[3]);
  });

  for (const op of ["drawImage", "quadraticCurveTo"]) {
    it(`a throw inside a draw (${op}) calls onFail once and stops the canvas`, async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      explodeOn = op;
      const players = playersOf(18);
      const { onFail } = mount(players, sceneOf(players, "asking", { moodOf: (i) => MOODS[i % 2] }));
      await waitFor(() => expect(onFail).toHaveBeenCalledTimes(1));
      expect(warn).toHaveBeenCalledTimes(1);
      const count = frames();
      await new Promise((r) => setTimeout(r, 80));
      expect(onFail).toHaveBeenCalledTimes(1);
      expect(frames()).toBe(count);
    });
  }
});

// ── the look, and what a steady frame costs ────────────────────────────────

const BULB_W = 8;
const BULB_H = (BULB_W * 20) / 14;
const GLASS_Y = BULB_H * 0.65;
const GLOW_D = 26;

/** What a strand in colour `hex` at a settled `level` shows at each of its
 *  points (the look as first built): unlit glass under the lit bulb as bright
 *  as its level, and an additive glow under the wire. */
function expectStrandShows(row: SpriteDraw[], slot: BlockSlot, hex: string, level: number) {
  const on = Math.min(1, level);
  const glow = Math.min(1, level * 0.85);
  for (const p of slot.path) {
    const here = row.filter((d) => isBulb(d.key) && atPoint(d, p));
    const offs = here.filter((d) => d.key === `bulb-off-${hex}`);
    const ons = here.filter((d) => d.key === `bulb-on-${hex}`);
    expect(here.length, `bulbs at ${p.x},${p.y}`).toBe(offs.length + ons.length);
    expect(offs.length, `unlit glass at ${p.x},${p.y}`).toBe(on < 0.95 ? 1 : 0);
    expect(ons.length, `lit bulb at ${p.x},${p.y}`).toBe(on > 0.05 ? 1 : 0);
    for (const d of here) {
      expect(near(d.w, BULB_W) && near(d.h, BULB_H)).toBe(true);
      expect(d.lighter).toBe(false);
    }
    for (const d of offs) expect(d.alpha).toBeCloseTo(1, 2);
    for (const d of ons) expect(Math.abs(d.alpha - on)).toBeLessThanOrEqual(0.01);
    const glows = row.filter(
      (d) => d.key === `glow-${hex}` && atPoint(d, { x: p.x, y: p.y + GLASS_Y - GLOW_D / 2 }) && near(d.w, GLOW_D),
    );
    expect(glows.length, `glow at ${p.x},${p.y}`).toBe(glow > 0.04 ? 1 : 0);
    for (const d of glows) {
      expect(Math.abs(d.alpha - glow)).toBeLessThanOrEqual(0.01);
      expect(d.lighter).toBe(true);
    }
  }
}

describe("December block canvas: the strands look the same however they are drawn", () => {
  it("41 players asking (locked in and waiting): every bulb and glow at its point, in its colour and brightness", async () => {
    const players = playersOf(41);
    const moodOf = (i: number): RowMood => (i % 3 === 0 ? "lit" : "waiting");
    const { onFail } = mount(players, sceneOf(players, "asking", { moodOf }));
    await new Promise((r) => setTimeout(r, 1800)); // past the lock-in flicker and swell
    await waitFrames(2);
    const row = onRow();
    const slots = blockLayout(41).slots;
    slots.forEach((slot, i) => expectStrandShows(row, slot, paletteColor(`p${i}`), i % 3 === 0 ? 0.72 : 0.04));
    const points = slots.reduce((n, s) => n + s.path.length, 0);
    const lit = slots.filter((_, i) => i % 3 === 0).reduce((n, s) => n + s.path.length, 0);
    expect(row.filter((d) => isBulb(d.key))).toHaveLength(points + lit);
    expect(onFail).not.toHaveBeenCalled();
  }, 10000);

  it("still tier at the reveal: every mood's settled look at every point", async () => {
    const players = playersOf(18);
    const moodOf = (i: number) => MOODS[i % MOODS.length];
    const { onFail } = mount(players, sceneOf(players, "reveal", { moodOf }), { tier: "still" });
    await waitFor(() => expect(onRow().filter((d) => isBulb(d.key)).length).toBeGreaterThan(100));
    await new Promise((r) => setTimeout(r, 60));
    const row = onRow();
    blockLayout(18).slots.forEach((slot, i) => {
      const level = bulbLevels(moodOf(i), "reveal", 0, 1, { still: true, seed: 0 })[0];
      expectStrandShows(row, slot, paletteColor(`p${i}`), level);
    });
    expect(onFail).not.toHaveBeenCalled();
  });
});

describe("December block canvas: a steady frame stays cheap", () => {
  const players = playersOf(41);
  const scene = sceneOf(players, "asking", { moodOf: (i) => (i % 3 === 0 ? "lit" : "waiting"), tree: 0.4 });
  /** drawImage calls per frame on every canvas (offscreen layers included),
   *  over a dozen steady frames. */
  const steadyDraws = async () => {
    await new Promise((r) => setTimeout(r, 1800)); // past the lock-in flicker and swell
    logSeq = true;
    seq = [];
    await waitFrames(13, 6000);
    return perFrame((e) => (e.op === "drawImage" ? 1 : 0), { everyCanvas: true }).slice(1);
  };

  it("at 41 players asking: at most 80 pictures a frame, and fewer still in lite", async () => {
    const full = mount(players, scene);
    const fullDraws = await steadyDraws();
    expect(fullDraws.length).toBeGreaterThanOrEqual(12);
    expect(Math.max(...fullDraws)).toBeLessThanOrEqual(80);
    expect(full.onFail).not.toHaveBeenCalled();
    full.view.unmount();

    // A slow TV: 40 ms frames trip the row into lite.
    resetRow();
    logSeq = false;
    let ts = 0;
    vi.spyOn(window, "requestAnimationFrame").mockImplementation(
      (cb: FrameRequestCallback) => window.setTimeout(() => cb((ts += 40)), 0) as unknown as number,
    );
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id: number) => window.clearTimeout(id));
    const onLite = vi.fn();
    const lite = mount(players, scene, { onLite });
    await waitFor(() => expect(onLite).toHaveBeenCalledTimes(1), { timeout: 8000 });
    const liteDraws = await steadyDraws();
    expect(liteDraws.length).toBeGreaterThanOrEqual(12);
    expect(Math.max(...liteDraws)).toBeLessThan(Math.min(...fullDraws));
    expect(lite.onFail).not.toHaveBeenCalled();
  }, 30000);
});

describe("December block canvas: a kept block shows every change", () => {
  /** What the row shows at a slot's points now: each bulb and glow, by key,
   *  place and brightness. */
  const lookAt = (slot: BlockSlot, scale = 1) => {
    const points = slot.path.flatMap((p) => [
      { x: p.x * scale, y: p.y * scale },
      { x: p.x * scale, y: (p.y + GLASS_Y - GLOW_D / 2) * scale },
    ]);
    return onRow()
      .filter((d) => (isBulb(d.key) || d.key.startsWith("glow-")) && points.some((p) => atPoint(d, p)))
      .map((d) => `${d.key}@${d.cx.toFixed(3)},${d.top.toFixed(3)}:${d.alpha.toFixed(3)}`)
      .sort();
  };
  const settle = (ms: number) => new Promise((r) => setTimeout(r, ms));

  it("on one warm canvas: a lock-in, a new leader and the drop to lite each show, and only where they should", async () => {
    let step = 16;
    let ts = 0;
    vi.spyOn(window, "requestAnimationFrame").mockImplementation(
      (cb: FrameRequestCallback) => window.setTimeout(() => cb((ts += step)), 0) as unknown as number,
    );
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id: number) => window.clearTimeout(id));
    const onLite = vi.fn();
    const players = playersOf(12);
    const slots = blockLayout(12).slots;
    // p3 and p9 hang on the same house; p0 leads at first.
    expect(slots[3].house).toBe(slots[9].house);
    const lit = new Set([0]);
    const scene = (leader: string) => sceneOf(players, "asking", { moodOf: (i) => (lit.has(i) ? "lit" : "waiting"), leader });
    const { onFail, update } = mount(players, scene("p0"), { onLite });
    await settle(1800); // past the lock-in flicker and swell: the block is kept
    const before = slots.map((s) => lookAt(s));
    expect(before[3].some((k) => k.startsWith("bulb-on-"))).toBe(false);

    // (a) p3 locks in: its bulbs light, its neighbour on the same house doesn't change.
    lit.add(3);
    update(players, scene("p0"));
    await settle(1800);
    const afterLockIn = slots.map((s) => lookAt(s));
    const hex3 = paletteColor("p3");
    expect(afterLockIn[3]).not.toEqual(before[3]);
    const ons = afterLockIn[3].filter((k) => k.startsWith(`bulb-on-${hex3}@`));
    expect(ons).toHaveLength(slots[3].path.length);
    for (const k of ons) expect(Number(k.split(":")[1])).toBeCloseTo(0.72, 2);
    expect(afterLockIn[3].filter((k) => k.startsWith(`glow-${hex3}@`))).toHaveLength(slots[3].path.length);
    expect(afterLockIn[9]).toEqual(before[9]);

    // (b) The lead passes from p0 to p1: gold moves with it, p2 doesn't change.
    update(players, scene("p1"));
    await settle(300);
    const afterLead = slots.map((s) => lookAt(s));
    const bulbKeys = (look: string[]) => look.filter((k) => k.startsWith("bulb-")).map((k) => k.split("@")[0]);
    expect(bulbKeys(afterLead[1]).length).toBeGreaterThan(0);
    expect(bulbKeys(afterLead[1]).every((k) => k.endsWith(GOLD))).toBe(true);
    expect(bulbKeys(afterLead[0]).every((k) => k.endsWith(paletteColor("p0")))).toBe(true);
    expect(afterLead[2]).toEqual(afterLockIn[2]);

    // (c) The TV turns out slow: lite redraws every strand at lite's smaller
    // canvas (0.8 here), and nothing is left at the old size.
    step = 40;
    await waitFor(() => expect(onLite).toHaveBeenCalledTimes(1), { timeout: 8000 });
    await settle(300);
    const bulbs = onRow().filter((d) => isBulb(d.key));
    slots.forEach((slot, i) => {
      const here = bulbs.filter((d) => slot.path.some((p) => atPoint(d, { x: p.x * 0.8, y: p.y * 0.8 })));
      expect(here.length, `p${i} at lite's size`).toBe(bulbKeys(afterLead[i]).length);
    });
    expect(bulbs.length).toBe(afterLead.reduce((n, l) => n + bulbKeys(l).length, 0));
    expect(onFail).not.toHaveBeenCalled();
  }, 20000);
});
