// December's "Light the Block": where every player's strand of lights hangs.
// Pure data, no drawing. The TV art (Task 5) draws bulbs at each slot's
// `path` and names at `labelX/labelY`; the house art (Task 4) draws roofs,
// eaves, windows and so on from HOUSE_STYLES, the very numbers the strand
// paths are cut from, so a strand always sits on its house.
//
// Stage units (the 1600x900 TV stage). The block lives in the band y 660-890:
//   houses   roof peak ~662, eave ~712, body 712-800, ground 800
//   signs    806-886: 4 rows on a 19px pitch, 13px names
//   tree     between houses 3 and 4 (index 2 and 3), 662-800

import type { RowGeometry, RowSlot } from "@/lib/experience/shared/playerRow";

// ─── Band ────────────────────────────────────────────────────────────────

const BAND = { x: 56, y: 660, w: 1488, h: 230 } as const;

/** The engine's strip box for December (used for the ripple); `layout`
 *  replaces `rowLayout`, so the other fields are placeholders. */
export const BLOCK_GEOMETRY: RowGeometry = {
  box: BAND,
  designStep: 99.2,
  frontW: 124,
  frontBottom: BAND.y + BAND.h,
  aspect: 1.25,
  rowSizes: { 1: [1], 2: [101.7 / 124, 1], 3: [0.74, 0.86, 1] },
};

/** Top of every house box (the roof peak line) and its height down to the ground. */
export const HOUSE_TOP = 662;
export const HOUSE_H = 138; // ground at 800

/** The gap in the middle of the street for the town tree. */
export const TREE_GAP = 128;
/** Town tree box (drawn by Task 5). `treeX` in BlockLayout is its centre x. */
export const TREE_BOX = { w: 80, top: 662, bottom: 800 } as const;

/** Yard-sign geometry. Sign rect = house width less 1 unit each side. */
export const SIGN_TOP = 806;
export const SIGN_H = 80; // 806-886
export const SIGN_ROWS = 4;
export const SIGN_PITCH = 19;
export const SIGN_FONT = 13;
const SIGN_PAD = 2; // rect edge to first row, and rect edge to the dot
const SIGN_DOT = 12; // room for the player's colour dot left of a name

const MAX_STRANDS = 96;
const MAX_COUNT = 10_000; // memo guard: larger counts lay out as this
const SIGN_NAMES = SIGN_ROWS * 2; // names a sign holds (4 rows, 2 columns)
const BULB_GAP = 14; // units between bulbs along a strand
const HALF_GAP = 8; // units cut out between the two halves of a split spot
const BULB_PAD = 4; // bulb radius, padded into each strand's bounding box

// ─── Spots ───────────────────────────────────────────────────────────────

export type BaseSpot =
  | "eave"
  | "roof-left"
  | "roof-right"
  | "porch"
  | "window-left"
  | "window-right"
  | "bush"
  | "fence";

/** Past 64 players the long spots split into halves ("-a" then "-b"). The
 *  porch rail stays whole (12 spots per house means four splits). */
export type SpotKind =
  | BaseSpot
  | "eave-a"
  | "eave-b"
  | "roof-left-a"
  | "roof-left-b"
  | "roof-right-a"
  | "roof-right-b"
  | "fence-a"
  | "fence-b";

/** Fill order, up to 64 players: 8 spots per house. */
const SPOTS_8: SpotKind[] = [
  "eave",
  "roof-left",
  "roof-right",
  "porch",
  "window-left",
  "window-right",
  "bush",
  "fence",
];

/** Fill order, 65 to 96 players: 12 spots per house. */
const SPOTS_12: SpotKind[] = [
  "eave-a",
  "eave-b",
  "roof-left-a",
  "roof-left-b",
  "roof-right-a",
  "roof-right-b",
  "porch",
  "window-left",
  "window-right",
  "bush",
  "fence-a",
  "fence-b",
];

// ─── House styles (per-style geometry, house-local) ──────────────────────

/** A point in house-local units: u = fraction of the house width (0 = left
 *  edge, 1 = right edge), v = units down from the house top (0 = roof peak
 *  line at y 662, HOUSE_H = ground at y 800). */
