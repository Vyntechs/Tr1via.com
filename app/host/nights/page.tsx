// /host/nights — every night she has run, newest played first. The home page
// shows only the latest few; this is the whole list. Each row opens that
// night's read-only page.

import { redirect } from "next/navigation";
import { getSupabaseServer } from "@/lib/supabase/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import type { HostRow } from "@/lib/supabase/types";
import { loadHostNights } from "@/lib/host/loadHostNights";
import { sortNewestPlayedFirst } from "@/lib/host/sortByPlayed";
import { loadPlayerCountsOrNull } from "@/lib/host/loadPlayerCountsSafe";
import { nightStage } from "@/lib/host/nightStage";
import { formatNightDay, nightPlayedAt } from "@/lib/host/nightDates";
import { DEFAULT_VENUE_FALLBACK } from "@/lib/host/nightTwins";
import { withoutEmptyTwinNights } from "@/lib/host/loadNightTwinContent";
import { resolveTheme } from "@/lib/theme/resolveTheme";
import { HostPastNightList } from "@/components/host/HostPastNightList";

export const dynamic = "force-dynamic";

export default async function HostNightsPage() {
  const supa = await getSupabaseServer();
  const {
    data: { user },
  } = await supa.auth.getUser();
  if (!user) redirect("/login");

  const admin = getSupabaseAdmin();
  const { data: hostRow, error: hostError } = await admin
    .from("hosts")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();
  if (hostError) {
    // A database hiccup is not "no account": do not send her to onboarding.
    console.error("[host] host lookup failed", hostError.message);
    throw new Error("host lookup failed");
  }
  if (!hostRow) redirect("/host/onboarding");
  const host = hostRow as HostRow;

  const summaries = await loadHostNights(admin, host.id);
  const nights = await withoutEmptyTwinNights(
    admin,
    summaries.map((s) => s.night),
    { defaultVenue: host.default_venue ?? DEFAULT_VENUE_FALLBACK },
  );
  const summaryById = new Map(summaries.map((s) => [s.night.id, s]));

  // Every night she has run (anything past setup), newest played first. A
  // live night is listed too; its page sends her on to the live console.
  const ran = nights.filter(
    (n) => nightStage(n, summaryById.get(n.id)?.games ?? []) !== "setup",
  );
  const past = sortNewestPlayedFirst(ran);
  const players = await loadPlayerCountsOrNull(
    admin,
    past.map((n) => n.id),
  );

  return (
    <HostPastNightList
      themeKey={resolveTheme(null, host)}
      nights={past.map((n) => ({
        nightId: n.id,
        date: formatNightDay(nightPlayedAt(n)),
        venue: n.venue_name,
        topicsByGame: summaryById.get(n.id)?.topicsByGame ?? [[], []],
        players: players ? (players[n.id] ?? 0) : null,
      }))}
    />
  );
}
