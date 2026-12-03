// December · Light the Block: the code-drawn art.
//
// Like October's art these are SVG strings the TV pre-draws to bitmaps (and
// phones can show as <img>s). They are generated in code, not exported from
// a kit, because the houses are cut to each layout's exact house width and
// every roofline, eave, porch rail, window, bush and fence is placed from
// HOUSE_STYLES: the very numbers the strand paths come from.
//
// One light: the moon, upper right. Every form has a base, a shadow plane
// (left / under) and a moonlit edge (top / right). Light is always a soft
// gradient. Nothing is darker than #0B0712. No <text>, <filter> or remote
// refs (fonts and filters are unreliable inside an image). Every id is
// prefixed with its art's own name, so pre-drawn copies never collide.

import type { BlockSky } from "@/lib/experience/december/lights";
import {
  blockLayout,
  HOUSE_H,
  HOUSE_STYLES,
  SIGN_H,
  TREE_BOX,
  type LocalPt,
} from "@/lib/experience/december/block";
import { PLAYER_PALETTE } from "@/lib/player/playerColor";

export interface BlockArt {
  svg: string;
  width: number;
  height: number;
}

/** Turns a piece of art into an image URL (works for <img src> and canvas). */
export function artUrl(art: BlockArt): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(art.svg)}`;
}

// ─── Helpers ─────────────────────────────────────────────────────────────

/** Colours go into markup and ids: only #RRGGBB is accepted. */
function checkHex(hex: string): void {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) throw new Error(`December art: colour must be #RRGGBB, got ${JSON.stringify(hex)}`);
}

/** Widths go into markup: only a finite, positive number is accepted. */
function checkWidth(w: number): void {
  if (!Number.isFinite(w) || w <= 0) throw new Error(`December art: width must be a finite positive number, got ${w}`);
}

