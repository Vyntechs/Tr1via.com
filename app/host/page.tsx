// /host — the host's home base.
//
// Server Component. We:
//   1. Resolve the signed-in user's `hosts` row (middleware has already
//      enforced auth).
//   2. If `is_first_night_complete` is false and nothing is live → render
//      the onboarding "first dashboard" with a single "Set up Wednesday" CTA.
//      (A first-time host whose night is live gets the normal dashboard so
//      she has a way back into her game — see HostHomeClient.)
//   3. Otherwise → render the normal HostDashboard with the host's past
//      nights + an optional "tonight" headliner (the live night if one is
//      running, else the newest unfinished night; see bucketNights).
//
// Both branches need to POST /api/nights when the host taps the CTA; that
// happens client-side via the HostHomeClient wrapper below.

import { redirect } from "next/navigation";
import { getSupabaseServer } from "@/lib/supabase/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import type { HostRow } from "@/lib/supabase/types";
import { HostHomeClient } from "./HostHomeClient";
import { fetchResetPreview } from "@/lib/api/resetNightCounts";
import { isNightToday } from "@/lib/host/tonightDate";
import { bucketNights, nightRan, nightStage, type StageGame } from "@/lib/host/nightStage";
import { DEFAULT_VENUE_FALLBACK } from "@/lib/host/nightTwins";
import { withoutEmptyTwinNights } from "@/lib/host/loadNightTwinContent";
import { loadHostNights } from "@/lib/host/loadHostNights";
import { sortNewestPlayedFirst } from "@/lib/host/sortByPlayed";
import { loadPlayerCountsOrNull } from "@/lib/host/loadPlayerCountsSafe";
import { formatNightDay, formatNightDayLong, nightPlayedAt } from "@/lib/host/nightDates";

export const dynamic = "force-dynamic";

