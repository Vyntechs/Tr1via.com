// Wipes test data ONLY. Strict allowlist: emails ending in @tr1via.test.
// Cascade deletes flow through to hosts → nights → games → questions →
// players → answers → reveals.
//
// Brandon's host@example.com is structurally incapable of
// being touched by this route — the isTestEmail filter excludes any address
// not ending in @tr1via.test.

import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { listAllAuthUsers } from "@/lib/auth/admin-users";
import { isTestModeEnabled, isTestEmail } from "@/lib/api/require-test-mode";

export async function POST(req: NextRequest) {
  if (!isTestModeEnabled(req)) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const admin = getSupabaseAdmin();
  const usersList = await listAllAuthUsers(admin);
  const testUsers = (usersList.ok ? usersList.users : []).filter((u) => isTestEmail(u.email));

  const testUserIds = testUsers.map((u) => u.id);
  if (testUserIds.length > 0) {
    // question_generation_reports uses ON DELETE SET NULL on host_id, so remove
    // test-host report rows explicitly before cascade-deleting the test users.
    const { data: testHosts } = await admin
      .from("hosts")
      .select("id")
      .in("user_id", testUserIds);
    const testHostIds = (testHosts ?? []).map((h) => h.id);
    if (testHostIds.length > 0) {
      await admin
        .from("question_generation_reports")
        .delete()
        .in("host_id", testHostIds);
    }
  }

  const deleted: string[] = [];
  for (const u of testUsers) {
    const { error } = await admin.auth.admin.deleteUser(u.id);
    if (!error) deleted.push(u.id);
  }

  return NextResponse.json({ deleted: deleted.length });
}
