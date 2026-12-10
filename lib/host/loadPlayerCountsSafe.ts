// The player counts are a nicety on a past-night row: if the lookup fails, the
// page still lists her nights and leaves the count out (null, never "0").

import type { getSupabaseAdmin } from "@/lib/supabase/admin";
import { loadPlayerCountsByNight } from "@/lib/host/loadPlayerCounts";

export async function loadPlayerCountsOrNull(
  admin: ReturnType<typeof getSupabaseAdmin>,
  nightIds: string[],
): Promise<Record<string, number> | null> {
  try {
    return await loadPlayerCountsByNight(admin, nightIds);
  } catch (e) {
    console.error("[host] player counts failed", e instanceof Error ? e.message : String(e));
    return null;
  }
}
