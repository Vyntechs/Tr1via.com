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
// bulbLevels' one array per strand.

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

/** A C9 bulb, socket top on the wire (art is 14x20). */
const BULB_W = 8;
const BULB_H = (BULB_W * 20) / 14;
/** Centre of the bulb's glass below the wire. */
const GLASS_Y = BULB_H * 0.65;
const GLOW_D = 26;
const WIRE = "#1E2A22";
const WIRE_SAG = 2;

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

interface ColorKeys {
  hex: string;
  on: string;
  off: string;
  glow: string;
}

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

/** A strand's own state: its resolved bulb colour (looked up once). */
export interface StrandFx {
  color: string;
  keys: ColorKeys;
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
  newFx: () => ({ color: "", keys: WARM_KEYS }),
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
  let cone: { y0: number; y1: number; fill: CanvasGradient } | null = null;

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

  const starPath = (cx: number, cy: number, r: number) => {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const rr = i % 2 ? r * 0.42 : r;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const x = toX(cx + rr * Math.cos(a));
      const y = toY(cy + rr * Math.sin(a));
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  };

  /** A star with its glow, `cx, cy` its centre. */
  const drawStar = (cx: number, cy: number, r: number, alpha: number, ink: string) => {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    drawSprite(GOLD_KEYS.glow, cx, cy - r * 2, r * 4, r * 4, 0.8 * alpha);
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = ink;
    starPath(cx, cy, r);
    ctx.fill();
    ctx.restore();
  };

  /** Text centred on cx (drawn left-aligned so it never spills further). */
  const centredText = (text: string, cx: number, cy: number, size: number, maxW: number) => {
    ctx.font = font(size);
    let w = ctx.measureText(text).width;
    if (w > toS(maxW)) {
      ctx.font = font((size * toS(maxW)) / w);
      w = ctx.measureText(text).width;
    }
    ctx.fillText(text, toX(cx) - w / 2, toY(cy));
  };

  // ── behind ─────────────────────────────────────────────────────────────

  const drawTree = (now: number, scene: BlockScene) => {
    const tx = layout.treeX;
    drawSprite("tree", tx, TREE_BOX.top, TREE_BOX.w, TREE_H, 1);
    const winner = scene.phase === "winner";
    const share = Number.isFinite(scene.tree) ? clamp01(scene.tree) : 0;
    const lit = winner ? TREE_BULBS : Math.round(share * TREE_BULBS);
    const calm = still || kit.isLite();
    const t = now / 1000;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < lit; i++) {
      const p = TREE_POINTS[i];
      const a = calm ? 0.9 : 0.72 + 0.22 * Math.sin(t * 1.3 + i * 2.4);
      drawSprite(TREE_GLOWS[i], tx + p.x, p.y - TREE_BULB_D / 2, TREE_BULB_D, TREE_BULB_D, a);
    }
    ctx.restore();
    if (share >= 0.5 || winner) drawStar(tx, TREE_BOX.top + STAR_Y, 6.4, 1, GOLD);

