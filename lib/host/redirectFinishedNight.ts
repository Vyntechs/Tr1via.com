// A night that is over has no editor. Setup pages call this right after their
// ownership check; a finished night goes to its read-only page instead.
// Setup and live nights are left alone.

import { redirect } from "next/navigation";
import type { getSupabaseAdmin } from "@/lib/supabase/admin";
import { nightStage, type StageGame, type StageNight } from "@/lib/host/nightStage";

export async function redirectIfNightFinished(
  admin: ReturnType<typeof getSupabaseAdmin>,
  night: StageNight,
  games?: StageGame[],
): Promise<void> {
  let rows = games;
  if (!rows) {
    const { data, error } = await admin
      .from("games")
      .select("id, game_no, state, started_at")
      .eq("night_id", night.id);
    if (error) throw new Error(`games lookup failed: ${error.message}`);
    rows = (data ?? []) as StageGame[];
  }
  if (nightStage(night, rows) === "finished") redirect(`/host/nights/${night.id}`);
}