export interface LocalPt {
  u: number;
  v: number;
}

/** One spot's line of lights, as a polyline (left to right; windows go
 *  clockwise from the top-left corner). `closed` loops back to the start
 *  (bulbs are spread round the loop with no double bulb at the join). The
 *  lights follow these lines exactly; draw the house part right under them. */
export interface SpotGeometry {
  pts: LocalPt[];
  closed?: boolean;
}

/**
 * Everything the house art needs, per style (0 to 3), house-local.
 * - peak: the ridge point of the roof (roof lines run from the eave corners
 *   up to here; the two roof strands stop 0.03 of the width short of it).
 * - roofEdgeV: v of the roof's eave corners (the roof strands start here).
 * - eaveV: v of the eave string (the eave strand's line, just under the eave).
 * - body: the walls (u0..u1, v0..v1; v1 = ground).
 * - door: the porch door (u0..u1, top v0; reaches the ground).
 * - spots: the line of lights at each of the 8 base spots; the porch is the
 *   rail, the window loops are the window frames, the bush is an arc over
 *   the shrub, the fence is a straight rail along the pickets' tops.
 */
export interface HouseStyleGeometry {
  peak: LocalPt;
  roofEdgeV: number;
  eaveV: number;
  body: { u0: number; u1: number; v0: number; v1: number };
  door: { u0: number; u1: number; v0: number };
  spots: Record<BaseSpot, SpotGeometry>;
}

interface StyleOpts {
  peakU: number;
  peakV: number;
  winTop: number;
  winBottom: number;
  porchV: number;
  /** Which side the bush stands on; the fence takes the other. */
  bushSide: "left" | "right";
}

function rect(u0: number, v0: number, u1: number, v1: number): LocalPt[] {
  return [
    { u: u0, v: v0 },
    { u: u1, v: v0 },
    { u: u1, v: v1 },
    { u: u0, v: v1 },
  ];
}

function makeStyle(o: StyleOpts): HouseStyleGeometry {
  const EDGE_L = 0.1;
  const EDGE_R = 0.9;
  const roofEdgeV = 44;
  const eaveV = 54;
  const flip = (u: number) => (o.bushSide === "left" ? u : 1 - u);
  // Bush arc and fence zigzag are drawn on the left/right, then mirrored.
  const bush: LocalPt[] = [
    [0.06, 134],
    [0.07, 125],
    [0.11, 119],
    [0.15, 119],
    [0.19, 125],
    [0.2, 134],
  ].map(([u, v]) => ({ u: flip(u), v }));
  const fence: LocalPt[] = [0.72, 0.96].map((u) => ({ u: flip(u), v: 130 }));
  if (o.bushSide === "right") {
    bush.reverse();
    fence.reverse();
  }
  return {
    peak: { u: o.peakU, v: o.peakV },
    roofEdgeV,
    eaveV,
    body: { u0: 0.1, u1: 0.9, v0: 50, v1: HOUSE_H },
    door: { u0: 0.45, u1: 0.55, v0: 104 },
    spots: {
      eave: { pts: [{ u: EDGE_L, v: eaveV }, { u: EDGE_R, v: eaveV }] },
      "roof-left": {
        pts: [
          { u: EDGE_L, v: roofEdgeV },
          { u: o.peakU - 0.03, v: o.peakV },
        ],
      },
      "roof-right": {
        pts: [
          { u: o.peakU + 0.03, v: o.peakV },
          { u: EDGE_R, v: roofEdgeV },
        ],
      },
      porch: { pts: [{ u: 0.3, v: o.porchV }, { u: 0.7, v: o.porchV }] },
      "window-left": { pts: rect(0.2, o.winTop, 0.38, o.winBottom), closed: true },
      "window-right": { pts: rect(0.62, o.winTop, 0.8, o.winBottom), closed: true },
      bush: { pts: bush },
      fence: { pts: fence },
    },
  };
}