    // The plaque on the sign line under the tree.
    const pct = winner ? 100 : Math.round(share * 100);
    if (pct !== plaquePct) {
      plaquePct = pct;
      plaqueText = `The block · ${pct}% lit`;
    }
    ctx.save();
    ctx.fillStyle = "#1B1327";
    ctx.strokeStyle = "#6E5C80";
    ctx.lineWidth = toS(1);
    roundRect(ctx, toX(tx - PLAQUE.w / 2), toY(PLAQUE.top), toS(PLAQUE.w), toS(PLAQUE.h), toS(4));
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = NAME_INK;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    centredText(plaqueText, tx, PLAQUE.top + PLAQUE.h / 2, PLAQUE.font, PLAQUE.maxText);
    ctx.restore();
  };

  const drawBack = (now: number, scene: BlockScene, rowCount: number) => {
    sync(scene, rowCount);
    sparksLeft = MAX_SPARKS;
    winnerHouse = -1;
    const count = layout.houses.length;
    drawSprite("street", 800, STREET_TOP, STREET_ART.width, STREET_ART.height, 1);
    for (const h of layout.houses) {
      drawSprite(houseKey(h.style, count), h.x + h.w / 2, HOUSE_TOP - HOUSE_ART_TOP, h.w, HOUSE_H + HOUSE_ART_TOP, 1);
      drawSprite(signKey(count), h.sign.x + h.sign.w / 2, h.sign.y, h.sign.w, h.sign.h, 1);
    }
    drawTree(now, scene);
  };

  // ── a strand ───────────────────────────────────────────────────────────

  const drawStrand: RowRenderer<BlockScene, StrandFx>["drawSlot"] = (rt: Strand, frame, scene) => {
    const slot = rt.slot as BlockSlot;
    const path = slot.path;
    // The colour first: the sign's dot uses it even before the strand shows.
    const color = kit.colorFor(rt.key);
    if (color !== rt.fx.color) {
      rt.fx.color = color;
      rt.fx.keys = keysFor(color);
    }
    const isWinner = scene.winner === rt.key;
    const isLeader = !isWinner && scene.leader === rt.key;
    if (isWinner) winnerHouse = slot.house;

    const n = path.length;
    if (!n) return;
    const alpha = frame.born;
    if (alpha <= 0.01) return;
    const dx = rt.x - slot.cx;
    const dy = rt.top - slot.top;
    const lite = kit.isLite();
    const keys = isWinner ? WARM_KEYS : isLeader ? GOLD_KEYS : rt.fx.keys;

    const t = (frame.now - rt.changedAt - rt.delay) / 1000;
    const levels = bulbLevels(rt.mood, scene.phase, t, n, { still, seed: rt.seed });
    if (scene.phase === "calm" && rt.mood === "lit" && !still && !lite) {
      // A gentle twinkle while nothing is being asked.
      const s = frame.now / 1000;
      for (let j = 0; j < n; j++) levels[j] *= 0.93 + 0.07 * Math.sin(s * 1.1 + j * 2.1 + rt.seed * 3);
    }

    // Glows, under the wire.
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let j = 0; j < n; j++) {
      const g = Math.min(1, levels[j] * 0.85) * alpha;
      if (g > 0.04) {
        const p = path[j];
        drawSprite(keys.glow, p.x + dx, p.y + dy + GLASS_Y - GLOW_D / 2, GLOW_D, GLOW_D, g);
      }
    }
    ctx.restore();

    // The wire, sagging a little between bulbs (windows loop round).
    const closed = slot.spot === "window-left" || slot.spot === "window-right";
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = WIRE;
    ctx.lineWidth = toS(1.3);
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(toX(path[0].x + dx), toY(path[0].y + dy));
    const segments = closed ? n : n - 1;
    for (let i = 0; i < segments; i++) {
      const a = path[i];
      const b = path[(i + 1) % n];
      ctx.quadraticCurveTo(
        toX((a.x + b.x) / 2 + dx),
        toY((a.y + b.y) / 2 + dy + WIRE_SAG),
        toX(b.x + dx),
        toY(b.y + dy),
      );
    }
    ctx.stroke();

    // Toppled: the strand's plug has come out and hangs loose.
    const unplug = rt.mood === "toppled" ? frame.e : rt.prevMood === "toppled" ? 1 - frame.e : 0;
    if (unplug > 0.01) {
      const end = closed ? path[0] : path[n - 1];
      const ex = end.x + dx;
      const ey = end.y + dy;
      const drop = 14 * unplug;
      ctx.beginPath();
      ctx.moveTo(toX(ex), toY(ey));
      ctx.quadraticCurveTo(toX(ex + 6), toY(ey + drop * 0.3), toX(ex + 5), toY(ey + drop));
      ctx.stroke();
      ctx.fillStyle = "#3A3F38";
      ctx.fillRect(toX(ex + 2.5), toY(ey + drop), toS(5), toS(5));
      ctx.fillStyle = "#B9B09A";
      ctx.fillRect(toX(ex + 3.2), toY(ey + drop + 5), toS(1), toS(2.5));
      ctx.fillRect(toX(ex + 5.8), toY(ey + drop + 5), toS(1), toS(2.5));
    }
    ctx.restore();

    // Bulbs: dark glass, with the lit bulb over it as bright as its level.
    for (let j = 0; j < n; j++) {
      const p = path[j];
      const on = Math.min(1, levels[j]);
      if (on < 0.95) drawSprite(keys.off, p.x + dx, p.y + dy, BULB_W, BULB_H, alpha);
      if (on > 0.05) drawSprite(keys.on, p.x + dx, p.y + dy, BULB_W, BULB_H, on * alpha);
    }

    if (rt.mood === "smoke") drawSmoke(rt, path, levels, t, dx, dy, alpha);
    else if (rt.mood === "blaze" && !still && !lite) drawSparkle(path, levels, dx, dy, alpha);

    if (isLeader) {
      const mid = path[Math.floor(n / 2)];
      drawStar(mid.x + dx, mid.y + dy - 7, 4.5, alpha, GOLD);
    }
  };

  /** Popped bulbs show cracked glass; each pop throws 6 short sparks for
   *  0.18 s (at most MAX_SPARKS lines a frame across the block). */
  const drawSmoke = (
    rt: Strand,
    path: BlockSlot["path"],
    levels: number[],
    t: number,
    dx: number,
    dy: number,
    alpha: number,
  ) => {
    const n = path.length;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = "rgba(255,255,255,0.4)";
    ctx.lineWidth = toS(0.6);
    ctx.beginPath();
    let cracks = 0;
    for (let j = 0; j < n; j++) {
      if (levels[j] > 0.1) continue;
      const x = path[j].x + dx;
      const y = path[j].y + dy + GLASS_Y;
      ctx.moveTo(toX(x - 1.6), toY(y - 2));
      ctx.lineTo(toX(x + 0.6), toY(y));
      ctx.lineTo(toX(x - 0.4), toY(y + 2.6));
      cracks++;
    }
    if (cracks) ctx.stroke();

    if (!still && sparksLeft >= SPARK_LINES) {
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
    if (treeText) centredText(treeText, layout.treeX, PLAQUE.top + PLAQUE.h + 11, SIGN_FONT - 2, TREE_BOX.w + 40);
    ctx.restore();
  };

  return {
    onPhaseChange: (_phase, now) => {
      phaseAt = now;
    },
    drawBack,
    drawSlot: drawStrand,
    drawLabel: drawName,
    drawFront: (now, scene, rowCount) => {
      sync(scene, rowCount);
      if (scene.phase === "winner") drawWinner(now, scene);
      drawOverflow(scene);
    },
  };
}
