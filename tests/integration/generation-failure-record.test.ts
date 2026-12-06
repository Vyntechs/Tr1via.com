// @vitest-environment node
//
// A build that ends with too few good questions (or crashes) must leave a
// durable record of WHY: a "failed" report row carrying the cause code and the
// rejected questions, and a job row stopped in needs_attention whose
// last_error is the cause code only (never the raw error text).
//
// Runs the REAL generate route against a real Postgres (pglite) with the real
// migrations. Only the outside services (Anthropic, Pexels, realtime
// broadcast, sign-in) are replaced.

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { NextRequest } from "next/server";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest";

const h = vi.hoisted(() => {
  const state = {
    db: null as import("@electric-sql/pglite").PGlite | null,
    afterTasks: [] as Array<() => Promise<void>>,
    owned: null as unknown,
    generateQuestions: vi.fn(),
    verifyAnswers: vi.fn(),
    autoAttachPhoto: vi.fn(),
    broadcast: vi.fn(async () => undefined),
  };

  // Casts for the generation RPC arguments (named-argument call, so the order
  // in the route does not matter).
  const CAST: Record<string, string> = {
    p_category_id: "uuid",
    p_question_id: "uuid",
    p_attempt: "smallint",
    p_observed_attempt: "smallint",
    p_target_count: "smallint",
    p_written_count: "smallint",
    p_certified_count: "smallint",
    p_image_count: "smallint",
    p_flavor: "jsonb",
    p_questions: "jsonb",
    p_report: "jsonb",
    p_assignments: "jsonb",
    p_delete_ids: "uuid[]",
    p_observed_heartbeat_at: "timestamptz",
  };

  async function run(sql: string, params: unknown[]) {
    try {
      const result = await state.db!.query(sql, params);
      return { rows: result.rows as Record<string, unknown>[], error: null };
    } catch (err) {
      return {
        rows: [] as Record<string, unknown>[],
        error: { message: err instanceof Error ? err.message : String(err) },
      };
    }
  }

  // The few supabase-js call shapes the generate route uses.
  function table(name: string) {
    let op: "select" | "update" | "insert" = "select";
    let columns = "*";
    let patch: Record<string, unknown> = {};
    const filters: Array<[string, unknown]> = [];

    async function exec() {
      const where = filters
        .map(([column], i) => `${column} = $${i + 1 + Object.keys(patch).length}`)
        .join(" and ");
      const values = filters.map(([, value]) => value);
      if (op === "insert") {
        // The report store inserts one row; only `report` is an object (jsonb).
        const keys = Object.keys(patch);
        return run(
          `insert into ${name} (${keys.join(", ")}) values (${keys
            .map((_, i) => `$${i + 1}`)
            .join(", ")}) returning *`,
          keys.map((key) => {
            const value = patch[key];
            return value !== null && typeof value === "object"
              ? JSON.stringify(value)
              : value;
          }),
        );
      }
      if (op === "update") {
        const keys = Object.keys(patch);
        const sets = keys.map((key, i) => `${key} = $${i + 1}`).join(", ");
        return run(
          `update ${name} set ${sets} where ${where} returning *`,
          [...keys.map((key) => patch[key]), ...values],
        );
      }
      return run(`select ${columns} from ${name} where ${where}`, values);
    }

    const builder = {
      select(cols: string) {
        if (op === "select") columns = cols;
        return builder;
      },
      insert(values: Record<string, unknown>) {
        op = "insert";
        patch = values;
        return builder;
      },
      update(values: Record<string, unknown>) {
        op = "update";
        patch = values;
        return builder;
      },
      eq(column: string, value: unknown) {
        filters.push([column, value]);
        return builder;
      },
      async maybeSingle() {
        const { rows, error } = await exec();
        return { data: error ? null : (rows[0] ?? null), error };
      },
      then(
        resolve: (value: unknown) => unknown,
        reject: (reason: unknown) => unknown,
      ) {
        return exec().then(
          ({ rows, error }) => resolve({ data: error ? null : rows, error }),
          reject,
        );
      },
    };
    return builder;
  }

  const admin = {
    from: (name: string) => table(name),
    async rpc(name: string, args: Record<string, unknown>) {
      const keys = Object.keys(args);
      const named = keys
        .map((key, i) => `${key} => $${i + 1}::${CAST[key] ?? "text"}`)
        .join(", ");
      const params = keys.map((key) => {
        const value = args[key];
        if (value !== null && typeof value === "object" && key !== "p_delete_ids") {
          return JSON.stringify(value);
        }
        return value;
      });
      const { rows, error } = await run(
        `select public.${name}(${named}) as result`,
        params,
      );
      return { data: error ? null : rows[0]?.result, error };
    },
  };

  return { ...state, state, admin };
});

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  // Run the background work when the test says so, not after a real response.
  after: (task: () => Promise<void>) => {
    h.state.afterTasks.push(task);
  },
}));
vi.mock("@/lib/api/auth", () => ({
  requireOwnedCategory: vi.fn(async () => h.state.owned),
}));
vi.mock("@/lib/supabase/admin", () => ({ getSupabaseAdmin: () => h.admin }));
vi.mock("@/lib/api/broadcast", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/broadcast")>()),
  broadcastToCategory: h.state.broadcast,
}));
vi.mock("@/lib/ai/generate-questions", () => ({
  generateQuestions: h.state.generateQuestions,
  // The failure classifier checks for this error type.
  StreamIdleTimeoutError: class StreamIdleTimeoutError extends Error {},
}));
vi.mock("@/lib/ai/verify-answers", () => ({
  verifyAnswers: h.state.verifyAnswers,
}));
vi.mock("@/lib/ai/auto-attach-photo", () => ({
  autoAttachPhoto: h.state.autoAttachPhoto,
}));

