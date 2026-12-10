# Past Nights, Topic History and Host-Home Safety Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A host can open any night she has run and see everything she played, can see every topic she has ever used (and is told when she is about to repeat one), and the home page always puts the right night in front of her.

**Architecture:** One pure helper decides a night's stage (setup / live / finished) and one decides its played date; every screen uses those two instead of its own rule. The home page reads a host's nights through one loader. Two new read-only host pages (`/host/nights/[nightId]`, `/host/topics`) reuse existing ownership checks and the service-role client. No database migration.

**Tech Stack:** Next.js 16 App Router (Server Components), React 19, TypeScript strict, Supabase (`getSupabaseAdmin`), Vitest + testing-library, pglite for integration.

**Spec:** this document. Sections "Evidence", "Design decisions" and "Global Constraints" are the spec; there is no separate design doc. Investigation notes: `docs/handoffs/2026-12-09-old-nights-investigation.md`.

## Evidence (proved before any fix)

Production = commit `186e23e` (Vercel production deployment, `origin/main`) and Supabase project "Trivia". All database reads were read-only.

| # | Claim | Proof in code | Proof in production data | Failing test (branch `proof/old-nights`) |
|---|---|---|---|---|
| 1 | Past-night rows cannot be opened | `components/host/HostDashboard.tsx:481-519` plain `<div>`, `nightId` unused | n/a | see Proof results |
| 2 | A past night shows 6 of 12 topics | `app/host/page.tsx:243` | Heather: 27 run nights with 12 topics each | see Proof results |
| 3 | Only 8 past nights are listed | `app/host/page.tsx:88` | Heather has run 29 nights; 21 are not listed anywhere | see Proof results |
| 4 | Wrong night headlined during a live show | `lib/host/classifyNights.ts:25-28` | Dec 9: newest night created Dec 8 (unopened, history topics); the show ran on the night created Dec 5 (opened 00:20 UTC, 17 players, both games ended) | see Proof results |
| 5 | Hosts stay "first-time" forever; a built night becomes unreachable | only writer is `app/api/nights/[id]/close/route.ts:35-39`; welcome screen has one button that creates a night | 76 of 83 run nights were never closed; 3 hosts ran shows and are still flagged first-time; 7 first-time hosts have a built night they are not shown | see Proof results |
| 6 | Past nights show the creation date, in server time | `app/host/page.tsx:175-181`; nothing ever sets `scheduled_at` | 0 nights have `scheduled_at`; the show played Wed Dec 2 is listed as "Sat Nov 28" | see Proof results |
| 7 | A failed database read looks like "you have no nights" | `app/host/page.tsx:52-70` ignore `error` | not observed in production | see Proof results |
| 8 | A finished night still opens in the editor | `app/host/setup/[nightId]/page.tsx` has no stage check | n/a | see Proof results |
| 9 | Home-page question count is one growing URL | `fetchLifetimeTotals`, `app/host/page.tsx:266-301` | Supabase logs: `HEAD /rest/v1/questions` with a 14,126-character query string, still succeeding. It grows ~450 characters per night. The hard limit of the gateway is not verified. | Task 8 |
| 10 | Hosts do repeat topics | n/a | Heather: 8 topic names used on two nights (Hot Chocolate, World Records, Sharks, Pies, Bread, Pickles, Girl Bands, World War 2). Her unopened history night holds both "Bill of Rights" and "The history of the Bill of Rights". | n/a |

Checked and **not** a problem: a night whose games are `done` cannot have its categories or picked questions changed; the database refuses it (`supabase/migrations/0031_atomic_board_slot_selection.sql:114-180`, error `55000`). Read from the migration, not yet run; Task 4 adds the test.

### Proof results

Run on 2026-12-09 against the production commit (`186e23e`), branch `proof/old-nights`, files in `tests/unit/proof-old-nights/` (uncommitted). Each test asserts the correct behaviour, so a failure is the proof. 10 failed, 1 control passed; same result with `TZ=UTC`.

