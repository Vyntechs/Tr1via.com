// Is a given night actually "tonight"?
//
// The host dashboard used to call its headliner "TONIGHT" unconditionally —
// it just grabbed the newest un-closed night, so a months-old leftover night
// still showed as tonight (the "TONIGHT · SUN MAY 31 on June 3" bug). This
// gate compares the night's date to the real clock so the word is only used
// when it's true.
//
// Compares calendar day in SHOW_TIME_ZONE (the zone every night date is shown
// in), so the label is the same on any device.

import { SHOW_TIME_ZONE } from "@/lib/host/showTimeZone";

/** YYYY-MM-DD of an instant in SHOW_TIME_ZONE. */
function showDay(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: SHOW_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

/**
 * True when `nightDate` falls on the same calendar day as `now` in the
 * venues' time zone.
 *
 * @param nightDate the night's effective date, as an ISO string (how the row
 *   stores it) or a Date.
 * @param now the current moment.
 */
export function isNightToday(nightDate: string | Date, now: Date): boolean {
  const d = nightDate instanceof Date ? nightDate : new Date(nightDate);
  return showDay(d) === showDay(now);
}
