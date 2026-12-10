// All of a host's nights, with their games and topic names, in ONE request.
//
// The host home page used to collect every game id and category id into
// `.in(...)` filters, so the request URL grew with every night a host ran.
// This reads nights with their games and categories nested, filtered only by
// the host, so the URL stays the same size however many nights exist.
//
// A slot that holds two category rows (see oneCategoryPerSlot) shows once.
// Picked counts, which decide the winner, are only looked up for a night
// that actually has a doubled slot; a clean night makes no second request.

import type { getSupabaseAdmin } from "@/lib/supabase/admin";
import type { GameRow, NightRow } from "@/lib/supabase/types";
import { oneCategoryPerSlot, type SlotCategoryLike } from "@/lib/host/oneCategoryPerSlot";
import { loadPickedCountsForDoubledSlots } from "@/lib/host/loadSlotPickedCounts";

type SupabaseAdmin = ReturnType<typeof getSupabaseAdmin>;

export interface HostNightSummary {
  night: NightRow;
  games: Array<Pick<GameRow, "id" | "game_no" | "state" | "started_at" | "ended_at">>;
  /** One name per board slot, game 1 then game 2, each in position order. */
  topicsByGame: [string[], string[]];
}

type NestedCategory = SlotCategoryLike & { name: string };
type NestedGame = Pick<GameRow, "id" | "game_no" | "state" | "started_at" | "ended_at"> & {
  categories: NestedCategory[] | null;
};
type NightWithGames = NightRow & { games: NestedGame[] | null };

const SELECT =
  "*, games(id, game_no, state, started_at, ended_at, categories(id, name, game_id, position, state, created_at))";

/** Newest-created first. Throws on any Supabase error. */
export async function loadHostNights(
  admin: SupabaseAdmin,
  hostId: string,
): Promise<HostNightSummary[]> {
  const { data, error } = await admin
    .from("nights")
    .select(SELECT)
    .eq("host_id", hostId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);

  const nights = (data ?? []) as unknown as NightWithGames[];
  return Promise.all(nights.map((row) => summarize(admin, row)));
}

async function summarize(admin: SupabaseAdmin, row: NightWithGames): Promise<HostNightSummary> {
  const { games: nestedGames, ...night } = row;
  const games = [...(nestedGames ?? [])].sort((a, b) => a.game_no - b.game_no);

  const allCategories = games.flatMap((g) => g.categories ?? []);
  const board = oneCategoryPerSlot(
    allCategories,
    await loadPickedCountsForDoubledSlots(admin, allCategories),
  );

  const namesFor = (game: NestedGame | undefined): string[] =>
    game
      ? board
          .filter((c) => c.game_id === game.id)
          .sort((a, b) => a.position - b.position)
          .map((c) => c.name)
      : [];

  return {
    night: night as NightRow,
    games: games.map((g) => ({
      id: g.id,
      game_no: g.game_no,
      state: g.state,
      started_at: g.started_at,
      ended_at: g.ended_at,
    })),
    topicsByGame: [
      namesFor(games.find((g) => g.game_no === 1)),
      namesFor(games.find((g) => g.game_no === 2)),
    ],
  };
}
