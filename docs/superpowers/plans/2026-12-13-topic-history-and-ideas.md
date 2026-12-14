# Topic History and Topic Ideas Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On the topic screen, warn (never block) when the typed topic was run before and offer 6 seasonal idea cards from the curated list; add a `/host/topics` page listing every topic she has run with dates and room scores.

**Architecture:** Two pure, client-safe modules hold all rules: `lib/host/topicHistory.ts` (normalising, grouping runs, the repeat match and its sentence) and `lib/host/pickTopicIdeas.ts` (season, hiding used ideas, bring-back, weekly seeded order). A server-only loader reads her nights → games → categories in one nested query plus one new read-only SQL function for per-category scores. The topic page and the new topics page call the loader; the client components get plain data.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript strict, Supabase (service-role admin client on the server), Vitest + Testing Library, PGlite for SQL tests.

**Spec:** `docs/superpowers/specs/2026-12-13-topic-history-and-ideas-design.md` (approved with a clickable prototype on 2026-12-13).

## Global Constraints

- No new paid API calls. No writes to the database. The only schema change is the read-only function in Task 4.
- `lib/host/topicHistory.ts` and `lib/host/pickTopicIdeas.ts` import nothing server-only (no `server-only`, no `@/lib/supabase/*`, no `node:*`). Only `@/lib/host/showTimeZone` and each other.
- `lib/host/loadTopicHistory.ts` starts with `import "server-only";`.
- Board name ≤ 80 chars, topic ≤ 120 chars (`CreateCategoryBodySchema`, `lib/api/schemas.ts:224`).
- Exact copy, used verbatim:
  - Heads-up line 1: `You ran {name} on {dates}.` where dates are oldest→newest: `Sep 16` | `Jun 17 and Sep 16` | `Mar 4, Jun 17 and Sep 16`.
  - Heads-up line 2: `You can still use it. The app writes new questions each time.`
  - Heads-up link: `See all your topics`
  - Chips header link: `All topics you've used`
  - Ideas heading: `IDEAS FOR THIS WEEK` (Eyebrow), helper `Tap one to use it`, button `More ideas`
  - Phone toggle: `Ideas for this week` (closed) / `Hide ideas` (open)
  - Covers line: `Questions on: {idea.topic with ", include " replaced by ", including "}`
  - Selected card label: `Picked`
  - Tags: `In season` · `Bring back · last run {date}` · lane labels `Double meaning`, `Texas`, `Pop culture`, `Everyday`, `Calendar`
  - Bring-back hook: `Your room got {pct}% right when you ran it on {date}.`
  - Topics page title `Topics you've used`; subline `Every topic from your past nights, newest first, with how your room did.`; search label `Search your topics`; placeholder `Sharks, pizza, Texas`; count `{n} topics. {r} ran more than once.` (`1 topic.` singular; omit the second sentence when r = 0); while searching `{k} topics match` / `1 topic matches`; row meta `Sep 16 · 58% right` per run, newest first, joined by ` · `, or just `Sep 16` when the score is unknown; badge `Ran {n}×`; no-match `No topics match “{q}”.` + `If the spelling is right, you haven't run it yet.` + button `Clear search`; empty `No topics yet.` + `They show up here after your first night.`; back link `Back`.
  - Dashboard link: `Topics you've used`
- Dates are in `SHOW_TIME_ZONE` (America/Chicago), format `Sep 16`; add `, 2025` style year only when the year differs from `now`'s year.
- Phone = `(max-width: 860px)` via the existing `useMediaQuery`. Every tappable control on phone is at least 44px tall.
- Theme colours come from `useTheme().t`; no new hard-coded colours except `#FFF`/`#0E0805` already used for text on accent. Heads-up: background `${t.pop}14`, border `1px solid ${t.pop}66`, clock icon stroke `t.pop`; no bar down one side. Tag dots: season `t.pop`, bring back `t.correct`, lane `t.inkMute`; tag text `t.inkMid`. Selected card: border `t.accent`, background `${t.accent}1A`.
- Commit only the files the task names (`git add -- <paths>`). Never stage `.claude/worktrees/`, `docs/handoffs/2026-12-06-*`, the three untracked `docs/superpowers/plans/2026-12-06-*` files, or `tests/unit/proof-old-nights/`.
- Every commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Lint with `npx eslint <paths>` (`next lint` fails because the repo folder name ends in a space).

