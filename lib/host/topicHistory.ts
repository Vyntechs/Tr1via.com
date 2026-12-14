import { SHOW_TIME_ZONE } from "@/lib/host/showTimeZone";

/** Comparison key: ignores case, punctuation, spacing, a plural "s" and one leading "the". Never shown. */
export function topicKey(text: string): string {
  const ws = text
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
    .map((w) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w));
  if (ws.length > 1 && ws[0] === "the") ws.shift();
  return ws.join(" ");
}

export interface TopicRun {
  categoryId: string;
  name: string;
  topic: string;
  playedAt: string;
  answered: number | null;
  correct: number | null;
}

export interface TopicHistoryRun {
  date: string;
  playedAt: string;
  percentRight: number | null;
}

export interface TopicHistoryEntry {
  name: string;
  topic: string;
  keys: string[];
  runs: TopicHistoryRun[];
}

function yearIn(d: Date): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: SHOW_TIME_ZONE, year: "numeric" }).format(d);
}

/** "Sep 16", or "Dec 10, 2025" when the year differs from now's. */
export function formatRunDate(iso: string, now: Date): string {
  const d = new Date(iso);
  const day = new Intl.DateTimeFormat("en-US", {
    timeZone: SHOW_TIME_ZONE,
    month: "short",
    day: "numeric",
  }).format(d);
  const year = yearIn(d);
  return year === yearIn(now) ? day : `${day}, ${year}`;
}

export function buildTopicHistory(runs: TopicRun[], now: Date): TopicHistoryEntry[] {
  const sorted = runs
    .filter((r) => topicKey(r.name) !== "")
    .sort((a, b) => Date.parse(b.playedAt) - Date.parse(a.playedAt));
  const groups = new Map<string, TopicHistoryEntry>();
  for (const r of sorted) {
    const id = topicKey(r.name);
    let entry = groups.get(id);
    if (!entry) {
      entry = { name: r.name, topic: r.topic, keys: [], runs: [] };
      groups.set(id, entry);
    }
    for (const k of [id, topicKey(r.topic)]) {
      if (k && !entry.keys.includes(k)) entry.keys.push(k);
    }
    entry.runs.push({
      date: formatRunDate(r.playedAt, now),
      playedAt: r.playedAt,
      percentRight:
        r.answered !== null && r.answered > 0 && r.correct !== null
          ? Math.round((r.correct / r.answered) * 100)
          : null,
    });
  }
  // Runs were visited newest first, so Map order is already newest first.
  return [...groups.values()];
}

export function findRepeat(typed: string, history: TopicHistoryEntry[]): TopicHistoryEntry | null {
  const key = topicKey(typed);
  if (!key) return null;
  return history.find((e) => e.keys.includes(key)) ?? null;
}

export function repeatHeadsUp(entry: TopicHistoryEntry): string {
  const dates = entry.runs.map((r) => r.date).reverse();
  const list = dates.length > 1 ? `${dates.slice(0, -1).join(", ")} and ${dates[dates.length - 1]}` : dates[0];
  return `You ran ${entry.name} on ${list}.`;
}
