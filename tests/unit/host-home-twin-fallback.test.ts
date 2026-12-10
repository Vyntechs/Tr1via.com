import { afterEach, describe, expect, it, vi } from "vitest";
import { withoutEmptyTwinNights } from "@/lib/host/loadNightTwinContent";
import type { TwinNight } from "@/lib/host/nightTwins";

// What app/host/page.tsx does with the host's nights before it builds the
// home page: hide empty twins, and on ANY failure show every night.

const RULE = { defaultVenue: "Soul Fire Pizza" };

// A night exactly as a tap on "+ Plan a new night" stores it.
const night = (id: string, created_at: string): TwinNight => ({
  id,
  created_at,
  opened_at: null,
  closed_at: null,
  venue_name: "Soul Fire Pizza",
  theme_key: null,
  scheduled_at: null,
  room_magic_enabled: false,
  is_locked: false,
  current_run_id: null,
  answer_engine: "legacy",
  answer_engine_latched_at: null,
  room_revision: 0,
  control_revision: 0,
});

// Newest first, as the page reads them. The first two are a true twin pair
// (1.07 s apart, both untouched and empty), so the lookup really runs.
const NIGHTS = [
  night("built", "2026-10-08T16:46:07.596Z"),
  night("empty-twin", "2026-10-08T16:46:06.524Z"),
  night("last-week", "2026-10-03T15:08:55.638Z"),
];
const ALL_IDS = NIGHTS.map((n) => n.id);

const freshGames = (nightId: string) =>
  [1, 2].map((no) => ({
    id: `${nightId}-g${no}`,
    night_id: nightId,
    game_no: no,
    category_count: 6,
    question_count: 7,
    state: "draft",
    started_at: null,
    ended_at: null,
  }));

// A stand-in for the admin client: from(table).select(...).in(col, ids).
function workingAdmin() {
  return {
    from: vi.fn((table: string) => ({
      select: () => ({
        in: (_col: string, ids: string[]) =>
          Promise.resolve({
            data: table === "games" ? ids.flatMap(freshGames) : [],
            error: null,
          }),
      }),
    })),
  };
}

afterEach(() => vi.restoreAllMocks());

describe("host home page: empty twin lookup", () => {
  it("control: with a working lookup, the empty older twin is hidden", async () => {
    const admin = workingAdmin();
    const shown = await withoutEmptyTwinNights(admin as never, NIGHTS, RULE);
    expect(admin.from).toHaveBeenCalled();
    expect(shown.map((n) => n.id)).toEqual(["built", "last-week"]);
  });

  it("if the lookup throws, the page still gets every night and logs once", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const admin = {
      from: vi.fn(() => {
        throw new Error("fetch failed");
      }),
    };
    const shown = await withoutEmptyTwinNights(admin as never, NIGHTS, RULE);
    expect(admin.from).toHaveBeenCalled();
    expect(shown.map((n) => n.id)).toEqual(ALL_IDS);
    expect(log).toHaveBeenCalledTimes(1);
  });

  it("if a query rejects partway (after games were read), every night is still shown", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const ok = workingAdmin();
    const admin = {
      from: vi.fn((table: string) =>
        table === "categories"
          ? { select: () => ({ in: () => Promise.reject(new Error("socket hang up")) }) }
          : ok.from(table),
      ),
    };
    const shown = await withoutEmptyTwinNights(admin as never, NIGHTS, RULE);
    expect(admin.from).toHaveBeenCalledWith("categories");
    expect(shown.map((n) => n.id)).toEqual(ALL_IDS);
    expect(log).toHaveBeenCalledTimes(1);
  });

  describe("with 120 nights", () => {
    // 60 twin pairs a day apart: "a<k>" is built, "b<k>" is its empty twin 1 s older.
    const MANY: TwinNight[] = Array.from({ length: 60 }, (_, k) => {
      const t = Date.UTC(2026, 0, 1) + k * 86_400_000;
      return [
        night(`a${k}`, new Date(t).toISOString()),
        night(`b${k}`, new Date(t - 1000).toISOString()),
      ];
    })
      .flat()
      .sort((x, y) => y.created_at.localeCompare(x.created_at));

    function recordingAdmin(failTable?: string) {
      const sizes: number[] = [];
      const seen: Record<string, number> = {};
      const admin = {
        from: (table: string) => ({
          select: () => ({
            in: (_col: string, ids: string[]) => {
              sizes.push(ids.length);
              seen[table] = (seen[table] ?? 0) + 1;
              // Only the second request to the failing table errors.
              if (table === failTable && seen[table] === 2) return Promise.resolve({ data: null, error: { message: "x" } });
              return Promise.resolve({
                data: table === "games" ? ids.flatMap(freshGames) : [],
                error: null,
              });
            },
          }),
        }),
      };
      return { admin, sizes };
    }

    it("never sends more than 50 ids in one filter, and hides the same twins", async () => {
      const { admin, sizes } = recordingAdmin();
      const shown = await withoutEmptyTwinNights(admin as never, MANY, RULE);
      expect(Math.max(...sizes)).toBeLessThanOrEqual(50);
      expect(sizes.length).toBeGreaterThan(3);
      expect(shown).toHaveLength(60);
      expect(shown.every((n) => n.id.startsWith("a"))).toBe(true);
    });

    it("one failing chunk hides nothing", async () => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      const { admin } = recordingAdmin("players");
      const shown = await withoutEmptyTwinNights(admin as never, MANY, RULE);
      expect(shown).toHaveLength(120);
    });
  });
});
