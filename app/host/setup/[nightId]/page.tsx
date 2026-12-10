// /host/setup/[nightId] — the setup overview. Both games + their 12
// category slots at a glance. From here the host:
//   • taps an empty slot → topic entry → POST /api/categories
//   • taps a slot mid-generation → /pick/[categoryId]
//   • taps a locked / review slot → /pick/[categoryId] (to keep editing)
//   • taps "Open the night" → POST /api/nights/[id]/open → /host/live/[id]
//
// Server Component: pulls the night + games + categories so the first
// paint already has the full shape. Hands off to HostSetupOverviewClient
// for navigation handlers.

import { notFound, redirect } from "next/navigation";
import { requireOwnedNight } from "@/lib/api/auth";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { buildTopTopicSuggestions, type TopicSuggestionSourceRow } from "@/lib/host/topicSuggestions";
import type { CategoryRow, GameRow } from "@/lib/supabase/types";
import { oneCategoryPerSlot } from "@/lib/host/oneCategoryPerSlot";
import { loadPickedCountsForDoubledSlots } from "@/lib/host/loadSlotPickedCounts";
import { redirectIfNightFinished } from "@/lib/host/redirectFinishedNight";
import { HostSetupOverviewClient } from "./HostSetupOverviewClient";

export const dynamic = "force-dynamic";

export default async function SetupOverviewPage({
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
  const { data: gameRows } = await admin
    .from("games")
    .select("*")
    .eq("night_id", night.id)
    .order("game_no", { ascending: true });
  const games = (gameRows ?? []) as GameRow[];
  // A night that is over has no editor (games are already loaded here).
  await redirectIfNightFinished(admin, night, games);
  const gameIds = games.map((g) => g.id);
  const [{ data: catRows }, { data: recentNightRows }] = await Promise.all([
    // Categories live under games (not directly under night): both games'
    // categories in one shot via game_id IN (...).
    gameIds.length === 0
      ? Promise.resolve({ data: [] })
      : admin
          .from("categories")
          .select("*")
          .in("game_id", gameIds)
          .order("position", { ascending: true }),
    admin
      .from("nights")
      .select("id")
      .eq("host_id", host.id)
      .order("created_at", { ascending: false })
      .limit(8),
  ]);
  // A slot doubled before the one-per-slot fix shows once: the row that every
  // other screen (TV, live console) also picks for that slot. Picked counts
  // are only looked up when a slot is actually doubled.
  const allCategoryRows = (catRows ?? []) as CategoryRow[];
  const categories = oneCategoryPerSlot(
    allCategoryRows,
    await loadPickedCountsForDoubledSlots(admin, allCategoryRows),
  );
  const recentNightIds = ((recentNightRows ?? []) as Array<{ id: string }>).map((n) => n.id);
  const { data: playerRows } =
    recentNightIds.length === 0
      ? { data: [] }
      : await admin
          .from("players")
          .select("id")
          .in("night_id", recentNightIds)
          .is("removed_at", null);
  const playerIds = ((playerRows ?? []) as Array<{ id: string }>).map((p) => p.id);
  const { data: suggestionRows } =
    playerIds.length === 0
      ? { data: [] }
      : await admin
          .from("topic_suggestions")
          .select("player_id, text, created_at")
          .in("player_id", playerIds)
          .order("created_at", { ascending: false });
  const topSuggestions = buildTopTopicSuggestions(
    (suggestionRows ?? []) as TopicSuggestionSourceRow[],
  );

  return (
    <HostSetupOverviewClient
      nightId={night.id}
      venueName={night.venue_name}
      games={games}
      categories={categories}
      isOpen={night.opened_at !== null}
      initialThemeKey={night.theme_key}
      hostDefaultThemeKey={host.default_theme_key}
      initialRoomMagicEnabled={Boolean(night.room_magic_enabled)}
      topSuggestions={topSuggestions}
    />
  );
}