const f = (n: number) => String(Math.round(n * 100) / 100);
const key = (s: string) => s.replace(/[#.]/g, "_");

/** How many pictures this module has drawn so far. Read-only diagnostics: it
 *  changes nothing, it lets a test prove an import draws nothing. */
let builds = 0;
export function artBuildCount(): number {
  return builds;
}

function svg(w: number, h: number, defs: string, body: string): BlockArt {
  builds += 1;
  return {
    width: w,
    height: h,
    svg:
      `<svg xmlns="http://www.w3.org/2000/svg" width="${f(w)}" height="${f(h)}" viewBox="0 0 ${f(w)} ${f(h)}" fill="none">` +
      (defs ? `<defs>${defs}</defs>` : "") +
      body +
      `</svg>`,
  };
}

/**
 * A picture whose size is known up front and whose SVG is drawn the first
 * time `svg` is read, then kept. The module-level art uses it, so importing
 * this file draws nothing (every month's phones import shared code).
 */
function lazyArt(width: number, height: number, build: () => BlockArt): BlockArt {
  let drawn: string | null = null;
  return {
    width,
    height,
    get svg(): string {
      if (drawn === null) {
        const art = build();
        if (art.width !== width || art.height !== height) {
          throw new Error(`December art: drew ${art.width}x${art.height}, expected ${width}x${height}`);
        }
        drawn = art.svg;
      }
      return drawn;
    },
  };
}

function rgb(hex: string): [number, number, number] {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

/** a mixed toward b by t (0 = a, 1 = b). */
function mix(a: string, b: string, t: number): string {
  const x = rgb(a);
  const y = rgb(b);
  return (
    "#" +
    x
      .map((c, i) => Math.round(c + (y[i] - c) * t).toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase()
  );
}

/** <stop>s from [offset, colour, opacity?] triples. */
function stops(list: [number, string, number?][]): string {
  return list
    .map(([o, c, a]) => `<stop offset="${f(o)}" stop-color="${c}"${a === undefined ? "" : ` stop-opacity="${f(a)}"`}/>`)
    .join("");
}
const lin = (id: string, x1: number, y1: number, x2: number, y2: number, s: [number, string, number?][]) =>
  `<linearGradient id="${id}" x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}">${stops(s)}</linearGradient>`;
const linU = (id: string, x1: number, y1: number, x2: number, y2: number, s: [number, string, number?][]) =>
  `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}">${stops(s)}</linearGradient>`;
const rad = (id: string, cx: number, cy: number, r: number, s: [number, string, number?][]) =>
  `<radialGradient id="${id}" cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}">${stops(s)}</radialGradient>`;

/** Seeded PRNG (mulberry32): the same stars every build. */
function prng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ─── Palette ─────────────────────────────────────────────────────────────

const C = {
  ink: "#0B0712", // the darkest value anywhere
  night: "#140D1F",
  shade: "#170F22",
  trim: "#4A3B55",
  trimDark: "#3A2D45",
  trimLit: "#6E5C80",
  moon: "#F4E6C4",
  moonCool: "#A99CC6",
  rim: "#8E7FAE",
  warm: "#FFB862",
  warmCore: "#FFDDA6",
  warmEdge: "#D9853F",
  leaf: "#1F3329",
  leafLit: "#36543F",
  leafDark: "#122019",
  red: "#B8323F",
  roof: "#211A2C",
  roofLit: "#3A3049",
} as const;

/** House walls, plum-slate #2A1F36 to #3A2B44. */
const WALLS = ["#30243D", "#3A2B44", "#2C2139", "#352841"] as const;

// ─── Houses ──────────────────────────────────────────────────────────────

/** Room above the roof peak line (HOUSE_TOP) for the chimney and ridge
 *  caps: draw a house at stage (house.x, HOUSE_TOP - HOUSE_ART_TOP). */
export const HOUSE_ART_TOP = 12;

/** The distinct house widths blockLayout makes for 6, 7 and 8 houses. */
export const HOUSE_WIDTHS: readonly number[] = [...new Set([1, 49, 57].map((n) => blockLayout(n).houses[0].w))];

/** Units the roof runs past its eave corners (measured straight down). */
const OVERHANG = 3;

type Pt = { x: number; y: number };

/**
 * One ranch house at an exact layout width. The art is `width` wide and
 * HOUSE_H + HOUSE_ART_TOP tall; art y = v + HOUSE_ART_TOP, art x = u * width.
 * Styles: 0 front-gabled ranch with porch posts; 1 hip-roof ranch with a
 * porch; 2 low, wide hip roof with a brick chimney and wainscot; 3 L-shaped
 * ranch whose right wing steps forward under a steep, off-centre gable.
 */
export function houseArt(style: 0 | 1 | 2 | 3, width: number): BlockArt {
  checkWidth(width);
  const g = HOUSE_STYLES[style];
  const w = width;
  const T = HOUSE_ART_TOP;
  const H = HOUSE_H + T;
  const X = (u: number) => u * w;
  const Y = (v: number) => v + T;
  const pre = `h${style}w${key(f(w))}`;
  const id = (s: string) => `${pre}-${s}`;
  const url = (s: string) => `url(#${id(s)})`;
  const wall = WALLS[style];
  const gable = style === 0 || style === 3;
  const posts = style === 0 || style === 1;

  // Roof corners straight from the strand geometry.
  const rl = g.spots["roof-left"].pts[0];
  const rr = g.spots["roof-right"].pts[1];
  const L: Pt = { x: X(rl.u), y: Y(rl.v) };
  const R: Pt = { x: X(rr.u), y: Y(rr.v) };
  const P: Pt = { x: X(g.peak.u), y: Y(g.peak.v) };
  const ext = (a: Pt): Pt => ({ x: a.x + ((a.x - P.x) / (a.y - P.y)) * OVERHANG, y: a.y + OVERHANG });
  const L2 = ext(L);
  const R2 = ext(R);
  const roofY = (x: number) => (x >= P.x ? P.y + ((x - P.x) / (R.x - P.x)) * (R.y - P.y) : P.y + ((P.x - x) / (P.x - L.x)) * (L.y - P.y));

  const b = g.body;
  const bx0 = X(b.u0);
  const bx1 = X(b.u1);
  const by1 = Y(b.v1);
  const eaveV = g.spots.eave.pts[0].v;
  const fasciaTop = L2.y;
  const fasciaBot = fasciaTop + 4;
  const gutterBot = Y(eaveV) - 0.8;

  const winL = g.spots["window-left"].pts;
  const winR = g.spots["window-right"].pts;
  const door = g.door;
  const porchV = g.spots.porch.pts[0].v;
  const porchU0 = g.spots.porch.pts[0].u;
  const porchU1 = g.spots.porch.pts[1].u;
  const deckTop = Y(HOUSE_H - 6);

  let defs = "";
  let out = "";

  // ── defs ──
  defs +=
    lin(id("wall"), 0, 0, 1, 0, [
      [0, mix(wall, C.ink, 0.35)],
      [0.55, wall],
      [1, mix(wall, C.moonCool, 0.16)],
    ]) +
    lin(id("eaveSh"), 0, 0, 0, 1, [
      [0, C.ink, 0.6],
      [1, C.ink, 0],
    ]) +
    `<pattern id="${id("sd")}" width="12" height="4.5" patternUnits="userSpaceOnUse" y="${f(Y(b.v0))}"><path d="M0 4.1H12" stroke="${C.ink}" stroke-opacity=".32" stroke-width=".9"/><path d="M0 .4H12" stroke="${C.moonCool}" stroke-opacity=".07" stroke-width=".7"/></pattern>` +
    rad(id("win"), 0.5, 0.42, 0.8, [
      [0, C.warmCore],
      [0.5, C.warm],
      [1, C.warmEdge],
    ]) +
    rad(id("spill"), 0.5, 0.5, 0.5, [
      [0, C.warm, 0.26],
      [0.55, C.warm, 0.08],
      [1, C.warm, 0],
    ]) +
    lin(id("trim"), 0, 0, 1, 0, [
      [0, C.trimDark],
      [0.7, C.trim],
      [1, C.trimLit],
    ]) +
    linU(id("rim"), L2.x, 0, R2.x, 0, [
      [0, C.rim, 0.25],
      [0.5, C.rim, 0.5],
      [1, C.moon, 0.85],
    ]) +
    rad(id("bush"), 0.68, 0.2, 0.95, [
      [0, C.leafLit],
      [0.5, C.leaf],
      [1, C.leafDark],
    ]) +
    lin(id("ground"), 0, 0, 0, 1, [
      [0, C.ink, 0],
      [1, C.ink, 0.7],
    ]);

  // ── chimney (style 2), behind the roof ──
  if (style === 2) {
    const cx0 = X(0.7);
    const cw = Math.max(9, w * 0.05);
    const top = roofY(cx0) - 15;
    const side = cw * 0.3;
    defs += `<pattern id="${id("brick")}" width="9" height="7" patternUnits="userSpaceOnUse"><path d="M0 3.2H9M0 6.7H9M4.5 0V3.2M0 3.5V6.7M9 3.5V6.7" stroke="${C.ink}" stroke-opacity=".38" stroke-width=".7"/></pattern>`;
    out +=
      `<rect x="${f(cx0)}" y="${f(top)}" width="${f(cw)}" height="${f(roofY(cx0) - top + 6)}" fill="#3E2833"/>` +
      `<rect x="${f(cx0)}" y="${f(top)}" width="${f(cw)}" height="${f(roofY(cx0) - top + 6)}" fill="url(#${id("brick")})"/>` +
      `<rect x="${f(cx0 + cw)}" y="${f(top + 1)}" width="${f(side)}" height="${f(roofY(cx0 + cw) - top + 4)}" fill="#5B3D49"/>` +
      `<rect x="${f(cx0 - 1.5)}" y="${f(top - 3)}" width="${f(cw + side + 3)}" height="3" rx=".6" fill="${C.trim}"/>` +
      `<path d="M${f(cx0 - 1.5)} ${f(top - 3)}H${f(cx0 + cw + side + 1.5)}" stroke="${C.rim}" stroke-opacity=".7" stroke-width=".8"/>`;
  }

  // ── walls ──
  const bodyTop = fasciaBot;
  out +=
    `<rect x="${f(bx0)}" y="${f(bodyTop)}" width="${f(bx1 - bx0)}" height="${f(by1 - bodyTop)}" fill="${url("wall")}"/>` +
    `<rect x="${f(bx0)}" y="${f(bodyTop)}" width="${f(bx1 - bx0)}" height="${f(by1 - bodyTop)}" fill="${url("sd")}"/>`;

  // Style 2: brick wainscot under the rail.
  if (style === 2) {
    const wy = Y(porchV) + 4;
    out +=
      `<rect x="${f(bx0)}" y="${f(wy)}" width="${f(bx1 - bx0)}" height="${f(by1 - wy)}" fill="#3A2531"/>` +
      `<rect x="${f(bx0)}" y="${f(wy)}" width="${f(bx1 - bx0)}" height="${f(by1 - wy)}" fill="url(#${id("brick")})"/>` +
      `<path d="M${f(bx0)} ${f(wy)}H${f(bx1)}" stroke="${C.trimLit}" stroke-width="1.2"/>`;
  }

  // Style 3: the right wing steps forward; it casts a soft shadow left.
  if (style === 3) {
    const wx = X(0.565);
    defs += lin(id("wingSh"), 1, 0, 0, 0, [
      [0, C.ink, 0.55],
      [1, C.ink, 0],
    ]);
    out +=
      `<rect x="${f(wx - 12)}" y="${f(bodyTop)}" width="12" height="${f(by1 - bodyTop)}" fill="${url("wingSh")}"/>` +
      `<rect x="${f(wx)}" y="${f(bodyTop)}" width="${f(bx1 - wx)}" height="${f(by1 - bodyTop)}" fill="${C.moonCool}" fill-opacity=".06"/>` +
      `<rect x="${f(wx)}" y="${f(bodyTop)}" width="2.6" height="${f(by1 - bodyTop)}" fill="${C.trimDark}"/>`;
  }

  // Corner boards: shaded left, moonlit right.
  out +=
    `<rect x="${f(bx0)}" y="${f(bodyTop)}" width="3" height="${f(by1 - bodyTop)}" fill="${C.trimDark}"/>` +
    `<rect x="${f(bx1 - 3)}" y="${f(bodyTop)}" width="3" height="${f(by1 - bodyTop)}" fill="${C.trimLit}"/>` +
    `<path d="M${f(bx1 - 0.4)} ${f(bodyTop)}V${f(by1)}" stroke="${C.rim}" stroke-opacity=".6" stroke-width=".8"/>`;

  // ── porch recess and posts (styles 0, 1) ──
  const postL = (winL[1].u + door.u0) / 2;
  const postR = (door.u1 + winR[0].u) / 2;
  const pw = Math.min(4, Math.max(2.6, w * 0.016));
  if (posts) {
    defs += lin(id("recess"), 0, 0, 0, 1, [
      [0, C.ink, 0.55],
      [1, C.ink, 0.2],
    ]);
    out += `<rect x="${f(X(postL))}" y="${f(bodyTop)}" width="${f(X(postR) - X(postL))}" height="${f(deckTop - bodyTop)}" fill="${url("recess")}"/>`;
  }

  // ── window light spilling onto the wall ──
  for (const win of [winL, winR]) {
    const x0 = X(win[0].u);
    const x1 = X(win[1].u);
    const y0 = Y(win[0].v);
    const y1 = Y(win[2].v);
    out += `<ellipse cx="${f((x0 + x1) / 2)}" cy="${f((y0 + y1) / 2 + 2)}" rx="${f(x1 - x0)}" ry="${f(y1 - y0)}" fill="${url("spill")}"/>`;
  }

  // ── door, porch lamp and wreath ──
  const dx0 = X(door.u0);
  const dx1 = X(door.u1);
  const dy0 = Y(door.v0);
  const dw = dx1 - dx0;
  const doorFill = ["#4F2232", "#2E3B3A", "#4A2A3A", "#51262F"][style];
  out +=
    `<rect x="${f((dx0 + dx1) / 2 - 12)}" y="${f(dy0 - 14)}" width="24" height="28" fill="${url("spill")}"/>` +
    `<rect x="${f(dx0 - 1.6)}" y="${f(dy0 - 1.6)}" width="${f(dw + 3.2)}" height="${f(deckTop - dy0 + 1.6)}" fill="${C.trim}"/>` +
    `<rect x="${f(dx0)}" y="${f(dy0)}" width="${f(dw)}" height="${f(deckTop - dy0)}" fill="${doorFill}"/>` +
    `<rect x="${f(dx0)}" y="${f(dy0)}" width="${f(dw)}" height="${f(deckTop - dy0)}" fill="${url("eaveSh")}" fill-opacity=".5"/>` +
    `<rect x="${f(dx0 + dw * 0.18)}" y="${f(dy0 + 2.5)}" width="${f(dw * 0.64)}" height="5" rx="1" fill="${url("win")}"/>` +
    `<path d="M${f(dx0 + dw / 2)} ${f(dy0 + 2.5)}v5" stroke="${C.trim}" stroke-width=".8"/>` +
    `<path d="M${f(dx1 + 1.6)} ${f(dy0 - 1.6)}V${f(deckTop)}" stroke="${C.trimLit}" stroke-width=".9"/>` +
    `<circle cx="${f(dx1 - 2.2)}" cy="${f(dy0 + 17)}" r=".9" fill="#C9A15A"/>` +
    // wreath
    `<circle cx="${f((dx0 + dx1) / 2)}" cy="${f(dy0 + 13)}" r="${f(Math.min(4.6, dw * 0.26))}" stroke="${C.leaf}" stroke-width="2.6"/>` +
    `<path d="M${f((dx0 + dx1) / 2 - 3)} ${f(dy0 + 11)}a${f(Math.min(4.6, dw * 0.26))} ${f(Math.min(4.6, dw * 0.26))} 0 0 1 5 -1.5" stroke="${C.leafLit}" stroke-width="1.1"/>` +
    `<path d="M${f((dx0 + dx1) / 2 - 1.6)} ${f(dy0 + 17.2)}l1.6 1 1.6-1v2.6l-1.6-1-1.6 1z" fill="${C.red}"/>`;
  // lantern over the door
  const lx = (dx0 + dx1) / 2;
  const ly = dy0 - 7;
  out +=
    `<circle cx="${f(lx)}" cy="${f(ly)}" r="9" fill="${url("spill")}"/>` +
    `<path d="M${f(lx - 1.8)} ${f(ly - 2.6)}h3.6l-.5 5h-2.6z" fill="${C.warmCore}"/>` +
    `<path d="M${f(lx - 2.4)} ${f(ly - 2.6)}h4.8M${f(lx - 1.6)} ${f(ly + 2.6)}h3.2" stroke="${C.trimDark}" stroke-width="1"/>`;
  // canopy over the door (styles 2, 3)
  if (!posts) {
    const cx0 = dx0 - 4;
    const cx1 = dx1 + 4;
    const cy = dy0 - 11;
    out =
      out +
      `<path d="M${f(cx0)} ${f(cy + 4)}L${f((cx0 + cx1) / 2)} ${f(cy - 2)}L${f(cx1)} ${f(cy + 4)}z" fill="${C.roof}"/>` +
      `<path d="M${f((cx0 + cx1) / 2)} ${f(cy - 2)}L${f(cx1)} ${f(cy + 4)}" stroke="${C.rim}" stroke-opacity=".7" stroke-width=".9"/>` +
      `<rect x="${f(cx0)}" y="${f(cy + 4)}" width="${f(cx1 - cx0)}" height="2" fill="${C.trim}"/>`;
  }

  // ── windows ──
  for (const [i, win] of [winL, winR].entries()) {
    const x0 = X(win[0].u);
    const x1 = X(win[1].u);
    const y0 = Y(win[0].v);
    const y1 = Y(win[2].v);
    const ww = x1 - x0;
    const wh = y1 - y0;
    const sw = Math.max(3, ww * 0.15);
    const cw = ww * 0.2;
    out +=
      // shutters
      `<rect x="${f(x0 - sw - 1.2)}" y="${f(y0 - 0.5)}" width="${f(sw)}" height="${f(wh + 1)}" fill="${C.trimDark}"/>` +
      `<rect x="${f(x1 + 1.2)}" y="${f(y0 - 0.5)}" width="${f(sw)}" height="${f(wh + 1)}" fill="${C.trimDark}"/>` +
      `<path d="M${f(x1 + 1.2 + sw)} ${f(y0 - 0.5)}v${f(wh + 1)}" stroke="${C.trimLit}" stroke-width=".8"/>` +
      // glass, header shadow, curtains, mullions
      `<rect x="${f(x0)}" y="${f(y0)}" width="${f(ww)}" height="${f(wh)}" fill="${url("win")}"/>` +
      `<rect x="${f(x0)}" y="${f(y0)}" width="${f(ww)}" height="${f(wh * 0.3)}" fill="${url("eaveSh")}" fill-opacity=".45"/>` +
      `<path d="M${f(x0)} ${f(y0)}h${f(cw)}q${f(-cw * 0.5)} ${f(wh * 0.5)} ${f(-cw * 0.15)} ${f(wh)}H${f(x0)}z" fill="#B86A3A" fill-opacity=".55"/>` +
      `<path d="M${f(x1)} ${f(y0)}h${f(-cw)}q${f(cw * 0.5)} ${f(wh * 0.5)} ${f(cw * 0.15)} ${f(wh)}H${f(x1)}z" fill="#B86A3A" fill-opacity=".55"/>` +
      `<path d="M${f((x0 + x1) / 2)} ${f(y0)}V${f(y1)}M${f(x0)} ${f((y0 + y1) / 2)}H${f(x1)}" stroke="${C.trim}" stroke-width="1.1"/>` +
      // frame (the strand loops round it), moonlit top/right, sill
      `<rect data-part="window-${i === 0 ? "left" : "right"}" x="${f(x0)}" y="${f(y0)}" width="${f(ww)}" height="${f(wh)}" stroke="${C.trim}" stroke-width="2.2"/>` +
      `<path d="M${f(x0 - 1.1)} ${f(y0 - 1.1)}H${f(x1 + 1.1)}V${f(y1)}" stroke="${C.trimLit}" stroke-width=".8"/>` +
      `<rect x="${f(x0 - 3)}" y="${f(y1 + 1.1)}" width="${f(ww + 6)}" height="2.6" fill="${C.trim}"/>` +
      `<path d="M${f(x0 - 3)} ${f(y1 + 1.1)}H${f(x1 + 3)}" stroke="${C.trimLit}" stroke-width=".8"/>`;
  }

  // ── porch posts ──
  if (posts) {
    for (const u of [postL, postR]) {
      const x = X(u) - pw / 2;
      out +=
        `<rect x="${f(x)}" y="${f(bodyTop)}" width="${f(pw)}" height="${f(deckTop - bodyTop)}" fill="${url("trim")}"/>` +
        `<rect x="${f(x - 0.8)}" y="${f(deckTop - 4)}" width="${f(pw + 1.6)}" height="4" fill="${C.trim}"/>`;
    }
  }

  // ── foundation, deck, steps ──
  out +=
    `<rect x="${f(bx0)}" y="${f(by1 - 4)}" width="${f(bx1 - bx0)}" height="4" fill="#241A2E"/>` +
    `<path d="M${f(bx0)} ${f(by1 - 4)}H${f(bx1)}" stroke="${C.ink}" stroke-opacity=".4" stroke-width=".8"/>` +
    `<rect x="${f(X(porchU0 - 0.02))}" y="${f(deckTop)}" width="${f(X(porchU1 + 0.02) - X(porchU0 - 0.02))}" height="3.4" fill="${url("trim")}"/>` +
    `<path d="M${f(X(porchU0 - 0.02))} ${f(deckTop)}H${f(X(porchU1 + 0.02))}" stroke="${C.trimLit}" stroke-width=".8"/>` +
    `<rect x="${f(dx0 - 3)}" y="${f(deckTop + 3.4)}" width="${f(dw + 6)}" height="2.6" fill="${C.trim}"/>` +
    `<path d="M${f(dx0 - 3)} ${f(deckTop + 3.4)}h${f(dw + 6)}" stroke="${C.trimLit}" stroke-width=".7"/>`;

  // ── porch rail (the porch strand runs along its top) ──
  const railX0 = X(porchU0);
  const railX1 = X(porchU1);
  const railY = Y(porchV);
  defs += `<pattern id="${id("bal")}" width="4.6" height="40" patternUnits="userSpaceOnUse" x="${f(railX0)}"><rect x="1.6" width="1.5" height="40" fill="${C.trim}"/><rect x="2.6" width=".5" height="40" fill="${C.trimLit}"/></pattern>`;
  for (const [a, z] of [
    [railX0, dx0 - 3],
    [dx1 + 3, railX1],
  ]) {
    out += `<rect x="${f(a)}" y="${f(railY)}" width="${f(z - a)}" height="${f(deckTop - railY)}" fill="url(#${id("bal")})"/>`;
  }
  out +=
    `<path d="M${f(railX0)} ${f(deckTop - 2.2)}H${f(dx0 - 3)}M${f(dx1 + 3)} ${f(deckTop - 2.2)}H${f(railX1)}" stroke="${C.trim}" stroke-width="1.2"/>` +
    `<rect x="${f(railX0 - 1.6)}" y="${f(railY - 2)}" width="3.2" height="${f(deckTop - railY + 2)}" fill="${url("trim")}"/>` +
    `<rect x="${f(railX1 - 1.6)}" y="${f(railY - 2)}" width="3.2" height="${f(deckTop - railY + 2)}" fill="${url("trim")}"/>` +
    `<path data-part="porch" d="M${f(railX0)} ${f(railY)}L${f(railX1)} ${f(railY)}" stroke="${C.trimLit}" stroke-width="2"/>` +
    `<path d="M${f(railX0)} ${f(railY + 1.3)}H${f(railX1)}" stroke="${C.ink}" stroke-opacity=".35" stroke-width=".7"/>`;

  // ── roof ──
  const face = `M${f(L2.x)} ${f(L2.y)}L${f(P.x)} ${f(P.y)}L${f(R2.x)} ${f(R2.y)}z`;
  if (gable) {
    // Gable end: board-and-batten under rake boards.
    defs +=
      `<pattern id="${id("bb")}" width="6" height="10" patternUnits="userSpaceOnUse"><rect width="1.2" height="10" fill="${C.ink}" fill-opacity=".28"/><rect x="1.2" width=".5" height="10" fill="${C.moonCool}" fill-opacity=".08"/></pattern>` +
      lin(id("gab"), 0, 0, 1, 0, [
        [0, mix(wall, C.ink, 0.25)],
        [1, mix(wall, C.moonCool, 0.12)],
      ]);
    const rk = 5.5; // rake board depth
    const inner = `M${f(L2.x)} ${f(L2.y + rk)}L${f(P.x)} ${f(P.y + rk)}L${f(R2.x)} ${f(R2.y + rk)}`;
    out +=
      `<path d="${face}" fill="${url("gab")}"/>` +
      `<path d="${face}" fill="url(#${id("bb")})"/>` +
      // shadow cast by the rake onto the gable wall
      `<path d="${inner}" stroke="${C.ink}" stroke-opacity=".35" stroke-width="4" transform="translate(0 2.5)"/>` +
      // left rake (shade) and right rake (moonlit)
      `<path d="M${f(L2.x)} ${f(L2.y)}L${f(P.x)} ${f(P.y)}L${f(P.x)} ${f(P.y + rk)}L${f(L2.x)} ${f(L2.y + rk)}z" fill="${C.trimDark}"/>` +
      `<path d="M${f(P.x)} ${f(P.y)}L${f(R2.x)} ${f(R2.y)}L${f(R2.x)} ${f(R2.y + rk)}L${f(P.x)} ${f(P.y + rk)}z" fill="${C.trim}"/>` +
      `<path d="${inner}" stroke="${C.ink}" stroke-opacity=".4" stroke-width=".7"/>`;
    // gable vent
    const vy = P.y + (L.y - P.y) * 0.52;
    const vw = Math.min(12, w * 0.06);
    out +=
      `<path d="M${f(P.x - vw / 2)} ${f(vy + 7)}V${f(vy + 2)}L${f(P.x)} ${f(vy - 2.5)}L${f(P.x + vw / 2)} ${f(vy + 2)}V${f(vy + 7)}z" fill="${C.trimDark}" stroke="${C.trim}" stroke-width="1"/>` +
      `<path d="M${f(P.x - vw / 2 + 1.5)} ${f(vy + 2.2)}h${f(vw - 3)}M${f(P.x - vw / 2 + 1.5)} ${f(vy + 4.2)}h${f(vw - 3)}M${f(P.x - vw / 2 + 1.5)} ${f(vy + 6.2)}h${f(vw - 3)}" stroke="${C.ink}" stroke-opacity=".5" stroke-width=".7"/>`;
  } else {
    // Hip roof: shingled, a shaded left plane and a moonlit right plane.
    defs +=
      `<pattern id="${id("sh")}" width="10" height="6" patternUnits="userSpaceOnUse" y="${f(P.y)}"><path d="M0 2.7H10M0 5.7H10" stroke="${C.ink}" stroke-opacity=".45" stroke-width=".8"/><path d="M0 0V2.7M5 3V5.7" stroke="${C.ink}" stroke-opacity=".35" stroke-width=".6"/><path d="M0 .5H10M0 3.5H10" stroke="${C.moonCool}" stroke-opacity=".08" stroke-width=".6"/></pattern>` +
      lin(id("roofL"), 0, 0, 0, 1, [
        [0, mix(C.roof, C.roofLit, 0.25)],
        [1, mix(C.roof, C.ink, 0.35)],
      ]) +
      lin(id("roofR"), 0, 0, 1, 1, [
        [0, C.roofLit],
        [1, mix(C.roof, C.roofLit, 0.4)],
      ]);
    const M: Pt = { x: P.x + (R2.x - L2.x) * (style === 1 ? 0.16 : 0.22), y: L2.y };
    out +=
      `<path d="M${f(L2.x)} ${f(L2.y)}L${f(P.x)} ${f(P.y)}L${f(M.x)} ${f(M.y)}z" fill="${url("roofL")}"/>` +
      `<path d="M${f(P.x)} ${f(P.y)}L${f(R2.x)} ${f(R2.y)}L${f(M.x)} ${f(M.y)}z" fill="${url("roofR")}"/>` +
      `<path d="${face}" fill="url(#${id("sh")})"/>` +
      `<path d="M${f(P.x)} ${f(P.y)}L${f(M.x)} ${f(M.y)}" stroke="${C.rim}" stroke-opacity=".45" stroke-width="1.4"/>`;
  }
  // Roof edge: the two roof strands hang exactly on this line.
  out += `<path data-part="roofline" d="M${f(L.x)} ${f(L.y)}L${f(P.x)} ${f(P.y)}L${f(R.x)} ${f(R.y)}" stroke="${url("rim")}" stroke-width="1.3" stroke-linejoin="round"/>`;

  // Fascia and gutter; the eave strand hangs at the gutter's shadow line.
  const ex0 = X(g.spots.eave.pts[0].u);
  const ex1 = X(g.spots.eave.pts[1].u);
  out +=
    `<rect x="${f(L2.x)}" y="${f(fasciaTop)}" width="${f(R2.x - L2.x)}" height="${f(fasciaBot - fasciaTop)}" fill="${url("trim")}"/>` +
    `<path d="M${f(L2.x)} ${f(fasciaTop + 0.3)}H${f(R2.x)}" stroke="${C.trimLit}" stroke-width=".8"/>` +
    `<rect x="${f(L2.x + 1)}" y="${f(fasciaBot)}" width="${f(R2.x - L2.x - 2)}" height="${f(gutterBot - fasciaBot)}" fill="${C.trimDark}"/>` +
    `<rect x="${f(bx0)}" y="${f(gutterBot)}" width="${f(bx1 - bx0)}" height="12" fill="${url("eaveSh")}"/>` +
    `<path data-part="eave" d="M${f(ex0)} ${f(Y(eaveV))}L${f(ex1)} ${f(Y(eaveV))}" stroke="${C.ink}" stroke-opacity=".35" stroke-width="1.4"/>`;

  // ── bush (the bush strand arcs over its crown) ──
  const bushPts = [...g.spots.bush.pts].sort((a, z) => a.u - z.u);
  out += bushArt(bushPts, X, Y, by1, url("bush"));

  // ── fence ──
  const fu = g.spots.fence.pts.map((p) => p.u).sort((a, z) => a - z);
  const fy = Y(g.spots.fence.pts[0].v);
  const fx0 = X(fu[0]);
  const fx1 = X(fu[1]);
  defs += `<pattern id="${id("pk")}" width="5" height="12" patternUnits="userSpaceOnUse" x="${f(fx0 - 0.5)}" y="${f(fy - 3)}"><path d="M1 2.4L2.3 0L3.6 2.4V12H1z" fill="#4E3F5C"/><path d="M2.3 0L3.6 2.4V12H2.8V1z" fill="${C.trimLit}"/></pattern>`;
  out +=
    `<rect x="${f(fx0)}" y="${f(by1 - 1.5)}" width="${f(fx1 - fx0)}" height="1.5" fill="${url("ground")}"/>` +
    `<rect x="${f(fx0 - 0.5)}" y="${f(fy - 3)}" width="${f(fx1 - fx0 + 1)}" height="${f(by1 - fy + 3)}" fill="url(#${id("pk")})"/>` +
    `<path d="M${f(fx0)} ${f(by1 - 3)}H${f(fx1)}" stroke="#3E3049" stroke-width="1.2"/>` +
    `<path data-part="fence" d="M${f(fx0)} ${f(fy)}L${f(fx1)} ${f(fy)}" stroke="#7A688C" stroke-width="1.5"/>`;

  // ── mailbox, on the bush side at the lot's edge ──
  const mu = g.spots.bush.pts[0].u < 0.5 ? 0.03 : 0.97;
  const mx = X(mu);
  const my = Y(118);
  out +=
    `<rect x="${f(mx - 0.8)}" y="${f(my + 5)}" width="1.6" height="${f(by1 - my - 5)}" fill="${C.trimDark}"/>` +
    `<path d="M${f(mx - 4)} ${f(my + 5.5)}V${f(my + 2.4)}a4 2.6 0 0 1 8 0V${f(my + 5.5)}z" fill="#5A4A66"/>` +
    `<path d="M${f(mx + 1)} ${f(my)}a4 2.6 0 0 1 3 2.4V${f(my + 5.5)}" stroke="${C.rim}" stroke-opacity=".7" stroke-width=".7"/>` +
    `<path d="M${f(mx + (mu < 0.5 ? 3 : -3))} ${f(my + 3)}v-4.4h2.2v1.8h-1.2" fill="${C.red}" stroke="${C.red}" stroke-width=".5"/>`;

  // ── contact shadow on the ground ──
  out += `<rect x="${f(bx0 - 6)}" y="${f(by1 - 3)}" width="${f(bx1 - bx0 + 12)}" height="3" fill="${url("ground")}"/>`;

  return svg(w, H, defs, out);
}

/** The bush: a rounded shrub whose crown follows the strand's arc. */
function bushArt(pts: LocalPt[], X: (u: number) => number, Y: (v: number) => number, ground: number, fill: string): string {
  const p = pts.map((q) => ({ x: X(q.u), y: Y(q.v) }));
  const first = p[0];
  const last = p[p.length - 1];
  const wd = last.x - first.x;
  let d = `M${f(first.x - wd * 0.08)} ${f(ground)}Q${f(first.x - wd * 0.12)} ${f(first.y)} ${f(first.x)} ${f(first.y - 1)}`;
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1];
    const c = p[i];
    d += `Q${f((a.x + c.x) / 2)} ${f(Math.min(a.y, c.y) - 2.5)} ${f(c.x)} ${f(c.y - 1)}`;
  }
  d += `Q${f(last.x + wd * 0.12)} ${f(last.y)} ${f(last.x + wd * 0.08)} ${f(ground)}z`;
  // Lumps along the crown, so the shrub reads as leaves, not a shell:
  // shaded under-sides, moonlit tops (upper right).
  const top = Math.min(...p.map((q) => q.y));
  const r = wd * 0.15;
  let clumps = "";
  p.forEach((q, i) => {
    if (i === 0 || i === p.length - 1) return;
    clumps += `<circle cx="${f(q.x)}" cy="${f(q.y + r * 0.8)}" r="${f(r)}" fill="${fill}"/>`;
  });
  clumps +=
    `<ellipse cx="${f(first.x + wd * 0.3)}" cy="${f(top + (ground - top) * 0.62)}" rx="${f(wd * 0.2)}" ry="${f(wd * 0.12)}" fill="${C.leafDark}" fill-opacity=".6"/>` +
    `<ellipse cx="${f(first.x + wd * 0.68)}" cy="${f(top + (ground - top) * 0.3)}" rx="${f(wd * 0.14)}" ry="${f(wd * 0.08)}" fill="${C.leafLit}" fill-opacity=".55"/>` +
    `<ellipse cx="${f(first.x + wd * 0.42)}" cy="${f(top + (ground - top) * 0.22)}" rx="${f(wd * 0.1)}" ry="${f(wd * 0.06)}" fill="${C.leafLit}" fill-opacity=".4"/>`;
  const rim = `M${p.map((q) => `${f(q.x)} ${f(q.y)}`).join("L")}`;
  return (
    `<path d="${d}" fill="${fill}"/>` +
    clumps +
    `<path data-part="bush" d="${rim}" stroke="#5E8468" stroke-opacity=".5" stroke-width="1.1" stroke-linejoin="round"/>`
  );
}

// ─── Yard sign ───────────────────────────────────────────────────────────

/** A house's yard-sign board at its sign rect size (width x SIGN_H). The
 *  names and their dots are drawn on top; the board stays dark and calm. */
export function signArt(width: number): BlockArt {
  checkWidth(width);
  const w = width;
  const h = SIGN_H;
  const id = `sg${key(f(w))}`;
  const defs =
    lin(`${id}-b`, 0, 0, 0, 1, [
      [0, "#271C34"],
      [1, "#1B1327"],
    ]) +
    lin(`${id}-e`, 0, 0, 1, 0, [
      [0, C.trimDark],
      [0.6, C.trim],
      [1, C.trimLit],
    ]);
  const grain = [0.27, 0.52, 0.78]
    .map((t) => `<path d="M6 ${f(h * t)}H${f(w - 6)}" stroke="${C.moonCool}" stroke-opacity=".035" stroke-width="1"/>`)
    .join("");
  const body =
    `<rect x=".75" y=".75" width="${f(w - 1.5)}" height="${f(h - 1.5)}" rx="3" fill="url(#${id}-b)" stroke="url(#${id}-e)" stroke-width="1.5"/>` +
    grain +
    `<rect x="3.5" y="3.5" width="${f(w - 7)}" height="${f(h - 7)}" rx="1.6" stroke="${C.ink}" stroke-opacity=".5" stroke-width=".8"/>` +
    `<path d="M4 1H${f(w - 3)}a2.2 2.2 0 0 1 2.2 2.2V${f(h - 4)}" stroke="${C.rim}" stroke-opacity=".45" stroke-width=".8"/>`;
  return svg(w, h, defs, body);
}

// ─── Town tree ───────────────────────────────────────────────────────────

/** The tree's tiers in art units (x from the centre line, y from the art's
 *  top): [top, bottom, half width], bottom tier first so each upper skirt
 *  lies over the tier below. Each side runs as a quadratic from the tip
 *  (0, top) via (0.35·hw, top + 0.55·H) to (hw, bottom). The canvas hangs
 *  the tree's garland on these. */
export const TREE_TIERS: readonly (readonly [number, number, number])[] = [
  [80, 122, 38],
  [62, 104, 32],
  [44, 85, 26],
  [27, 65, 19],
  [11, 44, 12],
];

/** The town-square tree, unlit (branches only; its lights and star glow are
 *  drawn on the canvas), at the TREE_BOX size. */
export const TREE_ART: BlockArt = lazyArt(TREE_BOX.w, TREE_BOX.bottom - TREE_BOX.top, () => {
  const w = TREE_BOX.w;
  const h = TREE_BOX.bottom - TREE_BOX.top;
  const cx = w / 2;
  const defs =
    lin("tr-f", 0, 0, 1, 0, [
      [0, C.leafDark],
      [0.55, C.leaf],
      [1, "#2E4A3A"],
    ]) +
    lin("tr-s", 0, 0, 0, 1, [
      [0, C.ink, 0.5],
      [0.45, C.ink, 0],
    ]) +
    lin("tr-p", 0, 0, 1, 0, [
      [0, "#2A2131"],
      [0.6, "#3D3245"],
      [1, "#56485F"],
    ]);
  let body = "";
  for (const [top, bot, hw] of TREE_TIERS) {
    const n = Math.max(3, Math.round(hw / 6));
    const step = (2 * hw) / n;
    let d = `M${f(cx)} ${f(top)}Q${f(cx - hw * 0.35)} ${f(top + (bot - top) * 0.55)} ${f(cx - hw)} ${f(bot)}`;
    for (let i = 0; i < n; i++) {
      const x0 = cx - hw + i * step;
      d += `Q${f(x0 + step / 2)} ${f(bot - 4.5)} ${f(x0 + step)} ${f(bot)}`;
    }
    d += `Q${f(cx + hw * 0.35)} ${f(top + (bot - top) * 0.55)} ${f(cx)} ${f(top)}z`;
    // Moonlit right edge of the tier, and needle tufts on its lit side.
    const rim = `M${f(cx + 1)} ${f(top + 1)}Q${f(cx + hw * 0.35)} ${f(top + (bot - top) * 0.55)} ${f(cx + hw)} ${f(bot)}`;
    // Lit scallops on the moon side, and branch lines out from the trunk.
    let skirt = "";
    for (let i = 0; i < n; i++) {
      const x0 = cx - hw + i * step;
      if (x0 + step / 2 > cx) skirt += `M${f(x0)} ${f(bot)}Q${f(x0 + step / 2)} ${f(bot - 4.5)} ${f(x0 + step)} ${f(bot)}`;
    }
    let darkB = "";
    let litB = "";
    for (const k of [0.3, 0.62]) {
      const y0 = top + (bot - top) * k;
      const dy = (bot - top) * 0.28;
      darkB += `M${f(cx - 1)} ${f(y0)}q${f(-hw * 0.3)} ${f(dy * 0.5)} ${f(-hw * 0.62)} ${f(dy)}`;
      litB += `M${f(cx + 1)} ${f(y0)}q${f(hw * 0.3)} ${f(dy * 0.5)} ${f(hw * 0.62)} ${f(dy)}`;
    }
    body +=
      `<path d="${d}" fill="url(#tr-f)"/>` +
      `<path d="${d}" fill="url(#tr-s)"/>` +
      `<path d="${darkB}" stroke="${C.leafDark}" stroke-opacity=".5" stroke-width="1"/>` +
      `<path d="${litB}" stroke="#4A6E58" stroke-opacity=".32" stroke-width=".9"/>` +
      `<path d="${skirt}" stroke="#527A63" stroke-opacity=".6" stroke-width=".9"/>` +
      `<path d="${rim}" stroke="#58806A" stroke-opacity=".55" stroke-width="1.1"/>`;
  }
  // Trunk, stone planter, unlit star topper.
  const star = Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 ? 2.7 : 6.4;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    return `${f(cx + r * Math.cos(a))} ${f(7.4 + r * Math.sin(a))}`;
  }).join("L");
  const head =
    `<rect x="${f(cx - 4)}" y="118" width="8" height="12" fill="#3A2A2E"/>` +
    `<rect x="${f(cx + 1.5)}" y="118" width="2.5" height="12" fill="#4D3A3E"/>`;
  const planter =
    `<path d="M${f(cx - 21)} 127H${f(cx + 21)}L${f(cx + 19)} ${f(h)}H${f(cx - 19)}z" fill="url(#tr-p)"/>` +
    `<path d="M${f(cx - 22)} 126.4H${f(cx + 22)}" stroke="${C.trimLit}" stroke-width="1.4"/>` +
    `<path d="M${f(cx - 8)} 128V${f(h)}M${f(cx + 7)} 128V${f(h)}M${f(cx - 20)} 132.5H${f(cx + 20)}" stroke="${C.ink}" stroke-opacity=".35" stroke-width=".7"/>`;
  const topper =
    `<path d="M${star}z" fill="#6E5B3E" stroke="#9C8458" stroke-width=".7" stroke-linejoin="round"/>` +
    `<path d="M${f(cx)} 1V7.4L${f(cx + 6)} 5.4" stroke="#C2A56A" stroke-opacity=".5" stroke-width=".6"/>`;
  return svg(w, h, defs, head + body + planter + topper);
});

