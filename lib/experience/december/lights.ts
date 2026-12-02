// December · Light the Block: the pure rules (no drawing, no React).
//
//   skyFor        which night the block is in (dusk → night → deep)
//   isNewYearWeek / newYearLabel   the Dec 26-31 countdown, from an injected clock
//   treeProgress  how much of the night's board has been played (0-1)
//   blockScene    the shared row's scene plus the block's own cues
//   bulbLevels    how bright each bulb on a strand is right now
//
// Like October and November it only READS what the TV already has. Nothing
// here calls Date.now or new Date(): the world passes the clock in.

import { rowScene, type RowAnswer, type RowMood, type RowPhase, type RowPlayer, type RowScene } from "@/lib/experience/shared/playerRow";
import { leaderKey } from "@/lib/experience/shared/scene";
import type { TVMoment, TVMomentKind } from "@/lib/experience/tvMoment";
import type { TVGame, TVQuestion } from "@/lib/hooks/useTVRoom";

// ── The sky ───────────────────────────────────────────────────────────────

export type BlockSky = "dusk" | "night" | "deep";

/**
 * Dusk in the lobby and on game 1's board before its first question; night
 * through game 1; deep for between games, game 2 and the winner.
 */
export function skyFor(input: { moment: TVMomentKind; gameNo: 1 | 2 | null; gameStarted: boolean }): BlockSky {
  const { moment, gameNo, gameStarted } = input;
  if (moment === "winner" || moment === "between-games") return "deep";
  if (gameNo === 2) return "deep";
  if (moment === "lobby") return "dusk";
  if (moment === "question" || moment === "reveal") return "night";
  return gameStarted ? "night" : "dusk";
}

// ── New Year week ─────────────────────────────────────────────────────────

const CHICAGO = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Chicago",
  year: "numeric",
  month: "numeric",
  day: "numeric",
});

function chicagoParts(now: Date): { year: number; month: number; day: number } {
  const p: Record<string, number> = {};
  for (const part of CHICAGO.formatToParts(now)) {
    if (part.type === "year" || part.type === "month" || part.type === "day") p[part.type] = Number(part.value);
  }
  return { year: p.year, month: p.month, day: p.day };
}

/** Dec 26 through Dec 31 in Chicago, whatever zone the TV's clock is set to. */
export function isNewYearWeek(now: Date): boolean {
  const { month, day } = chicagoParts(now);
  return month === 12 && day >= 26;
}

export function newYearLabel(now: Date): string {
  return `Countdown to ${chicagoParts(now).year + 1}`;
}

// ── The tree ──────────────────────────────────────────────────────────────

/**
 * Finished questions across all games over every game's board size
 * (categoryCount × questionCount, where questionCount is PER category), 0-1.
 * Not monotonic (undo and re-reveal clear finishedAt), so the world holds the
 * highest value it has seen.
 */
export function treeProgress(input: { games: readonly TVGame[]; questions: readonly TVQuestion[] }): number {
  let total = 0;
  for (const g of input.games) total += g.categoryCount * g.questionCount;
  if (!(total > 0)) return 0;
  let done = 0;
  for (const q of input.questions) if (q.finishedAt !== null) done += 1;
  return Math.min(1, Math.max(0, done / total));
}

// ── The scene ─────────────────────────────────────────────────────────────

export interface BlockScene extends RowScene {
  sky: BlockSky;
  leader: string | null;
  /** The single top scorer, only on the winner screen. */
  winner: string | null;
  /** 0-1, already held at the night's highest by the world. */
  tree: number;
  newYear: boolean;
  newYearText: string;
}

export function blockScene(input: {
  moment: TVMoment;
  secondsLeft: number | null;
  players: readonly RowPlayer[];
  answers: readonly RowAnswer[];
  gameNo: 1 | 2 | null;
  gameStarted: boolean;
  scores: readonly { player_key: string; score: number }[];
  tree: number;
  now: Date;
}): BlockScene {
  const row = rowScene(input);
  const kind = input.moment.kind;
  return {
    ...row,
    sky: skyFor({ moment: kind, gameNo: input.gameNo, gameStarted: input.gameStarted }),
    leader: leaderKey(kind, input.scores),
    winner: kind === "winner" ? leaderKey("winner", input.scores) : null,
    tree: input.tree,
    newYear: isNewYearWeek(input.now),
    newYearText: newYearLabel(input.now),
  };
}

