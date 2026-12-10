// A night that is over has no editor. Setup pages call this right after their
// ownership check; a finished night goes to its read-only page instead.
// Setup and live nights are left alone.
//
// Fails open: if the games lookup errors, it is logged and the page renders as
// it always did (a failed side lookup must never cost a host her setup screens;
// the database already refuses edits to a finished night). The redirect itself
// is outside the try, so it still propagates.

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
    try {
      const { data, error } = await admin
        .from("games")
        .select("id, game_no, state, started_at")
        .eq("night_id", night.id);
      if (error) throw new Error(error.message);
      rows = (data ?? []) as StageGame[];
    } catch (err) {
      console.error(
        "[redirectIfNightFinished] games lookup failed",
        err instanceof Error ? err.message : String(err),
      );
      return;
    }
  }
  if (nightStage(night, rows) === "finished") redirect(`/host/nights/${night.id}`);
}