// ─── Street (ground layer) ───────────────────────────────────────────────

/** Stage y of the street art's top edge: it fills 660-900 behind the
 *  houses. The yards fade in over the skyline's foot under a low ground
 *  mist (so the town never ends on a hard line), then a low back fence,
 *  the front walk at 800, the lawn under the signs, the curb and the street. */
export const STREET_TOP = 660;

export const STREET_ART: BlockArt = lazyArt(1600, 900 - STREET_TOP, () => {
  const w = 1600;
  const h = 900 - STREET_TOP;
  const walk = 800 - STREET_TOP;
  const curb = 884 - STREET_TOP;
  const defs =
    lin("st-y", 0, 0, 0, 1, [
      [0, "#1D1528", 0],
      [0.2, "#1D1528"],
      [0.55, "#191224"],
      [1, "#150F1F"],
    ]) +
    lin("st-c", 0, 0, 0, 1, [
      [0, "#6E5C80"],
      [0.3, "#4A3B55"],
      [1, "#2A2034"],
    ]) +
    lin("st-a", 0, 0, 0, 1, [
      [0, "#1B1426"],
      [1, "#120C1A"],
    ]) +
    lin("st-w", 0, 0, 0, 1, [
      [0, "#3A2F48"],
      [1, "#241B2F"],
    ]) +
    `<pattern id="st-fr" width="23" height="9" patternUnits="userSpaceOnUse"><circle cx="3" cy="2" r=".6" fill="${C.moonCool}" fill-opacity=".09"/><circle cx="14" cy="6.5" r=".5" fill="${C.moonCool}" fill-opacity=".07"/></pattern>` +
    lin("st-m", 0, 0, 0, 1, [
      [0, "#8C7BB0", 0],
      [0.5, "#8C7BB0", 0.09],
      [1, "#8C7BB0", 0],
    ]) +
    `<pattern id="st-fn" width="9" height="12" patternUnits="userSpaceOnUse" y="32"><rect width="8" height="12" fill="#1D1528"/><rect x="7" width="1" height="12" fill="#2A2039"/></pattern>`;
  const body =
    `<rect width="${w}" height="${f(walk)}" fill="url(#st-y)"/>` +
    `<rect y="32" width="${w}" height="12" fill="url(#st-fn)" fill-opacity=".45"/>` +
    `<path d="M0 32.5H${w}" stroke="#2C2239" stroke-width="1"/>` +
    `<rect y="4" width="${w}" height="36" fill="url(#st-m)"/>` +
    `<rect y="${f(walk)}" width="${w}" height="${f(curb - walk)}" fill="#17101F"/>` +
    `<rect width="${w}" height="${f(curb)}" fill="url(#st-fr)"/>` +
    `<rect y="${f(walk)}" width="${w}" height="5" fill="url(#st-w)"/>` +
    `<path d="M0 ${f(walk + 0.5)}H${w}" stroke="${C.trimLit}" stroke-opacity=".5" stroke-width="1"/>` +
    `<rect y="${f(curb)}" width="${w}" height="4" fill="url(#st-c)"/>` +
    `<rect y="${f(curb + 4)}" width="${w}" height="${f(h - curb - 4)}" fill="url(#st-a)"/>` +
    `<path d="M0 ${f(curb + 4.6)}H${w}" stroke="${C.ink}" stroke-opacity=".6" stroke-width="1"/>`;
  return svg(w, h, defs, body);
});

