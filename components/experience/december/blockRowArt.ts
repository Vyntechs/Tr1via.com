// December · Light the Block: the block's art for the shared player row
// (components/experience/shared/PlayerRowCanvas.tsx). The row decides when
// each player's mood changes; the block layout (lib/experience/december/
// block.ts) decides where each strand hangs. This only draws:
//
//   behind   the street, the houses, the yard signs, the town tree with its
//            lights, star and plaque
//   a slot   one player's strand: the wire along its path, a glow and a bulb
//            per point, sparks as bulbs pop, the unplugged cord when toppled,
//            gold for the leader (with a star), warm white for the winner
//   a name   the player's dot and name on their house's sign
//   front    "+N" lines past a sign's 8 names, and at the winner a spotlight,
//            a roof star, snow and (New Year week) gold confetti
//
// The venue TV is a weak laptop: every glow is a pre-drawn sprite (no
// gradient per frame), and nothing is allocated per bulb per frame beyond
// bulbLevels' one array per strand. And the block is drawn once and kept
// (strandLayers.ts): everything behind the names, in the order it always
// was, redrawn only where a strand changes, so a steady frame is one picture
// (plus the tree's lights, redrawn 20 times a second while they twinkle).

import {
  artUrl,
  BULB_COLORS,
  bulbArt,
  glowArt,
  HOUSE_ART_TOP,
  houseArt,
  signArt,
  STREET_ART,
  STREET_TOP,
  TREE_ART,
  TREE_TIERS,
  type BlockArt,
} from "./art";
import {
  BLOCK_GEOMETRY,
  blockLayout,
  HOUSE_H,
  HOUSE_STYLES,
  HOUSE_TOP,
  SIGN_FONT,
  SIGN_PITCH,
  SIGN_ROWS,
  SIGN_TOP,
  TREE_BOX,
  type BlockLayout,
  type BlockSlot,
} from "@/lib/experience/december/block";
import { bulbLevels, smokePopAt, type BlockScene } from "@/lib/experience/december/lights";
import {
  BULB_W,
  createBand,
  createLightPainter,
  fitLayer,
  GLASS_Y,
  GLOW_D,
  newLayer,
  sampled,
  traceStar,
  type ColorKeys,
  type Layer,
  type PlacedStrand,
  type Rect,
  type StrandLights,
} from "./strandLayers";
import { PLAYER_PALETTE } from "@/lib/player/playerColor";
import {
  clamp01,
  roundRect,
  type RowArt,
  type RowKit,
  type RowRenderer,
  type RowSlotState,
  type RowSprite,
} from "@/components/experience/shared/rowArt";

// ─── Sizes and colours (stage units) ─────────────────────────────────────

/** Moving brightness redraws a strand's layer at most this often a second
 *  (a brightness wave, not a moving object: 30 is what lite always showed). */
const LEVEL_HZ = 30;
/** The calm twinkle is slow (±7% over ~6 s): 8 a second is under 1% a step. */
const TWINKLE_HZ = 8;
/** The tree's twinkle (±22% over ~5 s) redraws every 50 ms: under 1.5% a step. */
const TREE_TWINKLE_MS = 50;
/** A strand this close to its slot (stage units) is at rest on its house. */
const AT_REST = 0.02;
/** The kept block starts here (stage y): above the house art (650), the
 *  tree's star glow (657) and every strand's glow and star. */
const BAND_TOP = 640;

const GOLD = "#FFD98A"; // the leader's strand
const WARM = "#FFE9B8"; // the winner's strand
const NAME_INK = "#F3E6CF";
const LEADER_INK = "#FFC857";
const SPARK = "#FFF1C9";

const SPARK_S = 0.18;
const SPARK_LINES = 6;
const MAX_SPARKS = 60;
const SNOW_FLAKES = 60;
const MAX_CONFETTI = 90;

const TREE_H = TREE_BOX.bottom - TREE_BOX.top;
const TREE_BULBS = 36;
const TREE_BULB_D = 9;
/** The tree art's star centre (art y) and points. */
const STAR_Y = 7.4;
const TREE_STAR_R = 6.4;

/** The dot sits in the 12-unit gutter left of each name. */
const DOT_R = 2.5;
const DOT_GAP = 5;
/** Room kept at the end of a full sign's last row for its "+N". */
const PLUS_W = 22;
const PLAQUE = { w: 112, top: 810, h: 20, font: 11, maxText: 104 } as const;
/** Snow and confetti stay in the block's band (the screens sit above it). */
const FALL_TOP = 662;
const FALL_H = 900 - FALL_TOP;

