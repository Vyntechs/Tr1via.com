// @vitest-environment node

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

const MIGRATIONS = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../supabase/migrations",
);
const MANUAL_SAVE_PAUSED_BUILD = path.join(
  MIGRATIONS,
  "20261206200000_manual_save_paused_build.sql",
);

interface JobRow {
  attempt: number;
  phase: string;
  target_count: number;
  written_count: number;
  certified_count: number;
  image_count: number;
  last_error: string | null;
}

function manualQuestions(count: number, label = "Heather typed") {
  return Array.from({ length: count }, (_, index) => ({
    prompt: `${label} ${index + 1}`,
    options: ["A", "B", "C", "D"],
    correct_index: index % 4,
    image_url: null,
    fact_blurb: null,
  }));
}

describe("manual save takes over a paused question build", () => {
  let db: PGlite;
  let seq = 0;

  async function seedCategory(options: {
    state: "draft" | "review" | "generating";
    job?: { phase: string; heartbeatAge: string };
  }) {
    seq += 1;
    const user = await db.query<{ id: string }>(
      "insert into auth.users default values returning id",
    );
    const host = await db.query<{ id: string }>(
      "insert into hosts (user_id, display_name) values ($1, 'Heather') returning id",
      [user.rows[0].id],
    );
    const night = await db.query<{ id: string }>(
      "insert into nights (host_id, venue_name, room_code) values ($1, 'Venue', $2) returning id",
      [host.rows[0].id, `PAUSE${seq}`],
    );
    const game = await db.query<{ id: string }>(
      "insert into games (night_id, game_no) values ($1, 1) returning id",
      [night.rows[0].id],
    );
    const category = await db.query<{ id: string }>(
      "insert into categories (game_id, name, topic, position, state) values ($1, 'Snakes', 'Snakes', 0, $2) returning id",
      [game.rows[0].id, options.state],
    );
    const categoryId = category.rows[0].id;
    // Four unpicked AI candidates the failed build already wrote.
    for (let index = 0; index < 4; index += 1) {
      await db.query(
        `insert into questions
          (category_id, difficulty, prompt, options, correct_index, source, is_picked, point_value)
         values ($1, $2, $3, '["A","B","C","D"]'::jsonb, 0, 'ai', false, null)`,
        [categoryId, index + 1, `AI candidate ${index + 1}`],
      );
    }
    if (options.job) {
      await db.query(
        `insert into question_generation_jobs (
           category_id, game_id, night_id, host_id, phase, target_count,
           written_count, certified_count, image_count, attempt, last_error,
           heartbeat_at
         ) values (
           $1, $2, $3, $4, $5, 20, 5, 3, 2, 3, 'provider timed out',
           now() - $6::interval
         )`,
        [
          categoryId,
          game.rows[0].id,
          night.rows[0].id,
          host.rows[0].id,
          options.job.phase,
          options.job.heartbeatAge,
        ],
      );
    }
    return { categoryId, gameId: game.rows[0].id };
  }

  async function readJob(categoryId: string) {
    return (
      await db.query<JobRow>(
        `select attempt, phase, target_count, written_count, certified_count,
                image_count, last_error
           from question_generation_jobs where category_id = $1`,
        [categoryId],
      )
    ).rows[0];
  }

  async function readCategoryState(categoryId: string) {
    return (
      await db.query<{ state: string }>(
        "select state from categories where id = $1",
        [categoryId],
      )
    ).rows[0].state;
  }

  async function countSources(categoryId: string) {
    return (
      await db.query<{ ai: number; host_edit: number; total: number }>(
        `select count(*) filter (where source = 'ai')::integer as ai,
                count(*) filter (where source = 'host-edit')::integer as host_edit,
                count(*)::integer as total
           from questions where category_id = $1`,
        [categoryId],
      )
    ).rows[0];
  }

  function save(categoryId: string, count = 7) {
    return db.query<{ result: { questions: unknown[] } }>(
      "select replace_category_with_manual_questions($1, $2::jsonb) as result",
      [categoryId, JSON.stringify(manualQuestions(count))],
    );
  }

  beforeAll(async () => {
    db = new PGlite();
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
    for (const migration of [
      "0001_init.sql",
      "0002_rls.sql",
      "0012_swap_point_value.sql",
      "0015_question_generation_reports.sql",
      "0016_question_generation_reports_privileges.sql",
      "0019_question_generation_jobs.sql",
      "0020_question_generation_jobs_advisor_fixes.sql",
      "0021_live_security_gate.sql",
      "0029_generation_attempt_fencing.sql",
      "0031_atomic_board_slot_selection.sql",
    ]) {
      await db.exec(readFileSync(path.join(MIGRATIONS, migration), "utf8"));
    }
    if (existsSync(MANUAL_SAVE_PAUSED_BUILD)) {
      await db.exec(readFileSync(MANUAL_SAVE_PAUSED_BUILD, "utf8"));
    }
  });

  afterAll(async () => {
    await db.close();
  });

  test("a paused (needs_attention) build is taken over: seven host rows, job fenced to a new attempt", async () => {
    const { categoryId } = await seedCategory({
      state: "generating",
      job: { phase: "needs_attention", heartbeatAge: "10 seconds" },
    });

    const result = await save(categoryId);

    expect(result.rows[0].result.questions).toHaveLength(7);
    expect(await readCategoryState(categoryId)).toBe("ready");
    expect(await countSources(categoryId)).toEqual({ ai: 0, host_edit: 7, total: 7 });
    const job = await readJob(categoryId);
    expect(job).toMatchObject({
      attempt: 4,
      phase: "ready",
      certified_count: job.target_count,
      written_count: 20,
      image_count: 2,
      last_error: null,
    });
  });

  test("after the takeover the old worker's commit is fenced out and adds no rows", async () => {
    // A stalled (not failed) worker still holds a live attempt, so its
    // commits apply until the manual save takes the build over.
    const { categoryId } = await seedCategory({
      state: "generating",
      job: { phase: "writing", heartbeatAge: "5 minutes" },
    });
    const workerCommit = (prompt: string) =>
      db.query<{ result: { applied: boolean; code: string } }>(
        "select commit_generation_questions($1, 3::smallint, $2::jsonb, '{}'::uuid[]) as result",
        [
          categoryId,
          JSON.stringify([
            {
              id: crypto.randomUUID(),
              prompt,
              options: ["A", "B", "C", "D"],
              correctIndex: 0,
              difficulty: 4,
              factBlurb: "Worker fact.",
            },
          ]),
        ],
      );

    const before = await workerCommit("Worker question before takeover");
    expect(before.rows[0].result).toMatchObject({ applied: true });

    await save(categoryId);
    const late = await workerCommit("Late worker question");

    expect(late.rows[0].result).toMatchObject({ applied: false });
    expect(await countSources(categoryId)).toEqual({ ai: 0, host_edit: 7, total: 7 });
    expect(await readCategoryState(categoryId)).toBe("ready");
  });

  test("after the takeover a resume claim with the exact new observation is refused", async () => {
    const { categoryId } = await seedCategory({
      state: "generating",
      job: { phase: "needs_attention", heartbeatAge: "10 seconds" },
    });
    await save(categoryId);

    // Observe attempt/phase/heartbeat in SQL so the timestamp round-trips
    // exactly; the refusal must come from the resume predicate itself.
    const claim = await db.query<{ result: { applied: boolean } }>(
      `select claim_question_generation_resume(
         category_id, attempt, 'ready', heartbeat_at, '{}'::jsonb
       ) as result
         from question_generation_jobs where category_id = $1`,
      [categoryId],
    );

    expect(claim.rows[0].result).toMatchObject({ applied: false });
    expect(await readCategoryState(categoryId)).toBe("ready");
    expect((await readJob(categoryId)).attempt).toBe(4);
  });

  test("a build whose heartbeat is stale (writing, 5 minutes old) is taken over", async () => {
    const { categoryId } = await seedCategory({
      state: "generating",
      job: { phase: "writing", heartbeatAge: "5 minutes" },
    });

    await save(categoryId);

    expect(await readCategoryState(categoryId)).toBe("ready");
    expect(await countSources(categoryId)).toEqual({ ai: 0, host_edit: 7, total: 7 });
    expect(await readJob(categoryId)).toMatchObject({ attempt: 4, phase: "ready" });
  });

  test("a live build (writing, fresh heartbeat) is refused and nothing changes", async () => {
    const { categoryId } = await seedCategory({
      state: "generating",
      job: { phase: "writing", heartbeatAge: "0 seconds" },
    });

    const error = await save(categoryId).then(
      () => null,
      (caught: { message: string; code?: string }) => caught,
    );

    expect(error?.message).toMatch(/question build still running/);
    expect(error?.code).toBe("55000");
    expect(await readCategoryState(categoryId)).toBe("generating");
    expect(await readJob(categoryId)).toMatchObject({ attempt: 3, phase: "writing" });
    expect(await countSources(categoryId)).toEqual({ ai: 4, host_edit: 0, total: 4 });
  });

  test("a generating category with no job row is refused as a running build", async () => {
    const { categoryId } = await seedCategory({ state: "generating" });

    await expect(save(categoryId)).rejects.toThrow(/question build still running/);
    expect(await readCategoryState(categoryId)).toBe("generating");
    expect(await countSources(categoryId)).toEqual({ ai: 4, host_edit: 0, total: 4 });
  });

  test("an invalid payload on a paused build rolls back the job takeover too", async () => {
    const { categoryId } = await seedCategory({
      state: "generating",
      job: { phase: "needs_attention", heartbeatAge: "10 seconds" },
    });

    await expect(save(categoryId, 6)).rejects.toThrow(
      /exactly seven valid manual questions are required/,
    );

    expect(await readCategoryState(categoryId)).toBe("generating");
    expect(await readJob(categoryId)).toMatchObject({
      attempt: 3,
      phase: "needs_attention",
      certified_count: 3,
      last_error: "provider timed out",
    });
    expect(await countSources(categoryId)).toEqual({ ai: 4, host_edit: 0, total: 4 });
  });

  test("a draft category saves exactly as before (regression)", async () => {
    const { categoryId } = await seedCategory({ state: "draft" });

    const result = await save(categoryId);

    expect(result.rows[0].result.questions).toHaveLength(7);
    expect(await readCategoryState(categoryId)).toBe("ready");
    expect(await countSources(categoryId)).toEqual({ ai: 0, host_edit: 7, total: 7 });
  });

  test("locks the job row, then the game, then the category row", async () => {
    const definition = (
      await db.query<{ definition: string }>(
        `select pg_get_functiondef(
           'public.replace_category_with_manual_questions(uuid,jsonb)'::regprocedure
         ) as definition`,
      )
    ).rows[0].definition.toLowerCase();

    const jobSelect = definition.indexOf("from public.question_generation_jobs");
    const jobLock = definition.indexOf("for update", jobSelect);
    const gameLock = definition.indexOf("_lock_board_authoring_game");
    const categoryLock = definition.indexOf("for update", gameLock);

    expect(jobSelect).toBeGreaterThan(-1);
    expect(jobLock).toBeGreaterThan(jobSelect);
    expect(gameLock).toBeGreaterThan(jobLock);
    expect(categoryLock).toBeGreaterThan(gameLock);
    // The first row lock in the whole body is the job row's.
    expect(definition.indexOf("for update")).toBe(jobLock);
  });

  test("stays a private security-definer RPC callable only by the service role", async () => {
    const security = (
      await db.query<{
        security_definer: boolean;
        config: string[] | null;
        anon: boolean;
        authenticated: boolean;
        service_role: boolean;
      }>(
        `select p.prosecdef as security_definer,
                p.proconfig as config,
                has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
                has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated,
                has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role
           from pg_proc p
          where p.oid = 'public.replace_category_with_manual_questions(uuid,jsonb)'::regprocedure`,
      )
    ).rows[0];

    expect(existsSync(MANUAL_SAVE_PAUSED_BUILD)).toBe(true);
    expect(security).toEqual({
      security_definer: true,
      config: ["search_path=pg_catalog, public"],
      anon: false,
      authenticated: false,
      service_role: true,
    });
  });
});
