// In-memory fake of getSupabaseAdmin() for the host home / past-nights tests.
// Applies eq / in / is null / not-is-null / neq / gte filters for real, and
// answers the nested `nights` select of loadHostNights (games -> categories).

type Row = Record<string, unknown>;
export type Tables = Record<string, Row[]>;

export interface FakeOpts {
  /** table -> error: that table's queries resolve {data:null, error}. */
  errors?: Record<string, { message: string }>;
  /** Every `.in(col, values)` call made, in order, for request-size checks. */
  inCalls?: Array<{ table: string; col: string; size: number }>;
}

export function makeFakeAdmin(tables: Tables, opts: FakeOpts = {}) {
  return {
    from(table: string) {
      const filters: Array<(r: Row) => boolean> = [];
      let orderBy: { col: string; asc: boolean } | null = null;
      let lim: number | null = null;
      let countHead = false;
      let selectCols = "";
      const run = () => {
        let rows = (tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
        if (orderBy) {
          const { col, asc } = orderBy;
          rows = [...rows].sort((a, b) => {
            const x = String(a[col] ?? "");
            const y = String(b[col] ?? "");
            return (x < y ? -1 : x > y ? 1 : 0) * (asc ? 1 : -1);
          });
        }
        if (lim !== null) rows = rows.slice(0, lim);
        return rows;
      };
      const result = () => {
        const err = opts.errors?.[table];
        if (err) return { data: null, error: err, count: null };
        let rows = run();
        if (table === "nights" && selectCols.includes("games(")) {
          rows = rows.map((n) => ({
            ...n,
            games: (tables.games ?? [])
              .filter((g) => g.night_id === n.id)
              .map((g) => ({
                ...g,
                categories: (tables.categories ?? []).filter((c) => c.game_id === g.id),
              })),
          }));
        }
        if (countHead) return { count: rows.length, data: null, error: null };
        return { data: rows, error: null, count: null };
      };
      const b: Record<string, unknown> = {};
      b.select = (cols?: string, o?: { count?: string; head?: boolean }) => {
        selectCols = cols ?? "";
        if (o?.head) countHead = true;
        return b;
      };
      b.eq = (col: string, v: unknown) => {
        if (!col.includes(".")) filters.push((r) => r[col] === v);
        return b;
      };
      b.neq = (col: string, v: unknown) => {
        filters.push((r) => r[col] !== v);
        return b;
      };
      b.in = (col: string, vs: unknown[]) => {
        opts.inCalls?.push({ table, col, size: vs.length });
        filters.push((r) => vs.includes(r[col]));
        return b;
      };
      b.is = (col: string, v: unknown) => {
        filters.push((r) => (v === null ? r[col] == null : r[col] === v));
        return b;
      };
      b.not = (col: string, op: string, v: unknown) => {
        if (op === "is" && v === null) filters.push((r) => r[col] != null);
        else filters.push((r) => r[col] !== v);
        return b;
      };
      b.gte = (col: string, v: unknown) => {
        filters.push((r) => String(r[col] ?? "") >= String(v));
        return b;
      };
      b.order = (col: string, o?: { ascending?: boolean }) => {
        orderBy = { col, asc: o?.ascending !== false };
        return b;
      };
      b.limit = (n: number) => {
        lim = n;
        return b;
      };
      b.maybeSingle = async () => {
        const r = result();
        return r.error ? r : { data: (r.data as Row[])[0] ?? null, error: null };
      };
      b.single = b.maybeSingle;
      b.then = (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) =>
        Promise.resolve(result()).then(resolve, reject);
      return b;
    },
  };
}

export const HOST_ROW = {
  id: "h1",
  user_id: "u1",
  display_name: "Heather",
  default_venue: "Soul Fire Pizza",
  role: "host",
  is_first_night_complete: true,
  is_paywall_bypassed: false,
  subscription_status: null,
};

export interface NightSpec {
  id: string;
  /** Owner; defaults to the signed-in host "h1". */
  hostId?: string;
  created_at: string;
  opened_at?: string | null;
  scheduled_at?: string | null;
  closed_at?: string | null;
  /** per-game overrides for started/ended/state, index 0 = game 1 */
  games?: Array<{ state?: string; started_at?: string | null; ended_at?: string | null }>;
}

/** Real-host shaped world: each night has 2 games x 6 categories (12 distinct names). */
export function makeWorld(specs: NightSpec[], hostOverrides: Record<string, unknown> = {}): Tables {
  const nights: Row[] = [];
  const games: Row[] = [];
  const categories: Row[] = [];
  for (const s of specs) {
    nights.push({
      id: s.id,
      host_id: s.hostId ?? "h1",
      venue_name: "Soul Fire Pizza",
      room_code: "ABC123",
      theme_key: "house",
      scheduled_at: s.scheduled_at ?? null,
      created_at: s.created_at,
      opened_at: s.opened_at ?? null,
      closed_at: s.closed_at ?? null,
      is_locked: false,
      room_magic_enabled: false,
    });
    for (const gno of [1, 2]) {
      const gid = `${s.id}-g${gno}`;
      const o = s.games?.[gno - 1] ?? {};
      games.push({
        id: gid,
        night_id: s.id,
        game_no: gno,
        category_count: 6,
        question_count: 7,
        state: o.state ?? "draft",
        started_at: o.started_at ?? null,
        ended_at: o.ended_at ?? null,
      });
      for (let pos = 1; pos <= 6; pos++) {
        categories.push({
          id: `${gid}-c${pos}`,
          game_id: gid,
          name: `${s.id} cat ${(gno - 1) * 6 + pos}`,
          position: pos,
          state: "ready",
          created_at: s.created_at,
        });
      }
    }
  }
  return {
    hosts: [{ ...HOST_ROW, ...hostOverrides }],
    nights,
    games,
    categories,
    questions: [],
    players: [],
  };
}

/** ISO timestamp `i` days before 2026-12-08 (so larger i = older). */
export function daysAgo(i: number): string {
  return new Date(Date.UTC(2026, 11, 8, 12) - i * 86_400_000).toISOString();
}
