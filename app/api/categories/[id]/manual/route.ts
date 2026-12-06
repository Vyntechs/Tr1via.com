// POST /api/categories/[id]/manual
//
// The fallback when Claude generation fails (or when the host wants to
// skip generation entirely): she types her 7 questions by hand. The
// route accepts exactly 7 question rows in the order she wants them
// laid out on the board.
//
// Behaviour:
//   - Wipes any existing questions in the category (manual entry is a
//     fresh start — there's no notion of "merging" with prior AI output).
//   - Inserts 7 new rows with source='host-edit', is_picked=true.
//   - Order entered IS the difficulty / point order: row 1 becomes the
//     100-pointer (difficulty=1), row 7 the 700-pointer (difficulty=7).
//     The host has explicit control via the order she types — there's
//     no Claude rating to defer to.
//   - Flips category.state to 'ready' (skipping 'review' — there's
//     nothing to review when she just typed them herself).
//
// Host-only. Refuses if the category is already locked ('ready'); the
// host can unlock by regenerating or by hitting reset elsewhere. A
// 'generating' category is left to the database: it accepts a paused
// build and refuses a live one.

import { NextResponse, type NextRequest } from "next/server";

import { requireOwnedCategory } from "@/lib/api/auth";
import { ManualCategoryBodySchema } from "@/lib/api/schemas";
import {
  badRequest,
  forbidden,
  notFound,
  ok,
  unauthorized,
} from "@/lib/api/responses";
import {
  manualSaveErrorCopy,
  type ManualSaveErrorCode,
} from "@/lib/host/manualSaveMessages";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import type { QuestionInsert } from "@/lib/supabase/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const POINT_VALUES = [100, 200, 300, 400, 500, 600, 700] as const;

// Plain code + copy only; never the raw database or server message.
function saveError(code: ManualSaveErrorCode, status: number) {
  return NextResponse.json(
    { code, error: manualSaveErrorCopy(code) },
    { status },
  );
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id: categoryId } = await context.params;

  const owned = await requireOwnedCategory(categoryId);
  if (!owned.ok) {
    if (owned.status === 401) return unauthorized(owned.error);
    if (owned.status === 403) return forbidden(owned.error);
    return notFound(owned.error);
  }
  const { category } = owned;

  if (category.state === "ready") {
    return saveError("not_editable", 409);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return badRequest("invalid JSON body");
  }
  const parsed = ManualCategoryBodySchema.safeParse(body);
  if (!parsed.success) return badRequest(parsed.error);
  const { questions } = parsed.data;

  // Position-in-array drives difficulty
  // AND point_value — easiest first, hardest last.
  const insertRows: QuestionInsert[] = questions.map((q, idx) => {
    const row: QuestionInsert = {
      category_id: categoryId,
      prompt: q.prompt,
      options: q.options as [string, string, string, string],
      correct_index: q.correctIndex,
      difficulty: idx + 1,
      point_value: POINT_VALUES[idx] as
        | 100
        | 200
        | 300
        | 400
        | 500
        | 600
        | 700,
      source: "host-edit",
      is_picked: true,
    };
    if (q.imageUrl) {
      row.image_url = q.imageUrl;
      row.image_source = "upload";
      row.image_attribution = null;
    } else {
      row.image_url = null;
      row.image_source = null;
      row.image_attribution = null;
    }
    return row;
  });

  // Delete, insert all seven, and mark ready in one database transaction.
  // The RPC locks the canonical game row before touching the category, so
  // Start either waits for the complete manual board or wins and leaves the
  // existing board untouched.
  const admin = getSupabaseAdmin();
  const { data, error } = await (admin.rpc as unknown as (
    name: "replace_category_with_manual_questions",
    args: {
      p_category_id: string;
      p_questions: QuestionInsert[];
    },
  ) => PromiseLike<{
    data: { questions: Array<Record<string, unknown>> } | null;
    error: { code?: string; message?: string } | null;
  }>)("replace_category_with_manual_questions", {
    p_category_id: categoryId,
    p_questions: insertRows,
  });
  if (error) {
    const message = error.message ?? "";
    if (message.includes("game starts")) return saveError("game_started", 409);
    if (message.includes("question build still running")) {
      return saveError("build_running", 409);
    }
    if (message.includes("not editable")) return saveError("not_editable", 409);
    return saveError("save_failed", 500);
  }
  if (!data || !Array.isArray(data.questions)) {
    return saveError("save_failed", 500);
  }

  return ok({ questions: data.questions });
}
