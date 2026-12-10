// @vitest-environment node
//
// Records the protection that already exists in the database: once a game is
// done, its board cannot be renamed or have categories deleted (SQLSTATE 55000).
// While the game is still ready, both work. Full real schema on PGlite.

import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, test } from "vitest";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const MIGRATIONS = path.join(ROOT, "supabase/migrations");

let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  // Just enough of Supabase's own schemas for the migrations to apply.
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
}, 60_000);



let codeNo = 0;
async function gameWithCategory(state: string) {
  const user = await db.query<{ id: string }>("insert into auth.users default values returning id");
  const host = await db.query<{ id: string }>(
    "insert into hosts (user_id, display_name) values ($1, 'Heather') returning id",
    [user.rows[0].id],
  );
  const n = await db.query<{ id: string }>(
    "insert into nights (host_id, venue_name, room_code) values ($1, 'Soul Fire Pizza', $2) returning id",
    [host.rows[0].id, `FB${String(++codeNo).padStart(4, "0")}`],
  );
  const g = await db.query<{ id: string }>(
    "insert into games (night_id, game_no) values ($1, 1) returning id",
    [n.rows[0].id],
  );
  const c = await db.query<{ id: string }>(
    "insert into categories (game_id, name, topic, position) values ($1, 'Ghosts', 'Ghosts', 1) returning id",
    [g.rows[0].id],
  );
  // Set the state last, so the lock only applies to the statements under test.
  await db.query("update games set state = $2 where id = $1", [g.rows[0].id, state]);
  return { gameId: g.rows[0].id, categoryId: c.rows[0].id };
}

async function codeOf(run: () => Promise<unknown>): Promise<unknown> {
  try {
    await run();
  } catch (e) {
    return (e as { code?: unknown }).code;
  }
  return "no error";
}

describe("a finished game's board is locked in the database", () => {
  test("renaming a category on a done game is refused with 55000", async () => {
    const { categoryId } = await gameWithCategory("done");
    expect(await codeOf(() => db.query("update categories set name = 'x' where id = $1", [categoryId]))).toBe("55000");
    const row = await db.query<{ name: string }>("select name from categories where id = $1", [categoryId]);
    expect(row.rows[0].name).toBe("Ghosts");
  });

  test("deleting a category on a done game is refused with 55000", async () => {
    const { gameId } = await gameWithCategory("done");
    expect(await codeOf(() => db.query("delete from categories where game_id = $1", [gameId]))).toBe("55000");
    const row = await db.query("select 1 from categories where game_id = $1", [gameId]);
    expect(row.rows).toHaveLength(1);
  });

  test("contrast: the same two statements work on a ready game", async () => {
    const { gameId, categoryId } = await gameWithCategory("ready");
    await db.query("update categories set name = 'x' where id = $1", [categoryId]);
    const renamed = await db.query<{ name: string }>("select name from categories where id = $1", [categoryId]);
    expect(renamed.rows[0].name).toBe("x");
    await db.query("delete from categories where game_id = $1", [gameId]);
    const left = await db.query("select 1 from categories where game_id = $1", [gameId]);
    expect(left.rows).toHaveLength(0);
  });
});
