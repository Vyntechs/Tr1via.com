// December · Light the Block: the block drawn once and kept.
//
// A strand is ~14 bulbs, each with a glow and a bulb or two: ~800 sprites a
// frame at 41 players, more than the venue's weak laptop can spare. But the
// block only looks different where a strand's colour, mood or brightness
// changes, so:
//
//   strand layers  one strand's lights at its slot, redrawn only when they
//                  change: its glows (added onto the picture, as the glows
//                  always were), then its wire, bulbs, cracked glass and
//                  hanging plug, then the leader's star (glow, then star).
//                  In lite the glows are baked in with the bulbs.
//   the band       the whole block as the row always drew it, in the same
//                  order (street, houses, signs, tree, then each strand in
//                  turn; the art keeps text off it, as text drawn offscreen
//                  can land a pixel apart), kept on one canvas. Where a strand changes, only
//                  that rectangle is cleared and drawn again, everything in
//                  it in the original order, so the picture is the same one
//                  the row always drew. A steady frame is one picture.
//   bulb pictures  (lite) the unlit glass with the lit bulb over it at one
//                  brightness, made once per colour and level, so a bulb is
//                  one picture (a fully lit bulb always was).
//
// Moving brightness is sampled on a beat by the art (`sampled`), so a
// flickering or chasing strand redraws at most ~30 times a second, each
// strand on its own beat so they don't all redraw on the same frame.

import type { RowKit } from "@/components/experience/shared/rowArt";
import type { RowMood } from "@/lib/experience/shared/playerRow";
import type { BlockSlot } from "@/lib/experience/december/block";

/** A C9 bulb, socket top on the wire (art is 14x20). */
export const BULB_W = 8;
export const BULB_H = (BULB_W * 20) / 14;
/** Centre of the bulb's glass below the wire. */
export const GLASS_Y = BULB_H * 0.65;
export const GLOW_D = 26;
const WIRE = "#1E2A22";
const WIRE_SAG = 2;
const STAR_INK = "#FFD98A";
/** The leader's star: above the strand's middle bulb. */
const STAR_UP = 7;
const STAR_R = 4.5;
/** Room round a strand's points for its glows, bulbs, plug and star. */
const PAD = { left: 14, right: 14, top: STAR_UP + STAR_R * 2 + 2, bottom: 23 } as const;
/** Bulb pictures per colour: brightness in 64ths (under 1/128 off). */
const LEVEL_STEPS = 64;
/** Past this many changed rectangles a frame, the whole band is redrawn. */
const MAX_PATCHES = 12;

export interface ColorKeys {
  hex: string;
  on: string;
  off: string;
  glow: string;
}

// ─── Offscreen layers ────────────────────────────────────────────────────

/** An offscreen canvas and where it sits on the row (canvas pixels). */
export interface Layer {
  canvas: HTMLCanvasElement | OffscreenCanvas;
  ctx: CanvasRenderingContext2D;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** An OffscreenCanvas where the browser has a 2D one, else a detached canvas. */
export function newLayer(): Layer {
  let canvas: HTMLCanvasElement | OffscreenCanvas | null = null;
  let ctx: unknown = null;
  if (typeof OffscreenCanvas !== "undefined") {
    try {
      canvas = new OffscreenCanvas(1, 1);
      ctx = canvas.getContext("2d");
    } catch {
      ctx = null;
    }
  }
  if (!ctx) {
    canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    ctx = canvas.getContext("2d");
  }
  if (!canvas || !ctx) throw new Error("no 2D canvas for the December lights");
  return { canvas, ctx: ctx as CanvasRenderingContext2D, x: 0, y: 0, w: 1, h: 1 };
}

/** Places a layer at whole pixels (x, y), sizes it (at least 1x1) and clears it. */
export function fitLayer(layer: Layer, x: number, y: number, w: number, h: number) {
  const cw = Math.max(1, Math.ceil(w));
  const ch = Math.max(1, Math.ceil(h));
  if (layer.canvas.width !== cw) layer.canvas.width = cw;
  if (layer.canvas.height !== ch) layer.canvas.height = ch;
  layer.x = x;
  layer.y = y;
  layer.w = cw;
  layer.h = ch;
  const c = layer.ctx;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalAlpha = 1;
  c.globalCompositeOperation = "source-over";
  c.clearRect(0, 0, cw, ch);
}

/** Time `t` (seconds) held to a beat of `hz` a second, offset by `beat`
 *  (0-1) so strands on different beats redraw on different frames. */
export function sampled(t: number, hz: number, beat: number): number {
  return (Math.floor(t * hz + beat) - beat) / hz;
}

/** A five-pointed star's path, centred on (cx, cy) in stage units. */
export function traceStar(c: CanvasRenderingContext2D, X: (x: number) => number, Y: (y: number) => number, cx: number, cy: number, r: number) {
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 ? r * 0.42 : r;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = X(cx + rr * Math.cos(a));
    const y = Y(cy + rr * Math.sin(a));
    if (i === 0) c.moveTo(x, y);
    else c.lineTo(x, y);
  }
  c.closePath();
}