// ─── Sky ─────────────────────────────────────────────────────────────────

/** Where the moon sits on every sky (stage units): high in the gap of sky
 *  the lobby and between-games screens leave open (between their panels and
 *  the QR), and above the winner's name, left of its cards. Behind the shared
 *  panel (question, reveal, standings, board) it is fully covered, never
 *  half: its disc starts below the panel's top edge (y 36). */
export const MOON = { x: 950, y: 76, r: 34 } as const;

interface Star {
  x: number;
  y: number;
  r: number;
  o: number;
  cool: boolean;
}

/** One fixed field; each sky shows a prefix of it, so stars never jump. */
let starField: Star[] | null = null;
function stars(): Star[] {
  starField ??= makeStars();
  return starField;
}
function makeStars(): Star[] {
  const rnd = prng(1202);
  const out: Star[] = [];
  while (out.length < 230) {
    const x = rnd() * 1600;
    const y = Math.pow(rnd(), 1.35) * 600;
    const r = 0.45 + Math.pow(rnd(), 3) * 1.3;
    const o = 0.35 + rnd() * 0.6;
    const cool = rnd() < 0.35;
    if (Math.hypot(x - MOON.x, y - MOON.y) < MOON.r * 3.2) continue;
    out.push({ x, y, r, o, cool });
  }
  return out;
}

