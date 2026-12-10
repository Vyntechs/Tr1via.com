// How many players joined each night (removed players not counted).
//
// One head-count request per night (no player rows are fetched, so the API's
// 1,000-row limit can never truncate a count), at most 8 in flight at a time.
// Throws on any Supabase error: a failed lookup must not read as "0 players".

import type { getSupabaseAdmin } from "@/lib/supabase/admin";

type SupabaseAdmin = ReturnType<typeof getSupabaseAdmin>;

const CONCURRENCY = 8;

export async function loadPlayerCountsByNight(
  admin: SupabaseAdmin,
  nightIds: string[],
): Promise<Record<string, number>> {
  const result: Record<string, number> = {};
  let next = 0;
  let failure: Error | null = null;

  async function worker() {
    while (!failure && next < nightIds.length) {
      const id = nightIds[next++];
      const { count, error } = await admin
        .from("players")
        .select("id", { count: "exact", head: true })
        .eq("night_id", id)
        .is("removed_at", null);
      if (error) {
        failure = failure ?? new Error(`players lookup failed: ${error.message}`);
        return;
      }
      result[id] = count ?? 0;
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, nightIds.length) }, () => worker()),
  );
  if (failure) throw failure;
  return result;
}