| Claim | Test | Failure today |
|---|---|---|
| 1 rows cannot be opened | P1 `HostDashboard-previous-games.test.tsx` | no link containing the night id (`expected false to be true`); control: a "Still in setup" row is a link (passes) |
| 2 six of twelve topics | P2 `host-page.test.tsx` | `expected [...] to have a length of 12 but got 6` |
| 3 eight nights only | P3 `host-page.test.tsx` | `expected 8 to be 10` |
| 4 wrong headliner | P4a, P4b `host-page.test.tsx` | `expected 'next-week' to be 'live-now'` |
| 5 first-time trap | P5b `HostHomeClient-first-time.test.tsx` | with a night already built, the welcome button POSTs `/api/nights` (`expected true to be false`) |
| 5 returning host flagged first-time | P5a `host-page.test.tsx` | `expected false to be true` |
| 6 wrong date | P6 `host-page.test.tsx` | `expected 'Sat Nov 28' to contain 'Dec 2'` |
| 7 silent failure | P7 `host-page.test.tsx` | `promise resolved "{ hostName: 'Heather', … }" instead of rejecting` |
| 8 finished night opens editor | P8 `setup-finished-night.test.tsx` | no redirect (`expected '' to match /^REDIRECT:/`); it rendered the editor with both games `done` |