import { POST } from "@/app/api/categories/[id]/generate/route";

const MIGRATIONS_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../supabase/migrations",
);
// Same migration list the fencing tests use for the generation functions.
// DELIBERATELY leaves out 20261021120000_host_question_engine_settings.sql:
// Vercel previews run against the live database, where that table does not
// exist until the migration is applied by hand. Keeping it out here is what
// proves a build still finishes (as "classic") with the table missing; see
// the "engine settings table missing" test below. Do not add it.
const MIGRATIONS = [
  "0001_init.sql",
  "0015_question_generation_reports.sql",
  "0016_question_generation_reports_privileges.sql",
  "0019_question_generation_jobs.sql",
  "0020_question_generation_jobs_advisor_fixes.sql",
  "0029_generation_attempt_fencing.sql",
  "0030_questions_photo_query.sql",
  "0031_atomic_board_slot_selection.sql",
  "20260831135541_host_image_authority.sql",
];

describe("a failed build records its cause", () => {
  let db: PGlite;
  let hostId = "";
  let nightId = "";
  let gameId = "";
  let position = 0;
  let consoleError: ReturnType<typeof vi.spyOn>;
  let clockSkewMs = 0;

  const one = async <T>(sql: string, params: unknown[] = []) =>
    (await db.query<T>(sql, params)).rows[0]!;

  beforeAll(async () => {
    db = new PGlite();
    h.state.db = db;
    await db.exec(`
      create schema if not exists extensions;
      create schema if not exists auth;
      create table if not exists auth.users (id uuid primary key default gen_random_uuid());
      create or replace function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('test.auth_uid', true), '')::uuid
      $$;
      create role anon nologin;
      create role authenticated nologin;
      create role service_role nologin bypassrls;
    `);
    for (const migration of MIGRATIONS) {
      await db.exec(readFileSync(path.join(MIGRATIONS_DIR, migration), "utf8"));
    }
    const user = await one<{ id: string }>(
      "insert into auth.users default values returning id",
    );
    hostId = (
      await one<{ id: string }>(
        "insert into hosts (user_id, display_name) values ($1, 'Test Host') returning id",
        [user.id],
      )
    ).id;
    nightId = (
      await one<{ id: string }>(
        "insert into nights (host_id, venue_name, room_code) values ($1, 'Venue', 'FAILRC') returning id",
        [hostId],
      )
    ).id;
    gameId = (
      await one<{ id: string }>(
        "insert into games (night_id, game_no) values ($1, 1) returning id",
        [nightId],
      )
    ).id;
  }, 60_000);

  afterAll(async () => {
    await db?.close();
  });

  beforeEach(() => {
    h.state.afterTasks.length = 0;
    h.state.generateQuestions.mockReset();
    h.state.verifyAnswers.mockReset();
    h.state.autoAttachPhoto.mockReset();
    h.state.broadcast.mockClear();
    clockSkewMs = 0;
    const realNow = Date.now.bind(Date);
    vi.spyOn(Date, "now").mockImplementation(() => realNow() + clockSkewMs);
    consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);

    // Every check passes unless a test says a prompt is rejected.
    h.state.verifyAnswers.mockImplementation(
      async (
        questions: Array<{ prompt: string }>,
        opts: { mode?: string },
      ) =>
        questions.map((question, index) => ({
          index,
          markedAnswerIsCorrect: !question.prompt.includes("REJECTME"),
          ambiguous: false,
          factBlurbIsCorrect: opts.mode === "adversarial" ? true : null,
          answerableWithoutImage: true,
          fitsRequestedTopic: true,
        })),
    );
    let photoNo = 0;
    h.state.autoAttachPhoto.mockImplementation(async () => {
      photoNo += 1;
      return {
        imageUrl: `https://images.pexels.com/new-photo-${photoNo}.jpg`,
        attribution: "Pexels test",
        alternatives: [],
        source: "primary",
      };
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

    async function draftCategory(name: string) {
    const category = await one<{ id: string }>(
      `insert into categories (game_id, name, topic, position, state)
       values ($1, $2, $2, $3, 'draft') returning id`,
      [gameId, name, position++],
    );
    h.state.owned = {
      ok: true,
      host: {
        id: hostId,
        role: "host",
        is_paywall_bypassed: true,
        trial_ends_at: null,
        subscription_status: null,
      },
      night: { id: nightId, theme_key: "house" },
      category: {
        id: category.id,
        game_id: gameId,
        name,
        topic: name,
        state: "draft",
      },
    };
    return category.id;
  }

  async function press(categoryId: string) {
    const res = await POST(
      new NextRequest(`http://test/api/categories/${categoryId}/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      }),
      { params: Promise.resolve({ id: categoryId }) },
    );
    for (const task of h.state.afterTasks.splice(0)) await task();
    return res;
  }

  const q = (prompt: string) => ({
    prompt,
    options: ["Alpha", "Bravo", "Charlie", "Delta"],
    correctIndex: 0,
    difficulty: 3,
    factBlurb: "A fact.",
    photoQuery: "a scene",
  });

  const jobRow = (categoryId: string) =>
    one<{ phase: string; last_error: string | null; row: string }>(
      `select phase, last_error, to_jsonb(j)::text as row
       from question_generation_jobs j where category_id = $1`,
      [categoryId],
    );
  const reportRows = async (categoryId: string) =>
    (
      await db.query<{
        status: string;
        cause: string | null;
        rounds: Array<{ rejected?: Array<{ prompt: string; reasons: string[] }> }>;
        row: string;
      }>(
        `select status, report->>'failureCause' as cause, report->'rounds' as rounds,
                to_jsonb(r)::text as row
         from question_generation_reports r where category_id = $1`,
        [categoryId],
      )
    ).rows;

  test("too few good questions: failed report with cause and rejected prompts, saved questions kept", async () => {
    const categoryId = await draftCategory("Too Few");
    let call = 0;
    h.state.generateQuestions.mockImplementation(async () => {
      const r = call++;
      return r === 0
        ? [
            q("Good question one about this topic"),
            q("Good question two about this topic"),
            q("Good question three about this topic"),
            q("Bad question alpha REJECTME"),
            q("Bad question beta REJECTME"),
          ]
        : [q(`Bad question round ${r} REJECTME`)];
    });

    const res = await press(categoryId);
    expect(res.status).toBe(202);

    const reports = await reportRows(categoryId);
    expect(reports).toHaveLength(1);
    expect(reports[0]!.status).toBe("failed");
    expect(reports[0]!.cause).toBe("not_enough_good_questions");
    const rejected = reports[0]!.rounds.flatMap((r) => r.rejected ?? []);
    const prompts = rejected.map((r) => r.prompt);
    expect(prompts).toContain("Bad question alpha REJECTME");
    expect(prompts).toContain("Bad question beta REJECTME");
    expect(rejected.every((r) => r.reasons.length > 0)).toBe(true);

    const job = await jobRow(categoryId);
    expect(job.phase).toBe("needs_attention");
    expect(job.last_error).toBe("not_enough_good_questions");

    const saved = await db.query<{ prompt: string }>(
      "select prompt from questions where category_id = $1 order by prompt",
      [categoryId],
    );
    expect(saved.rows.map((r) => r.prompt)).toEqual([
      "Good question one about this topic",
      "Good question three about this topic",
      "Good question two about this topic",
    ]);
  });

  test("an unexpected crash stores only the code 'unknown', never the error text", async () => {
    const categoryId = await draftCategory("Crash");
    h.state.generateQuestions.mockRejectedValue(new Error("sk-ant-FAKEKEY123 boom"));

    await press(categoryId);

    const reports = await reportRows(categoryId);
    expect(reports).toHaveLength(1);
    expect(reports[0]!.status).toBe("failed");
    expect(reports[0]!.cause).toBe("unknown");
    const job = await jobRow(categoryId);
    expect(job.phase).toBe("needs_attention");
    expect(job.last_error).toBe("unknown");

    expect(reports[0]!.row).not.toContain("FAKEKEY");
    expect(job.row).not.toContain("FAKEKEY");
    const everywhere = JSON.stringify([
      h.state.broadcast.mock.calls,
      consoleError.mock.calls,
    ]);
    expect(everywhere).not.toContain("FAKEKEY");
  });
});
