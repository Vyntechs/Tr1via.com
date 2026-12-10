// How many players joined each night (removed players not counted).
//
// Night ids go in chunks of 50 so the request URL stays small however many
// nights a host has run. Throws on any Supabase error: a failed lookup must
// not read as "0 players".

import type { getSupabaseAdmin } from "@/lib/supabase/admin";
import { chunk } from "@/lib/host/chunk";

type SupabaseAdmin = ReturnType<typeof getSupabaseAdmin>;

export async function loadPlayerCountsByNight(
  admin: SupabaseAdmin,
  nightIds: string[],
): Promise<Record<string, number>> {
  const result: Record<string, number> = {};
  for (const ids of chunk(nightIds)) {
    const { data, error } = await admin
      .from("players")
      .select("id, night_id")
      .in("night_id", ids)
      .is("removed_at", null);
    if (error) throw new Error(`players lookup failed: ${error.message}`);
    for (const r of (data ?? []) as Array<{ id: string; night_id: string }>) {
      result[r.night_id] = (result[r.night_id] ?? 0) + 1;
    }
  }
  return result;
}
