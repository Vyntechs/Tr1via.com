# Host and player stability review (2026-12-14)

Asked: "sometimes host hits issues when either building a game, or during a game."
Branch: `fix/show-stability` (6 fix commits + this doc on `8788dcf`), PR #244, not merged. Database changes and recorder are live (see the update at the end).

## What production shows

- **Nothing records what goes wrong on a screen during a game.** The flight recorder's tables (`20261007180000_diagnostic_logs.sql`) are not in production, and `DIAGNOSTIC_LOGGING` / `CRON_SECRET` are unset. Client crashes, frozen screens, dropped connections and refused taps leave no trace. Vercel logs only show what server code prints, so "no errors in the logs" does not mean the show was clean.
- **Last show (2026-12-09, 6JHWUE)** looks clean on the server: 42 reveal → resolve → advance per game, every resolve 20-25s after its reveal, no server errors. `reveals` only stores presses that succeeded.
- **Building, last 30 days:** 77 builds; 38 complete, 36 partial (fewer than 20 questions kept, by design), 3 failed. All 3 failures were 2026-12-07 ~20:38 CT:
  - "Name that tune Christmas" twice: Anthropic returned `Output blocked by content filtering policy` (song lyrics). The app logged it as `cause=unknown` and showed the host "Something failed that we didn't expect".
  - "Christmas World Records": `not_enough_good_questions` (6 of 20 passed checking).
