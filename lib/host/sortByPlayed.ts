// Newest played first (opened, else scheduled, else created). One ordering
// for the home page and /host/nights so the 8 on home are the latest 8.

import { nightPlayedAt } from "@/lib/host/nightDates";

type Playable = { opened_at: string | null; scheduled_at: string | null; created_at: string };

export function sortNewestPlayedFirst<T extends Playable>(nights: readonly T[]): T[] {
  return [...nights].sort((a, b) => Date.parse(nightPlayedAt(b)) - Date.parse(nightPlayedAt(a)));
}