/** The four house styles. Houses take style `index % 4`. */
export const HOUSE_STYLES: Record<0 | 1 | 2 | 3, HouseStyleGeometry> = {
  // Centred gable, bush left, fence right.
  0: makeStyle({ peakU: 0.5, peakV: 4, winTop: 68, winBottom: 94, porchV: 118, bushSide: "left" }),
  // Gable with the ridge off to the left, bush right, fence left.
  1: makeStyle({ peakU: 0.38, peakV: 6, winTop: 68, winBottom: 94, porchV: 118, bushSide: "right" }),
  // Low, wide roof, bush left, fence right.
  2: makeStyle({ peakU: 0.5, peakV: 16, winTop: 70, winBottom: 94, porchV: 112, bushSide: "left" }),
  // Steep gable with the ridge off to the right, tall windows, bush right.
  3: makeStyle({ peakU: 0.62, peakV: 8, winTop: 64, winBottom: 98, porchV: 116, bushSide: "right" }),
};

// ─── Layout types ────────────────────────────────────────────────────────

export interface BlockHouse {
  index: number;
  /** Left edge and width of the house box (stage units). */
  x: number;
  w: number;
  style: 0 | 1 | 2 | 3;
  /** The house's yard sign (stage units): x, y 806, w, h 80. */
  sign: { x: number; y: number; w: number; h: number };
}

/**
 * One player's strand and sign entry.
 * - cx/top/w/h: the strand's bounding box (padded by the bulb radius).
 * - path: bulb anchor points, stage units, in order along the strand.
 * - stake*: describe the sign label, so generic row code never breaks.
 * - labelX/labelY: top-left of the label's 19px row; the name is drawn at
 *   13px, left-aligned at labelX (after a colour dot just to its left), at
 *   most labelMaxW wide.
 * - signCol/signRow: the sign cell, or -1/-1 for a player past the sign's
 *   8 names (counted in signOverflow instead).
 */
export interface BlockSlot extends RowSlot {
  house: number;
  spot: SpotKind;
  path: { x: number; y: number }[];
  signCol: number;
  signRow: number;
  labelX: number;
  labelY: number;
  labelMaxW: number;
}

export interface BlockLayout {
  houses: BlockHouse[];
  /** Centre x of the town tree (between houses index 2 and 3). */
  treeX: number;
  /** `slots[i]` is player i in join order (only the first 96). */
  slots: BlockSlot[];
  /** Players past 96: no strand, they share the tree's garland. */
  onTree: number;
  /** Per house: names that do not fit on its sign (shown as "+N"). */
  signOverflow: number[];
  /** Sign columns: 1 while every house holds 4 or fewer, else 2. */
  signCols: 1 | 2;
}

// ─── Geometry helpers ────────────────────────────────────────────────────

type Pt = { x: number; y: number };

function abs(g: SpotGeometry, hx: number, hw: number): Pt[] {
  const pts = g.pts.map((p) => ({ x: hx + p.u * hw, y: HOUSE_TOP + p.v }));
  return g.closed ? [...pts, pts[0]] : pts;
}

function lengths(pts: Pt[]): number[] {
  const acc = [0];
  for (let i = 1; i < pts.length; i++) {
    acc.push(acc[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  }
  return acc;
}

function pointAt(pts: Pt[], acc: number[], d: number): Pt {
  let i = 1;
  while (i < pts.length - 1 && acc[i] < d) i++;
  const span = acc[i] - acc[i - 1] || 1;
  const t = Math.min(1, Math.max(0, (d - acc[i - 1]) / span));
  return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t };
}

/** Bulbs about BULB_GAP apart over [from, to] of the polyline's length. */
function bulbs(pts: Pt[], from: number, to: number, closed: boolean): Pt[] {
  const acc = lengths(pts);
  const span = to - from;
  const n = Math.max(2, closed ? Math.round(span / BULB_GAP) : Math.round(span / BULB_GAP) + 1);
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const t = closed ? i / n : i / (n - 1);
    out.push(pointAt(pts, acc, from + span * t));
  }
  return out.map((p) => ({ x: round(p.x), y: round(p.y) }));
}

function round(n: number) {
  return Math.round(n * 100) / 100;
}