- **`question_generation_jobs.attempt` counts every start** (rerolls, difficulty chips, retopic, manual save, resume), so high attempt numbers are not proof of stalls.
- **Three more merged database changes were never applied to production.** Each PR said "not applied yet"; no follow-up happened:
  - `20260915182433_player_answer_timer_25_seconds` (PR #194): the database backstop for the 25s answer rule. The answers route still checks it; the trigger only closes a read-then-insert race.
  - `20260907134447_serialize_legacy_reset_with_resolution` (PR #191): Reset to setup can race a question being scored.
  - `20260831135541_host_image_authority` (PR #187): a late automatic photo can overwrite a photo the host chose during a build. Errors there only drop that one photo.
- No Vercel function timeouts in the last 7 days.

## Fixed on `fix/show-stability` (each with a failing test first)

1. **Phones ran late, so last-second taps were refused.** `useTimer` set its clock offset when the question screen mounted, not when the reveal arrived, so each phone ran late by the snapshot delay (0.5-1.5s typical, more on bad WiFi). Taps in that stretch got "Couldn't send your answer" while the phone still showed time. It also reset the countdown after a remount and made the TV timer jump every 15s. Now counts on the device clock (the repo's own `lib/game/timer.ts` note: within tens of ms). Trade-off: a device with a manually wrong clock shows a wrong countdown; the server still judges.
2. **A server hiccup blanked the laptop console and the venue TV.** Any non-2xx from `/api/nights/by-code` (500, 502, proxy page) wiped the room for up to 15s. Now only 404 means "room not open"; everything else keeps the room on screen and tries the room route.
3. **A double-click on a board cell put a red error box on the TV for the whole question.** The laptop now guards the press like the phone does, and treats a late "question already revealed" as success.
4. **A phone the room doesn't know was stuck on "switch to a hotspot" forever.** A player who opened the game in another browser (Facebook/Instagram "Open in Safari", a texted link) or was removed got the hotspot screen with no way out. Now 403 shows "Add your name first", 404 shows "That game isn't open". The room route also returned 403 when its player read failed; it now returns 500 so a real player isn't sent to the name screen.
5. **Host phone standings froze for the rest of a game after one slow read.** A backup-mode score copy was trusted forever on legacy nights, so adjustments never showed (inviting a double adjust). Only resilient nights read that copy now. An empty list can't trigger auto-reveal (`no_eligible_players`).
6. **Host phone lock count and standings only refreshed on change notifications**, the stream that died at the 2026-07-29 venue run. Now re-read every 2s like the laptop, and a failed lock-count read keeps the last good count instead of "0 locked".

Proof on the branch: full `npx vitest run` 441 files, 4,259 passed, 8 skipped, 0 failed; `npx tsc --noEmit` exit 0 with no output; `npm run build` exit 0. Review pass: no blocking findings; closed nights still load for players (the room route has no `closed_at` filter, so only an unknown code gets 404).

Still true after fix 1: the server judges arrival time, so a tap at a displayed "1" with under ~0.3s left can still get "Couldn't send". A small grace window would be a product call. Theme visuals (`usePublishTVMoment`) still receive `serverNow`; they don't gate anything.

These commits touch files the theme fence protects (`useTimer`, `useRoom`, `lib/realtime/`, `app/api/`). That is deliberate game-engine work; the fence script is not run by CI.
Not yet proven: behaviour on a real deployment (needs the branch pushed for a Vercel preview, then the QA host + Playwright in desktop Chromium and iPhone WebKit).

## Not fixed yet, ranked

### Building (second pull request)
1. **Content-filter refusal** is classified "unknown", not retried, kills the category in round 1, and auto-resume repeats it twice. Needs its own cause, no auto-resume on it, and host copy that says why (the AI won't quote song lyrics; suggest "who sang it" instead). Copy needs the owner's style rules.
2. **Overview says "GENERATING…" forever** for a paused or dead build; nothing restarts it unless the host opens that slot (`HostSetupOverviewClient.tsx:525`, no poll, no server sweeper).
3. **Expired trial (402) shows as "the AI stopped… trying again usually works"** (`HostSetupPickClient.tsx:968, 1425`).
4. **Topic screen stops on a raw "already generating" error** when the first generate request is slow (>8s) and the retry hits 409 (`HostSetupTopicClient.tsx:140`). The build is running fine.
5. "Another 20" whose worker dies leaves "Generating 20 more" up forever until reload.
6. Auto-resume budget (`attempt < 3`) counts every start, not failures, so a retyped topic never auto-resumes.
7. Photos stop 270s after the request began (`PHOTO_STOP_AFTER_MS`) and never backfill; matches the two builds with 0 photos.
8. Pick page forgets the chosen difficulty/flavor; auto-resume refills with "normal".
9. "Another 20" on a locked category does nothing and says nothing.
10. A laptop clock ~80s fast shows a false "AI stopped" over a healthy build.

### Live game, host
- Host phone and laptop presses have no request timeout; a hung request leaves buttons dead ("Scores are still loading") or the Adjust Points overlay stuck over the TV.
- After Undo the console can sit on the undone question for up to 15s (timer frozen, "Show answer now" → 409). Rare: no undos in recent shows.
- Laptop window narrower than 860px (zoom, half screen) swaps the TV view to the phone UI.
- Close night turns the TV black (lookup 404). Heather does not close nights, so not hitting her.
- Undo window: laptop and server clocks disagree in the last ~0.3s → raw "undo window expired (2180ms)" box.

### Live game, player
- No error screen on player routes (`app/(player)` has no `error.tsx`): any render crash is a blank white page until reload.
- Join page: a dropped room-code lookup says "Hmm. Load failed… double-check the code" with no retry.
- A saved answer whose reply was lost, retried after 25s, gets "deadline passed" (400) instead of "already answered" (409), showing "Couldn't send" until the reveal.
- Timer-end resolve is sent once with no retry from phones and TV (many phones send it, so all failing is unlikely).
- Lost cookie = new player at 0 points with a ghost row of the same name.
- Join Game 2 failures are silent and the button can hang.

## Owner decisions (one ask)
1. Push `fix/show-stability`, open a PR, test the preview with the QA host, merge before Wednesday afternoon if it passes. (Recommended.)
2. Apply the three missed database changes (timer backstop, reset lock, photo authority) outside show hours.
3. Turn on the flight recorder for Production: apply `20261007180000_diagnostic_logs.sql`, set `DIAGNOSTIC_LOGGING=on` and `CRON_SECRET`, redeploy, then run a QA-host test night. Without it the next "it glitched" has no evidence.

## Update 2026-12-14 ~23:00 CT: owner approved all three; done
- **Production database** (applied ~22:40 CT, after checking no game was active; Monday's real show at Soul Fire Pizza, Q3664P, ran 18:44-20:27 CT and had ended): `host_image_authority`, `serialize_legacy_reset_with_resolution`, `player_answer_timer_25_seconds`, `diagnostic_logs`, applied through Supabase MCP, so production's migration versions are the apply time, not the file names (same as earlier migrations). The diagnostic one was sent with its long comment blocks shortened; every statement is the file's. Checked after: reset function has the lock, photo function returns `host_override`, trigger `answers_enforce_legacy_deadline` is on, diag tables have RLS and no browser-role access. Before the timer one: no database function inserts into `answers`, only `app/api/answers/route.ts` does, and every theme is 25s.
- **Vercel settings:** `DIAGNOSTIC_LOGGING=on` for Production and Preview (plain); `CRON_SECRET` for Production (sensitive, generated and piped straight into `vercel env add`, never printed). Production redeployed from the same code (`8788dcf`) as `dpl_AexGhHETzK4foyKLW2CHpX5ShdLp`, aliased to tr1via.com.
- **PR #244** opened; CI `build` passed (8m27s). Not merged (owner's step).
- **Preview test** (`dpl_67KYct6UsJrT1XnWpNSn9nq1WrKb`, same production database, QA host night YK9TQY on the legacy engine, desktop Chromium laptop, iPhone WebKit host phone, 2 iPhone WebKit + 8 Android Chromium phones):
  - Unknown browser on `/room/YK9TQY` → "Add your name first", no hotspot screen; "Pick a name" → joined.
  - Double-click on a board cell → 1 reveal request, no error box, no dialog.
  - Phone and TV countdowns read the same second in 29 of 30 samples (100ms apart), never more than 1 apart.
  - 8 phones tapped at once → all saved (204); answer handling median 236ms, max 328ms with the new trigger.
  - An iPhone tapped when its countdown first showed "1" → saved; the server received it at 24.28s of 25.
  - Room lookup returned 500 twice → the laptop's TV panel never went blank (0 of 139 samples over 35s).
  - Host phone (iPhone): a points adjustment showed in 0.2s; after a 40s cut of the direct database line (6 backup-route reads), the next adjustment showed in 0.8s.
  - Room data returning 404 → "That game isn't open", no hotspot screen.
  - Recorder rows for the night: 10 answer taps, 22 server actions, 178 device reports. No preview runtime errors.
- **Production check** after the redeploy (tr1via.com, same night): 3 phones (1 iPhone) joined, all got the question and locked in; it resolved at 25.4s; 3 answer taps and 5 server actions recorded under the new deployment. Not checked there: phone reveal screens (the check ran the instant the TV revealed), phone device reports (phones closed within 30s, before their batch upload).
- **Venue TV page with the recorder on** (`/tv/CODE` in its own browser, held open 75s after the reveal so batched reports upload):
  - tr1via.com, night 6E2JUH, 3 phones (1 iPhone): TV lobby → board → question → reveal, 0 page errors on TV, laptop and phones; all 3 answers saved; all 3 phones showed their reveal within 5ms of the TV; recorder rows from `tv` (8), `host` (21) and `player` (22). This clears the production "not checked" items above.
  - Preview, night D6VYS4, **25 phones** at once (1 iPhone + 24 Android): all 25 saved (server time median 357ms, max 481ms with the new trigger); all 25 showed the reveal within 117ms of the TV; 0 page errors; `tv` 8, `host` 37, `player` 193 rows.
- **Reset to setup** (the new lock) run on both nights: 200, wiped the answers/reveals/finished question, kept players, categories and picked questions. Both nights then closed.
- **Not tested:** the photo authority change (the QA host can't generate questions); a real phone (WebKit/Chromium emulation only); real venue WiFi; phones whose clocks differ from the TV's (every test device shared one Mac clock, so the countdown check rules out the snapshot delay, not wrong device clocks).
- **CI on PR #244:** the run for the docs-only commit `bb14c7b` failed one test, `tests/unit/login-page-password.test.tsx` "'Got it' closes it and puts her in the code boxes" (focus landed on `<body>`). The branch touches no login code; the same test passed in the first run on identical code and 5/5 locally. Treated as a flaky test and rerun.
- QA test nights YK9TQY, 6E2JUH and D6VYS4 are closed. The QA host password was reset for these runs and the file holding it deleted; reset it again to reuse the account.

### How to undo, if Wednesday goes wrong
- Answer-time trigger: `drop trigger answers_enforce_legacy_deadline on public.answers;` (the answers route still enforces 25s on its own).
- Recorder: set `DIAGNOSTIC_LOGGING` to `off` for Production in Vercel, then redeploy production. The tables can stay.
- PR #244: revert its merge commit on `main` (a normal revert PR), which redeploys.
- Reset lock and photo authority: re-apply the previous function bodies. The old reset is the new one without its first `perform … for no key update of q;` block (checked against production before applying); the old photo function is in `supabase/migrations/0029_generation_attempt_fencing.sql`. Nothing calls for this.

## Next command
After the owner merges #244: `gh run list --workflow "Prod smoke" -L 1`, then check `select count(*) from diag_answer_events where created_at > now() - interval '1 day'` after the next real show. Then start the building PR from the ranked list above.
