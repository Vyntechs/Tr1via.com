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

export interface NightBuckets<T> {
  headliner: T | null;
  headlinerStage: NightStage | null;
  past: T[];
  inSetup: T[];
}

function ms(iso: string | null): number {
  return iso ? new Date(iso).getTime() : Number.NEGATIVE_INFINITY;
}

/** Most recent time anything happened on the night (opened or a game started). */
function lastActivityMs(night: StageNight, games: StageGame[]): number {
  return Math.max(ms(night.opened_at), ...games.map((g) => ms(g.started_at)));
}

/** nights newest-created first. past = every other night with opened_at, newest played first. */
export function bucketNights<T extends StageNight>(
  nights: T[],
  gamesByNight: Map<string, StageGame[]>,
  now: Date,
): NightBuckets<T> {
  const gamesOf = (n: T) => gamesByNight.get(n.id) ?? [];
  const stages = new Map(nights.map((n) => [n.id, nightStage(n, gamesOf(n))]));

  // 1) the most recently opened live night that moved within LIVE_FRESH_MS.
  let headliner: T | null = null;
  for (const n of nights) {
    if (stages.get(n.id) !== "live") continue;
    if (now.getTime() - lastActivityMs(n, gamesOf(n)) > LIVE_FRESH_MS) continue;
    if (!headliner || ms(n.opened_at) > ms(headliner.opened_at)) headliner = n;
  }
  // 2) the newest-created night that is not finished.
  if (!headliner) {
    headliner = nights.find((n) => stages.get(n.id) !== "finished") ?? null;
  }

  const others = nights.filter((n) => n !== headliner);
  const past = others
    .filter((n) => n.opened_at)
    .sort((a, b) => ms(b.opened_at) - ms(a.opened_at));
  const inSetup = others.filter((n) => !n.opened_at);

  return {
    headliner,
    headlinerStage: headliner ? (stages.get(headliner.id) ?? null) : null,
    past,
    inSetup,
  };
}