const SKY_LOOK: Record<
  BlockSky,
  { stops: [number, string][]; stars: number; starFade: number; glow: string; glowA: number; halo: number; band: number }
> = {
  dusk: {
    stops: [
      [0, "#16122E"],
      [0.36, "#2A1A40"],
      [0.6, "#5A2C55"],
      [0.72, "#8A445A"],
      [0.84, "#B8604F"],
      [1, "#D27E52"],
    ],
    stars: 70,
    starFade: 0.7,
    glow: "#F09A5E",
    glowA: 0.62,
    halo: 0.32,
    band: 0,
  },
  night: {
    stops: [
      [0, "#0F0C24"],
      [0.45, "#1E1436"],
      [0.75, "#33204A"],
      [1, "#4A2A52"],
    ],
    stars: 150,
    starFade: 0.9,
    glow: "#8A4A6A",
    glowA: 0.28,
    halo: 0.42,
    band: 0.05,
  },
  deep: {
    stops: [
      [0, "#0C0918"],
      [0.5, "#160F2A"],
      [0.8, "#24173A"],
      [1, "#33204A"],
    ],
    stars: 230,
    starFade: 1,
    glow: "#5A3466",
    glowA: 0.22,
    halo: 0.48,
    band: 0.1,
  },
};

function skyArt(kind: BlockSky): BlockArt {
  const k = SKY_LOOK[kind];
  const p = `sk${kind}`;
  const defs =
    lin(`${p}-g`, 0, 0, 0, 1, k.stops) +
    rad(`${p}-h`, 0.5, 0.5, 0.5, [
      [0, C.moon, k.halo],
      [0.18, "#C9B8D8", k.halo * 0.45],
      [0.5, "#8C78B0", k.halo * 0.12],
      [1, "#8C78B0", 0],
    ]) +
    rad(`${p}-m`, 0.62, 0.36, 0.7, [
      [0, "#FFF6E2"],
      [0.6, C.moon],
      [1, "#CDBBA0"],
    ]) +
    rad(`${p}-w`, 0.5, 1, 0.75, [
      [0, k.glow, k.glowA],
      [0.5, k.glow, k.glowA * 0.35],
      [1, k.glow, 0],
    ]) +
    rad(`${p}-s`, 0.5, 0.5, 0.5, [
      [0, "#FFF4DE", 0.9],
      [0.3, "#E8DDF4", 0.25],
      [1, "#E8DDF4", 0],
    ]) +
    rad(`${p}-c`, 0.6, 0.45, 0.55, [
      [0, "#8C7BB0", 0.22],
      [0.5, "#5E4C7A", 0.1],
      [1, "#5E4C7A", 0],
    ]) +
    rad(`${p}-mm`, 0.5, 0.5, 0.5, [
      [0, "#A8977E", 0.55],
      [1, "#A8977E", 0],
    ]) +
    rad(`${p}-b`, 0.5, 0.5, 0.5, [
      [0, "#B6A8D8", k.band],
      [1, "#B6A8D8", 0],
    ]);

  let body = `<rect width="1600" height="900" fill="url(#${p}-g)"/>`;
  // Last light on the far horizon (west, away from the moon).
  body += `<ellipse cx="420" cy="760" rx="1100" ry="420" fill="url(#${p}-w)"/>`;
  // A faint milky band on the deeper nights.
  if (k.band > 0) body += `<ellipse cx="760" cy="230" rx="820" ry="110" transform="rotate(-14 760 230)" fill="url(#${p}-b)"/>`;
  // Stars.
  let dots = "";
  stars().slice(0, k.stars).forEach((s, i) => {
    const o = s.o * k.starFade * (1 - (s.y / 600) * 0.45);
    dots += `<circle cx="${f(s.x)}" cy="${f(s.y)}" r="${f(s.r)}" fill="${s.cool ? "#DCDDF6" : "#F7EDD6"}" fill-opacity="${f(o)}"/>`;
    if (s.r > 1.25 || i % 37 === 0) dots += `<circle cx="${f(s.x)}" cy="${f(s.y)}" r="${f(s.r * 5)}" fill="url(#${p}-s)" opacity="${f(o * 0.7)}"/>`;
  });
  body += dots;
  // Thin clouds, lit from the moon side.
  body +=
    `<ellipse cx="1210" cy="292" rx="340" ry="30" fill="url(#${p}-c)"/>` +
    `<ellipse cx="1330" cy="322" rx="220" ry="18" fill="url(#${p}-c)" opacity=".7"/>` +
    `<ellipse cx="330" cy="200" rx="300" ry="26" fill="url(#${p}-c)" opacity=".5"/>`;
  // The moon: halo, disc lit from the upper right, soft maria.
  const { x, y, r } = MOON;
  body +=
    `<circle cx="${x}" cy="${y}" r="${r * 8}" fill="url(#${p}-h)"/>` +
    `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#${p}-m)"/>` +
    `<ellipse cx="${f(x - 8)}" cy="${f(y - 5)}" rx="15" ry="11" fill="url(#${p}-mm)"/>` +
    `<ellipse cx="${f(x + 7)}" cy="${f(y + 10)}" rx="12" ry="8" fill="url(#${p}-mm)" opacity=".8"/>` +
    `<ellipse cx="${f(x - 15)}" cy="${f(y + 13)}" rx="8" ry="6" fill="url(#${p}-mm)" opacity=".6"/>` +
    `<path d="M${f(x - r * 0.2)} ${f(y - r * 0.98)}A${r} ${r} 0 0 1 ${f(x + r * 0.98)} ${f(y + r * 0.2)}" stroke="#FFFBEE" stroke-opacity=".5" stroke-width="1.2"/>`;
  return svg(1600, 900, defs, body);
}