Not proved by a test: claim 9 (measured in production logs; the gateway's limit is unknown) and the browser experience itself (no local database was running, so no end-to-end run; nobody signed in as a host).

## Design decisions

1. **Night stage** (one rule, used everywhere):
   - `finished`: `closed_at` set, or game 2 `state === "done"`, or game 1 done with no game 2. Same rule the live console already uses for the finale (`lib/host/deriveHostMode.ts:129-134`).
   - `live`: not finished, and `opened_at` set or any game has `started_at`.
   - `setup`: everything else.
2. **Headliner** (the big button on the home page), first match wins:
   1. the most recently opened `live` night whose `opened_at` or latest game `started_at` is within the last 18 hours;
   2. the newest-created night that is not `finished` (today's behaviour);
   3. none: the button reads "Set up tonight's games".
   A finished night is never the headliner. It goes to Previous Games as soon as game 2 ends, with or without "Done".
3. **Played date** = `opened_at ?? scheduled_at ?? created_at`, shown in `America/Chicago`.
4. **Returning host** = `is_first_night_complete` or she has any night with `opened_at`. A first-time host who has a night in setup sees the welcome screen with "Continue setup" (it opens that night). No backfill, no migration.
5. **Past night page** is read-only: date played, players, top 3 per game, both games' six topics, each topic expandable to its picked questions with the correct answer marked. No edit, delete, rename or reset controls.
6. **Finished nights leave the editor:** `/host/setup/<id>` and its topic/pick/manual pages redirect to `/host/nights/<id>` when the night is `finished`.
7. **Topic history** lists every topic from every night she opened, newest first, with each date it was used. Typing a topic she has used before shows a notice; it never blocks her.
8. Not in this plan (next-work list at the end): copying a past category into a new night, auto-closing nights, guarding reset-to-setup on old nights, backfilling `scheduled_at`.

## Global Constraints

- No database migration, no change to `lib/supabase/types.ts`.
- `lib/supabase/admin.ts` is server-only: never import it, or anything that imports it, from a Client Component. `SHOW_TIME_ZONE` moves to a plain module so client code can use it.
- Deploy, merge and push to `main` are the founder's call. PR-first. Never deploy during a live Wednesday show.
- Host-facing copy says what happened, why, and what to do, in plain words. No raw error text.
- Normal test suites stay provider-free (no Anthropic or Pexels calls).
- Proof for every PR: `npm test`, `npx tsc --noEmit` (2 known errors in `HostHomeClient-founder-build.test.tsx` are baseline), and `npm run build`.
- Each PR: commit the failing test first, record its failure output in the PR body, then the fix, then the passing output.
- Three PRs, in this order, each shippable alone: Part 1 (past nights), Part 2 (home safety), Part 3 (topic history).

## Review Focus

- A night opened but abandoned mid-game months ago (2 of Heather's nights have game 2 stuck `live`): it must show as a past night, never as the live headliner. Test in Task 1 and Task 6.
- A host with 200 nights: no query may put every game id or category id in one URL. Tests in Task 2 and Task 8.
- A doubled board slot (one night has 13 category rows for 12 slots): the past-night page and lists show 12. Test in Task 2.
- A show that starts at 6:20 PM Central is already "tomorrow" in UTC: the date shown and the word TONIGHT must follow Central time. Test in Task 1.
- A host opening another host's night URL, or an unopened night's past-night URL: 404 and redirect to setup, respectively. Test in Task 3.

## File structure

| File | Responsibility |
|---|---|
| `lib/host/showTimeZone.ts` (new) | `SHOW_TIME_ZONE`; no imports |
| `lib/host/nightStage.ts` (new) | pure stage rule + headliner pick |
| `lib/host/nightDates.ts` (new) | played date and its formatting |
| `lib/host/loadHostNights.ts` (new) | one query: a host's nights with games and category names |
| `lib/host/loadPastNight.ts` (new) | one night's games, topics, picked questions, standings |
| `app/host/nights/page.tsx` (new) | every past night |
| `app/host/nights/[nightId]/page.tsx` (new) | one past night, read-only |
| `components/host/HostPastNight.tsx`, `HostPastNightList.tsx` (new) | the two read-only views |
| `components/host/PastNightRow.tsx` (new) | the linked row, shared by home and the list |
| `lib/host/topicHistory.ts` (new) | topic key, history grouping, repeat matching (pure) |
| `lib/host/loadTopicHistory.ts` (new) | reads the history |
| `app/host/topics/page.tsx`, `components/host/HostTopicHistory.tsx` (new) | searchable topic list |
| `app/host/error.tsx` (new) | host-facing error screen for `/host` |
| `app/host/page.tsx`, `HostHomeClient.tsx`, `components/host/HostDashboard.tsx` | use the helpers above |
| `lib/host/classifyNights.ts` | replaced by `nightStage.ts`; delete with its test |

---

# Part 1: Past nights you can open (PR 1)

### Task 1: Night stage and night dates (pure helpers)

**Files:**
- Create: `lib/host/showTimeZone.ts`, `lib/host/nightStage.ts`, `lib/host/nightDates.ts`
- Modify: `lib/auth/live-show.ts:63` (re-export `SHOW_TIME_ZONE` from the new module), `lib/host/recentTopics.ts:9` (import from the new module), `lib/host/tonightDate.ts`
- Test: `tests/unit/nightStage.test.ts`, `tests/unit/nightDates.test.ts`, `tests/unit/tonightDate.test.ts`

**Interfaces — Produces:**
```ts
// lib/host/nightStage.ts
export type NightStage = "setup" | "live" | "finished";
export interface StageNight { id: string; created_at: string; opened_at: string | null; closed_at: string | null; }
export interface StageGame { game_no: number; state: string; started_at: string | null; }
export const LIVE_FRESH_MS = 18 * 60 * 60 * 1000;
export function nightStage(night: StageNight, games: StageGame[]): NightStage;
export interface NightBuckets<T> { headliner: T | null; headlinerStage: NightStage | null; past: T[]; inSetup: T[]; }
/** nights newest-created first. past = every other night with opened_at, newest played first. */
export function bucketNights<T extends StageNight>(nights: T[], gamesByNight: Map<string, StageGame[]>, now: Date): NightBuckets<T>;

// lib/host/nightDates.ts
export function nightPlayedAt(n: { opened_at: string | null; scheduled_at: string | null; created_at: string }): string;
export function formatNightDay(iso: string): string;      // "Wed Dec 2"
export function formatNightDayLong(iso: string): string;  // "Wednesday night"
// lib/host/tonightDate.ts — same signature, now compares calendar days in SHOW_TIME_ZONE
```

- [ ] **Step 1: Write failing tests.** `nightStage`: closed → finished; game 2 done → finished; game 1 done + no game 2 → finished; opened, game 2 `live` → live; unopened but a game has `started_at` → live; untouched → setup. `bucketNights` with `now = 2026-12-10T01:00:00Z`:
  - `[next-week (unopened, created Dec 8), tonight (opened 2026-12-10T00:20:23Z, game 1 live)]` → `headliner.id === "tonight"`, `headlinerStage === "live"`, `inSetup` = `[next-week]`.
  - same two nights with `tonight` finished → `headliner.id === "next-week"`, `past` = `[tonight]`.
  - one night, finished → `headliner === null`, `past.length === 1`.
  - newest night unopened + an older night opened 2026-07-22 with game 2 `live` (abandoned) → headliner is the newest; the old one is in `past`.
  - only night is live but opened 3 days ago → it is still the headliner (rule 2), stage `live`.
  `nightDates`: `formatNightDay(nightPlayedAt({created_at:"2026-11-28T14:53:43Z", opened_at:"2026-12-03T00:48:37Z", scheduled_at:null}))` → `"Wed Dec 2"`; `formatNightDayLong` of the same → `"Wednesday night"`. `isNightToday("2026-12-10T00:20:23Z", new Date("2026-12-10T03:00:00Z"))` → `true`; with `now = 2026-12-10T07:00:00Z` → `false`.
- [ ] **Step 2: Run** `npx vitest run tests/unit/nightStage.test.ts tests/unit/nightDates.test.ts tests/unit/tonightDate.test.ts` and again with `TZ=UTC` in front. Expected: FAIL (modules missing; `isNightToday` case fails under `TZ=UTC`).
- [ ] **Step 3: Implement** the three modules. Dates use `Intl.DateTimeFormat("en-US", { timeZone: SHOW_TIME_ZONE, ... })`, the same pattern as `formatTopicDate` in `lib/host/recentTopics.ts:29`.
- [ ] **Step 4: Run** both commands again. Expected: PASS in both time zones. Also `npx vitest run tests/unit/recent-topics tests/unit/live-show` (whatever files match) stay green.
- [ ] **Step 5: Commit** `feat(host): one rule for a night's stage and played date`.

### Task 2: Load a host's nights in one query

**Files:**
- Create: `lib/host/loadHostNights.ts`
- Test: `tests/unit/loadHostNights.test.ts` (fake admin returning nested rows; pglite cannot serve supabase-js, so there is no integration test — the nested select is checked on the preview)

**Interfaces — Produces:**
```ts
export interface HostNightSummary {
  night: NightRow;
  games: Array<Pick<GameRow, "id" | "game_no" | "state" | "started_at" | "ended_at">>;
  /** One name per board slot, game 1 then game 2, each in position order. */
  topicsByGame: [string[], string[]];
}
/** Newest-created first. Throws on any Supabase error. */
export async function loadHostNights(admin: SupabaseAdmin, hostId: string): Promise<HostNightSummary[]>;
```
- Consumes: `oneCategoryPerSlot` (`lib/host/oneCategoryPerSlot.ts`), `loadPickedCountsForDoubledSlots` (`lib/host/loadSlotPickedCounts.ts`).

- [ ] **Step 1: Write failing tests.** Unit (fake admin that records each request): exactly one request to `nights`, selecting `*, games(id, game_no, state, started_at, ended_at, categories(id, name, game_id, position, state, created_at))`, filtered `.eq("host_id", hostId)`; the request contains no `.in(` call; a `{error}` reply makes it reject. A host with 3 nights where the middle one has 13 category rows for 12 slots → `topicsByGame[0].length + topicsByGame[1].length === 12` for it; nights come back newest-created first; a game with no categories gives `[]`.
- [ ] **Step 2: Run** `npx vitest run tests/unit/loadHostNights.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** One nested select; dedupe slots per game with `oneCategoryPerSlot`; call `loadPickedCountsForDoubledSlots` only with that night's rows (it already no-ops when no slot is doubled).
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(host): load a host's nights and topics in one query`.

### Task 3: The past-night page

**Files:**
- Create: `lib/host/loadPastNight.ts`, `app/host/nights/[nightId]/page.tsx`, `app/host/nights/[nightId]/loading.tsx`, `components/host/HostPastNight.tsx`
- Test: `tests/unit/loadPastNight.test.ts`, `tests/unit/host-past-night-page.test.tsx`, `tests/unit/HostPastNight.test.tsx`

**Interfaces — Produces:**
```ts
export interface PastNightQuestion { id: string; pointValue: number; prompt: string; options: string[]; correctIndex: number; imageUrl: string | null; }
export interface PastNightTopic { id: string; name: string; questions: PastNightQuestion[]; }
export interface PastNightGame { gameNo: 1 | 2; topics: PastNightTopic[]; standings: Array<{ displayName: string; score: number }>; }
export interface PastNight { nightId: string; venue: string; playedDay: string; playerCount: number; games: PastNightGame[]; }
export async function loadPastNight(admin: SupabaseAdmin, night: NightRow): Promise<PastNight>;
```
- Consumes: `requireOwnedNight` (`lib/api/auth.ts`), `nightStage` (`lib/host/nightStage.ts`), `formatNightDay`, `nightPlayedAt`, `oneCategoryPerSlot`.

- [ ] **Step 1: Write failing tests.**
  - Loader: only `is_picked = true` questions, ordered by `point_value`; standings = top 3 rows of the `game_scores` view for that `game_id`, highest score first; `playerCount` counts players with `removed_at` null; Supabase error rejects.
  - Page (pattern: `tests/unit/host-setup-manual-page.test.tsx`): not owned → `NOT_FOUND`; owned but the night is still in setup (`nightStage(night, games) === "setup"`) → `REDIRECT:/host/setup/<id>`; any other stage → renders `HostPastNight` with the loader's result.
  - Component: renders "Game 1" and "Game 2", 12 topic names, each topic in a `<details>` whose body lists its questions with the correct option marked `data-correct="true"`; a link "Back to your nights" → `/host`; there is no button on the page other than expand/collapse.
- [ ] **Step 2: Run** `npx vitest run tests/unit/loadPastNight.test.ts tests/unit/host-past-night-page.test.tsx tests/unit/HostPastNight.test.tsx`. Expected: FAIL, modules not found.
- [ ] **Step 3: Implement.** Server Component page, `export const dynamic = "force-dynamic"`. Queries: `games` by `night_id`; `categories` by `game_id in (2 ids)`; `questions` by `category_id in (≤ 13 ids)`; `game_scores` by `game_id in (2 ids)`. Style with the theme tokens `HostDashboard` uses (`useTheme`, `LaptopShell`, `Eyebrow`, `Numeric`); single column under 860px like `HostDashboard`'s `compact` mode. Empty game (no topics) shows "No topics were built for this game."
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(host): read-only page for a night you already ran`.

### Task 4: Finished nights leave the editor

**Files:**
- Modify: `app/host/setup/[nightId]/page.tsx`, `app/host/setup/[nightId]/topic/page.tsx`, `app/host/setup/[nightId]/pick/[categoryId]/page.tsx`, `app/host/setup/[nightId]/pick/[categoryId]/manual/page.tsx`
- Test: `tests/unit/host-setup-finished-redirect.test.tsx`, `tests/integration/finished-night-board-is-locked.test.ts`

- Consumes: `nightStage` (Task 1).

- [ ] **Step 1: Write failing tests.** For each of the four pages: owned night, both games `state: "done"` → rejects with `REDIRECT:/host/nights/<id>`. Control: opened night with game 1 `live` still renders the setup page (no redirect). Integration (pglite, full schema): on a game with `state = 'done'`, `update categories set name = 'x'` and `delete from categories` each fail with SQLSTATE `55000`.
- [ ] **Step 2: Run** `npx vitest run tests/unit/host-setup-finished-redirect.test.tsx tests/integration/finished-night-board-is-locked.test.ts`. Expected: the four redirect cases FAIL (page renders); the control and the integration test PASS (they record existing protection).
- [ ] **Step 3: Implement.** In each page, after `requireOwnedNight`, load the night's games (`id, game_no, state, started_at`) and `redirect(`/host/nights/${night.id}`)` when `nightStage(night, games) === "finished"`. The overview page already loads games; reuse that result.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `fix(host): a finished night opens its read-only page, not the editor`.

### Task 5: Home page lists past nights as links, with every topic, and a full list page

**Files:**
- Create: `components/host/PastNightRow.tsx`, `components/host/HostPastNightList.tsx`, `app/host/nights/page.tsx`
- Modify: `app/host/page.tsx` (replace the nights query, `fetchCategoriesByNight`, `formatNightDate`, `formatNightDateLong` with `loadHostNights`, `nightPlayedAt`, `formatNightDay`, `formatNightDayLong`), `components/host/HostDashboard.tsx:20-36,427-521`
- Test: `tests/unit/host-home-page.test.tsx`, `tests/unit/HostDashboard.test.tsx`, `tests/unit/host-nights-list-page.test.tsx`

**Interfaces — Produces:**
```ts
// components/host/HostDashboard.tsx
export interface HostDashboardPastNight { nightId: string; date: string; venue: string; topicsByGame: [string[], string[]]; players: number; }
// new HostDashboard props
pastNightTotal?: number;   // how many past nights exist in all
```
`cats` is removed from `HostDashboardPastNight`; `HostDashboardSetupNight.cats` stays.

- [ ] **Step 1: Write failing tests** (move the proof tests P1, P2, P3, P6 from `tests/unit/proof-old-nights/` into these files and adapt names):
  - Dashboard: each past row is a link to `/host/nights/<nightId>`; it shows two lines of topics labelled "Game 1" and "Game 2"; when `pastNightTotal` > rows shown, a link "See all 29 nights" → `/host/nights`.
  - Home page: a past night with 12 topics passes `topicsByGame` of 6 + 6; with 10 past nights it passes 8 rows and `pastNightTotal === 10`; the night created Sat Nov 28 and opened `2026-12-03T00:48:37Z` has `date === "Wed Dec 2"`.
  - List page: renders all 10 past nights, newest played first, each a link.
- [ ] **Step 2: Run** `npx vitest run tests/unit/host-home-page.test.tsx tests/unit/HostDashboard.test.tsx tests/unit/host-nights-list-page.test.tsx` and again with `TZ=UTC`. Expected: FAIL on each new case.
- [ ] **Step 3: Implement.** Keep `classifyNights` for now (Part 2 replaces it); feed it from `loadHostNights`. Player counts stay one `players` query limited to the rows shown. Home still shows 8 rows; the list page shows all.
- [ ] **Step 4: Run** both commands, then `npm test`, `npx tsc --noEmit`, `npm run build`. Expected: PASS; tsc shows only the 2 baseline errors.
- [ ] **Step 5: Commit** `feat(host): open any past night from home; show all its topics`. Delete `tests/unit/proof-old-nights/` cases that moved.

**PR 1 after-proof:** paste the before/after vitest output for P1, P2, P3, P6, P8 in the PR body. On the Vercel preview, sign in as the founder (49 run nights), open `/host`, tap a past night, confirm 12 topics and questions; screenshot home and the night page at 390px and 1440px.

---

# Part 2: The right night up front (PR 2)

### Task 6: Headliner follows the live night; finished nights move to the list

**Files:**
- Modify: `app/host/page.tsx:84-156`, `components/host/HostDashboard.tsx:38-60,164-172`
- Delete: `lib/host/classifyNights.ts`, `tests/unit/classifyNights.test.ts`
- Test: `tests/unit/host-home-page.test.tsx`

- Consumes: `bucketNights` (Task 1), `loadHostNights` (Task 2).

- [ ] **Step 1: Write failing tests** (from proof test P4): nights `[next-week unopened, live-now opened 20 minutes ago with game 1 live]` → `props.tonight.nightId === "live-now"`, `status === "live"`, `props.inSetup[0].nightId === "next-week"`. Newest night finished and nothing else → `props.tonight === null` and the night is `previousGames[0]`. Newest unopened + old abandoned night → headliner is the newest, `status === "setup"`.
- [ ] **Step 2: Run** `npx vitest run tests/unit/host-home-page.test.tsx`. Expected: FAIL (`expected "next-week" to be "live-now"`).
- [ ] **Step 3: Implement.** Replace `classifyNights` + `hasStartedGame` with `bucketNights(nights, gamesByNight, new Date())`; `status` = `headlinerStage === "live" ? "live" : "setup"`. Remove the unused `"done"` status and its "See tonight's recap" label from `HostDashboard`.
- [ ] **Step 4: Run** the same command plus `npx vitest run tests/unit/HostHomeClient-*.test.tsx`. Expected: PASS.
- [ ] **Step 5: Commit** `fix(host): the live night is always the one on the big button`.

### Task 7: First-time hosts keep their night; returning hosts are recognised

**Files:**
- Modify: `app/host/page.tsx:163`, `app/host/HostHomeClient.tsx:254-266`
- Test: `tests/unit/host-home-page.test.tsx`, `tests/unit/HostHomeClient-mobile-entry.test.tsx`

- [ ] **Step 1: Write failing tests** (from proof test P5): page with `is_first_night_complete: false` and one opened night → `props.isFirstNightComplete === true`. Client with `isFirstNightComplete={false}` and `tonight.status === "setup"`: the welcome button reads "Continue setup"; clicking it calls `router.push("/host/setup/n-built")` and does not call `fetch`. With `tonight === null` it still reads "Set up Wednesday" and POSTs `/api/nights` (existing test stays).
- [ ] **Step 2: Run** `npx vitest run tests/unit/host-home-page.test.tsx tests/unit/HostHomeClient-mobile-entry.test.tsx`. Expected: FAIL on the three new cases.
- [ ] **Step 3: Implement.** Page: `isFirstNightComplete={host.is_first_night_complete || nights.some((n) => n.night.opened_at !== null)}`. Client: pass `ctaLabel="Continue setup"` and `onSetup={() => goToTonight(tonight.nightId)}` to `OnboardingFirstDashboard` when `tonight` exists.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `fix(host): new hosts get back to the night they started`.

### Task 8: Honest failures and a bounded question count

**Files:**
- Create: `app/host/error.tsx`
- Modify: `app/host/page.tsx:52-70,202-302`
- Test: `tests/unit/host-home-page.test.tsx`, `tests/unit/host-error-screen.test.tsx`

- [ ] **Step 1: Write failing tests** (from proof test P7): `nights` read returns `{error}` → the page call rejects; `hosts` read returns `{error}` → rejects and does **not** redirect to `/host/onboarding`. Lifetime totals: no request made by the page contains an `.in()` with more than 20 values when the host has 40 nights. Error screen renders the copy below and a "Try again" button that calls `reset`.
- [ ] **Step 2: Run** `npx vitest run tests/unit/host-home-page.test.tsx tests/unit/host-error-screen.test.tsx`. Expected: FAIL (page resolves with an empty dashboard).
- [ ] **Step 3: Implement.** Check `error` on the host and nights reads and throw. Question count: one head-count request, `questions.select("id, categories!inner(games!inner(nights!inner(host_id)))", { count: "exact", head: true }).eq("is_picked", true).eq("categories.games.nights.host_id", hostId)`; on error show the nights count without the questions figure (never a wrong number). Error screen copy, exactly:
  - Heading: `We couldn't load your nights`
  - Body: `Your games and questions are safe. We had trouble reaching them just now. Try again, and if it keeps happening, text Brandon.`
  - Button: `Try again`
- [ ] **Step 4: Run** the same command, then `npm test`, `npx tsc --noEmit`, `npm run build`. Expected: PASS.
- [ ] **Step 5: Commit** `fix(host): show a real error instead of an empty home page`.

**PR 2 after-proof:** before/after vitest output for P4, P5, P7 in the PR body. After deploy, read-only check: for Heather's host id the new count query returns 2,498 picked questions (the figure from a direct SQL count on 2026-12-09, adjusted for anything added since); Supabase logs show no `/rest/v1/questions` request over 1,000 characters from the home page.

---

# Part 3: Topics you've used (PR 3)

### Task 9: Topic history (pure rules)

**Files:**
- Create: `lib/host/topicHistory.ts`
- Test: `tests/unit/topicHistory.test.ts`

**Interfaces — Produces:**
```ts
export interface TopicUseRow { name: string; nightId: string; gameNo: number; playedAt: string; }
export interface TopicUse { nightId: string; gameNo: number; playedAt: string; day: string; }   // day = "Dec 2"
export interface TopicHistoryEntry { key: string; name: string; uses: TopicUse[]; }            // uses newest first
export function topicKey(name: string): string;
export function buildTopicHistory(rows: TopicUseRow[]): TopicHistoryEntry[];                    // newest use first
export interface TopicRepeat { name: string; uses: TopicUse[]; kind: "same" | "similar"; }
export function findTopicRepeats(input: string, history: TopicHistoryEntry[]): TopicRepeat[];
```

- [ ] **Step 1: Write failing tests.**
  - `topicKey`: lowercases, trims, collapses spaces, drops punctuation, drops a leading "the ": `"  The Beach  Boys! "` → `"beach boys"`.
  - `buildTopicHistory`: "Hot Chocolate" on Oct 14 and "hot chocolate" on Dec 2 → one entry, two uses, newest first, name = the most recent spelling.
  - `findTopicRepeats`: `"hot chocolate"` → one `same` match. `"The history of the Bill of Rights"` against history containing "Bill of Rights" → one `similar` match. `"Sharks"` against "Shark Tank" → no match. `"World"` against "World Records" → no match (a single common word is not enough). Empty input → `[]`. At most 3 results, `same` before `similar`.
  - Similar rule to implement: after removing the words `the, of, and, a, an, in, on, history`, every remaining word of the shorter name appears as a whole word in the longer name, and the shorter name keeps at least 2 words or one word of 6+ letters.
- [ ] **Step 2: Run** `npx vitest run tests/unit/topicHistory.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** the four functions. Use `formatTopicDate` from `lib/host/recentTopics.ts` for `day`.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(host): rules for topic history and repeat matching`.

### Task 10: The topics page

**Files:**
- Create: `lib/host/loadTopicHistory.ts`, `app/host/topics/page.tsx`, `components/host/HostTopicHistory.tsx`
- Modify: `components/host/HostDashboard.tsx` (link "Topics you've used" beside the PREVIOUS GAMES heading)
- Test: `tests/unit/loadTopicHistory.test.ts`, `tests/unit/HostTopicHistory.test.tsx`, `tests/unit/HostDashboard.test.tsx`

**Interfaces — Produces:** `export async function loadTopicHistory(admin: SupabaseAdmin, hostId: string): Promise<TopicHistoryEntry[]>;` — consumes `loadHostNights` (Task 2); only nights with `opened_at`; `playedAt = nightPlayedAt(night)`.

- [ ] **Step 1: Write failing tests.** Loader: unopened nights contribute nothing; 2 opened nights with one shared topic → that entry has 2 uses. Component: shows the count ("341 topics across 29 nights"), a search box that filters as you type (typing "choc" leaves "Hot Chocolate"), each use is a link to `/host/nights/<nightId>` labelled with its day and "Game 1"/"Game 2"; a topic used twice shows "Used twice". Empty history shows "Topics appear here after your first night runs." Dashboard: link to `/host/topics` exists.
- [ ] **Step 2: Run** `npx vitest run tests/unit/loadTopicHistory.test.ts tests/unit/HostTopicHistory.test.tsx tests/unit/HostDashboard.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.** Server page loads the history; the component is a Client Component holding only the search text. Default order: newest use first. A "Used more than once" filter chip.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(host): see every topic you have used`.

### Task 11: Tell her when she is about to repeat a topic

**Files:**
- Modify: `app/host/setup/[nightId]/topic/page.tsx:107-150` (replace `loadRecentTopics` with `loadTopicHistory`; build the 9 chips from it), `app/host/setup/[nightId]/topic/HostSetupTopicClient.tsx`, `components/host/gen/HostGenTopicEntry.tsx:43-45,175-179`
- Test: `tests/unit/HostGenTopicEntry-repeat.test.tsx`, existing topic-page tests

**Interfaces:** new prop on `HostGenTopicEntry`: `usedTopics?: TopicHistoryEntry[]` (default `[]`). History passed to it includes this night's other slots (so two near-identical topics in one night are caught) but not the slot being edited.

- [ ] **Step 1: Write failing tests.** Typing "Hot Chocolate" with history `[Hot Chocolate: Oct 14, Dec 2]` shows, in an element with `role="status"`: `You ran "Hot Chocolate" on Dec 2 and Oct 14. You can still use it.` A `similar` match reads `Close to "Bill of Rights", which is already in this night. You can still use it.` (or `which you ran on <day>`). The submit button stays enabled. No history → no notice. History load failure on the page → chips and notice hidden, page still renders (existing behaviour of the `.catch` at `topic/page.tsx:60-65`).
- [ ] **Step 2: Run** `npx vitest run tests/unit/HostGenTopicEntry-repeat.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** with `findTopicRepeats` on the current input (no network call per keystroke).
- [ ] **Step 4: Run** the same command, then `npm test`, `npx tsc --noEmit`, `npm run build`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(host): a heads-up when a topic has been used before`.

**PR 3 after-proof:** vitest output; on the preview, the founder account's `/host/topics` total equals `select count(distinct lower(trim(name)))` over that host's opened nights (read-only SQL); type a known repeated topic and screenshot the notice.

---

## Next-work list (not in this plan)

1. Copy a past topic and its questions into a new night ("run it again").
2. Refuse `reset-to-setup` on a night that finished more than a day ago; it deletes that night's answers and results (`supabase/migrations/0008`, `0025`). Only the home page's live headliner calls it today.
3. Stamp `scheduled_at` when a host picks a show date, so "tonight" is known before the room opens.
4. `supabase/migrations/0001_init.sql:40` declares `room_code` fully unique, so closing a night does not free its code although `app/api/nights/[id]/close/route.ts:3` says it does. Check the live schema.
5. Remove the demo defaults in `HostDashboard` (`DEMO_WEEKS`, "Linda Petrov", "78 NIGHTS · 2,140 QUESTIONS", room code "K9 · PR4M"); with no headliner the venue and code fall back to them.
6. `OnboardingFirstNightDone` is only rendered in the dev gallery; decide whether the finale should show it.
7. Local `main` is 4 commits behind `origin/main`.

## Proof log

Re-run the before-proof:

```bash
cd "/Users/bnipps/Developer/tr1via " && npx vitest run tests/unit/proof-old-nights
cd "/Users/bnipps/Developer/tr1via " && TZ=UTC npx vitest run tests/unit/proof-old-nights
```

Expected today: `Tests  10 failed | 1 passed (11)`. After Parts 1 and 2 the same assertions, moved into the test files named in Tasks 4-8, pass.