## Review Focus

1. A typed topic that differs only in capitals, punctuation, extra spaces or a plural ("sharks!" vs "Shark") must still show the heads-up. → Task 2 `findRepeat` tests.
2. The score function is missing (before the migration is applied) or the history lookup fails: the topic screen still opens and submits, ideas still show, the topics page still lists topics without percentages. → Task 5 and Task 7 tests.
3. A host with no past nights: no heads-up, ideas show (season + any-time), topics page shows the empty state. → Task 3, Task 6, Task 7 tests.
4. Tap an idea and submit unchanged → `name = idea.name`, `topic = idea.topic` (≤120, so the create route accepts it); tap then edit → both become the typed text. → Task 6 tests.
5. Tonight's night, a doubled slot, a game that never started, or a set-up-but-never-run night must not count as a past run (no false "Ran 2×", no heads-up for tonight's own topics). → Task 5 tests.

---

### Task 1: Guard the ideas list's shape

**Files:**
- Test: `tests/unit/topic-ideas-data.test.ts`

**Interfaces:**
- Produces: the guarantee that every entry of `lib/host/topicIdeas.json` has `name` (1–28 chars), `topic` (1–120), `hook` (1–130), `months` (integers 1–12, may be empty), `lane` ∈ `double | calendar | texas | popculture | everyday`, `star` boolean; 550 entries; no two `name`s equal ignoring case.

- [ ] **Step 1: Write the test** — import the JSON, assert the facts above for every entry (report the failing `name` in the message), plus `CreateCategoryBodySchema.safeParse({ gameId: <any valid uuid>, name, topic, position: 1 }).success === true` for every entry.
- [ ] **Step 2: Run** `npx vitest run tests/unit/topic-ideas-data.test.ts` — Expected: PASS (the 8 long topics were already trimmed in commit 489b3cb). If it fails, report; do not edit the JSON.
- [ ] **Step 3: Commit** `test(host): guard topic ideas list shape`.

### Task 2: Topic history rules (pure)

**Files:**
- Create: `lib/host/topicHistory.ts`
- Test: `tests/unit/topicHistory.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export function topicKey(text: string): string;
  export interface TopicRun { categoryId: string; name: string; topic: string; playedAt: string; answered: number | null; correct: number | null; }
  export interface TopicHistoryRun { date: string; playedAt: string; percentRight: number | null; }
  export interface TopicHistoryEntry { name: string; topic: string; keys: string[]; runs: TopicHistoryRun[]; }
  export function formatRunDate(iso: string, now: Date): string;
  export function buildTopicHistory(runs: TopicRun[], now: Date): TopicHistoryEntry[];
  export function findRepeat(typed: string, history: TopicHistoryEntry[]): TopicHistoryEntry | null;
  export function repeatHeadsUp(entry: TopicHistoryEntry): string;
  ```

- [ ] **Step 1: Write failing tests** (all `now = new Date("2026-12-13T18:00:00Z")`):
  - `topicKey("  Sharks!! ")` → `"shark"`; `topicKey("Famous Mustaches")` → `"famou mustache"` (keys are only compared, never shown, so "famou" is fine); `topicKey("Bass")` → `"bass"` (ends in "ss"); `topicKey("Gas")` → `"gas"` (≤3 letters kept); `topicKey("90's Cartoons")` → `"90s cartoon"` (apostrophe removed, not turned into a space); `topicKey("Rock & Roll")` → `"rock roll"`.
  - `formatRunDate("2026-09-16T23:30:00Z", now)` → `"Sep 16"`; `formatRunDate("2026-09-17T03:30:00Z", now)` → `"Sep 16"` (Chicago evening); `formatRunDate("2025-12-10T23:00:00Z", now)` → `"Dec 10, 2025"`.
  - `buildTopicHistory`: runs `sharks` (Jun 17, 64/100) and `Sharks` (Sep 16, 58/100) and `Pizza` (Oct 21, answered null) → 2 entries, newest first by latest run: `Pizza` first; the Sharks entry has `name` from its newest run, `runs` newest first `[{date:"Sep 16", percentRight:58}, {date:"Jun 17", percentRight:64}]`; Pizza `percentRight: null`; `answered: 0` also gives `null`. `keys` holds `topicKey` of every run's name AND topic, no duplicates. `topic` = newest run's `topic`. Blank names are skipped.
  - `findRepeat("SHARKS", h)` → the Sharks entry; `findRepeat("shark", h)` → same; a typed text matching only a past `topic` (not name) → that entry; `findRepeat("   ", h)` → `null`; `findRepeat("Tacos", h)` → `null`.
  - `repeatHeadsUp` → `"You ran Sharks on Jun 17 and Sep 16."` (oldest→newest); one run → `"You ran Pizza on Oct 21."`; three runs → `"You ran X on Mar 4, Jun 17 and Sep 16."`.