export function sameBlockScene(a: BlockScene, b: BlockScene): boolean {
  if (
    a.phase !== b.phase ||
    a.showNames !== b.showNames ||
    a.sky !== b.sky ||
    a.leader !== b.leader ||
    a.winner !== b.winner ||
    a.tree !== b.tree ||
    a.newYear !== b.newYear ||
    a.newYearText !== b.newYearText
  ) {
    return false;
  }
  const ak = Object.keys(a.moods);
  if (ak.length !== Object.keys(b.moods).length) return false;
  return ak.every((k) => a.moods[k] === b.moods[k]);
}

// ── Bulb brightness ───────────────────────────────────────────────────────

const WAITING = 0.04;
const LIT = 0.72;
const BLAZE_SETTLED = 0.9;
const SMOKE_END = 0.05;
const TOPPLED = 0.03;

/** Deterministic 0-1 noise from a bulb, a seed and a step. */
function noise(j: number, seed: number, step: number): number {
  const x = Math.sin(j * 127.1 + seed * 311.7 + step * 74.7) * 43758.5453;
  return x - Math.floor(x);
}

/** The levels a mood settles to once its motion is over (the still tier). */
function settled(mood: RowMood): number {
  switch (mood) {
    case "waiting":
      return WAITING;
    case "lit":
      return LIT;
    case "blaze":
      return BLAZE_SETTLED;
    case "smoke":
      return SMOKE_END;
    case "toppled":
    default:
      return TOPPLED;
  }
}

/** Seconds after a strand turns to smoke that its bulb j pops out (the
 *  TV art sparks each bulb at this moment). */
export function smokePopAt(j: number): number {
  return 0.5 + 0.14 * j;
}

/**
 * Brightness (0-1.3) of each of a strand's n bulbs, `t` seconds after its mood
 * changed. Called every frame: one array, no other allocation.
 *   waiting  faint glow; a weak flicker in the final seconds (never above 0.35)
 *   lit      flicker on over 0.35 s, then 0.72 plus a 0.5 swell that decays over 1.2 s
 *   blaze    a chase running along the strand
 *   smoke    bulb j pops at 0.5 + 0.14j s and stays out
 *   toppled  dark
 */
export function bulbLevels(
  mood: RowMood,
  phase: RowPhase,
  t: number,
  n: number,
  opts: { still: boolean; seed: number },
): number[] {
  const out = new Array<number>(Math.max(0, n));
  if (opts.still) return out.fill(settled(mood));
  const time = t > 0 ? t : 0;
  for (let j = 0; j < out.length; j++) {
    switch (mood) {
      case "waiting": {
        if (phase === "final-seconds") {
          const s = Math.sin(time * 9 + j * 2.3 + opts.seed * 5);
          out[j] = WAITING + 0.3 * Math.max(0, s) * (0.5 + 0.5 * noise(j, opts.seed, Math.floor(time * 8)));
        } else out[j] = WAITING;
        break;
      }
      case "lit": {
        if (time < 0.35) {
          const ramp = (1.22 * time) / 0.35;
          out[j] = noise(j, opts.seed, Math.floor(time * 40)) > 0.4 ? ramp : ramp * 0.3;
        } else {
          out[j] = LIT + 0.5 * Math.max(0, 1 - (time - 0.35) / 1.2);
        }
        break;
      }
      case "blaze":
        out[j] = 0.55 + 0.75 * Math.max(0, Math.sin(6 * time - 0.9 * j));
        break;
      case "smoke":
        out[j] = time < smokePopAt(j) ? LIT : SMOKE_END;
        break;
      case "toppled":
      default:
        out[j] = TOPPLED;
    }
  }
  return out;
}
