import { SHOW_TIME_ZONE } from "@/lib/host/showTimeZone";
import { topicKey, type TopicHistoryEntry } from "@/lib/host/topicHistory";

export type IdeaLane = "double" | "calendar" | "texas" | "popculture" | "everyday";

export interface TopicIdea {
  name: string;
  topic: string;
  hook: string;
  months: number[];
  lane: IdeaLane;
  star: boolean;
}

export interface IdeaCard {
  key: string;
  name: string;
  topic: string;
  hook: string;
  lane: IdeaLane | "back";
  tag: { kind: "season" | "back" | "lane"; label: string };
  bringBack: boolean;
}

export const IDEA_LIMIT = 36;

const BLOCK = 6;
const SEASON_CAP = 3;
const BACK_CAP = 2;
const BACK_MIN_DAYS = 182;
const BACK_MIN_PERCENT = 50;
const DAY_MS = 86_400_000;

const STOP_WORDS = new Set(["the", "and", "of", "a", "an", "in", "on", "for", "to", "with", "from", "by", "at", "or", "its", "their"]);

const LANE_LABELS: Record<IdeaLane, string> = {
  double: "Double meaning",
  texas: "Texas",
  popculture: "Pop culture",
  everyday: "Everyday",
  calendar: "Calendar",
};

const chicagoParts = new Intl.DateTimeFormat("en-CA", {
  timeZone: SHOW_TIME_ZONE,
  year: "numeric",
  month: "numeric",
  day: "numeric",
});

function chicagoDate(d: Date): { y: number; m: number; d: number } {
  const p = Object.fromEntries(chicagoParts.formatToParts(d).map((x) => [x.type, x.value]));
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day) };
}

/** true = in season (this month or next, Chicago time); null = any-time (no months). */
export function inSeason(months: number[], now: Date): boolean | null {
  if (months.length === 0) return null;
  const { m } = chicagoDate(now);
  return months.includes(m) || months.includes((m % 12) + 1);
}

function isoWeekSeed(now: Date): string {
  const { y, m, d } = chicagoDate(now);
  const date = Date.UTC(y, m - 1, d);
  const dow = (new Date(date).getUTCDay() + 6) % 7; // Monday = 0
  const thursday = date - dow * DAY_MS + 3 * DAY_MS;
  const isoYear = new Date(thursday).getUTCFullYear();
  const week = Math.floor((thursday - Date.UTC(isoYear, 0, 1)) / (7 * DAY_MS)) + 1;
  return `${isoYear}-W${week}`;
}

function words(key: string): Set<string> {
  return new Set(key.split(" ").filter((w) => w && !STOP_WORDS.has(w)));
}

function overlaps(shared: number, a: number, b: number): boolean {
  return shared * 3 >= 2 * Math.max(a, b);
}

export function sameIdea(a: string, b: string): boolean {
  const ka = topicKey(a);
  const kb = topicKey(b);
  if (!ka || !kb) return false;
  if (ka === kb) return true;
  const wa = words(ka);
  const wb = words(kb);
  if (wa.size === 0 || wb.size === 0) return false;
  let shared = 0;
  for (const w of wa) if (wb.has(w)) shared++;
  return overlaps(shared, wa.size, wb.size);
}

/** Matches text against a fixed set of strings; keys and word sets are computed once. */
function buildMatcher(keys: string[]) {
  const exact = new Set<string>();
  const targets: number[] = [];
  const index = new Map<string, number[]>();
  for (const key of new Set(keys)) {
    if (!key) continue;
    exact.add(key);
    const ws = words(key);
    if (ws.size === 0) continue;
    const id = targets.push(ws.size) - 1;
    for (const w of ws) {
      const list = index.get(w);
      if (list) list.push(id);
      else index.set(w, [id]);
    }
  }
  return (text: string): boolean => {
    const key = topicKey(text);
    if (!key) return false;
    if (exact.has(key)) return true;
    const ws = words(key);
    if (ws.size === 0) return false;
    const counts = new Map<number, number>();
    for (const w of ws) {
      for (const id of index.get(w) ?? []) {
        const n = (counts.get(id) ?? 0) + 1;
        if (overlaps(n, ws.size, targets[id])) return true;
        counts.set(id, n);
      }
    }
    return false;
  };
}

