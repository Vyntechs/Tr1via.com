// Everything the read-only past-night page shows: the night's games, each
// game's topics (one per board slot), the questions that were picked for each
// topic, and the top three on each game's scoreboard.
//
// Server-only: it takes the service-role client because host sessions cannot
// read correct_index. The caller has already proved the host owns the night.

import "server-only";

import type { getSupabaseAdmin } from "@/lib/supabase/admin";
import type { CategoryRow, NightRow } from "@/lib/supabase/types";
import { formatNightDay, nightPlayedAt } from "@/lib/host/nightDates";
import { oneCategoryPerSlot } from "@/lib/host/oneCategoryPerSlot";
import { loadPickedCountsForDoubledSlots } from "@/lib/host/loadSlotPickedCounts";

type SupabaseAdmin = ReturnType<typeof getSupabaseAdmin>;

export interface PastNightQuestion {
  id: string;
  pointValue: number;
  prompt: string;
  options: string[];
  correctIndex: number;
  imageUrl: string | null;
}
export interface PastNightTopic {
  id: string;
  name: string;
  questions: PastNightQuestion[];
}
export interface PastNightGame {
  gameNo: 1 | 2;
  topics: PastNightTopic[];
  standings: Array<{ displayName: string; score: number }>;
}
export interface PastNight {
  nightId: string;
  venue: string;
  playedDay: string;
  playerCount: number;
  games: PastNightGame[];
}

interface QuestionLookupRow {
  id: string;
  category_id: string;
  point_value: number;
  prompt: string;
  options: unknown;
  correct_index: number;
  image_url: string | null;
}
interface ScoreLookupRow {
  game_id: string | null;
  display_name: string | null;
  score: number | null;
}

function failed(table: string, error: { message: string } | null): void {
  if (error) throw new Error(`${table} lookup failed: ${error.message}`);
}

function asOptions(value: unknown): string[] {
  return Array.isArray(value) && value.every((o) => typeof o === "string")
    ? (value as string[])
    : [];
}

export async function loadPastNight(
  admin: SupabaseAdmin,
  night: NightRow,
): Promise<PastNight> {
  const { data: gameData, error: gamesError } = await admin
    .from("games")
    .select("id, game_no")
    .eq("night_id", night.id)
    .order("game_no", { ascending: true });
  failed("games", gamesError);
  const gameRows = ((gameData ?? []) as Array<{ id: string; game_no: number }>).filter(
    (g) => g.game_no === 1 || g.game_no === 2,
  );
  const gameIds = gameRows.map((g) => g.id);

  const playersPromise = admin
    .from("players")
    .select("id", { count: "exact", head: true })
    .eq("night_id", night.id)
    .is("removed_at", null);

  let categories: CategoryRow[] = [];
  let questionRows: QuestionLookupRow[] = [];
  let scoreRows: ScoreLookupRow[] = [];
  if (gameIds.length > 0) {
    const [cats, scores] = await Promise.all([
      admin
        .from("categories")
        .select("*")
        .in("game_id", gameIds)
        .order("position", { ascending: true }),
      admin
        .from("game_scores")
        .select("game_id, display_name, score")
        .in("game_id", gameIds)
        .order("score", { ascending: false }),
    ]);
    failed("categories", cats.error);
    failed("game_scores", scores.error);
    const allCategories = (cats.data ?? []) as CategoryRow[];
    // A slot doubled before the one-per-slot fix shows once, as the same row
    // every other screen picks for it.
    categories = oneCategoryPerSlot(
      allCategories,
      await loadPickedCountsForDoubledSlots(admin, allCategories),
    );
    scoreRows = (scores.data ?? []) as ScoreLookupRow[];
    if (categories.length > 0) {
      const qs = await admin
        .from("questions")
        .select("id, category_id, point_value, prompt, options, correct_index, image_url")
        .in("category_id", categories.map((c) => c.id))
        .eq("is_picked", true)
        .order("point_value", { ascending: true });
      failed("questions", qs.error);
      questionRows = (qs.data ?? []) as QuestionLookupRow[];
    }
  }

  const players = await playersPromise;
  failed("players", players.error);

  const games: PastNightGame[] = gameRows.map((g) => ({
    gameNo: g.game_no as 1 | 2,
    topics: categories
      .filter((c) => c.game_id === g.id)
      .map((c) => ({
        id: c.id,
        name: c.name,
        questions: questionRows
          .filter((q) => q.category_id === c.id)
          .map((q) => ({
            id: q.id,
            pointValue: q.point_value,
            prompt: q.prompt,
            options: asOptions(q.options),
            correctIndex: q.correct_index,
            imageUrl: q.image_url,
          })),
      })),
    standings: scoreRows
      .filter((s) => s.game_id === g.id)
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
      .slice(0, 3)
      .map((s) => ({ displayName: s.display_name ?? "Player", score: s.score ?? 0 })),
  }));

  return {
    nightId: night.id,
    venue: night.venue_name,
    playedDay: formatNightDay(nightPlayedAt(night)),
    playerCount: players.count ?? 0,
    games,
  };
}
