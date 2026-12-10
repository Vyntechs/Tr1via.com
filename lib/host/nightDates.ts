// The day a night was played, in the venues' time zone. One rule for every
// screen: opened time, else scheduled time, else when it was created.

import { SHOW_TIME_ZONE } from "@/lib/host/showTimeZone";

export function nightPlayedAt(n: {
  opened_at: string | null;
  scheduled_at: string | null;
  created_at: string;
}): string {
  return n.opened_at ?? n.scheduled_at ?? n.created_at;
}

/** "Wed Dec 2" */
export function formatNightDay(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: SHOW_TIME_ZONE,
    weekday: "short",
    month: "short",
    day: "numeric",
  })
    .format(new Date(iso))
    .replace(",", "");
}

/** "Wednesday night" */
export function formatNightDayLong(iso: string): string {
  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone: SHOW_TIME_ZONE,
    weekday: "long",
  }).format(new Date(iso));
  return `${weekday} night`;
}