export default async function HostHomePage() {
  const supa = await getSupabaseServer();
  const {
    data: { user },
  } = await supa.auth.getUser();
  if (!user) {
    // Middleware should have already redirected; defensive fallback.
    redirect("/login");
  }

  const admin = getSupabaseAdmin();

  // The host row (created via /(host)/auth/onboarding-complete on first
  // sign-in). We use the admin client so a brand-new auth user with no row
  // yet doesn't 500 — we just route them to the onboarding form below.
  const { data: hostRow } = await admin
    .from("hosts")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();
  if (!hostRow) {
    // No hosts row → send to onboarding. The /onboarding page (or login
    // sequence) creates it via the existing route handler.
    redirect("/host/onboarding");
  }
  const host = hostRow as HostRow;

  // Every night this host has, with its games and topic names, in one query.
  // A failed lookup throws rather than showing an empty dashboard.
  const summaries = await loadHostNights(admin, host.id);
  const allNights = summaries.map((s) => s.night);

  // The host flag is only set when she presses "Done" at the very end of a
  // show, which almost nobody does. A host who has run any night (before twin
  // filtering) is a returning host whatever the flag says.
  const hasRunANight = summaries.some((s) => nightRan(s.night, s.games));
  const isFirstNightComplete = host.is_first_night_complete || hasRunANight;

  // Hide empty twin nights (a second night made by a repeated tap, never
  // used) so the host sees one night to continue, and the headline is the
  // twin she actually built in. Never hides a night that was opened or has
  // any category or player; if the lookup fails in any way, nothing is hidden.
  const twinRule = { defaultVenue: host.default_venue ?? DEFAULT_VENUE_FALLBACK };
  const nights = await withoutEmptyTwinNights(admin, allNights, twinRule);
  const kept = new Set(nights.map((n) => n.id));
  const summaryById = new Map(
    summaries.filter((s) => kept.has(s.night.id)).map((s) => [s.night.id, s]),
  );
  const topicsFor = (id: string): [string[], string[]] =>
    summaryById.get(id)?.topicsByGame ?? [[], []];

  // One rule (nightStage / bucketNights) picks the big button: the live
  // night if one is running, else the newest unfinished night. A finished
  // night is never the headliner.
  const gamesByNight = new Map<string, StageGame[]>(
    [...summaryById].map(([id, s]) => [id, s.games]),
  );
  const {
    headliner: tonightRow,
    headlinerStage,
    past,
    inSetup,
  } = bucketNights(nights, gamesByNight, new Date());

  // The home page shows the most recent 8 of each bucket; /host/nights lists
  // every past night.
  const previousNights = sortNewestPlayedFirst(past).slice(0, 8);
  const inSetupNights = inSetup.slice(0, 8);
  const lookupIds = [...previousNights, ...inSetupNights].map((n) => n.id);
  const playersByNight = await loadPlayerCountsOrNull(admin, lookupIds);

  const previousRows = previousNights.map((n) => ({
    nightId: n.id,
    date: formatNightDay(nightPlayedAt(n)),
    venue: n.venue_name,
    topicsByGame: topicsFor(n.id),
    players: playersByNight ? (playersByNight[n.id] ?? 0) : null,
  }));
  const inSetupRows = inSetupNights.map((n) => ({
    nightId: n.id,
    date: formatNightDay(nightPlayedAt(n)),
    venue: n.venue_name,
    cats: topicsFor(n.id).flat(),
  }));

  // Every night past setup, the same count /host/nights lists (a live
  // headliner included).
  const pastNightTotal = nights.filter(
    (n) => nightStage(n, gamesByNight.get(n.id) ?? []) !== "setup",
  ).length;

  // Lifetime totals for the eyebrow on the right of the past-nights list.
  const lifetime = await fetchLifetimeTotals(host.id);

  const tonightIsLive = headlinerStage === "live";

  const resetPreview =
    tonightRow && tonightIsLive
      ? await fetchResetPreview(tonightRow.id)
      : null;

  const tonight = tonightRow
    ? {
        nightId: tonightRow.id,
        venue: tonightRow.venue_name,
        date: formatNightDay(nightPlayedAt(tonightRow)),
        dateLong: formatNightDayLong(nightPlayedAt(tonightRow)),
        isToday: isNightToday(nightPlayedAt(tonightRow), new Date()),
        roomCode: tonightRow.room_code,
        themeKey: (tonightRow.theme_key as unknown) as
          | "house"
          | "daylight"
          | "january"
          | "february"
          | "march"
          | "april"
          | "may"
          | "june"
          | "july"
          | "august"
          | "september"
          | "october"
          | "november"
          | "december",
        status: tonightIsLive
          ? ("live" as const)
          : ("setup" as const),
        resetPreview,
      }
    : null;

  return (
    <HostHomeClient
      hostName={host.display_name}
      hostSubtitle={host.default_venue ?? "Independent"}
      defaultVenue={host.default_venue ?? DEFAULT_VENUE_FALLBACK}
      isFirstNightComplete={isFirstNightComplete}
      isFounder={host.role === "founder"}
      isPaywallBypassed={host.is_paywall_bypassed}
      subscriptionStatus={host.subscription_status}
      previousGames={previousRows}
      pastNightTotal={pastNightTotal}
      inSetup={inSetupRows}
      lifetime={lifetime}
      tonight={tonight}
    />
  );
}

async function fetchLifetimeTotals(
  hostId: string,
): Promise<{ nights: number; questions: number }> {
  const admin = getSupabaseAdmin();
  const { count: nightCount } = await admin
    .from("nights")
    .select("id", { count: "exact", head: true })
    .eq("host_id", hostId)
    .not("opened_at", "is", null);
  // Questions: rough estimate — pull all categories for this host's games
  // and use category_count + 7 ≈ questions per game. For now we count
  // actual questions in categories tied to games owned by the host.
  const { data: hostGames } = await admin
    .from("games")
    .select("id, nights!inner(host_id)")
    .eq("nights.host_id", hostId);
  type HostGameRow = { id: string; nights?: unknown };
  const gameRows = (hostGames as HostGameRow[] | null) ?? [];
  const gameIds = gameRows.map((g) => g.id);
  let questionCount = 0;
  if (gameIds.length > 0) {
    const { data: cats } = await admin
      .from("categories")
      .select("id")
      .in("game_id", gameIds);
    const catIds = ((cats ?? []) as Array<{ id: string }>).map((c) => c.id);
    if (catIds.length > 0) {
      const { count } = await admin
        .from("questions")
        .select("id", { count: "exact", head: true })
        .in("category_id", catIds)
        .eq("is_picked", true);
      questionCount = count ?? 0;
    }
  }
  return { nights: nightCount ?? 0, questions: questionCount };
}
