// @vitest-environment node
//
// host_topic_scores: one read-only JSON value, per category id, of how many
// answers a host's rooms gave and how many were right. Full schema on PGlite.
// The function is on hold (supabase/proposed/, not applied in production), so
// this applies every migration and then the proposed file.

import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, test } from "vitest";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const MIGRATIONS = path.join(ROOT, "supabase/migrations");
const PROPOSAL = path.join(ROOT, "supabase/proposed/20261213_host_topic_scores.sql");

let db: PGlite;
let hostA: string;
let hostEmpty: string;
let catA1: string;
let catA2: string;

let seq = 0;
async function id(sql: string, params: unknown[] = []) {
  return (await db.query<{ id: string }>(`${sql} returning id`, params)).rows[0].id;
}
async function newHost() {
  const user = await id("insert into auth.users default values");
  return id("insert into hosts (user_id, display_name) values ($1, 'H')", [user]);
}
async function newCategory(host: string) {
  const n = ++seq;
  const night = await id(
    "insert into nights (host_id, venue_name, room_code) values ($1, 'V', $2)",
    [host, `TS${String(n).padStart(4, "0")}`],
  );
  const game = await id("insert into games (night_id, game_no) values ($1, 1)", [night]);
  const cat = await id(
    "insert into categories (game_id, name, topic, position) values ($1, 'C', 'T', 0)",
    [game],
  );
  return { night, cat };
}
async function answer(night: string, cat: string, isCorrect: boolean | null) {
  const q = await id(
    `insert into questions (category_id, prompt, options, correct_index, played_at)
     values ($1, 'p', '["a","b","c","d"]', 0, now())`,
    [cat],
  );
  const p = await id(
    "insert into players (night_id, device_id, display_name) values ($1, gen_random_uuid(), 'P')",
    [night],
  );
  await db.query(
    `insert into answers (question_id, player_id, chosen_index, scramble, ms_to_lock, is_correct)
     values ($1, $2, 0, '[0,1,2,3]', 1000, $3)`,
    [q, p, isCorrect],
  );
}
async function scores(host: string) {
  return (await db.query<{ s: unknown }>("select public.host_topic_scores($1) as s", [host]))
    .rows[0].s;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create schema if not exists extensions;
    create schema if not exists auth;
    create table if not exists auth.users (id uuid primary key default gen_random_uuid());
    create or replace function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
    create or replace function auth.role() returns text language sql stable as $$ select null::text $$;
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create publication supabase_realtime;
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean,
      file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key default gen_random_uuid(),
      bucket_id text, name text, owner uuid);
    create function storage.foldername(text) returns text[] language sql
      as $$ select string_to_array($1, '/') $$;
    set check_function_bodies = off;
  `);
  for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(path.join(MIGRATIONS, file), "utf8"));
  }
  await db.exec(readFileSync(PROPOSAL, "utf8"));

  hostA = await newHost();
  hostEmpty = await newHost();
  const hostB = await newHost();

  const a = await newCategory(hostA);
  catA1 = a.cat;
  await answer(a.night, catA1, true);
  await answer(a.night, catA1, true);
  await answer(a.night, catA1, false);
  // second category in the same game
  const game = (await db.query<{ id: string }>("select game_id as id from categories where id = $1", [catA1])).rows[0].id;
  catA2 = await id(
    "insert into categories (game_id, name, topic, position) values ($1, 'C2', 'T2', 1)",
    [game],
  );
  await answer(a.night, catA2, null);
  // a category with no answers at all
  await id("insert into categories (game_id, name, topic, position) values ($1, 'C3', 'T3', 2)", [game]);

  const b = await newCategory(hostB);
  await answer(b.night, b.cat, true);
}, 60_000);

describe("host_topic_scores", () => {
  test("counts answered and correct per category for that host only", async () => {
    expect(await scores(hostA)).toEqual({
      [catA1]: { answered: 3, correct: 2 },
      [catA2]: { answered: 1, correct: 0 },
    });
  });

  test("a host with nothing gets an empty object", async () => {
    expect(await scores(hostEmpty)).toEqual({});
  });

  test("only the server key may run it", async () => {
    const can = async (role: string) =>
      (
        await db.query<{ ok: boolean }>(
          "select has_function_privilege($1, 'public.host_topic_scores(uuid)', 'execute') as ok",
          [role],
        )
      ).rows[0].ok;
    expect(await can("anon")).toBe(false);
    expect(await can("authenticated")).toBe(false);
    expect(await can("service_role")).toBe(true);
  });
});
