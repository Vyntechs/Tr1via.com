// December · Light the Block on the player's phone: the pure rules for
// "your strand" (no drawing, no React).
//
//   isDecemberPhone  does this theme dress the phone as the block?
//   phoneStrandMood  the strand's mood for a question or locked screen
//   phoneStrandCopy  the line (and lobby headline) beside the strand
//   phoneGameSky     the TV's sky for the game the room is in
//   strandLayout     where the wire, the 7 bulbs and the plug go
//   phoneFieldCss    the night-street background rule
//
// The phone strand uses the multicolour C9 set, never the player's colour:
// the phone's player id is not the TV's key (by design), so a colour would
// not match the strand on the TV. Nothing here downloads anything.

import type { ThemeKey } from "@/lib/theme/tokens";
import type { RowMood } from "@/lib/experience/shared/playerRow";
import type { PhoneCategoryBarLook } from "@/lib/experience/november/phone";
import { skyFor, type BlockSky } from "./lights";

export type { BlockSky };

/** December dresses the player phone as the block; every other month is untouched. */
export function isDecemberPhone(themeKey: ThemeKey | undefined): boolean {
  return themeKey === "december";
}

/** The phone's moods: the row's five, plus "arrive" (the lobby's lights come on). */
export type StrandMood = RowMood | "arrive";

export const STRAND_MOODS: readonly StrandMood[] = ["arrive", "waiting", "lit", "blaze", "smoke", "toppled"];

/**
 * Question and locked screens: the lights come on the moment the server says
 * yes. A slow or unconfirmed send keeps the strand waiting; "unplugged" waits
 * for the reveal (the TV's answers can lag a few seconds).
 */
export function phoneStrandMood(sendState: string | undefined | null): RowMood {
  return sendState === "locked" ? "lit" : "waiting";
}

/** Question, locked and wrong-answer screens: the sky the TV shows for that
 *  game (night in game 1, deep in game 2). No room = game 1. */
export function phoneGameSky(gameNo: number | null | undefined): BlockSky {
  return skyFor({ moment: "question", gameNo: gameNo === 2 ? 2 : gameNo === 1 ? 1 : null, gameStarted: true });
}

// ── Copy ───────────────────────────────────────────────────────────────────

export type StrandCopyScreen = "lobby" | "question" | "locked" | "reveal" | "between-games" | "finale" | "winner-card";

const LOBBY_HEAD = "Your lights are up on the block.";
const LOBBY_LINE = "Find your name on the block.";
const WON_LINE = "Your house is the brightest on the block.";

const MOOD_LINE: Record<StrandMood, string> = {
  arrive: LOBBY_HEAD,
  waiting: LOBBY_HEAD,
  lit: "Your lights are on.",
  blaze: "Your strand is chasing on the TV.",
  smoke: "A bulb blew. Swap it next question.",
  toppled: "Plug in next question.",
};

/** The words beside the strand. Players are individuals: never "team", and
 *  never a colour (the phone can't know the TV strand's colour). */
export function phoneStrandCopy(screen: StrandCopyScreen, mood: StrandMood, opts: { won: boolean }): { head?: string; line: string } {
  if (screen === "lobby") return { head: LOBBY_HEAD, line: LOBBY_LINE };
  if (screen === "between-games") return { line: "Game 2 lights up soon." };
  if ((screen === "finale" || screen === "winner-card") && opts.won) return { line: WON_LINE };
  return { line: MOOD_LINE[mood] ?? LOBBY_HEAD };
}

// ── Look ───────────────────────────────────────────────────────────────────

/** The December phone palette (plum-night paper, warm cream ink, bulb red,
 *  bulb gold) and the dark street panels the cards sit on. */
export const DEC_PHONE = {
  paper: "#160F22",
  ink: "#F7EDDF",
  accent: "#FF5B4A",
  pop: "#FFC857",
  /** Cards on the street: the paper at 84% / 92%. */
  panel: "rgba(22,15,34,.84)",
  panelStrong: "rgba(22,15,34,.92)",
  line: "rgba(247,237,223,.16)",
  /** The picked answer: a solid deep bulb red, so cream reads at 6:1+. */
  picked: "#A8281D",
} as const;

/** The category bar on December: a dark street panel, not a bright band. */
export function decemberCategoryBar(): PhoneCategoryBarLook {
  return {
    background: DEC_PHONE.panelStrong,
    ink: DEC_PHONE.ink,
    eyebrow: DEC_PHONE.accent,
    tagColor: DEC_PHONE.pop,
    tagInk: DEC_PHONE.paper,
    borderBottom: "1px solid rgba(247,237,223,.08)",
  };
}

// ── The strand ─────────────────────────────────────────────────────────────

/** The multicolour C9 set, in order along the wire. */
export const STRAND_COLORS = ["#FF5B4A", "#FFC857", "#4FD18B", "#5BB8FF", "#FF8AD8"] as const;
/** The winner's strand: gold and warm white. */
export const WINNER_COLORS = ["#FFC857", "#FFE9B8"] as const;
export const STRAND_BULBS = 7;

export type StrandVariant = "strand" | "house";

