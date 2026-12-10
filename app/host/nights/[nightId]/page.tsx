// /host/nights/[nightId] — a night she already ran, read-only: each game's
// topics and questions (correct answer marked) plus its top three. Nothing
// here changes the night. A night still in setup belongs in the setup flow.

import { notFound, redirect } from "next/navigation";
import { requireOwnedNight } from "@/lib/api/auth";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { nightStage } from "@/lib/host/nightStage";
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
    if (owned.status === 404) notFound();
    redirect("/login");
  }
  const { night, host } = owned;

  const admin = getSupabaseAdmin();
  const { data: gameRows, error } = await admin
    .from("games")
    .select("game_no, state, started_at")
    .eq("night_id", night.id)
    .order("game_no", { ascending: true });
  if (error) throw new Error(`games lookup failed: ${error.message}`);
  const games = (gameRows ?? []) as Array<{
    game_no: number;
    state: string;
    started_at: string | null;
  }>;
  if (nightStage(night, games) === "setup") redirect(`/host/setup/${night.id}`);

  return (
    <HostPastNight
      night={await loadPastNight(admin, night)}
      themeKey={resolveTheme(night, host)}
    />
  );
}