/** The sky per night (1600x900; gradient, moon and stars baked in). The moon
 *  and the stars share places across the three, so crossfades are calm. */
export const SKY_ART: Record<BlockSky, BlockArt> = {
  dusk: lazyArt(1600, 900, () => skyArt("dusk")),
  night: lazyArt(1600, 900, () => skyArt("night")),
  deep: lazyArt(1600, 900, () => skyArt("deep")),
};

// ─── Far skyline ─────────────────────────────────────────────────────────

/** The far town in silhouette (1600x300): grain elevator, steeple, water
 *  tower, low rooftops and oaks, tiny far windows. Its bottom edge sits at
 *  stage y 680, behind the houses. No names or brands anywhere. */
export const SKYLINE_ART: BlockArt = lazyArt(1600, 300, () => {
  const W = 1600;
  const H = 300;
  const rnd = prng(77);
  const S = "#1A1227"; // near silhouette
  const S2 = "#231934"; // far silhouette
  const LIT = "#3E3258"; // moonlit faces
  const EDGE = "#5C4C80"; // moonlit edges
  const defs =
    lin("sl-f", 0, 0, 0, 1, [
      [0, "#2C2040"],
      [1, "#1E1530"],
    ]) +
    lin("sl-n", 0, 0, 0, 1, [
      [0, S],
      [1, "#1C1427"],
    ]) +
    lin("sl-gd", 0, 0, 0, 1, [
      [0, "#1C1427", 0],
      [0.6, "#1C1427"],
    ]) +
    lin("sl-cy", 0, 0, 1, 0, [
      [0, "#150E21"],
      [0.55, "#221934"],
      [0.85, LIT],
      [1, EDGE],
    ]) +
    lin("sl-hz", 0, 0, 0, 1, [
      [0, "#3A2A52", 0],
      [1, "#3A2A52", 0.35],
    ]) +
    rad("sl-g", 0.5, 0.5, 0.5, [
      [0, C.warm, 0.5],
      [1, C.warm, 0],
    ]) +
    rad("sl-r", 0.5, 0.5, 0.5, [
      [0, "#FF5A5A", 0.7],
      [1, "#FF5A5A", 0],
    ]);

  let far = "";
  let near = "";
  let lights = "";
  const win = (x: number, y: number, glow = false) => {
    lights += `<rect x="${f(x)}" y="${f(y)}" width="2.4" height="2" fill="${C.warm}" fill-opacity="${f(0.55 + rnd() * 0.4)}"/>`;
    if (glow) lights += `<circle cx="${f(x + 1.2)}" cy="${f(y + 1)}" r="7" fill="url(#sl-g)"/>`;
  };

  // Far ridge with a fringe of small trees.
  let ridge = `M0 ${H}V252`;
  for (let x = 0; x <= W; x += 40) ridge += `L${x} ${f(246 + Math.sin(x / 130) * 6 + Math.sin(x / 47) * 2)}`;
  ridge += `V${H}z`;
  far += `<path d="${ridge}" fill="url(#sl-f)"/>`;
  for (let x = 10; x < W; x += 18 + rnd() * 30) {
    const r = 5 + rnd() * 7;
    far += `<ellipse cx="${f(x)}" cy="${f(248 + Math.sin(x / 130) * 6)}" rx="${f(r * 1.4)}" ry="${f(r)}" fill="#2A1F3D"/>`;
  }

  // Low rooftops along the near ground (a gable here and there).
  const roofs: [number, number, number][] = [];
  for (let x = -10; x < W; ) {
    const bw = 34 + rnd() * 50;
    const bh = 14 + rnd() * 20;
    roofs.push([x, bw, bh]);
    x += bw + 4 + rnd() * 26;
  }
  for (const [x, bw, bh] of roofs) {
    const top = 282 - bh;
    const gab = rnd() < 0.55;
    near += gab
      ? `<path d="M${f(x)} ${H}V${f(top + 6)}L${f(x + bw / 2)} ${f(top - 4)}L${f(x + bw)} ${f(top + 6)}V${H}z" fill="url(#sl-n)"/><path d="M${f(x + bw / 2)} ${f(top - 4)}L${f(x + bw)} ${f(top + 6)}V${f(top + 16)}" stroke="${EDGE}" stroke-opacity=".5" stroke-width="1"/>`
      : `<rect x="${f(x)}" y="${f(top)}" width="${f(bw)}" height="${f(H - top)}" fill="url(#sl-n)"/><path d="M${f(x)} ${f(top)}H${f(x + bw)}V${f(top + 10)}" stroke="${EDGE}" stroke-opacity=".45" stroke-width="1"/>`;
    if (rnd() < 0.6) win(x + bw * (0.2 + rnd() * 0.5), top + 8 + rnd() * 6, rnd() < 0.3);
    if (rnd() < 0.3) win(x + bw * (0.6 + rnd() * 0.25), top + 9 + rnd() * 5);
  }

  // Grain elevator: four silos and a headhouse with a cupola.
  let elev = "";
  for (let i = 0; i < 4; i++) {
    const x = 150 + i * 30;
    elev +=
      `<rect x="${x}" y="118" width="28" height="182" fill="url(#sl-cy)"/>` +
      `<path d="M${x} 118Q${x + 14} 106 ${x + 28} 118z" fill="url(#sl-cy)"/>` +
      `<path d="M${x} 150H${x + 28}M${x} 190H${x + 28}M${x} 230H${x + 28}" stroke="#0F0A18" stroke-opacity=".5" stroke-width="1"/>`;
  }
  elev +=
    `<rect x="268" y="66" width="38" height="234" fill="url(#sl-cy)"/>` +
    `<rect x="276" y="50" width="22" height="16" fill="url(#sl-cy)"/>` +
    `<path d="M273 50L287 40L301 50z" fill="${S}"/>` +
    `<path d="M287 40L301 50M306 66V300M298 50V66" stroke="${EDGE}" stroke-opacity=".7" stroke-width="1"/>` +
    `<path d="M150 116L268 76" stroke="${S}" stroke-width="5"/>` +
    `<path d="M150 113.5L268 73.5" stroke="${EDGE}" stroke-opacity=".35" stroke-width="1"/>` +
    `<circle cx="287" cy="37" r="8" fill="url(#sl-r)"/><circle cx="287" cy="37" r="1.4" fill="#FF8A80"/>`;
  win(282, 96, true);
  win(290, 140);

  // Church with a steeple.
  const church =
    `<path d="M470 300V214L506 186L542 214V300z" fill="url(#sl-n)"/>` +
    `<path d="M506 186L542 214V300" stroke="${EDGE}" stroke-opacity=".55" stroke-width="1"/>` +
    `<rect x="526" y="150" width="26" height="150" fill="url(#sl-cy)"/>` +
    `<rect x="530" y="128" width="18" height="22" fill="url(#sl-cy)"/>` +
    `<path d="M530 128L539 64L548 128z" fill="${S}"/>` +
    `<path d="M539 64L548 128" stroke="${EDGE}" stroke-opacity=".7" stroke-width="1"/>` +
    `<path d="M539 64V48M534 54H544" stroke="${LIT}" stroke-width="1.6"/>` +
    `<path d="M535 140a4 5 0 0 1 8 0v6h-8z" fill="${C.warm}" fill-opacity=".55"/>` +
    `<path d="M486 248a5 6 0 0 1 10 0v14h-10zM514 248a5 6 0 0 1 10 0v14h-10z" fill="${C.warm}" fill-opacity=".5"/>` +
    `<circle cx="539" cy="140" r="14" fill="url(#sl-g)"/>`;

  // Water tower: tank on four legs with bracing, a catwalk and a red light.
  const tx = 1180;
  const tower =
    `<path d="M${tx - 34} 140L${tx - 44} 300M${tx + 34} 140L${tx + 44} 300M${tx - 12} 140L${tx - 15} 300M${tx + 12} 140L${tx + 15} 300" stroke="${S}" stroke-width="3"/>` +
    `<path d="M${tx + 34} 140L${tx + 44} 300" stroke="${EDGE}" stroke-opacity=".5" stroke-width="1"/>` +
    `<path d="M${tx - 37} 180L${tx + 37} 220M${tx + 37} 180L${tx - 37} 220M${tx - 40} 220L${tx + 40} 260M${tx + 40} 220L${tx - 40} 260M${tx - 37} 180H${tx + 37}M${tx - 40} 220H${tx + 40}M${tx - 42} 260H${tx + 42}" stroke="${S}" stroke-width="1.4"/>` +
    `<path d="M${tx - 44} 96Q${tx} 86 ${tx + 44} 96V134Q${tx} 146 ${tx - 44} 134z" fill="url(#sl-cy)"/>` +
    `<path d="M${tx - 46} 96L${tx} 70L${tx + 46} 96Q${tx} 88 ${tx - 46} 96z" fill="${S}"/>` +
    `<path d="M${tx} 70L${tx + 46} 96" stroke="${EDGE}" stroke-opacity=".75" stroke-width="1.2"/>` +
    `<path d="M${tx - 48} 134Q${tx} 147 ${tx + 48} 134" stroke="${LIT}" stroke-width="1.6"/>` +
    `<path d="M${tx} 70V62" stroke="${S}" stroke-width="2"/>` +
    `<circle cx="${tx}" cy="60" r="9" fill="url(#sl-r)"/><circle cx="${tx}" cy="60" r="1.5" fill="#FF8A80"/>`;

  // Oaks between the buildings, and two utility poles with sagging wires.
  let oaks = "";
  for (const [x, r] of [
    [80, 26],
    [400, 30],
    [660, 24],
    [860, 32],
    [1010, 26],
    [1320, 30],
    [1480, 24],
  ] as const) {
    oaks +=
      `<ellipse cx="${x}" cy="${f(276 - r * 0.4)}" rx="${f(r * 1.6)}" ry="${r}" fill="${S}"/>` +
      `<path d="M${f(x + r * 0.3)} ${f(276 - r * 1.38)}a${f(r * 1.6)} ${r} 0 0 1 ${f(r * 1.25)} ${f(r * 0.66)}" stroke="${EDGE}" stroke-opacity=".4" stroke-width="1"/>`;
  }
  const poles =
    `<path d="M760 300V206M1420 300V212M748 214H772M1408 220H1432" stroke="${S}" stroke-width="2.4"/>` +
    `<path d="M750 214Q1090 252 1410 220M770 214Q1095 258 1430 220M0 222Q380 256 750 214" stroke="${S}" stroke-opacity=".9" stroke-width=".9"/>`;

  // A little haze on the ground line, then the near ground.
  const ground =
    `<rect y="200" width="${W}" height="100" fill="url(#sl-hz)"/>` +
    `<rect y="262" width="${W}" height="38" fill="url(#sl-gd)"/>`;

  const body = far + elev + church + tower + oaks + poles + near + ground + lights;
  return svg(W, H, defs, body);
});