export interface StrandBulb {
  /** Where the socket meets the wire (view units). */
  x: number;
  y: number;
  color: string;
  /** Bulb size against the 14x20 C9 glyph. */
  scale: number;
}

export interface StrandLayout {
  variant: StrandVariant;
  /** The box on screen, whole px. */
  width: number;
  height: number;
  viewW: number;
  viewH: number;
  wire: string;
  bulbs: StrandBulb[];
  /** The plug at the wire's right end (it hangs loose when unplugged). */
  plug: { x: number; y: number };
}

const VIEW: Record<StrandVariant, { w: number; h: number }> = {
  strand: { w: 140, h: 44 },
  house: { w: 120, h: 96 },
};

const r2 = (n: number) => Math.round(n * 100) / 100;

/** The sizes each screen draws the strand at (all fit a 375x667 phone). */
export const STRAND_SIZES = {
  lobby: { variant: "house", width: 76 },
  questionStrip: { variant: "strand", width: 120 },
  lockedStrip: { variant: "strand", width: 92 },
  reveal: { variant: "strand", width: 196 },
  betweenGames: { variant: "strand", width: 220 },
  finale: { variant: "strand", width: 196 },
  winnerCard: { variant: "strand", width: 168 },
} as const satisfies Record<string, { variant: StrandVariant; width: number }>;

/** Wire, bulbs and plug for a strand drawn `width` px wide. */
export function strandLayout(variant: StrandVariant, width: number, opts: { winner?: boolean } = {}): StrandLayout {
  const v = VIEW[variant] ?? VIEW.strand;
  const w = Number.isFinite(width) && width > 0 ? Math.round(width) : 0;
  const h = Math.round((w * v.h) / v.w);
  const colors: readonly string[] = opts.winner ? WINNER_COLORS : STRAND_COLORS;
  const bulbs: StrandBulb[] = [];
  let wire: string;
  let plug: { x: number; y: number };
  if (variant === "house") {
    // Along both roof slopes: eave (10,47) → peak (60,15) → eave (110,47).
    const a = { x: 10, y: 47 };
    const p = { x: 60, y: 15 };
    const b = { x: 110, y: 47 };
    wire = `M${a.x} ${a.y}L${p.x} ${p.y}L${b.x} ${b.y}`;
    for (let i = 0; i < STRAND_BULBS; i++) {
      const t = (i + 0.5) / STRAND_BULBS;
      const [from, to, u] = t < 0.5 ? [a, p, t * 2] : [p, b, (t - 0.5) * 2];
      bulbs.push({ x: r2(from.x + (to.x - from.x) * u), y: r2(from.y + (to.y - from.y) * u), color: colors[i % colors.length], scale: 0.78 });
    }
    plug = { x: b.x + 2, y: b.y + 3 };
  } else {
    // A gentle sag across the box: M3 6 Q70 22 137 6.
    const P0 = { x: 3, y: 6 };
    const C = { x: 70, y: 22 };
    const P1 = { x: 137, y: 6 };
    wire = `M${P0.x} ${P0.y}Q${C.x} ${C.y} ${P1.x} ${P1.y}`;
    for (let i = 0; i < STRAND_BULBS; i++) {
      const t = (i + 0.5) / STRAND_BULBS;
      const m = 1 - t;
      bulbs.push({
        x: r2(m * m * P0.x + 2 * m * t * C.x + t * t * P1.x),
        y: r2(m * m * P0.y + 2 * m * t * C.y + t * t * P1.y),
        color: colors[i % colors.length],
        scale: 1,
      });
    }
    plug = { x: P1.x, y: P1.y };
  }
  return { variant, width: w, height: h, viewW: v.w, viewH: v.h, wire, bulbs, plug };
}

// ── The night street behind the screen ────────────────────────────────────

const SKIES: readonly BlockSky[] = ["dusk", "night", "deep"];

/** Darkens the street where the text sits: strong under the header, lighter
 *  through the middle, strong again over the far town at the bottom. */
const VEIL =
  "linear-gradient(180deg, rgba(22,15,34,.74) 0%, rgba(22,15,34,.36) 30%, rgba(22,15,34,.32) 62%, rgba(22,15,34,.62) 86%, rgba(22,15,34,.78) 100%)";

/**
 * The CSS rule that paints a December phone screen (the element carrying
 * data-block-sky): veil, far skyline along the bottom, the sky behind. Only
 * inline pictures (data: URLs) are accepted, so a phone never downloads one.
 */
export function phoneFieldCss(sky: BlockSky, urls: { sky: string; skyline: string }): string {
  if (!SKIES.includes(sky)) throw new Error(`December phone: unknown sky ${JSON.stringify(sky)}`);
  for (const u of [urls.sky, urls.skyline]) {
    if (!u.startsWith("data:") || u.includes('"')) throw new Error("December phone: the street must be an inline picture");
  }
  return (
    `[data-block-sky="${sky}"]{` +
    `background-image:${VEIL},url("${urls.skyline}"),url("${urls.sky}");` +
    `background-size:100% 100%,auto 15%,cover;` +
    `background-position:center,center bottom,66% top;` +
    `background-repeat:no-repeat,repeat-x,no-repeat;}`
  );
}