// ─── Sprites ─────────────────────────────────────────────────────────────

const sprite = (art: BlockArt, designW: number): RowSprite => ({
  url: artUrl(art),
  width: art.width,
  height: art.height,
  designW,
});

/** One layout per house count blockLayout makes (6, 7, 8), found from
 *  blockLayout itself so the widths always match. */
const LAYOUT_BY_HOUSES: ReadonlyMap<number, BlockLayout> = (() => {
  const out = new Map<number, BlockLayout>();
  for (let n = 0; n <= 200; n++) {
    const l = blockLayout(n);
    if (!out.has(l.houses.length)) out.set(l.houses.length, l);
  }
  return out;
})();

const houseKey = (style: number, houses: number) => `house-${style}-${houses}`;
const signKey = (houses: number) => `sign-${houses}`;

const keysOf = (hex: string): ColorKeys => ({ hex, on: `bulb-on-${hex}`, off: `bulb-off-${hex}`, glow: `glow-${hex}` });
const REGISTERED = new Map<string, ColorKeys>(BULB_COLORS.map((hex) => [hex.toUpperCase(), keysOf(hex)]));
const WARM_KEYS = REGISTERED.get(WARM) ?? keysOf(WARM);
const GOLD_KEYS = REGISTERED.get(GOLD) ?? keysOf(GOLD);

const SPRITES: Record<string, RowSprite> = {
  street: sprite(STREET_ART, STREET_ART.width),
  tree: sprite(TREE_ART, TREE_BOX.w),
};
for (const [count, layout] of LAYOUT_BY_HOUSES) {
  const { w, sign } = layout.houses[0];
  for (const style of [0, 1, 2, 3] as const) SPRITES[houseKey(style, count)] = sprite(houseArt(style, w), w);
  SPRITES[signKey(count)] = sprite(signArt(sign.w), sign.w);
}
for (const keys of REGISTERED.values()) {
  SPRITES[keys.glow] = sprite(glowArt(keys.hex), GLOW_D);
  SPRITES[keys.on] = sprite(bulbArt(keys.hex, true), BULB_W);
  SPRITES[keys.off] = sprite(bulbArt(keys.hex, false), BULB_W);
}

const FIRST_HOUSES = blockLayout(0).houses.length;
const START_WITH: string[] = [
  "street",
  "tree",
  signKey(FIRST_HOUSES),
  ...[0, 1, 2, 3].map((s) => houseKey(s, FIRST_HOUSES)),
  ...[...REGISTERED.values()].flatMap((k) => [k.glow, k.on, k.off]),
];

// ─── Colours the bulbs can't be drawn in ─────────────────────────────────

const resolved = new Map<string, ColorKeys>();

/** The registered bulb colour for a player colour: itself, else the
 *  nearest registered one, else warm white (never throws). */
function keysFor(color: string): ColorKeys {
  const hit = resolved.get(color);
  if (hit) return hit;
  const raw = typeof color === "string" ? color : "";
  let keys = REGISTERED.get(raw.toUpperCase());
  if (!keys) {
    const rgb = parseHex(raw);
    if (rgb) {
      let best = Infinity;
      for (const k of REGISTERED.values()) {
        const c = parseHex(k.hex) ?? [0, 0, 0];
        const d = (c[0] - rgb[0]) ** 2 + (c[1] - rgb[1]) ** 2 + (c[2] - rgb[2]) ** 2;
        if (d < best) {
          best = d;
          keys = k;
        }
      }
    }
  }
  const out = keys ?? WARM_KEYS;
  if (resolved.size > 64) resolved.clear();
  resolved.set(color, out);
  return out;
}