// ─── New Year's marquee ──────────────────────────────────────────────────

/** Where the "Countdown to YYYY" text goes on NEW_YEAR_SIGN_ART (art px). */
export const NEW_YEAR_SIGN_TEXT = { x: 28, y: 24, w: 304, h: 42 } as const;

/** A lit marquee board on two posts; the text is drawn on top. */
export const NEW_YEAR_SIGN_ART: BlockArt = lazyArt(360, 118, () => {
  const w = 360;
  const h = 118;
  const bx = 4;
  const by = 4;
  const bw = w - 8;
  const bh = 82;
  const defs =
    lin("ny-fr", 0, 0, 1, 1, [
      [0, "#5A4226"],
      [0.6, "#7A5C34"],
      [1, "#A8844A"],
    ]) +
    lin("ny-in", 0, 0, 0, 1, [
      [0, "#1E1430"],
      [1, "#150E22"],
    ]) +
    rad("ny-g", 0.5, 0.5, 0.5, [
      [0, "#FFE9B8", 0.9],
      [0.35, C.warm, 0.4],
      [1, C.warm, 0],
    ]) +
    rad("ny-wash", 0.5, 0.5, 0.5, [
      [0, "#FFD98A", 0.25],
      [1, "#FFD98A", 0],
    ]) +
    lin("ny-p", 0, 0, 1, 0, [
      [0, C.trimDark],
      [0.7, C.trim],
      [1, C.trimLit],
    ]);
  // Bulbs every ~15 units round the frame's centre line.
  const inset = 8;
  const x0 = bx + inset;
  const y0 = by + inset;
  const x1 = bx + bw - inset;
  const y1 = by + bh - inset;
  const pts: Pt[] = [];
  const nx = Math.round((x1 - x0) / 15);
  const ny = Math.round((y1 - y0) / 15);
  for (let i = 0; i < nx; i++) pts.push({ x: x0 + ((x1 - x0) * i) / nx, y: y0 });
  for (let i = 0; i < ny; i++) pts.push({ x: x1, y: y0 + ((y1 - y0) * i) / ny });
  for (let i = 0; i < nx; i++) pts.push({ x: x1 - ((x1 - x0) * i) / nx, y: y1 });
  for (let i = 0; i < ny; i++) pts.push({ x: x0, y: y1 - ((y1 - y0) * i) / ny });
  const bulbs = pts
    .map((p) => `<circle cx="${f(p.x)}" cy="${f(p.y)}" r="7" fill="url(#ny-g)"/><circle cx="${f(p.x)}" cy="${f(p.y)}" r="1.9" fill="#FFF4DA"/>`)
    .join("");
  const t = NEW_YEAR_SIGN_TEXT;
  const body =
    `<ellipse cx="${w / 2}" cy="${by + bh / 2 + 4}" rx="${w / 2 - 4}" ry="${bh / 2 + 6}" fill="url(#ny-wash)"/>` +
    `<rect x="70" y="${by + bh - 2}" width="6" height="${h - by - bh + 2}" fill="url(#ny-p)"/>` +
    `<rect x="${w - 76}" y="${by + bh - 2}" width="6" height="${h - by - bh + 2}" fill="url(#ny-p)"/>` +
    `<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="6" fill="url(#ny-fr)"/>` +
    `<path d="M${bx + 6} ${by + 0.6}H${bx + bw - 6}a5.4 5.4 0 0 1 5.4 5.4V${by + bh - 6}" stroke="#E0BC78" stroke-opacity=".6" stroke-width="1.1"/>` +
    `<rect x="${t.x - 10}" y="${t.y - 6}" width="${t.w + 20}" height="${t.h + 12}" rx="3" fill="url(#ny-in)" stroke="#3A2A20" stroke-width="1.2"/>` +
    bulbs;
  return svg(w, h, defs, body);
});