- [ ] **Step 2: Run** `npx vitest run tests/unit/topicHistory.test.ts` — Expected: FAIL (module missing).
- [ ] **Step 3: Implement** in `lib/host/topicHistory.ts`. `topicKey`: lowercase → delete apostrophes (`'` and `’`) → replace any other non-letter/digit with a space → collapse spaces → trim → per word, drop one trailing `s` when the word is longer than 3 letters and does not end in `ss`. Group runs by `topicKey(name)`. `percentRight = answered > 0 && correct !== null ? Math.round(correct / answered * 100) : null`. Imports only `SHOW_TIME_ZONE`.
- [ ] **Step 4: Run** the test — Expected: PASS.
- [ ] **Step 5: Commit** `feat(host): topic history rules`.

### Task 3: Idea picker (pure)

**Files:**
- Create: `lib/host/pickTopicIdeas.ts`
- Test: `tests/unit/pickTopicIdeas.test.ts`

**Interfaces:**
- Consumes: `topicKey`, `TopicHistoryEntry` from Task 2.
- Produces:
  ```ts
  export type IdeaLane = "double" | "calendar" | "texas" | "popculture" | "everyday";
  export interface TopicIdea { name: string; topic: string; hook: string; months: number[]; lane: IdeaLane; star: boolean; }
  export interface IdeaCard { key: string; name: string; topic: string; hook: string; lane: IdeaLane | "back"; tag: { kind: "season" | "back" | "lane"; label: string }; bringBack: boolean; }
  export const IDEA_LIMIT = 36;
  export function inSeason(months: number[], now: Date): boolean | null; // null = any-time (empty months)
  export function sameIdea(a: string, b: string): boolean; // exact topicKey match or ≥ 2/3 meaningful-word overlap
  export function pickTopicIdeas(input: { ideas: TopicIdea[]; history: TopicHistoryEntry[]; tonight: string[]; hostId: string; now: Date; limit?: number }): IdeaCard[];
  ```

- [ ] **Step 1: Write failing tests** (`now = 2026-12-13T18:00:00Z` unless stated):
  - `inSeason([12], now)` true; `inSeason([1], now)` true (next month); `inSeason([2], now)` false; `inSeason([], now)` null; with `now = 2026-12-01T05:00:00Z` (Nov 30 in Chicago) `inSeason([11], …)` true and `inSeason([1], …)` false.
  - `sameIdea("90s Cartoons", "Cartoons of the 90s")` true; `sameIdea("Christmas Lights", "Christmas Movies")` false; `sameIdea("Famous Mustache", "Famous Mustaches")` true; `sameIdea("Wings", "Chicken Wings")` false (1/2 < 2/3). Meaningful words = `topicKey` words minus `the, and, of, a, an, in, on, for, to, with, from, by, at, or, its, their`; ratio = shared ÷ the larger word count.
  - Out-of-season ideas never appear; any-time ideas do.
  - An idea whose name or topic `sameIdea`-matches any history entry's `name` or any of its `keys`, or any `tonight` name, never appears.
  - Bring-back: an entry whose newest run is ≥ 182 days before `now` and whose newest run has `percentRight ≥ 50` becomes a card `{ name: entry.name, topic: entry.topic, hook: "Your room got 71% right when you ran it on Mar 4.", tag: { kind: "back", label: "Bring back · last run Mar 4" }, bringBack: true }`; 49% or `null` → not offered; newest run 100 days ago → not offered; on tonight's board → not offered.
  - The first 6 cards: at most 3 `season`, at most 2 `back`, rest `lane`; every later block of 6 follows the same caps while each pool lasts, then fills from whatever is left. Output length = `min(limit, available)`, default 36.
  - Within each block of 6, no two adjacent cards share `lane` (bring-back cards have `lane: "back"`) whenever the block's lane counts allow it; e.g. a block with lanes [a, b, c, c] comes out with the two c cards apart.
  - Speed: 550 ideas against a 400-entry history (each entry with 3 keys) and 12 tonight names finishes in under 200 ms (`performance.now()`).
  - Same `hostId` + same ISO week (Chicago) → identical output; next week (`now + 7 days`) → a different order; different `hostId` → a different order.
  - No history, no tonight → still returns cards (season + any-time).
  - `key` is unique across the output (`idea:<name>` / `back:<topicKey(name)>`).