// ─── A strand's layers ───────────────────────────────────────────────────

/** What a strand looks like this frame. */
export interface StrandLook {
  slot: BlockSlot;
  keys: ColorKeys;
  mood: RowMood;
  /** Each bulb's brightness (bulbLevels), already sampled on the beat. */
  levels: number[];
  /** 0-1, how far the plug has dropped out (toppled). */
  unplug: number;
  /** The leader's gold star over its middle bulb (`starGlow` its glow sprite). */
  leader: boolean;
  starGlow: string;
  /** A blazing strand's sparkle at the head of its chase (full tier only). */
  sparkle: boolean;
  lite: boolean;
  /** Bumped when the TV's size (and so every bitmap and pixel) changes. */
  gen: number;
}

/** A strand's lights as last drawn, and what they were drawn from. Drawn in
 *  this order: glow (added), body, starGlow (added), star. */
export interface StrandLights {
  glow: Layer | null;
  body: Layer;
  starGlow: Layer | null;
  star: Layer | null;
  /** New every time the layers are redrawn. */
  version: number;
  look: StrandLook | null;
  bitmaps: (HTMLCanvasElement | undefined)[];
}

let lastVersion = 0;

function sameLevels(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function sameLook(a: StrandLook | null, b: StrandLook): boolean {
  return (
    !!a &&
    a.slot === b.slot &&
    a.keys === b.keys &&
    a.mood === b.mood &&
    a.unplug === b.unplug &&
    a.leader === b.leader &&
    a.sparkle === b.sparkle &&
    a.lite === b.lite &&
    a.gen === b.gen &&
    sameLevels(a.levels, b.levels)
  );
}

export function createLightPainter(kit: RowKit) {
  const { toX, toY, toS } = kit;
  // Bulb pictures, per lit-bulb bitmap (a new bitmap starts afresh).
  const pictures = new WeakMap<HTMLCanvasElement, { off: HTMLCanvasElement; byStep: Map<number, Layer> }>();

  /** A sprite onto `c` (canvas pixels, less `ox, oy`), as kit.drawSprite
   *  would put it on the row. */
  const put = (c: CanvasRenderingContext2D, img: CanvasImageSource, cx: number, top: number, w: number, h: number, ox = 0, oy = 0) => {
    c.drawImage(img, toX(cx) - toS(w) / 2 - ox, toY(top) - oy, toS(w), toS(h));
  };

  const pictureOf = (on: HTMLCanvasElement, off: HTMLCanvasElement, step: number): CanvasImageSource => {
    let entry = pictures.get(on);
    if (!entry || entry.off !== off) {
      entry = { off, byStep: new Map() };
      pictures.set(on, entry);
    }
    let pic = entry.byStep.get(step);
    if (!pic) {
      pic = newLayer();
      fitLayer(pic, 0, 0, off.width, off.height);
      pic.ctx.drawImage(off, 0, 0, pic.w, pic.h);
      pic.ctx.globalAlpha = step / LEVEL_STEPS;
      pic.ctx.drawImage(on, 0, 0, pic.w, pic.h);
      pic.ctx.globalAlpha = 1;
      entry.byStep.set(step, pic);
    }
    return pic.canvas;
  };

  /** A bulb: dark glass, the lit bulb over it as bright as its level (just
   *  the lit bulb from 0.95, just the glass to 0.05). In lite, one picture
   *  (glass and bulb made into one at that level); in full, the two as the
   *  row always drew them (one picture scales its edges a shade differently). */
  const putBulb = (layer: Layer, keys: ColorKeys, level: number, cx: number, top: number, onePicture: boolean) => {
    const lit = Math.min(1, level);
    const glass = lit < 0.95 ? kit.sprite(keys.off) : undefined;
    const bulb = lit > 0.05 ? kit.sprite(keys.on) : undefined;
    const c = layer.ctx;
    if (glass && bulb && onePicture) {
      c.globalAlpha = 1;
      put(c, pictureOf(bulb, glass, Math.round(lit * LEVEL_STEPS)), cx, top, BULB_W, BULB_H, layer.x, layer.y);
      return;
    }
    if (glass) {
      c.globalAlpha = 1;
      put(c, glass, cx, top, BULB_W, BULB_H, layer.x, layer.y);
    }
    if (bulb && lit > 0.01) {
      c.globalAlpha = lit;
      put(c, bulb, cx, top, BULB_W, BULB_H, layer.x, layer.y);
    }
  };

  /** The strand's layers for `look`: kept if nothing it shows has changed,
   *  else redrawn (made on first use). */
  const strandLights = (prev: StrandLights | null, look: StrandLook): StrandLights => {
    const { slot, keys, mood, levels, unplug, lite, leader } = look;
    const bitmaps = [kit.sprite(keys.glow), kit.sprite(keys.on), kit.sprite(keys.off), leader ? kit.sprite(look.starGlow) : undefined];
    if (prev && sameLook(prev.look, look) && bitmaps.every((b, i) => b === prev.bitmaps[i])) return prev;
    const out: StrandLights = prev ?? { glow: null, body: newLayer(), starGlow: null, star: null, version: 0, look: null, bitmaps: [] };
    out.look = look;
    out.bitmaps = bitmaps;
    out.version = ++lastVersion;
    const [glowBmp, , , starGlowBmp] = bitmaps;

    const path = slot.path;
    const n = path.length;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const p of path) {
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x);
      y1 = Math.max(y1, p.y);
    }
    if (!n) x0 = y0 = x1 = y1 = 0;
    // Whole pixels, so a strand at rest lands exactly where it always drew.
    const px = Math.floor(toX(x0 - PAD.left));
    const py = Math.floor(toY(y0 - PAD.top));
    const w = Math.ceil(toX(x1 + PAD.right)) - px;
    const h = Math.ceil(toY(y1 + PAD.bottom)) - py;
    const fit = (layer: Layer | null, wanted: boolean) => {
      if (!wanted) return null;
      const l = layer ?? newLayer();
      fitLayer(l, px, py, w, h);
      return l;
    };
    fitLayer(out.body, px, py, w, h);
    out.glow = fit(out.glow, !lite);
    out.starGlow = fit(out.starGlow, leader);
    out.star = fit(out.star, leader);

    // Glows, under the wire (added together, as on the row).
    const g = out.glow ?? out.body;
    if (glowBmp) {
      g.ctx.globalCompositeOperation = "lighter";
      for (let j = 0; j < n; j++) {
        const a = Math.min(1, levels[j] * 0.85);
        if (a <= 0.04) continue;
        g.ctx.globalAlpha = a;
        put(g.ctx, glowBmp, path[j].x, path[j].y + GLASS_Y - GLOW_D / 2, GLOW_D, GLOW_D, g.x, g.y);
      }
      g.ctx.globalCompositeOperation = "source-over";
      g.ctx.globalAlpha = 1;
    }

    const b = out.body;
    const c = b.ctx;
    const X = (x: number) => toX(x) - b.x;
    const Y = (y: number) => toY(y) - b.y;

    // The wire, sagging a little between bulbs (windows loop round).
    if (n) {
      const closed = slot.spot === "window-left" || slot.spot === "window-right";
      c.strokeStyle = WIRE;
      c.lineWidth = toS(1.3);
      c.lineJoin = "round";
      c.beginPath();
      c.moveTo(X(path[0].x), Y(path[0].y));
      const segments = closed ? n : n - 1;
      for (let i = 0; i < segments; i++) {
        const p = path[i];
        const q = path[(i + 1) % n];
        c.quadraticCurveTo(X((p.x + q.x) / 2), Y((p.y + q.y) / 2 + WIRE_SAG), X(q.x), Y(q.y));
      }
      c.stroke();

      // Toppled: the strand's plug has come out and hangs loose.
      if (unplug > 0.01) {
        const end = closed ? path[0] : path[n - 1];
        const ex = end.x;
        const ey = end.y;
        const drop = 14 * unplug;
        c.beginPath();
        c.moveTo(X(ex), Y(ey));
        c.quadraticCurveTo(X(ex + 6), Y(ey + drop * 0.3), X(ex + 5), Y(ey + drop));
        c.stroke();
        c.fillStyle = "#3A3F38";
        c.fillRect(X(ex + 2.5), Y(ey + drop), toS(5), toS(5));
        c.fillStyle = "#B9B09A";
        c.fillRect(X(ex + 3.2), Y(ey + drop + 5), toS(1), toS(2.5));
        c.fillRect(X(ex + 5.8), Y(ey + drop + 5), toS(1), toS(2.5));
      }
    }

    // Bulbs (one picture each in lite).
    for (let j = 0; j < n; j++) putBulb(b, keys, levels[j], path[j].x, path[j].y, lite);
    c.globalAlpha = 1;

    // Popped bulbs show cracked glass.
    if (mood === "smoke") {
      c.strokeStyle = "rgba(255,255,255,0.4)";
      c.lineWidth = toS(0.6);
      c.beginPath();
      let cracks = 0;
      for (let j = 0; j < n; j++) {
        if (levels[j] > 0.1) continue;
        const x = path[j].x;
        const y = path[j].y + GLASS_Y;
        c.moveTo(X(x - 1.6), Y(y - 2));
        c.lineTo(X(x + 0.6), Y(y));
        c.lineTo(X(x - 0.4), Y(y + 2.6));
        cracks++;
      }
      if (cracks) c.stroke();
    }

    // A sparkle at the head of a blazing strand's chase (here, so the
    // strands after it cover it as they always did).
    if (look.sparkle && n) {
      let head = 0;
      for (let j = 1; j < n; j++) if (levels[j] > levels[head]) head = j;
      const bright = (levels[head] - 1.1) / 0.2;
      if (bright > 0) {
        const x = path[head].x;
        const y = path[head].y + GLASS_Y;
        const r = 6 * Math.min(1, bright);
        c.globalAlpha = Math.min(1, bright);
        c.strokeStyle = "#FFFFFF";
        c.lineWidth = toS(0.9);
        c.beginPath();
        c.moveTo(X(x - r), Y(y));
        c.lineTo(X(x + r), Y(y));
        c.moveTo(X(x), Y(y - r));
        c.lineTo(X(x), Y(y + r));
        c.stroke();
        c.globalAlpha = 1;
      }
    }

    // The leader's gold star over the middle bulb.
    if (out.starGlow && out.star && n) {
      const mid = path[Math.floor(n / 2)];
      const cy = mid.y - STAR_UP;
      if (starGlowBmp) {
        out.starGlow.ctx.globalAlpha = 0.8;
        put(out.starGlow.ctx, starGlowBmp, mid.x, cy - STAR_R * 2, STAR_R * 4, STAR_R * 4, px, py);
        out.starGlow.ctx.globalAlpha = 1;
      }
      out.star.ctx.fillStyle = STAR_INK;
      traceStar(out.star.ctx, (x) => toX(x) - px, (y) => toY(y) - py, mid.x, cy, STAR_R);
      out.star.ctx.fill();
    }
    return out;
  };

  return { strandLights, put };
}