function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: T[], rand: () => number): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Reorders a block so neighbours differ in lane whenever the lane counts allow. */
function spaceLanes(block: IdeaCard[]): IdeaCard[] {
  const groups = new Map<string, IdeaCard[]>();
  for (const c of block) {
    const g = groups.get(c.lane);
    if (g) g.push(c);
    else groups.set(c.lane, [c]);
  }
  const out: IdeaCard[] = [];
  let prev: string | null = null;
  while (out.length < block.length) {
    let best: string | null = null;
    let bestLeft = 0;
    for (const [lane, list] of groups) {
      if (lane === prev || list.length === 0) continue;
      if (list.length > bestLeft) {
        best = lane;
        bestLeft = list.length;
      }
    }
    const lane: string = best ?? prev!;
    out.push(groups.get(lane)!.shift()!);
    prev = lane;
  }
  return out;
}

export function pickTopicIdeas(input: {
  ideas: TopicIdea[];
  history: TopicHistoryEntry[];
  tonight: string[];
  hostId: string;
  now: Date;
  limit?: number;
}): IdeaCard[] {
  const { ideas, history, tonight, hostId, now } = input;
  const limit = input.limit ?? IDEA_LIMIT;

  const tonightMatch = buildMatcher(tonight.map(topicKey));
  const hideMatch = buildMatcher([
    ...tonight.map(topicKey),
    ...history.flatMap((e) => [topicKey(e.name), ...e.keys]),
  ]);

  const backPool: IdeaCard[] = [];
  const backKeys = new Set<string>();
  for (const e of history) {
    const newest = e.runs[0];
    if (!newest || newest.percentRight === null || newest.percentRight < BACK_MIN_PERCENT) continue;
    if (now.getTime() - Date.parse(newest.playedAt) < BACK_MIN_DAYS * DAY_MS) continue;
    if (tonightMatch(e.name) || tonightMatch(e.topic)) continue;
    const id = topicKey(e.name);
    if (!id || backKeys.has(id)) continue;
    backKeys.add(id);
    backPool.push({
      key: `back:${id}`,
      name: e.name,
      topic: e.topic,
      hook: `Your room got ${newest.percentRight}% right when you ran it on ${newest.date}.`,
      lane: "back",
      tag: { kind: "back", label: `Bring back · last run ${newest.date}` },
      bringBack: true,
    });
  }

  const seasonPool: IdeaCard[] = [];
  const anyPool: IdeaCard[] = [];
  const seen = new Set<string>();
  for (const i of ideas) {
    const season = inSeason(i.months, now);
    if (season === false) continue;
    const key = `idea:${i.name}`;
    if (seen.has(key) || backKeys.has(topicKey(i.name))) continue;
    if (hideMatch(i.name) || hideMatch(i.topic)) continue;
    seen.add(key);
    const card: IdeaCard = {
      key,
      name: i.name,
      topic: i.topic,
      hook: i.hook,
      lane: i.lane,
      tag: season ? { kind: "season", label: "In season" } : { kind: "lane", label: LANE_LABELS[i.lane] },
      bringBack: false,
    };
    (season ? seasonPool : anyPool).push(card);
  }

  const rand = mulberry32(fnv1a(`${hostId}:${isoWeekSeed(now)}`));
  const pools = {
    season: shuffle(seasonPool, rand),
    back: shuffle(backPool, rand),
    any: shuffle(anyPool, rand),
  };

  const out: IdeaCard[] = [];
  while (out.length < limit && pools.season.length + pools.back.length + pools.any.length > 0) {
    const size = Math.min(BLOCK, limit - out.length);
    const s = Math.min(SEASON_CAP, pools.season.length, size);
    const b = Math.min(BACK_CAP, pools.back.length, size - s);
    const block = [...pools.season.splice(0, s), ...pools.back.splice(0, b)];
    block.push(...pools.any.splice(0, size - block.length));
    // Lane pool ran dry: fill from whatever is left.
    block.push(...pools.season.splice(0, size - block.length));
    block.push(...pools.back.splice(0, size - block.length));
    out.push(...spaceLanes(block));
  }
  return out;
}