- [ ] **Step 2: Run** `npx vitest run tests/unit/pickTopicIdeas.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.** Seed = `${hostId}:${isoYear}-W${isoWeek}` of `now` in Chicago; hash with FNV-1a 32-bit, PRNG mulberry32, Fisher–Yates over each pool (season, back, any-time) separately. Lane labels: `double → Double meaning`, `texas → Texas`, `popculture → Pop culture`, `everyday → Everyday`, `calendar → Calendar`. Season cards use tag `{ kind: "season", label: "In season" }`. Lane ordering inside a block: at each step take, from the lanes other than the previous card's, the lane with the most cards left (ties: the lane whose first card came earliest), and use its first card; if only the previous lane is left, use it. Speed: work out each history/tonight string's `topicKey` and meaningful-word set ONCE before looping over ideas (and each idea's once); `sameIdea` stays as a thin wrapper used by tests.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(host): weekly topic idea picker`.

### Task 4: Read-only score function (migration)

**Files:**
- Create: `supabase/migrations/20261213200000_host_topic_scores.sql`
- Test: `tests/integration/host-topic-scores.test.ts`

**Interfaces:**
- Produces: `public.host_topic_scores(p_host_id uuid) returns jsonb`, `language sql stable`, `set search_path = public`: ONE value, an object keyed by category id, each value `{"answered": <int>, "correct": <int>}`, `'{}'::jsonb` when none (one value, so PostgREST's 1000-row cap can never cut it short). Counts `answers` joined through `questions → categories → games → nights` where `nights.host_id = p_host_id`, grouped by category; `correct` counts `is_correct = true`; cast counts with `::int`. `revoke all … from public, anon, authenticated; grant execute … to service_role;`

- [ ] **Step 1: Write the failing test** following `tests/integration/game-scores-per-game.test.ts` (PGlite, apply `0001_init.sql` plus what that test applies, then this migration). Create the `anon`, `authenticated` and `service_role` roles first the way `tests/integration/finished-night-board-is-locked.test.ts:18-42` does (the revoke/grant lines need them). Seed two hosts; host A: one night, one game, two categories; category 1 has 3 answers (2 correct, 1 false), category 2 has 1 answer with `is_correct null`; host B has answers too. Assert host A → `{ [cat1]: { answered: 3, correct: 2 }, [cat2]: { answered: 1, correct: 0 } }` exactly (host B's categories and answer-less categories absent); a host with nothing → `{}`. Assert `has_function_privilege('anon', 'public.host_topic_scores(uuid)', 'execute')` and the same for `authenticated` are false, and for `service_role` true.
- [ ] **Step 2: Run** `npx vitest run tests/integration/host-topic-scores.test.ts` — Expected: FAIL (function missing).
- [ ] **Step 3: Write the migration.** Do NOT apply it to any remote database.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(db): read-only host_topic_scores function`.

### Task 5: Server loader

**Files:**
- Create: `lib/host/loadTopicHistory.ts`
- Test: `tests/unit/loadTopicHistory.test.ts`

**Interfaces:**
- Consumes: `TopicRun` (Task 2); `nightPlayedAt` (`lib/host/nightDates.ts`); `oneCategoryPerSlot` (`lib/host/oneCategoryPerSlot.ts`); `loadPickedCountsForDoubledSlots` (`lib/host/loadSlotPickedCounts.ts`).
- Produces:
  ```ts
  export interface LoadedTopicRuns { runs: TopicRun[]; tonight: string[] }
  export async function loadTopicRuns(admin: ReturnType<typeof getSupabaseAdmin>, hostId: string, opts?: { currentNightId?: string }): Promise<LoadedTopicRuns>;
  ```

- [ ] **Step 1: Write failing tests** with a hand-rolled fake admin (pattern: `tests/unit/helpers/fake-host-admin.ts`; add an `rpc` to it only if that file is the natural place, otherwise a local fake in the test). Cases:
  - One nested query `nights` → `games` → `categories(id, name, topic, game_id, position, state, created_at)` filtered by `host_id` (assert the select string contains `topic` and the filter value).
  - Only categories whose game has `started_at` set contribute runs (a game that never started, e.g. game 2 of a night that ended after game 1, or an opened room never played, contributes nothing); a night still in setup contributes nothing.
  - `currentNightId`'s categories go to `tonight` (names, doubled slots collapsed) and never to `runs`, even if that night ran.
  - A doubled slot (two rows, same game + position) yields one run.
  - `playedAt = nightPlayedAt(night)`.
  - Scores come from `admin.rpc("host_topic_scores", { p_host_id: hostId })`, whose `data` is the object from Task 4 (`{ [categoryId]: { answered, correct } }`), and land on the matching `categoryId`; a category missing from it gets `answered: null, correct: null`.
  - The rpc returning `{ error }` (e.g. function missing), throwing, or `admin.rpc` not existing at all (older test fakes) → runs still returned with `answered/correct null`, one `console.error` containing `[host/topics]`.
  - Night rows with no `games` key (older test fakes) are treated as having no games.
  - The nights query returning `{ error }` → throws `Error` (callers decide what to show).
- [ ] **Step 2: Run** `npx vitest run tests/unit/loadTopicHistory.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement.** First line `import "server-only";`. Call the rpc through a narrow cast (the generated `lib/supabase/types.ts` does not know the function yet and must not be hand-edited): `(admin as unknown as { rpc?(fn: "host_topic_scores", args: { p_host_id: string }): PromiseLike<{ data: Record<string, { answered: number; correct: number }> | null; error: { message: string } | null }> }).rpc(...)`. Run the nights query and the rpc in parallel.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(host): load topic runs with room scores`.

### Task 6: Topic screen — heads-up, ideas, board name

**Files:**
- Modify: `components/host/gen/HostGenTopicEntry.tsx`
- Modify: `app/host/setup/[nightId]/topic/HostSetupTopicClient.tsx` (new props `history`, `ideas`, `topicsHref` forwarded to `<HostGenTopicEntry>`; POST body)
- Modify: `app/host/setup/[nightId]/topic/page.tsx`
- Modify: `app/dev/host/gen/page.tsx`, `app/dev/host/hostGenDemo.ts` (demo `history` + `ideas` so the gallery shows the new parts)
- Test: `tests/unit/HostGenTopicEntry-ideas.test.tsx`, extend `tests/unit/HostSetupTopicClient-initial-topic.test.tsx` (or a new `tests/unit/HostSetupTopicClient-idea-submit.test.tsx`), `tests/unit/setup-topic-page-ideas.test.tsx`

**Interfaces:**
- Consumes: `findRepeat`, `repeatHeadsUp`, `buildTopicHistory`, `TopicHistoryEntry` (Task 2); `pickTopicIdeas`, `IdeaCard`, `TopicIdea` (Task 3); `loadTopicRuns` (Task 5).
- Produces:
  - `HostGenTopicEntryProps` gains `history?: TopicHistoryEntry[]`, `ideas?: IdeaCard[]`, `topicsHref?: string`; loses the unused `warning` prop.
  - `onSubmit` input becomes `{ name: string; topic: string; difficulty: DifficultyTarget; flavor: string[] }`.

- [ ] **Step 1: Write failing component tests** for `HostGenTopicEntry` (render with a theme; set the media query via the existing pattern in `tests/component/HostMobileLayout.test.tsx`):
  - `initialTopic="sharks"` with a Sharks entry (Jun 17, Sep 16) → status text `You ran Sharks on Jun 17 and Sep 16.`, the line-2 copy, and a `See all your topics` link to `topicsHref`. Typing `Tacos` removes it. The submit button stays enabled while the heads-up shows.
  - 8 ideas → 6 cards with `IDEAS FOR THIS WEEK`; `More ideas` shows cards 7–8 then (wrapping) 1–6 again; with ≤ 6 ideas there is no `More ideas`; with 0 ideas the whole ideas section and phone toggle are absent.
  - Tapping card "Mavericks" fills the input with `Mavericks`, marks it `aria-pressed="true"` with `Picked`, shows `Questions on: Mavericks, including the Dallas Mavericks, …`. Submitting calls `onSubmit` with `name: "Mavericks"` and `topic: <idea.topic>`. Typing one more character removes the covers line and submit sends `name === topic === typed text`.
  - Tapping a bring-back card whose name matches a history entry shows no heads-up; typing that same name by hand does.
  - Phone: the toggle `Ideas for this week` has `aria-expanded="false"` and the cards are not rendered; tapping opens them (label `Hide ideas`); tapping a card closes them and calls `window.scrollTo`. Desktop: no toggle, cards rendered.
  - `topicsHref` set → chips header shows `All topics you've used` linking to it (only when `recent` is non-empty).
- [ ] **Step 2: Write failing tests** for the client and page:
  - `HostSetupTopicClient` rendered with `ideas=[Mavericks card]`: tapping the real `Mavericks` card and submitting posts `/api/categories` with `{ gameId, name: "Mavericks", topic: <idea.topic>, position }` (mock `fetchWithRetry`); typed text posts `name === topic`. This proves the props reach the screen.
  - `page.tsx` (pattern: the "topic page · loading her past topics" block in `tests/unit/host-setup-demo-leftovers.test.tsx`, which fakes `requireOwnedNight`): passes `history`, `ideas` (≤ 36) and `topicsHref="/host/topics"` to the client; when `loadTopicRuns` rejects, the page still renders with `history=[]` and ideas computed from an empty history.
- [ ] **Step 3: Run** the three test files — Expected: FAIL.
- [ ] **Step 4: Implement.**
  - `HostGenTopicEntry`: heads-up uses `findRepeat(topic, history)` unless the box still holds a picked bring-back card's name; style per Global Constraints (clock icon is inline stroke SVG, `aria-hidden`). Card layout: phone one column, desktop `repeat(2, minmax(0, 1fr))`; each card is a `<button type="button">` with tag row (dot + label), name in `var(--font-display)` 20px/700, hook 14px/1.45 in `t.inkMid`, padding 16, radius 12, border `1px solid ${t.line}`, background `t.surface`. Hook text must never be truncated (up to 3 lines). Picking an idea keeps using `updateTopic` so the draft is saved. Section order in the left column: input → covers line → heads-up → `YOUR LAST TOPICS` (header row with the link) → phone toggle → ideas. Keep everything else in the file unchanged.
  - `HostSetupTopicClient`: accept and forward `history`, `ideas`, `topicsHref`; send `name: input.name, topic: input.topic`.
  - `page.tsx`: in the existing `Promise.all`, add `loadTopicRuns(admin, owned.host.id, { currentNightId: nightId })` with `.catch` → `{ runs: [], tonight: [] }` and a `console.error("[host/setup/topic] could not load topic history", err)`. Then `history = buildTopicHistory(runs, now)` and `ideas = pickTopicIdeas({ ideas: topicIdeas as TopicIdea[], history, tonight, hostId: owned.host.id, now })`, `now = new Date()`. Import the JSON with `import topicIdeas from "@/lib/host/topicIdeas.json"`.
- [ ] **Step 5: Run** the three test files and `npx vitest run tests/unit/HostSetupTopicClient-initial-topic.test.tsx tests/component/HostMobileLayout.test.tsx tests/unit/host-setup-demo-leftovers.test.tsx tests/unit/host-setup-finished-redirect.test.tsx` — Expected: PASS.
- [ ] **Step 6: Commit** `feat(host): repeat heads-up and idea cards on the topic screen`.

### Task 7: Topics you've used page + dashboard link

**Files:**
- Create: `app/host/topics/page.tsx`, `app/host/topics/loading.tsx` (copy the shape of `app/host/nights/[nightId]/loading.tsx` or the nights page's loading if present), `components/host/HostTopicHistory.tsx`
- Modify: `components/host/HostDashboard.tsx` (link next to `See all {n} nights`)
- Test: `tests/unit/HostTopicHistory.test.tsx`, `tests/unit/host-topics-page.test.tsx`, extend the dashboard test that covers `host-all-nights-link`

**Interfaces:**
- Consumes: `loadTopicRuns` (Task 5), `buildTopicHistory`, `topicKey`, `TopicHistoryEntry` (Task 2).
- Produces: `export function HostTopicHistory(props: { themeKey: ThemeKey; entries: TopicHistoryEntry[] })` ("use client"; no explicit return type: bare `JSX` does not exist with React 19 types).

- [ ] **Step 1: Write failing tests:**
  - `HostTopicHistory` with 3 entries (Sharks ×2 with scores, Pizza with null score, The Office) renders them in the given order; Sharks meta `Sep 16 · 58% right · Jun 17 · 64% right` and badge `Ran 2×`; Pizza meta `Oct 21` and no badge; count line `3 topics. 1 ran more than once.`
  - Search `shark` → only Sharks, count `1 topic matches`; search matching a past typed topic (a key) also finds it; search `zzz` → `No topics match “zzz”.`, the spelling line, and `Clear search` restores all rows.
  - `entries=[]` → `No topics yet.` / `They show up here after your first night.`, no search box.
  - `Back` is a link to `/host`.
  - Page: unauthenticated → `redirect("/login")`; no host row → `redirect("/host/onboarding")`; host lookup error → throws (same as `app/host/nights/page.tsx`); renders `HostTopicHistory` with entries built from `loadTopicRuns(admin, host.id)`; theme from `resolveTheme(null, host)`.
  - Dashboard: with at least one past night, a `Topics you've used` link to `/host/topics` (`data-testid="host-topics-link"`, min-height 44) is shown, whether or not `See all N nights` shows; with no past nights it is absent.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement.** `HostTopicHistory` inside `LaptopShell`, `data-host-mobile-surface="true"`, max-width 720 centred, phone padding `20px 16px max(24px, env(safe-area-inset-bottom))`, desktop `40px 56px`; title with `Display` (36 phone / 48 desktop); search is `<input type="search">` with a visible `<label>`, filtering where `topicKey(name)` or any key contains `topicKey(query)`; rows as `<ul>`/`<li>` divided by `t.line`; badge border `${t.pop}73`, text `t.ink`. `Back` is a Next `Link` to `/host`. The page mirrors `app/host/nights/page.tsx` for auth and host lookup, with `export const dynamic = "force-dynamic"`.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(host): topics you've used page`.

### Task 8: Whole-branch proof (controller)

- [ ] `npx vitest run` — all pass except failures that also fail on `main` (list them).
- [ ] `npx tsc --noEmit` — only the 2 known errors in `HostHomeClient-founder-build.test.tsx`.
- [ ] `npx eslint app/host components/host lib/host tests/unit` — no new errors.
- [ ] `npm run build` — exit 0, no "Build error".
- [ ] Push branch and open the PR (owner approved "build it like this and open a pull request" on 2026-12-13). Drive the Vercel preview with Playwright as the production test host (desktop Chromium + iPhone WebKit): topic screen heads-up, More ideas, phone fold, idea tap → submit. The preview uses the production database, so `page.route` BOTH `POST /api/categories` and `POST /api/categories/*/generate`: read the request body, assert it, then `abort()`; nothing is created and nothing is paid for. `/host/topics` list and search on the preview; the empty state is proved by unit test only. Percentages stay hidden until the owner approves applying the migration.