function parseHex(hex: string): [number, number, number] | null {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return null;
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

// ─── Fixed patterns (made once) ──────────────────────────────────────────

/** Garland bulbs per tree tier, bottom tier first (36 in all). */
const TIER_BULBS = [10, 9, 7, 6, 4] as const;

/** The tree's garland: 36 points (from its tree-relative centre x and stage
 *  y), bottom tier first so the tree fills upward, laid along TREE_ART's own
 *  tiers. */
const TREE_POINTS: readonly { x: number; y: number }[] = TREE_TIERS.flatMap(([top, bot, hw], tier) =>
  Array.from({ length: TIER_BULBS[tier] ?? 0 }, (_, k) => {
    const count = TIER_BULBS[tier] ?? 1;
    const s = (k + 0.5) / count;
    const y = top + (bot - top) * (0.5 + 0.22 * s) + 2.5 * Math.sin(Math.PI * s);
    // Within 85% of the tier's own width at that height, so every light
    // hangs on the branches.
    return { x: (2 * s - 1) * tierHalfWidth(top, bot, hw, y) * 0.85, y: TREE_BOX.top + y };
  }),
);

/** Half the width of a tree tier at art height y (its sides are quadratics
 *  from the tip via (0.35·hw, 0.55·H) to (hw, H), as TREE_TIERS describes). */
function tierHalfWidth(top: number, bot: number, hw: number, y: number): number {
  const f = clamp01((y - top) / (bot - top));
  const s = (1.1 - Math.sqrt(1.21 - 0.4 * f)) / 0.2; // y = H(1.1s − 0.1s²)
  return hw * (0.7 * s + 0.3 * s * s);
}
const TREE_GLOWS: readonly string[] = TREE_POINTS.map(
  (_, i) => keysFor(PLAYER_PALETTE[i % PLAYER_PALETTE.length]).glow,
);

const rand = (i: number, salt: number) => {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

const FLAKES = Array.from({ length: SNOW_FLAKES }, (_, i) => ({
  x: rand(i, 1) * 1600,
  y: rand(i, 2) * FALL_H,
  speed: 12 + rand(i, 3) * 16,
  sway: rand(i, 4) * 6.28,
  r: 0.9 + rand(i, 5) * 1.3,
}));

const CONFETTI_INKS = ["#FFD98A", "#FFC857", "#F2C14E", "#FFF1C9"] as const;
const CONFETTI = Array.from({ length: MAX_CONFETTI }, (_, i) => ({
  x: rand(i, 6) * 1600,
  y: rand(i, 7) * FALL_H,
  speed: 30 + rand(i, 8) * 30,
  spin: 3 + rand(i, 9) * 5,
  phase: rand(i, 10) * 6.28,
  w: 3 + rand(i, 11) * 2.5,
  h: 5 + rand(i, 12) * 3,
  ink: CONFETTI_INKS[i % CONFETTI_INKS.length],
}));

// ─── The art ─────────────────────────────────────────────────────────────

/** A strand's own state: its resolved bulb colour (looked up once), its
 *  lights' layers, and what this frame drew it with. */
export interface StrandFx {
  color: string;
  keys: ColorKeys;
  lights: StrandLights | null;
  /** This frame: its bulbs' (sampled) levels, seconds into its mood, and
   *  where it sits on the band. */
  levels: number[];
  t: number;
  placed: PlacedStrand | null;
}

type Strand = RowSlotState<StrandFx>;

export const BLOCK_ROW_ART: RowArt<BlockScene, StrandFx> = {
  name: "december:block",
  testId: "december-block",
  geometry: BLOCK_GEOMETRY,
  sprites: SPRITES,
  // The 6-house block (up to 48 players) and every bulb; the 7- and 8-house
  // pictures arrive while the room grows.
  startWith: START_WITH,
  layout: (n) => blockLayout(n).slots,
  newFx: () => ({ color: "", keys: WARM_KEYS, lights: null, levels: [], t: 0, placed: null }),
  create: createBlockRenderer,
};

function createBlockRenderer(kit: RowKit): RowRenderer<BlockScene, StrandFx> {
  const { ctx, still, toX, toY, toS, drawSprite } = kit;

  // The scene and the layout the row laid out this frame (the layout is
  // refreshed only when the row's count changes).
  let sceneSeen: BlockScene | null = null;
  let layoutCount = -1;
  let layout: BlockLayout = blockLayout(0);
  let plusTexts: string[] = [];
  let treeText = "";
  let plusAlpha = -1;
  let phaseAt = 0;
  // Per frame.
  let sparksLeft = MAX_SPARKS;
  let winnerHouse = -1;
  let plaqueText = "";
  let plaquePct = -1;
  let treeLit = 0;
  let treeStarred = false;
  let frameAt = 0;
  let cone: { y0: number; y1: number; fill: CanvasGradient } | null = null;

  // The block, kept (strandLayers.ts). `gen` changes with the TV's size,
  // which redraws everything.
  const painter = createLightPainter(kit);
  const band = createBand(kit);
  let gen = 0;
  let genAt = [NaN, NaN, NaN];
  /** This frame's strands, in drawing order, and where each sits on the band. */
  const placed: Strand[] = [];
  const onBand: PlacedStrand[] = [];
  const twinkling: { layer: Layer | null; stamp: string } = { layer: null, stamp: "" };

  const sync = (scene: BlockScene, rowCount: number) => {
    sceneSeen = scene;
    if (rowCount === layoutCount) return;
    // The row's own count (what it passed to `layout`), never the scene's:
    // the houses, signs and tree must match the slots the strands sit on.
    layoutCount = rowCount;
    layout = blockLayout(rowCount);
    plusTexts = layout.signOverflow.map((c) => (c > 0 ? `+${c}` : ""));
    treeText = layout.onTree > 0 ? `+${layout.onTree} on the tree` : "";
  };

  const font = (size: number) => `600 ${toS(size).toFixed(1)}px ${kit.fontFamily()}`;

  /** The star alone, onto `c` (canvas pixels). */
  const drawStarShape = (c: CanvasRenderingContext2D, cx: number, cy: number, r: number, alpha: number, ink: string) => {
    c.save();
    c.globalAlpha = alpha;
    c.fillStyle = ink;
    traceStar(c, toX, toY, cx, cy, r);
    c.fill();
    c.restore();
  };

  /** A star with its glow, `cx, cy` its centre. */
  const drawStar = (cx: number, cy: number, r: number, alpha: number, ink: string) => {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    drawSprite(GOLD_KEYS.glow, cx, cy - r * 2, r * 4, r * 4, 0.8 * alpha);
    ctx.restore();
    drawStarShape(ctx, cx, cy, r, alpha, ink);
  };

  /** Text centred on cx (drawn left-aligned so it never spills further). */
  const centredText = (c: CanvasRenderingContext2D, text: string, cx: number, cy: number, size: number, maxW: number) => {
    c.font = font(size);
    let w = c.measureText(text).width;
    if (w > toS(maxW)) {
      c.font = font((size * toS(maxW)) / w);
      w = c.measureText(text).width;
    }
    c.fillText(text, toX(cx) - w / 2, toY(cy));
  };

  // ── behind ─────────────────────────────────────────────────────────────

  /** A sprite onto `c` (canvas pixels), as drawSprite puts it on the row,
   *  unless it lies wholly outside `r`. */
  const backdrop = (c: CanvasRenderingContext2D, r: Rect, key: string, cx: number, top: number, w: number, h: number) => {
    const bmp = kit.sprite(key);
    if (!bmp) return;
    const x = toX(cx) - toS(w) / 2;
    const y = toY(top);
    if (x >= r.x1 || y >= r.y1 || x + toS(w) <= r.x0 || y + toS(h) <= r.y0) return;
    painter.put(c, bmp, cx, top, w, h);
  };

  /** The tree's lit garland and its star's glow, added onto `c`. */
  const drawTreeLights = (c: CanvasRenderingContext2D, tx: number, calm: boolean, t: number) => {
    c.save();
    c.globalCompositeOperation = "lighter";
    for (let i = 0; i < treeLit; i++) {
      const p = TREE_POINTS[i];
      const a = calm ? 0.9 : 0.72 + 0.22 * Math.sin(t * 1.3 + i * 2.4);
      const bmp = kit.sprite(TREE_GLOWS[i]);
      if (!bmp || a <= 0.01) continue;
      c.globalAlpha = Math.min(1, a);
      painter.put(c, bmp, tx + p.x, p.y - TREE_BULB_D / 2, TREE_BULB_D, TREE_BULB_D);
    }
    const gold = kit.sprite(GOLD_KEYS.glow);
    if (treeStarred && gold) {
      c.globalAlpha = 0.8;
      painter.put(c, gold, tx, TREE_BOX.top + STAR_Y - TREE_STAR_R * 2, TREE_STAR_R * 4, TREE_STAR_R * 4);
    }
    c.restore();
  };

  /** The plaque on the sign line under the tree (its words: plaqueWords). */
  const drawPlaque = (c: CanvasRenderingContext2D) => {
    const tx = layout.treeX;
    c.save();
    c.fillStyle = "#1B1327";
    c.strokeStyle = "#6E5C80";
    c.lineWidth = toS(1);
    roundRect(c, toX(tx - PLAQUE.w / 2), toY(PLAQUE.top), toS(PLAQUE.w), toS(PLAQUE.h), toS(4));
    c.fill();
    c.stroke();
    c.restore();
  };

  /** The plaque's words, straight onto the row: text drawn offscreen can
   *  land a pixel apart from text drawn on the row. */
  const plaqueWords = () => {
    ctx.save();
    ctx.fillStyle = NAME_INK;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    centredText(ctx, plaqueText, layout.treeX, PLAQUE.top + PLAQUE.h / 2, PLAQUE.font, PLAQUE.maxText);
    ctx.restore();
  };

  /** Everything behind the strands, in the order the row always drew it:
   *  the street, each house and its sign, the tree (its lights and star too
   *  when they hold still) and the plaque. */
  const drawBackground = (c: CanvasRenderingContext2D, r: Rect) => {
    const count = layout.houses.length;
    backdrop(c, r, "street", 800, STREET_TOP, STREET_ART.width, STREET_ART.height);
    for (const h of layout.houses) {
      backdrop(c, r, houseKey(h.style, count), h.x + h.w / 2, HOUSE_TOP - HOUSE_ART_TOP, h.w, HOUSE_H + HOUSE_ART_TOP);
      backdrop(c, r, signKey(count), h.sign.x + h.sign.w / 2, h.sign.y, h.sign.w, h.sign.h);
    }
    const tx = layout.treeX;
    backdrop(c, r, "tree", tx, TREE_BOX.top, TREE_BOX.w, TREE_H);
    if (still || kit.isLite()) {
      drawTreeLights(c, tx, true, 0);
      if (treeStarred) drawStarShape(c, tx, TREE_BOX.top + STAR_Y, TREE_STAR_R, 1, GOLD);
    }
    drawPlaque(c);
  };

  /** What the band's background shows: when it changes, the band is drawn afresh. */
  const backgroundNow = (calm: boolean) => {
    const count = layout.houses.length;
    let ready = 0;
    if (kit.sprite("street")) ready++;
    if (kit.sprite("tree")) ready++;
    if (kit.sprite(signKey(count))) ready++;
    for (const h of layout.houses) if (kit.sprite(houseKey(h.style, count))) ready++;
    if (calm) {
      if (kit.sprite(GOLD_KEYS.glow)) ready++;
      for (let i = 0; i < treeLit; i++) if (kit.sprite(TREE_GLOWS[i])) ready++;
    }
    const tree = calm ? `${treeLit}|${treeStarred}` : "-";
    return `${layoutCount}|${gen}|${ready}|${tree}`;
  };

  /** While the tree twinkles (full tier) its lights and star sit on a layer
   *  of their own over the band, redrawn every TREE_TWINKLE_MS. */
  const drawTwinklingTree = () => {
    if (!treeLit && !treeStarred) return;
    const tx = layout.treeX;
    const beat = Math.floor(frameAt / TREE_TWINKLE_MS);
    let ready = kit.sprite(GOLD_KEYS.glow) ? 1 : 0;
    for (let i = 0; i < treeLit; i++) if (kit.sprite(TREE_GLOWS[i])) ready++;
    const stamp = `${treeLit}|${treeStarred}|${tx}|${beat}|${gen}|${ready}`;
    if (stamp !== twinkling.stamp) {
      twinkling.stamp = stamp;
      const layer = (twinkling.layer ??= newLayer());
      const x0 = Math.floor(toX(tx - TREE_BOX.w / 2 - TREE_BULB_D));
      const y0 = Math.floor(toY(TREE_BOX.top + STAR_Y - TREE_STAR_R * 2 - 2));
      fitLayer(layer, x0, y0, Math.ceil(toX(tx + TREE_BOX.w / 2 + TREE_BULB_D)) - x0, Math.ceil(toY(TREE_BOX.bottom + TREE_BULB_D)) - y0);
      layer.ctx.translate(-x0, -y0);
      drawTreeLights(layer.ctx, tx, false, (beat * TREE_TWINKLE_MS) / 1000);
      layer.ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
    const layer = twinkling.layer;
    if (layer) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.drawImage(layer.canvas, layer.x, layer.y);
      ctx.restore();
    }
    if (treeStarred) drawStarShape(ctx, tx, TREE_BOX.top + STAR_Y, TREE_STAR_R, 1, GOLD);
  };

  const drawBack = (now: number, scene: BlockScene, rowCount: number) => {
    sync(scene, rowCount);
    sparksLeft = MAX_SPARKS;
    winnerHouse = -1;
    placed.length = 0;
    frameAt = now;
    // A new TV size (or lite's smaller canvas) redraws everything.
    const at = [toS(1), toX(0), toY(0)];
    if (at.some((v, i) => v !== genAt[i])) {
      genAt = at;
      gen++;
    }
    const winner = scene.phase === "winner";
    const share = Number.isFinite(scene.tree) ? clamp01(scene.tree) : 0;
    treeLit = winner ? TREE_BULBS : Math.round(share * TREE_BULBS);
    treeStarred = share >= 0.5 || winner;
    const pct = winner ? 100 : Math.round(share * 100);
    if (pct !== plaquePct) {
      plaquePct = pct;
      plaqueText = `The block · ${pct}% lit`;
    }
    // (The block itself is drawn once the strands are in: drawStrands.)
  };

  // ── a strand ───────────────────────────────────────────────────────────

  const drawStrand: RowRenderer<BlockScene, StrandFx>["drawSlot"] = (rt: Strand, frame, scene) => {
    const slot = rt.slot as BlockSlot;
    const path = slot.path;
    const fx = rt.fx;
    // The colour first: the sign's dot uses it even before the strand shows.
    const color = kit.colorFor(rt.key);
    if (color !== fx.color) {
      fx.color = color;
      fx.keys = keysFor(color);
    }
    const isWinner = scene.winner === rt.key;
    const isLeader = !isWinner && scene.leader === rt.key;
    if (isWinner) winnerHouse = slot.house;

    const n = path.length;
    if (!n) return;
    const alpha = frame.born;
    if (alpha <= 0.01) return;
    const lite = kit.isLite();
    const keys = isWinner ? WARM_KEYS : isLeader ? GOLD_KEYS : fx.keys;

    // Moving brightness is sampled on the strand's own beat, so its layer is
    // redrawn at most LEVEL_HZ times a second and never with every strand's.
    const beat = rt.seed / (Math.PI * 2);
    const t = (frame.now - rt.changedAt - rt.delay) / 1000;
    const levels = bulbLevels(rt.mood, scene.phase, still ? t : sampled(t, LEVEL_HZ, beat), n, { still, seed: rt.seed });
    if (scene.phase === "calm" && rt.mood === "lit" && !still && !lite) {
      // A gentle twinkle while nothing is being asked.
      const s = sampled(frame.now / 1000, TWINKLE_HZ, beat);
      for (let j = 0; j < n; j++) levels[j] *= 0.93 + 0.07 * Math.sin(s * 1.1 + j * 2.1 + rt.seed * 3);
    }
    // Toppled: the strand's plug has come out and hangs loose.
    const unplug = rt.mood === "toppled" ? frame.e : rt.prevMood === "toppled" ? 1 - frame.e : 0;

    const lights = painter.strandLights(fx.lights, {
      slot,
      keys,
      mood: rt.mood,
      levels,
      unplug: Math.round(unplug * 32) / 32,
      leader: isLeader,
      starGlow: GOLD_KEYS.glow,
      lite,
      gen,
    });
    fx.lights = lights;
    fx.levels = levels;
    fx.t = t;
    // On its slot, or gliding to a new one (canvas pixels from it).
    const dx = rt.x - slot.cx;
    const dy = rt.top - slot.top;
    const atRest = Math.abs(dx) < AT_REST && Math.abs(dy) < AT_REST;
    const p = (fx.placed ??= { id: rt, lights, alpha: 1, dx: 0, dy: 0 });
    p.lights = lights;
    p.alpha = alpha > 0.99 ? 1 : Math.round(alpha * 64) / 64;
    p.dx = atRest ? 0 : toS(dx);
    p.dy = atRest ? 0 : toS(dy);
    placed.push(rt);
  };

  /** The block with every strand gathered this frame (see strandLayers.ts),
   *  the twinkling tree, then what moves every frame: popping sparks and the
   *  blaze's sparkle. */
  const drawStrands = () => {
    const lite = kit.isLite();
    onBand.length = 0;
    for (const rt of placed) if (rt.fx.placed) onBand.push(rt.fx.placed);
    band.draw(onBand, toY(BAND_TOP), backgroundNow(still || lite), drawBackground);
    plaqueWords();
    if (!still && !lite) drawTwinklingTree();
    for (const rt of placed) {
      const slot = rt.slot as BlockSlot;
      const dx = rt.x - slot.cx;
      const dy = rt.top - slot.top;
      const alpha = rt.fx.placed?.alpha ?? 1;
      if (rt.mood === "smoke") drawSparks(rt, slot.path, rt.fx.t, dx, dy, alpha);
      else if (rt.mood === "blaze" && !still && !lite) drawSparkle(slot.path, rt.fx.levels, dx, dy, alpha);
    }
  };

  /** Each pop throws 6 short sparks for 0.18 s (at most MAX_SPARKS lines a
   *  frame across the block). The cracked glass is on the strand's layer. */
  const drawSparks = (rt: Strand, path: BlockSlot["path"], t: number, dx: number, dy: number, alpha: number) => {
    if (still || sparksLeft < SPARK_LINES) return;
    const n = path.length;
    ctx.save();
    ctx.globalAlpha = alpha;
    let bursts = 0;
    ctx.beginPath();
    for (let j = 0; j < n && sparksLeft >= SPARK_LINES; j++) {
      const u = (t - smokePopAt(j)) / SPARK_S;
      if (u < 0 || u >= 1) continue;
      const x = path[j].x + dx;
      const y = path[j].y + dy + GLASS_Y;
      for (let k = 0; k < SPARK_LINES; k++) {
        const a = (k * Math.PI * 2) / SPARK_LINES + rt.seed;
        const c = Math.cos(a);
        const s = Math.sin(a);
        ctx.moveTo(toX(x + c * (2 + 3 * u)), toY(y + s * (2 + 3 * u)));
        ctx.lineTo(toX(x + c * (4 + 7 * u)), toY(y + s * (4 + 7 * u)));
      }
      sparksLeft -= SPARK_LINES;
      bursts++;
    }
    if (bursts) {
      ctx.strokeStyle = SPARK;
      ctx.lineWidth = toS(1);
      ctx.stroke();
    }
    ctx.restore();
  };

  /** A sparkle at the head of a blazing strand's chase. */
  const drawSparkle = (path: BlockSlot["path"], levels: number[], dx: number, dy: number, alpha: number) => {
    let head = 0;
    for (let j = 1; j < levels.length; j++) if (levels[j] > levels[head]) head = j;
    const bright = (levels[head] - 1.1) / 0.2;
    if (bright <= 0) return;
    const x = path[head].x + dx;
    const y = path[head].y + dy + GLASS_Y;
    const r = 6 * Math.min(1, bright);
    ctx.save();
    ctx.globalAlpha = Math.min(1, bright) * alpha;
    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = toS(0.9);
    ctx.beginPath();
    ctx.moveTo(toX(x - r), toY(y));
    ctx.lineTo(toX(x + r), toY(y));
    ctx.moveTo(toX(x), toY(y - r));
    ctx.lineTo(toX(x), toY(y + r));
    ctx.stroke();
    ctx.restore();
  };

  // ── a name ─────────────────────────────────────────────────────────────

  const drawName = (rt: Strand, alpha: number) => {
    const slot = rt.slot as BlockSlot;
    if (slot.signRow < 0) return; // past the sign's 8 names: counted in "+N"
    const over = layout.signOverflow[slot.house] ?? 0;
    const lastCell = over > 0 && slot.signRow === SIGN_ROWS - 1 && slot.signCol === layout.signCols - 1;
    const maxW = slot.labelMaxW - (lastCell ? PLUS_W : 0);
    const cy = slot.labelY + SIGN_PITCH / 2;
    const dim = rt.mood === "lit" || rt.mood === "blaze" ? 1 : 0.4;
    ctx.save();
    ctx.globalAlpha = alpha * dim;
    ctx.fillStyle = rt.fx.keys.hex;
    ctx.beginPath();
    ctx.arc(toX(slot.labelX - DOT_GAP - DOT_R), toY(cy), toS(DOT_R), 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = alpha;
    ctx.font = font(SIGN_FONT);
    ctx.fillStyle = sceneSeen?.leader === rt.key ? LEADER_INK : NAME_INK;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    const label = kit.fitLabel(rt.name, toS(maxW));
    if (label) ctx.fillText(label, toX(slot.labelX), toY(cy));
    ctx.restore();
  };

  // ── front ──────────────────────────────────────────────────────────────

  const drawWinner = (now: number, scene: BlockScene) => {
    const house = layout.houses[winnerHouse];
    const rise = still ? 1 : clamp01((now - phaseAt) / 1000);
    if (house) {
      const cx = house.x + house.w / 2;
      const y0 = toY(FALL_TOP);
      const y1 = toY(HOUSE_TOP + HOUSE_H);
      if (!cone || cone.y0 !== y0 || cone.y1 !== y1) {
        const fill = ctx.createLinearGradient(0, y0, 0, y1);
        fill.addColorStop(0, "rgba(255,233,184,0)");
        fill.addColorStop(1, "rgba(255,233,184,0.2)");
        cone = { y0, y1, fill };
      }
      ctx.save();
      ctx.globalAlpha = rise;
      ctx.fillStyle = cone.fill;
      ctx.beginPath();
      ctx.moveTo(toX(cx - 8), y0);
      ctx.lineTo(toX(cx + 8), y0);
      ctx.lineTo(toX(house.x + house.w * 0.95), y1);
      ctx.lineTo(toX(house.x + house.w * 0.05), y1);
      ctx.closePath();
      ctx.fill();
      ctx.globalCompositeOperation = "lighter";
      drawSprite(WARM_KEYS.glow, cx, HOUSE_TOP + HOUSE_H - 10, house.w, 20, 0.5 * rise);
      ctx.restore();
      // The roof star, on the ridge.
      const peak = HOUSE_STYLES[house.style].peak;
      drawStar(house.x + peak.u * house.w, HOUSE_TOP + peak.v + 2, 6, rise, GOLD);
    }

    if (still || kit.isLite()) return;
    const t = now / 1000;
    // A light Texas snow.
    ctx.save();
    ctx.fillStyle = "#F4F1FF";
    ctx.globalAlpha = 0.75 * rise;
    ctx.beginPath();
    for (const f of FLAKES) {
      const x = f.x + Math.sin(t * 0.6 + f.sway) * 14;
      const y = FALL_TOP + ((f.y + t * f.speed) % FALL_H);
      ctx.moveTo(toX(x) + toS(f.r), toY(y));
      ctx.arc(toX(x), toY(y), toS(f.r), 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.restore();

    // New Year week: gold confetti.
    if (!scene.newYear) return;
    ctx.save();
    ctx.globalAlpha = 0.9 * rise;
    for (const c of CONFETTI) {
      const x = c.x + Math.sin(t * 0.8 + c.phase) * 20;
      const y = FALL_TOP + ((c.y + t * c.speed) % FALL_H);
      const w = c.w * Math.max(0.2, Math.abs(Math.cos(t * c.spin + c.phase)));
      ctx.fillStyle = c.ink;
      ctx.fillRect(toX(x - w / 2), toY(y), toS(w), toS(c.h));
    }
    ctx.restore();
  };

  /** "+N" at the end of a full sign's last row, and "+N on the tree". */
  const drawOverflow = (scene: BlockScene) => {
    const target = scene.showNames ? 1 : 0;
    plusAlpha =
      plusAlpha < 0 || still || scene.phase === "reveal" ? target : plusAlpha + (target - plusAlpha) * 0.12;
    if (plusAlpha <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = plusAlpha;
    ctx.fillStyle = "#C9B98F";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.font = font(SIGN_FONT - 2);
    const cy = SIGN_TOP + 2 + (SIGN_ROWS - 1) * SIGN_PITCH + SIGN_PITCH / 2;
    for (const h of layout.houses) {
      const text = plusTexts[h.index];
      if (!text) continue;
      const w = ctx.measureText(text).width;
      ctx.fillText(text, toX(h.sign.x + h.sign.w - 4) - w, toY(cy));
    }
    if (treeText) centredText(ctx, treeText, layout.treeX, PLAQUE.top + PLAQUE.h + 11, SIGN_FONT - 2, TREE_BOX.w + 40);
    ctx.restore();
  };

  return {
    onPhaseChange: (_phase, now) => {
      phaseAt = now;
    },
    drawBack,
    drawSlot: drawStrand,
    drawAfterSlots: drawStrands,
    drawLabel: drawName,
    drawFront: (now, scene, rowCount) => {
      sync(scene, rowCount);
      if (scene.phase === "winner") drawWinner(now, scene);
      drawOverflow(scene);
    },
  };
}
