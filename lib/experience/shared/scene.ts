// Rules every month's world shares (no drawing, no React): who leads, and
// whether the game on screen has asked a question yet. They only READ what
// the TV already has. November's harvest.ts re-exports them unchanged.

import type { TVMomentKind } from "@/lib/experience/tvMoment";

/** Has the game on screen asked a question yet? A reveal event for it, or
 *  anyone in its scores list with an answer or points. */
export function gameStarted(input: {
  currentGameId: string | null;
  reveals: readonly { gameId: string; event: string }[];
  scores: readonly { score: number; answered_count?: number }[];
}): boolean {
  const { currentGameId, reveals, scores } = input;
  if (currentGameId && reveals.some((r) => r.gameId === currentGameId && r.event === "reveal")) return true;
  return scores.some((s) => (s.answered_count ?? 0) > 0 || s.score > 0);
}

/** Screens where the leader's mark shows. During a question a leader mark
 *  would read as "locked in", so it waits for the board and the finale. */
export const LEADER_MOMENTS: ReadonlySet<TVMomentKind> = new Set(["board", "standings", "between-games", "winner"]);

/** The single top scorer (score above 0), or null on a tie or no scores. */
export function leaderKey(
  moment: TVMomentKind,
  scores: readonly { player_key: string; score: number }[],
): string | null {
  if (!LEADER_MOMENTS.has(moment)) return null;
  let best: string | null = null;
  let top = 0;
  let tie = false;
  for (const s of scores) {
    const v = typeof s.score === "number" && Number.isFinite(s.score) ? s.score : 0;
    if (v > top) {
      top = v;
      best = String(s.player_key);
      tie = false;
    } else if (v === top && v > 0) {
      tie = true;
    }
  }
  return tie ? null : best;
}
