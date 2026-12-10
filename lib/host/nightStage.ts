// One rule for "is this night in setup, live, or finished".

export type NightStage = "setup" | "live" | "finished";

export interface StageNight {
  id: string;
  created_at: string;
  opened_at: string | null;
  closed_at: string | null;
}
export interface StageGame {
  game_no: number;
  state: string;
  started_at: string | null;
  ended_at?: string | null;
}

/** A live night counts as "happening now" for this long after it last moved. */
export const LIVE_FRESH_MS = 18 * 60 * 60 * 1000;

export function nightStage(night: StageNight, games: StageGame[]): NightStage {
  const g1 = games.find((g) => g.game_no === 1);
  const g2 = games.find((g) => g.game_no === 2);
  if (night.closed_at) return "finished";
  if (g2 ? g2.state === "done" : g1?.state === "done") return "finished";
  if (night.opened_at || games.some((g) => g.started_at)) return "live";
  return "setup";
}

/**
 * The show just ended but the host has not closed the night: the live console
 * is still in its finale (winner card, Close night, Undo). Finished, not
 * closed, and the latest of opened/started/ended is within LIVE_FRESH_MS.
 */
export function nightJustEnded(night: StageNight, games: StageGame[], now: Date): boolean {
  if (nightStage(night, games) !== "finished" || night.closed_at) return false;
  const latest = Math.max(
    ms(night.opened_at),
    ...games.map((g) => ms(g.started_at)),
    ...games.map((g) => ms(g.ended_at ?? null)),
  );
  return now.getTime() - latest <= LIVE_FRESH_MS;
}

export interface NightBuckets<T> {
  headliner: T | null;
  headlinerStage: NightStage | null;
  past: T[];
  inSetup: T[];
}

function ms(iso: string | null): number {
  return iso ? new Date(iso).getTime() : Number.NEGATIVE_INFINITY;
}

/** A night ran if it was opened or any of its games started. */
export function nightRan(night: StageNight, games: StageGame[]): boolean {
  return !!night.opened_at || games.some((g) => !!g.started_at);
}

/** Most recent time anything happened on the night (opened or a game started);
 *  for a night that never ran, when it was created. */
export function nightLastActivityMs(night: StageNight, games: StageGame[]): number {
  if (!nightRan(night, games)) return ms(night.created_at);
  return Math.max(ms(night.opened_at), ...games.map((g) => ms(g.started_at)));
}

/**
 * nights newest-created first. Headliner: the live night with the latest
 * activity within LIVE_FRESH_MS of now, else the newest-created unfinished
 * night, else none. past = every other night whose stage is live or
 * finished, latest activity first. inSetup = every other night whose stage is
 * setup, newest created first.
 */
export function bucketNights<T extends StageNight>(
  nights: T[],
  gamesByNight: Map<string, StageGame[]>,
  now: Date,
): NightBuckets<T> {
  const gamesOf = (n: T) => gamesByNight.get(n.id) ?? [];
  const stages = new Map(nights.map((n) => [n.id, nightStage(n, gamesOf(n))]));

  // 1) the live night with the latest activity, if within LIVE_FRESH_MS.
  let headliner: T | null = null;
  let headlinerAt = Number.NEGATIVE_INFINITY;
  for (const n of nights) {
    if (stages.get(n.id) !== "live") continue;
    const at = nightLastActivityMs(n, gamesOf(n));
    if (now.getTime() - at > LIVE_FRESH_MS) continue;
    if (at > headlinerAt) {
      headliner = n;
      headlinerAt = at;
    }
  }
  // 2) the newest-created night that is not finished.
  if (!headliner) {
    headliner = nights.find((n) => stages.get(n.id) !== "finished") ?? null;
  }

  const others = nights.filter((n) => n !== headliner);
  const past = others
    .filter((n) => stages.get(n.id) !== "setup")
    .sort((a, b) => nightLastActivityMs(b, gamesOf(b)) - nightLastActivityMs(a, gamesOf(a)));
  const inSetup = others.filter((n) => stages.get(n.id) === "setup");

  return {
    headliner,
    headlinerStage: headliner ? (stages.get(headliner.id) ?? null) : null,
    past,
    inSetup,
  };
}
