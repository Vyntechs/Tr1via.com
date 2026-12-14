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

---

## Update 2026-12-10: Part 1 shipped, Part 2 in a pull request

**Part 1** (PR #238) was merged with the owner's approval on Thu 2026-12-10 ~07:00 CT (no show running) and deployed to production (commit `4864f85`). Before merging, the new nights query shape was checked against the production API (HTTP 200) and the schema (one foreign key each way, every selected column exists). No runtime errors in the first hour. Still owed: the owner loading `/host`, `/host/nights` and one past night signed in, on a phone.

**Part 2** is on `feat/home-safety` (from `4864f85`):

- The big button follows the night that is live now; a finished night never takes it (`bucketNights`; `classifyNights` deleted).
- A host is "returning" once any of her nights has run, with or without the Done button. A first-timer who already built a night gets "Continue setup" for that night instead of a button that makes a second, empty night.
- A failed host lookup shows the error screen instead of sending a real host to onboarding (`/host` and `/host/nights`).
- The question total is one bounded count request (`lib/host/loadQuestionCount.ts`); if it fails the label drops the figure instead of showing a wrong one.
- Right after a show ends, the past-night page shows "Back to the live console" (Undo / Close night stay reachable) for 18 hours or until the night is closed.

Proof: `tsc` clean; full suite 4,156 pass / 2 fail (the two `sdk-wire-capture*` files, failing on main); `npm run build` succeeds; the four leftover proof tests in the untracked `tests/unit/proof-old-nights/` now pass (P4a was removed with `classifyNights`; its case is covered by the page test). The count query shape returned HTTP 200 from the production API; a direct SQL count for the host who reported the bug is 2,498 picked questions, which the home page should show after deploy.

Rulings made in Part 2 (cost if wrong):
1. `/host/nights` still lists every night past setup, including a live one; the home "See all N" count uses the same rule and only shows when there are rows. Cost: none expected.
2. "Returning host" uses "any night ran" (opened or a game started), not only `opened_at`. Cost: a host mid-first-show sees the Upgrade chip and What's new button.
3. The error screen and nights-load failure were already shipped in Part 1; Part 2 only added the host-lookup failure.
4. A just-ended night stays in Previous nights with a link back to the console, rather than keeping the big button. Cost: one extra tap to reach Undo after the show.

Next-work additions:
- A room opened more than 18 hours before the show, when a newer night also exists, loses the big button to the newer night, and its past-night page has no console link. Rare; consider a "resume this night" link for any unfinished night.
- First-time welcome screen has no "plan a different night" option when a night is already in setup.
- The welcome screen's eyebrow and three cards still read as first-night copy when she is continuing a night.
- `lifetime.nights` (ran) and the "See all N" total (past setup) can differ by a closed-never-run night.

**Next command** (after the owner merges Part 2, not on a show day): `git fetch origin && git checkout -b feat/topic-history origin/main`, then Part 3 of `docs/superpowers/plans/2026-12-09-past-nights-and-home-safety.md` (Tasks 9-11).

---

## Update 2026-12-10 (later): Part 2 shipped, checks repaired in PR #240

- **Part 2** (PR #239) merged with the owner's approval Thu 2026-12-10 ~08:10 CT, deployed (commit `1694bc1`), no runtime errors in the first hours.
- **PR #240** (`fix/ci-green`, not merged): the two request baselines now hold the current writer prompt (prompt text only), Prod smoke is pinned to `ubuntu-24.04`, and the CI workflow is re-enabled (repo setting). CI ran on the pull request and passed (7m45s). Locally: `npm test` 431 files / 4,162 tests, 0 failed; venue-scale guards 35 passed; build succeeds.
- **Owed:** owner merges #240; then watch the Prod smoke run on `main`. If it fails at sign-in, the `SMOKE_FOUNDER_EMAIL` / `SMOKE_FOUNDER_PASSWORD` repo secrets need refreshing (owner only). Owner still to load `/host` on a phone as a real host.
- **Next command** after #240 is merged: `gh run list --workflow "Prod smoke" -L 1`, then `git fetch origin && git checkout -b feat/topic-history origin/main` for Part 3 (Tasks 9-11 of the plan).

---

## Update 2026-12-12: checks repaired, production tested as a real host, placeholder bug fixed

**Merged and live (owner approved each):** #240 (two request baselines, Prod smoke pinned to `ubuntu-24.04`, CI re-enabled) and #241 (home page with no night in progress no longer shows demo text). CI passes on `main`'s pull requests; Prod smoke passed after the deploy.

**Test host on production.** Email `claude-qa@tr1via.test`, host id `680b38a2-a191-404d-b22c-772cdae7465c`, display name "QA Test Host (automated checks)". Paywall closed, so it cannot spend on AI generation. Its password is not stored anywhere durable: to use it again, set a new password hash on the `auth.users` row. It owns 12 test nights (venues "QA Test Venue" / "QA Old Venue N"), all finished or closed. Leave them, or delete by that host id.

**What was checked on production as that host** (desktop Chromium and an iPhone-profile WebKit browser): first-time welcome → create night → "Continue setup" opens the same night (one night in the database); an older live night beats a newer setup night for the big button; live night's past-night URL → live console; just-ended night → Previous games + "Back to the live console"; past-night page topics, answers, top 3 and player count match the database; Central-time dates; finished night's setup URL → read-only page; 8 rows + "See all 11 nights"; another host's night → 404; signed out → login; dark theme; question total matches.

**Bug that testing found (fixed in #241):** with no night in progress the dashboard showed hardcoded `TONIGHT · WED MAY 27`, `Soul Fire Pizza`, `K9 · PR4M`. Common since #239, because finished nights no longer headline.

**Not covered:** the error screen in a real browser (cannot force a database failure on production); a physical phone (WebKit emulation only).

**Seen, not fixed (next-work):**
- A signed-in host opening another host's `/host/setup/<id>` is sent to `/login` instead of a not-found page (older behaviour).
- A closed night that never ran appears in Previous games as "No topics".
- A stale never-finished night that is the newest unfinished one still gets the big button with its old date.
- On WebKit, leaving `/host` while it is still loading logs "[host] page failed to load" (aborted fetch reaching `app/host/error.tsx`); not seen with a normal single load.

## Update 2026-12-13: Part 3 not started, owner has not decided

Part 3 (Tasks 9-11: a "topics you've used" page and a repeat-topic notice) is **not started and not decided**. Claude recommends skipping it; the owner has not agreed. Production evidence behind the recommendation: Heather has run 29 nights with 341 topics; 8 topics were used twice. In the 6 repeats with picked questions on both nights, only 1 question was asked again (Sharks), and 1-5 phones were at both nights (a phone count, so it may undercount people). Not measured: how long Heather spends checking past topics when she plans.

**Where we are:** Parts 1 and 2, the CI repair and the placeholder fix are merged and live (#238-#241). Nothing is in progress.

**Next command:** none owed. If work resumes here, pick from "Seen, not fixed" above.

## Update 2026-12-13 (later): Part 3 decided and built as "topic history + ideas"

The owner asked for repeats to be easy to see and for topic ideas with no AI cost, then approved the design and a clickable prototype ("looks good"). It replaces the earlier Part 3 plan. Design: `docs/superpowers/specs/2026-12-13-topic-history-and-ideas-design.md`; plan: `docs/superpowers/plans/2026-12-13-topic-history-and-ideas.md`. Built on branch `feat/topic-ideas`:

- Topic screen: a soft "You ran Sharks on Jun 17 and Sep 16." note (never blocks), and up to 36 idea cards per week, 6 at a time, from a source-checked list of 550 (`lib/host/topicIdeas.json`). On a phone the cards fold behind an "Ideas for this week" button.
- `/host/topics`: every topic she has run, with dates and "Ran 2×" marks, searchable; linked from the home page and the topic screen.
- Room scores are on hold (owner's call, Mon 2026-12-14). The read-only function they need, `host_topic_scores`, waits in `supabase/proposed/20261213_host_topic_scores.sql` (not applied to production), and the app does not call it. Until it goes in, topics show without percentages and "bring back" ideas are skipped. Turning it on: move the file into `supabase/migrations`, apply it, and restore the score call in `lib/host/loadTopicHistory.ts` (removed in the commit that moved the file).
- Checked against Heather's real history (read-only): all 8 accidental repeats are caught, plus 2 that differ only by a leading "The".

**Owed:** nothing for the merge. Room scores wait for the owner's go-ahead.
