// /host/setup/[nightId]/pick/[categoryId]/manual
//
// The fallback for Phase 10.3: when Claude generation isn't going to
// happen (failure, timeout, or the host's preference), she lands here
// and types her 7 questions herself.
//
// Server Component: validates ownership, pulls the category for the
// breadcrumb, then hands off to HostSetupManualClient (client) for the
// stateful form + submit.
//
// Keep mode (?keep=1, from "Keep these N + write M more" on the not-enough
// screen): the questions the paused build already made are pre-filled into
// rows 1..N. They are read with the service-role client, only after
// ownership is confirmed, because host sessions can't read correct_index.

import { notFound, redirect } from "next/navigation";
import { requireOwnedCategory } from "@/lib/api/auth";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import type { HostGenManualQuestionInput } from "@/components/host/gen";
import type { QuestionRow } from "@/lib/supabase/types";
import { resolveTheme } from "@/lib/theme/resolveTheme";
import { redirectIfNightFinished } from "@/lib/host/redirectFinishedNight";
import { HostSetupManualClient } from "./HostSetupManualClient";

export const dynamic = "force-dynamic";

const BOARD_SIZE = 7;

export default async function SetupManualPage({
  params,
  searchParams,
}: {
  params: Promise<{ nightId: string; categoryId: string }>;
  searchParams: Promise<{ keep?: string | string[] }>;
}) {
  const [{ nightId, categoryId }, qs] = await Promise.all([params, searchParams]);
  const keep = qs.keep === "1";
  const owned = await requireOwnedCategory(categoryId);
  if (!owned.ok) {
    if (owned.status === 404) notFound();
    redirect("/login");
  }
  await redirectIfNightFinished(getSupabaseAdmin(), owned.night);
  // Defensive: keep the URL honest. If the category's parent night does
  // not match what the URL claimed, send the host to the correct one.
  if (owned.night.id !== nightId) {
    redirect(
      `/host/setup/${owned.night.id}/pick/${categoryId}/manual${keep ? "?keep=1" : ""}`,
    );
  }
  // If the category is already locked there's nothing manual to do;
  // bounce back to the pick screen (which surfaces the locked board).
  if (owned.category.state === "ready") {
    redirect(`/host/setup/${nightId}/pick/${categoryId}`);
  }

  let initial: HostGenManualQuestionInput[] | undefined;
  let keptIds: string[] | undefined;
  if (keep) {
    // `questions` has no created_at column; id breaks difficulty ties so
    // the order (and the draft key built from the ids) is stable.
    const { data } = await getSupabaseAdmin()
      .from("questions")
      .select("id, prompt, options, correct_index, image_url")
      .eq("category_id", categoryId)
      .eq("source", "ai")
      .order("difficulty", { ascending: true })
      .order("id", { ascending: true })
      .limit(BOARD_SIZE);
    const rows = (data ?? []) as Pick<
      QuestionRow,
      "id" | "prompt" | "options" | "correct_index" | "image_url"
    >[];
    if (rows.length > 0) {
      keptIds = rows.map((r) => r.id);
      initial = rows.map((r) => ({
        prompt: r.prompt,
        options: r.options,
        correctIndex: r.correct_index,
        imageUrl: r.image_url,
      }));
    }
  }

  return (
    <HostSetupManualClient
      nightId={nightId}
      categoryId={categoryId}
      categoryName={owned.category.name}
      categoryTopic={owned.category.topic}
      themeKey={resolveTheme(owned.night, owned.host)}
      initial={initial}
      keptIds={keptIds}
    />
  );
}
