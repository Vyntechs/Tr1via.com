// /dev/tv/world's clock params (dev preview only; production never reads
// them). Missing or unreadable values return null: nothing is pinned and the
// page runs on the real clock, exactly as before.

/** clock=<ISO time | epoch ms>: the instant the demo night is built at. */
export function previewClockMs(raw: string | null): number | null {
  if (!raw) return null;
  const ms = /^\d+$/.test(raw) ? Number(raw) : Date.parse(raw);
  return Number.isFinite(ms) ? ms : null;
}

/** now=YYYY-MM-DD: December's wall date, read as noon in Chicago (CST, so
 *  the Chicago date is that date whatever the machine's own time zone). */
export function previewDateMs(raw: string | null): number | null {
  if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const ms = Date.parse(`${raw}T12:00:00-06:00`);
  if (!Number.isFinite(ms)) return null;
  // Reject dates that roll over (2026-02-30 → March 2).
  return new Date(ms).toISOString().slice(0, 10) === raw ? ms : null;
}
