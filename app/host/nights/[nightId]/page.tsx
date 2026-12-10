// /host/nights/[nightId] — a night she already ran, read-only: each game's
// topics and questions (correct answer marked) plus its top three. Nothing
// here changes the night. A night still in setup belongs in the setup flow.

import { notFound, redirect } from "next/navigation";
import { requireOwnedNight } from "@/lib/api/auth";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import {
  LIVE_FRESH_MS,
  nightJustEnded,
  nightLastActivityMs,
  nightStage,
} from "@/lib/host/nightStage";
import { hostRunPath } from "@/lib/host/hostRunPath";
import { loadPastNight } from "@/lib/host/loadPastNight";
import { resolveTheme } from "@/lib/theme/resolveTheme";
import { HostPastNight } from "@/components/host/HostPastNight";

export const dynamic = "force-dynamic";

export default async function PastNightPage({
  params,
}: {
  params: Promise<{ nightId: string }>;
}) {
  const { nightId } = await params;
  const owned = await requireOwnedNight(nightId);
  if (!owned.ok) {
    // Signed out goes to login; a missing night and another host's night are
    // both "not found" (a 403 must not bounce her to login).
    if (owned.status === 401) redirect("/login");
    notFound();
  }
  const { night, host } = owned;

  const admin = getSupabaseAdmin();
  const { data: gameRows, error } = await admin
    .from("games")
    .select("game_no, state, started_at, ended_at")
    .eq("night_id", night.id)
    .order("game_no", { ascending: true });
  if (error) throw new Error(`games lookup failed: ${error.message}`);
  const games = (gameRows ?? []) as Array<{
    game_no: number;
    state: string;
    started_at: string | null;
    ended_at: string | null;
  }>;
  const stage = nightStage(night, games);
  if (stage === "setup") redirect(`/host/setup/${night.id}`);
  // A night running right now belongs on the live console: this page shows
  // the correct answers, and the laptop may be mirrored to the venue TV. Only
  // a live night nobody has touched for LIVE_FRESH_MS is treated as past.
  if (
    stage === "live" &&
    new Date().getTime() - nightLastActivityMs(night, games) <= LIVE_FRESH_MS
  ) {
    redirect(hostRunPath(night.id));
  }

  return (
    <HostPastNight
      night={await loadPastNight(admin, night)}
      themeKey={resolveTheme(night, host)}
      consolePath={
        nightJustEnded(night, games, new Date()) ? hostRunPath(night.id) : undefined
      }
    />
  );
}
