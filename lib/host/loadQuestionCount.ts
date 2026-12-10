// How many questions a host has picked, across every game she has run: ONE
// head-count request, so the request does not grow with her history. Returns
// null (and logs) when it fails, so the page shows no number instead of a
// wrong one.

import type { getSupabaseAdmin } from "@/lib/supabase/admin";

export async function loadQuestionCount(
  admin: ReturnType<typeof getSupabaseAdmin>,
  hostId: string,
): Promise<number | null> {
  const { count, error } = await admin
    .from("questions")
    .select("id, categories!inner(games!inner(nights!inner(host_id)))", {
      count: "exact",
      head: true,
    })
    .eq("is_picked", true)
    .eq("categories.games.nights.host_id", hostId);
  if (error || count === null) {
    console.error("[host] question count failed", error?.message ?? "no count returned");
    return null;
  }
  return count;
}
