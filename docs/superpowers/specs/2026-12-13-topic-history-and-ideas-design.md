# Topic history and topic ideas (design)

Date: 2026-12-13. The owner ruled out AI-written ideas (cost). The owner approved this design and its clickable prototype on 2026-12-13 ("looks good").

## Why

Hosts plan 12 topics every week. Heather (29 nights, 341 topics) has repeated 8 topics without meaning to, and the only way to check is opening past nights one by one. She also has to come up with 12 new topics a week. The owner wants her to see repeats easily and get ideas that excite her, without adding API cost ("this product is already expensive").

## Goals

1. **Repeat heads-up** on the topic screen. When the typed topic matches one she has run, a soft note in the theme's highlight colour (not the red error box; a repeat is not a mistake) shows "You ran Sharks on Sep 16." (or "on Jun 17 and Sep 16"). It never blocks her. Filling the box from a "bring back" card does not show it, since she chose a repeat on purpose.
2. **Topics you've used** page (`/host/topics`): every topic she has run, newest first, with the date(s) and how her room scored, a search box, and repeats marked. Linked from the home dashboard and the topic screen.
3. **Ideas** on the topic screen: 6 idea cards (board name + one-line hook) with a "More ideas" button. Tapping one fills the topic box, and a line under the box says what the questions will cover ("Questions on: …"). On a phone the cards sit behind an "Ideas for this week" button, folded by default, and fold again when she picks one, so the Pull 20 questions button stays close. On a laptop they are always shown, two per row.

## Non-goals

AI-written suggestions; blocking or limiting repeats; showing other hosts' topics; changing player topic suggestions.

## Anti-goals

Filler or generic ideas; nagging; any per-tap cost; a slower topic screen.

## Approaches considered

- **AI-written ideas:** fresh and tailored, but a paid call per tap. Owner rejected it for cost.
- **Other hosts' topics:** free, but only 73 topics Heather has not run, and hosts may not want their lists shown to others.
- **A curated list shipped with the app, plus her own history (picked):** free, and quality is controlled once, up front.

## The curated list

550 ideas (`lib/host/topicIdeas.json`) in five lanes: double meanings (her "Stingrays: the car and the animal" move), calendar (every month has at least 10), Texas, pop culture, everyday weird. Five Sonnet writers wrote 902 from her full topic history; a strict reviewer and Claude cut 352. Every hook was then checked against a source page, almost all of them Wikipedia, and each source quote was matched against the page text by script. A second pass re-checked the 293 hooks whose quote did not back every name, number, date or "first/only/largest" word. 251 hooks were corrected or rewritten as a result; none were cut. Sources and quotes were kept only in temporary session files, not the repo. All current hosts run at the same Texas venue; if a host outside Texas joins, the Texas lane should be hidden for them. Each idea: `name` (board label, ≤28 chars), `topic` (what she would type, ≤120, the create route's limit), `hook` (one true fact, ≤130; about a third run past 90, so the card must show up to three lines without cutting the sentence), `months` (1-12, empty = any time), `lane`. Ships as a JSON file read on the server.

## Rules

- **"Used before" match:** normalize (lowercase, strip punctuation, collapse spaces, simple plural) and compare against both her past typed topics and her past board names. Exact normalized match = repeat. The same rule hides ideas she has already run, plus a word-overlap check (shared meaningful words ≥ 2/3) so "Famous Mustache" style near-repeats are hidden too.
- **Season:** "now" in Central time; ideas tagged this month or next month are in season. Ideas tagged only for other months are hidden. Any-time ideas fill the rest.
- **The 6 cards:** up to 3 in season, up to 2 "bring back" (her own topics last run 6+ months ago where her room scored 50% or better, labelled "Bring back · last run Jun 17"), the rest any-time, no two from the same lane in a row where possible.
- **Stable order:** shuffled with a seed of host id + week, so the cards do not jump on reload but change each week. "More ideas" steps through the same ordered list 6 at a time; the server sends about 36 in order, so no extra requests.
- Ideas already on tonight's board are hidden.
- **Tap:** the box fills with the idea's board name. If she submits without editing, the board name is the idea's `name` and the question writer gets the idea's `topic`. If she edits, both become what she typed (today's behaviour).

## Copy (plain words, what + why + action)

- Heads-up: "You ran Sharks on Sep 16." Second line: "You can still use it. The app writes new questions each time."
- Ideas heading: "IDEAS FOR THIS WEEK". Button: "More ideas".
- Topics page empty state: "No topics yet. They show up here after your first night."

## Room scores

No existing table stores a per-topic score, and the API cannot add up 36,000 answers per page load. A new read-only database function, `host_topic_scores(host)`, returns answered and correct counts per category (31 ms on her full history). It needs a migration, so it is applied to production only with the owner's OK. Until then, and if it ever fails, topics show without percentages and "bring back" ideas are skipped.

On 2026-12-14 the owner put room scores on hold and asked for the rest to merge. The function waits in `supabase/proposed/20261213_host_topic_scores.sql`, and the app does not call it until it is applied.

## Constraints

No new API calls, read-only database access, phone-first, existing components and styles, host-only pages behind the existing sign-in and ownership checks.

## Left to the builder

Exact layout of the idea cards on phone and desktop; the topics page's sort and grouping details; the bring-back threshold if her data shows 50% hides too much.