// ─── Bulbs and glows ─────────────────────────────────────────────────────

/** Every colour a bulb or glow is pre-drawn in: the player palette, plus
 *  warm white and gold (the leader and the winner). */
export const BULB_COLORS: readonly string[] = [...PLAYER_PALETTE, "#FFE9B8", "#FFD98A"];

/** A soft round glow (64x64), brightest at the centre, gone at the edge. */
export function glowArt(hex: string): BlockArt {
  checkHex(hex);
  const id = `gl${key(hex)}`;
  const defs = rad(id, 0.5, 0.5, 0.5, [
    [0, mix(hex, "#FFFFFF", 0.35), 0.95],
    [0.12, hex, 0.75],
    [0.35, hex, 0.32],
    [0.65, hex, 0.09],
    [1, hex, 0],
  ]);
  return svg(64, 64, defs, `<circle cx="32" cy="32" r="32" fill="url(#${id})"/>`);
}

/** A C9 bulb (14x20): socket on top, the glass pointing down. The socket's
 *  top centre (7, 0) sits on the wire. Lit glows from a hot core; unlit is
 *  dark coloured glass that still catches the moon. */
export function bulbArt(hex: string, lit: boolean): BlockArt {
  checkHex(hex);
  const id = `bu${key(hex)}${lit ? "l" : "u"}`;
  const glass = lit
    ? rad(`${id}-g`, 0.5, 0.48, 0.62, [
        [0, mix(hex, "#FFFFFF", 0.75)],
        [0.4, mix(hex, "#FFFFFF", 0.28)],
        [1, hex],
      ])
    : rad(`${id}-g`, 0.62, 0.35, 0.75, [
        [0, mix(hex, C.ink, 0.35)],
        [1, mix(hex, C.ink, 0.72)],
      ]);
  const sock = lin(`${id}-s`, 0, 0, 1, 0, [
    [0, "#1E2A22"],
    [0.65, "#2F4134"],
    [1, "#4E6B56"],
  ]);
  const shape = "M7 19.6C4.6 17.2 2.6 13.6 2.9 10.2C3.1 7.9 4.6 6.6 7 6.6C9.4 6.6 10.9 7.9 11.1 10.2C11.4 13.6 9.4 17.2 7 19.6Z";
  const body =
    `<path d="${shape}" fill="url(#${id}-g)"/>` +
    `<path d="M9.1 9.2C9.9 10.6 9.9 12.6 9.2 14.4" stroke="#FFFFFF" stroke-opacity="${lit ? ".7" : ".28"}" stroke-width="1.1" stroke-linecap="round"/>` +
    (lit ? "" : `<path d="${shape}" stroke="${mix(hex, C.ink, 0.5)}" stroke-width=".6"/>`) +
    `<rect x="4.3" y=".4" width="5.4" height="7" rx="1.2" fill="url(#${id}-s)"/>` +
    `<path d="M4.3 2.8H9.7M4.3 5H9.7" stroke="${C.ink}" stroke-opacity=".45" stroke-width=".6"/>`;
  return svg(14, 20, glass + sock, body);
}
