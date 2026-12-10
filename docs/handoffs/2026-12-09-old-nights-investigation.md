# Handoff: past nights, topic history and host-home safety (started 2026-12-09)

Trigger: a host texted "it won't let me go back to old night and look at categories."
Plan: `docs/superpowers/plans/2026-12-09-past-nights-and-home-safety.md` (3 pull requests, 11 tasks, no migration).

## Read this first: the safety net is off
- GitHub workflow **CI is disabled** (`disabled_manually`); its last run was 2026-10-02. No pull request since then has had tests run on it.
- **Prod smoke has failed on every run since 2026-11-15**: "Playwright does not support chromium on ubuntu26.04-x64". It never reaches a test.
- **Two tests fail on `main`**: `tests/unit/sdk-wire-capture.test.ts` and `sdk-wire-capture-new-writer.test.ts`. The writer prompt changed in PR #236 and the captured baseline was not updated.
- None of these were changed in this work. Re-enabling CI is the owner's call. With CI on, every PR (this one included) would show red until the two baseline tests are fixed.

## Where we are
- **Part 1 (past nights you can open) is built** on branch `feat/past-nights`, 12 commits on top of production (`186e23e`), and is in a pull request (link in the session's final message).
- Part 2 (the right night on the big button; first-time hosts; bounded question count) and Part 3 (topics you've used; repeat notice) are not started.
- Nothing is merged or deployed.

## What Part 1 does
- Home page: each past night is a link; it shows all 12 topics in two lines (Game 1 / Game 2), the day it was played in Central time, the 8 most recently played, and "See all N nights".
- `/host/nights`: every night she has run.
- `/host/nights/<id>`: read-only night page: date, players, top 3 per game, topics, each topic's questions with the answer marked. A night that is live right now redirects to the live console instead.
- A finished night's setup URLs redirect to its read-only page.
- `/host` shows a plain error screen instead of an empty list when her nights cannot be read.

## Proof
- Before (production commit): 10 proof tests failing, see the plan's "Proof results".
- After (branch head): the tests for claims 1, 2, 3, 6, 7, 8 pass in tracked files; full suite 4,121 pass / 2 fail (the two pre-existing `sdk-wire-capture` tests); `npx tsc --noEmit` clean; `npm run build` succeeds. Same results under `TZ=UTC`.
- Still failing on purpose (untracked, for Part 2): `tests/unit/proof-old-nights/` P4a, P4b (wrong night headlined), P5a, P5b (first-time trap). Run: `npx vitest run tests/unit/proof-old-nights` → 4 failed, 1 passed.
- Proved by test: a finished night's board cannot be changed (database returns SQLSTATE 55000).

## Owed before merging Part 1 (cannot be done from a laptop)
1. **Mandatory:** on the Vercel preview, sign in as the founder and load `/host`, `/host/nights`, and one past night. The home page now reads nights with one nested query (`nights → games → categories`) that has never run against the real database. If it fails, every host's home page shows the error screen. If the error mentions PGRST201, name the relationship explicitly in `lib/host/loadHostNights.ts`.
2. Look at the night page on a phone (390px): one expand arrow per topic (not two), readable answer colour in the dark theme.
3. Do not merge or deploy during a Wednesday show.

## Decisions made during the build (differ from the plan as first written)
- A night "ran" if it was opened or any game started; lists split by stage, so a closed never-opened night is past.
- No database integration test for the nights loader (the in-process test database cannot serve the Supabase client); covered by unit tests plus the preview check above.
- The finished-night redirect fails open: if its lookup errors, the setup page renders as before.
- The error screen moved from Part 2 into Part 1 and its copy is page-neutral ("We couldn't load this page").
- `/host/nights` lists every night that is not in setup, including the newest and a live one.
- Player counts are one count request per night, eight at a time; a failed count shows no number rather than an error page.

## Next-work list (not started)
1. Part 2 of the plan. Task 6 must also update `app/host/nights/page.tsx` and delete `lib/host/classifyNights.ts`; Task 8's error screen is already done.
2. Part 3 of the plan.
3. Fix the two `sdk-wire-capture` baselines, repair Prod smoke, re-enable CI.
4. Reset-to-setup does not clear `closed_at` and is allowed on old finished nights (it deletes their answers).
5. Remaining small items from review: explicit keyboard-focus style on past-night rows; shorter screen-reader name for a row; a test for the 401 → `/login` branch on the night page; date-string hardening in `lib/host/nightDates.ts`.
6. Other items in the plan's own next-work list (copy a past topic into a new night, `scheduled_at`, `room_code` uniqueness, demo defaults in `HostDashboard`).

## Next command
`cd "/Users/bnipps/Developer/tr1via " && git checkout feat/past-nights && npx vitest run tests/unit/proof-old-nights` (expect 4 failed, 1 passed), then do the preview check above.