// ─── The band: the whole block, kept ─────────────────────────────────────

/** A strand on the block this frame. */
export interface PlacedStrand {
  /** Steady per strand (its row state), to see what moved or changed. */
  id: object;
  lights: StrandLights;
  /** How far it has faded in (0-1). */
  alpha: number;
  /** Canvas pixels from its slot (a strand gliding to a new slot). */
  dx: number;
  dy: number;
}

interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

interface Baked {
  version: number;
  alpha: number;
  dx: number;
  dy: number;
  rect: Rect;
}

const rectOf = (p: PlacedStrand): Rect => {
  const b = p.lights.body;
  return { x0: Math.floor(b.x + p.dx), y0: Math.floor(b.y + p.dy), x1: Math.ceil(b.x + b.w + p.dx), y1: Math.ceil(b.y + b.h + p.dy) };
};
const meets = (a: Rect, b: Rect) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/**
 * The block on one canvas. `draw` brings it up to date (the whole band when
 * `background` changed or the row's size did, else just the rectangles where
 * a strand appeared, left, moved or changed) and puts it on the row.
 * `drawBackground(c, rect)` draws everything behind the strands onto `c` in
 * canvas pixels (it may skip what lies outside `rect`).
 */
export function createBand(kit: RowKit) {
  const band = newLayer();
  let backgroundSeen = "";
  let baked = new Map<object, Baked>();

  const patch = (r: Rect, strands: readonly PlacedStrand[], drawBackground: (c: CanvasRenderingContext2D, r: Rect) => void) => {
    const c = band.ctx;
    c.save();
    c.translate(-band.x, -band.y);
    c.beginPath();
    c.moveTo(r.x0, r.y0);
    c.lineTo(r.x1, r.y0);
    c.lineTo(r.x1, r.y1);
    c.lineTo(r.x0, r.y1);
    c.closePath();
    c.clip();
    c.clearRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
    drawBackground(c, r);
    for (const s of strands) {
      if (!meets(rectOf(s), r)) continue;
      const { glow, body, starGlow, star } = s.lights;
      c.globalAlpha = s.alpha;
      if (glow) {
        c.globalCompositeOperation = "lighter";
        c.drawImage(glow.canvas, glow.x + s.dx, glow.y + s.dy);
        c.globalCompositeOperation = "source-over";
      }
      c.drawImage(body.canvas, body.x + s.dx, body.y + s.dy);
      if (starGlow) {
        c.globalCompositeOperation = "lighter";
        c.drawImage(starGlow.canvas, starGlow.x + s.dx, starGlow.y + s.dy);
        c.globalCompositeOperation = "source-over";
      }
      if (star) c.drawImage(star.canvas, star.x + s.dx, star.y + s.dy);
    }
    c.restore();
  };

  const draw = (
    strands: readonly PlacedStrand[],
    top: number,
    background: string,
    drawBackground: (c: CanvasRenderingContext2D, r: Rect) => void,
  ) => {
    const { width, height } = kit.ctx.canvas;
    const y = Math.max(0, Math.min(height - 1, Math.floor(top)));
    const next = new Map<object, Baked>();
    for (const s of strands) next.set(s.id, { version: s.lights.version, alpha: s.alpha, dx: s.dx, dy: s.dy, rect: rectOf(s) });

    let patches: Rect[] = [];
    const whole = { x0: 0, y0: y, x1: width, y1: height };
    if (background !== backgroundSeen || band.x !== 0 || band.y !== y || band.w !== width || band.h !== height - y) {
      backgroundSeen = background;
      fitLayer(band, 0, y, width, height - y);
      patches = [whole];
    } else {
      for (const [id, now] of next) {
        const was = baked.get(id);
        if (was && was.version === now.version && was.alpha === now.alpha && was.dx === now.dx && was.dy === now.dy) continue;
        if (was) patches.push(was.rect);
        patches.push(now.rect);
      }
      for (const [id, was] of baked) if (!next.has(id)) patches.push(was.rect);
      // (Merging is quadratic: with most of the block changing, redraw it all.)
      patches = patches.length > MAX_PATCHES * 4 ? [whole] : merged(patches);
      if (patches.length > MAX_PATCHES) patches = [whole];
    }
    baked = next;
    for (const r of patches) patch(r, strands, drawBackground);
    kit.ctx.drawImage(band.canvas, band.x, band.y);
  };

  return { draw };
}

/** Rectangles that overlap joined into one (so nothing is drawn twice). */
function merged(rects: Rect[]): Rect[] {
  const out = rects.map((r) => ({ ...r }));
  for (let again = true; again; ) {
    again = false;
    for (let i = 0; i < out.length && !again; i++) {
      for (let j = i + 1; j < out.length; j++) {
        if (!meets(out[i], out[j])) continue;
        const a = out[i];
        const b = out[j];
        out[i] = { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) };
        out.splice(j, 1);
        again = true;
        break;
      }
    }
  }
  return out;
}

export type { Rect };
