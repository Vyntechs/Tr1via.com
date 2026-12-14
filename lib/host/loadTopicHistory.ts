import "server-only";

// The host's past topic runs: each category she actually played, with the
// date its night was played and how her room did. Callers turn the runs into
// history with buildTopicHistory and decide what to show when this throws.
//
// A category is a run only when its own game has started. The current night
// never yields runs; its board names come back as `tonight` instead. Room
// scores are not loaded yet: the lookup they need is on hold in
// supabase/proposed/20261213_host_topic_scores.sql, so every run's score is null.

import type { getSupabaseAdmin } from "@/lib/supabase/admin";
import { nightPlayedAt } from "@/lib/host/nightDates";
import type { TopicRun } from "@/lib/host/topicHistory";
import { oneCategoryPerSlot, type SlotCategoryLike } from "@/lib/host/oneCategoryPerSlot";
import { loadPickedCountsForDoubledSlots } from "@/lib/host/loadSlotPickedCounts";

type SupabaseAdmin = ReturnType<typeof getSupabaseAdmin>;

export interface LoadedTopicRuns {
  runs: TopicRun[];
  tonight: string[];
}

type NestedCategory = SlotCategoryLike & { name: string; topic: string };
interface NestedGame {
  id: string;
  game_no: number;
  started_at: string | null;
  categories: NestedCategory[] | null;
}
interface NightWithGames {
  id: string;
  opened_at: string | null;
  scheduled_at: string | null;
  created_at: string;
  games?: NestedGame[] | null;
}

const SELECT =
  "id, opened_at, scheduled_at, created_at, games(id, game_no, started_at, categories(id, name, topic, game_id, position, state, created_at))";

export async function loadTopicRuns(
  admin: SupabaseAdmin,
  hostId: string,
  opts: { currentNightId?: string } = {},
): Promise<LoadedTopicRuns> {
  const nightsRes = await admin.from("nights").select(SELECT).eq("host_id", hostId);
  if (nightsRes.error) throw new Error(nightsRes.error.message);

  const nights = (nightsRes.data ?? []) as unknown as NightWithGames[];
  const runs: TopicRun[] = [];
  const tonight: string[] = [];

  for (const night of nights) {
    const games = [...(night.games ?? [])].sort((a, b) => a.game_no - b.game_no);
    const all = games.flatMap((g) => g.categories ?? []);
    const board = oneCategoryPerSlot(all, await loadPickedCountsForDoubledSlots(admin, all));
    const isCurrent = night.id === opts.currentNightId;
    const playedAt = nightPlayedAt(night);

    for (const g of games) {
      if (!isCurrent && !g.started_at) continue;
      const cats = board.filter((c) => c.game_id === g.id).sort((a, b) => a.position - b.position);
      for (const c of cats) {
        if (isCurrent) {
          tonight.push(c.name);
        } else {
          runs.push({
            categoryId: c.id,
            name: c.name,
            topic: c.topic,
            playedAt,
            answered: null,
            correct: null,
          });
        }
      }
    }
  }
  return { runs, tonight };
}
