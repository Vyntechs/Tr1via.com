// /host/topics — every topic she has run, newest first, with how her room did.

import { redirect } from "next/navigation";
import { getSupabaseServer } from "@/lib/supabase/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import type { HostRow } from "@/lib/supabase/types";
import { loadTopicRuns } from "@/lib/host/loadTopicHistory";
import { buildTopicHistory } from "@/lib/host/topicHistory";
import { resolveTheme } from "@/lib/theme/resolveTheme";
import { HostTopicHistory } from "@/components/host/HostTopicHistory";

export const dynamic = "force-dynamic";

export default async function HostTopicsPage() {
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

  const { runs } = await loadTopicRuns(admin, host.id);

  return (
    <HostTopicHistory
      themeKey={resolveTheme(null, host)}
      entries={buildTopicHistory(runs, new Date())}
    />
  );
}