function spotPath(kind: SpotKind, hx: number, hw: number, style: 0 | 1 | 2 | 3): Pt[] {
  const half = kind.endsWith("-a") ? "a" : kind.endsWith("-b") ? "b" : null;
  const base = (half ? kind.slice(0, -2) : kind) as BaseSpot;
  const g = HOUSE_STYLES[style].spots[base];
  const pts = abs(g, hx, hw);
  const total = lengths(pts).at(-1) ?? 0;
  if (!half) return bulbs(pts, 0, total, !!g.closed);
  const mid = total / 2;
  return half === "a" ? bulbs(pts, 0, mid - HALF_GAP / 2, false) : bulbs(pts, mid + HALF_GAP / 2, total, false);
}

// ─── The layout ──────────────────────────────────────────────────────────

const memo = new Map<number, BlockLayout>();

/** Where everything on the block sits for `count` present players. Pure and
 *  memoized by count: treat the result as read-only. */
export function blockLayout(count: number): BlockLayout {
  const n = Math.min(MAX_COUNT, Math.max(0, Math.floor(count) || 0));
  const hit = memo.get(n);
  if (hit) return hit;
  const layout = build(n);
  memo.set(n, layout);
  return layout;
}

function build(n: number): BlockLayout {
  const houseCount = n <= 48 ? 6 : Math.min(8, Math.ceil(n / 8));
  const hw = (BAND.w - TREE_GAP) / houseCount;
  const houses: BlockHouse[] = Array.from({ length: houseCount }, (_, i) => {
    const x = BAND.x + i * hw + (i >= 3 ? TREE_GAP : 0);
    return {
      index: i,
      x: round(x),
      w: round(hw),
      style: (i % 4) as 0 | 1 | 2 | 3,
      sign: { x: round(x + 1), y: SIGN_TOP, w: round(hw - 2), h: SIGN_H },
    };
  });
  const treeX = round(BAND.x + 3 * hw + TREE_GAP / 2);

  const placed = Math.min(n, MAX_STRANDS);
  const perHouse = Array.from({ length: houseCount }, (_, h) =>
    Math.max(0, Math.ceil((placed - h) / houseCount)),
  );
  const signCols: 1 | 2 = Math.max(0, ...perHouse) <= SIGN_ROWS ? 1 : 2;
  const order = n > 64 ? SPOTS_12 : SPOTS_8;

  const slots: BlockSlot[] = [];
  for (let i = 0; i < placed; i++) {
    const h = i % houseCount;
    const k = Math.floor(i / houseCount); // position within the house
    const house = houses[h];
    const spot = order[k];
    const path = spotPath(spot, house.x, house.w, house.style);

    const xs = path.map((p) => p.x);
    const ys = path.map((p) => p.y);
    const x0 = Math.min(...xs) - BULB_PAD;
    const x1 = Math.max(...xs) + BULB_PAD;
    const y0 = Math.min(...ys) - BULB_PAD;
    const y1 = Math.max(...ys) + BULB_PAD;

    const hasCell = k < SIGN_ROWS * signCols;
    const signCol = hasCell ? Math.floor(k / SIGN_ROWS) : -1;
    const signRow = hasCell ? k % SIGN_ROWS : -1;
    const colW = (house.sign.w - 2 * SIGN_PAD) / signCols;
    const labelMaxW = round(colW - SIGN_DOT - SIGN_PAD);
    const labelX = round(house.sign.x + SIGN_PAD + Math.max(0, signCol) * colW + SIGN_DOT);
    const labelY = SIGN_TOP + SIGN_PAD + Math.max(0, signRow) * SIGN_PITCH;

    slots.push({
      cx: round((x0 + x1) / 2),
      top: round(y0),
      w: round(x1 - x0),
      h: round(y1 - y0),
      row: 0,
      stakeTop: labelY,
      stakeH: SIGN_PITCH,
      stakeFont: SIGN_FONT,
      stakeMaxW: labelMaxW,
      house: h,
      spot,
      path,
      signCol,
      signRow,
      labelX,
      labelY,
      labelMaxW,
    });
  }

  return {
    houses,
    treeX,
    slots,
    onTree: Math.max(0, n - MAX_STRANDS),
    signOverflow: perHouse.map((c) => Math.max(0, c - SIGN_NAMES)),
    signCols,
  };
}
