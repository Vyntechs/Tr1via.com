# December · Light the Block — design

Date: 2026-12-02 · Owner-approved direction (prototype: https://claude.ai/artifact/GfYj1KoYCKYxt7UTrAxWk4)

## Intent

December's theme is a placeholder (falling snowflakes and pine needles in March's green and July's red). Replace it with a full experience pack at the level of October ("Sleepy Hollow Night", PR #203) and November ("Harvest Field", PR #227).

The idea is a small Texas street at night. A few houses carry strands of Christmas lights, and **every player owns one strand**. Lock in and your strand switches on; get it right and it chases; get it wrong and its bulbs pop. Over the night the room lights the block together, filling the town tree in the middle.

TR1VIA is individual play: one phone is one player. There are no teams anywhere in copy or design.

The owner's bar: the prototype is the right direction but "rough around the edges, didn't feel premium". The build must look and feel finished, like October and November.

## Owner decisions (2026-12-02)

1. **Shared houses, one strand per player.** Not one house per player. Names go on the house's yard sign.
2. **New Year's touches from Dec 26.** From Dec 26 through Dec 31 (America/Chicago), a "Countdown to 2027" sign appears and the winner moment adds gold confetti. Everything else stays the same.
3. **Polish is my judgment,** to the standard of October and November, with screenshots shown before anything goes live.
4. The build is approved. Commit, push, merge and deploy still need the owner.

## Goals

- **The venue TV wears the block for the whole night.** The world is mounted once around the screen switcher, like October and November, and carries through every screen.
- **The strand is the player's figure.** It has the five shared moods (waiting, lit, blaze, smoke, toppled) plus the leader and the winner.
- **The town tree is the room's progress** for the night: dark at the start, fully lit at the winner.
- **Every phone shows "your strand"** on the screens where November shows the turkey: lobby, question, locked, correct, wrong, between games, finale and the winner card.
- **December's colours and weather are replaced** on every plain surface (host pages, marketing, player screens without the strand), so nothing still shows the placeholder.
- **Dec 26–31 adds the New Year's touches.**
- **It works from 1 to 40+ players.** Names stay readable on a 40-player night. Up to 150 players (the demo maximum) it degrades gracefully and never crashes.
- **It is safe:**
  - Read-only on game state.
  - Any December layer that fails switches off, and the everyday screen takes over.
  - Reduced motion and the host phone preview get a still frame.
  - A slow TV gets a lighter version.

## Non-goals

- No change to answers, timer, scoring, realtime, API or database. The theme fence covers these.
- No new art pipeline (Blender). No downloaded images on phones.
- No change to how October or November look or behave.
- No team play and no new game rules.
- No sound.

## Anti-goals (failure even if it "works")

- Showing October's world, or any other month's, on a December night.
- A player being singled out before the reveal: names fade at time's up, the same as every month.
- Phones fetching assets at once on venue Wi-Fi.
- Anything that makes the question screen harder to read. The world stays calm while a question is up.
- "Rough" art: flat clip-art shapes, visible jaggies, hard-edged glows, misaligned text, clipped names.

## Constraints from the code (verified 2026-12-02 on main 7a729b7)

- **Pack registry.** `lib/experience/packs.ts` (`TV_WORLDS`, `WorldPackId`) and `hasPhoneLayer` (October only). The world owns the bottom of the 1600×900 stage; the screens keep the top 680/900.
- **World layer.** `components/experience/TVWorldLayer.tsx` falls back to `OctoberTVWorld` for any pack that isn't November. This is a latent defect: adding December to the registry without fixing it mounts October's world in December. It must become an exhaustive choice that fails at compile time for a missing pack.
- **Shared row engine.** `lib/experience/shared/playerRow.ts` (`rowScene`, moods, `rowLayout`), `components/experience/shared/PlayerRowCanvas.tsx` and `rowArt.ts` already handle:
  - mood timing and the ripple
  - names fading
  - full, lite and still tiers
  - the crash guard and the frame loop

  Its layout is fixed to staggered rows (`rowLayout`).
- **Feed.** `useTVWorldFeed` supplies the moment, the clock, the present players and answers, `serverNow` and the error report. Months never copy its rules.
- **Screen overrides.** November overrides the TV lobby, board and between-games screens and adds a winner burst. Each override sits in a `ThemeLayerBoundary` whose fallback is the everyday screen.
- **Phones branch per month in about 12 player files.** November does this through `isNovemberPhone` and `NovemberPhoneContext`.
- **Live today.** December is the live month (`resolveTheme` falls back to the current month), so whatever is merged shows at venues at once. Never merge on a Wednesday; the owner merges.
- **CI** runs `npm test`, the venue-scale suite and `npm run build`. The theme fence and Playwright e2e are run by hand.

## Approaches considered

- **A. Shared houses on the shared row engine, with an optional custom layout (chosen).**
  - **How:** add one optional hook to `RowArt`, `layout(count) → RowSlot[]`. When a month doesn't provide it, `rowLayout` runs exactly as today. December's art supplies the strand positions on its houses and draws the houses, the tree and the yard signs.
  - **Gain:** the proven engine (moods, ripple, name fading, tiers, crash guard) for free, plus a small, testable change to shared code.
  - **Cost:** a shared-code change that must leave October and November identical.
- **B. One house per player on the unchanged engine.**
  - Simplest and scales best, but the owner chose against it.
- **C. A bespoke December canvas with its own frame loop.**
  - Full freedom, but it duplicates the frame loop, tiers, crash guard and lite detection.
  - Two copies of the same rules can drift; the feed's header says never to copy them.
  - Rejected.

**Art: code-drawn (chosen) vs Blender renders.**
- Houses, the tree, the sky and the skyline are hand-built SVG with real lighting: a light direction, shadow planes, light edges, siding and shingle texture, warm window light. They are pre-drawn to bitmaps, like October's art, and the bulbs and glows are drawn each frame from pre-drawn glow sprites.
- Phones download nothing.
- Renders would mean a new pipeline this close to the shows.
- The "premium" bar is met by craft and review rounds against screenshots, not by the tool.

## The experience

### TV world (1600×900 stage)

**Sky and far town** sit behind the screens:
- The sky is a deep plum-to-indigo gradient, and the moon is low over the far side.
- Stars twinkle slowly (fixed in lite and still).
- The far skyline is in silhouette: a water tower, a steeple, a grain elevator and low rooftops, with a few tiny far lights.
- Lobby is dusk (the last warm glow on the horizon). Game 1 is night. Between games, game 2 and the winner are deep night with more stars. The changes are crossfades, as in November.

**The block** fills the bottom strip (the world's foreground):
- 6 single-story Texas ranch houses, wide and low, in a few varied styles: porches, gables, a chimney, mailboxes and bushes.
- A town-square tree in the middle.
- A street and curb along the bottom.
- The number of houses grows with the room only past capacity: 6 houses hold 48 strands at 8 per house; above that, 7 or 8 houses.

**Strand spots** on each house, in fill order:
1. eave
2. left roof slope
3. right roof slope
4. porch rail
5. left window
6. right window
7. bush
8. fence

Players fill houses round-robin (house 1, 2, …, 6, then back to 1) by join order, so the block stays balanced and nobody's strand moves when someone new joins. Removing a departed player may reflow the strands; that's acceptable, but the art then glides into place, as the engine already does.

**Yard signs:**
- Each house has a sign listing its players in up to 2 columns × 4 rows, each name with a small bulb dot.
- Names show and hide on the engine's existing rule: hidden on the board and from time's up through the reveal.
- The dots follow each strand's mood.
- Above sign capacity the sign shows what fits and a "+N" line, and the strands still draw.

**Moods** (from the engine):

| Mood | Strand |
|---|---|
| waiting | Unlit glass bulbs on a dark wire, faintly visible. In the last 5 seconds, unlit strands flicker weakly, as if trying. |
| lit | A quick flicker-on when the player locks in, then a steady warm glow. The ripple across the block comes from the engine. |
| blaze (right) | The bulbs chase, brighter, with a sparkle at the head of the chase. |
| smoke (wrong) | The bulbs pop out one by one with a small spark, leaving a dark strand with cracked glass. |
| toppled (no answer) | The strand is unplugged: dark, with its plug hanging loose. Different from wrong, and quiet. |

**Phases:**
- **Calm** (lobby, board, standings, between games): every present strand is lit, with a gentle twinkle.
- **Question:** the street's own glow dims a little so the screen reads first. Strands follow their moods.
- **Leader:** see builder-check answer 3. The leader is a single top score above 0; a tie means no leader. The rule and the moments match November's.
- **Winner:**
  - All strands chase in a wave down the block.
  - The winner's strand turns warm white-gold, with a spotlight and a roof star on their house.
  - A light Texas snow falls.
  - From Dec 26, gold confetti joins in.

**Town tree:**
- Its lights fill with the share of the night's questions played so far: finished questions ÷ Σ over games of (`categoryCount × questionCount`). `questionCount` is per category in production.
- Its star lights at half.
- It is fully lit at the winner.
- A small plaque reads "The block · NN% lit".
- It never goes backwards within a night. An undo clears `finishedAt`, so the world holds the highest value seen for the night.

**New Year's touches** (Dec 26–31, America/Chicago, from an injectable clock):
- A lit "Countdown to 2027" sign hangs on the far skyline (the year is computed, not hard-coded).
- Gold confetti appears at the winner.

**Calm during questions:**
- No large motion while a question is up.
- The chase stays at reveal and winner only.
- No backdrop blur on December screens; the TV GPU budget is the same as November's.

### TV screens

December gets its own **lobby**, **board panel** and **between-games** screens, plus a **winner burst**, as November does.
- Each keeps the everyday screen's test ids and sits in a `ThemeLayerBoundary` that falls back to the everyday screen.
- Question, reveal and standings use the everyday screens on the December panel.
- Everything stays above the block (y < 676 on the stage) and is checked at 24-character names and with long questions plus a photo.

### Phone

**"Your strand":**
- It is code-drawn with no image downloads: one strand of C9 bulbs across the top of the screen, and in the lobby a small house with your strand on the roof.
- It follows the same five moods, plus the winner (gold with a roof star).
- It shows on the screens where November shows the turkey.

**Copy:**
- **Lobby:** "Your lights are up on the block."
- **Locked:** "Your lights are on."
- **Correct:** "Your strand is chasing on the TV."
- **Wrong:** "A bulb blew. Swap it next question."
- **No answer:** "Plug in next question."
- **Between games:** "Game 2 lights up soon."
- **Winner:** "Your house is the brightest on the block."
- Final wording may be tightened in the build.

**Background:**
- The December phone screens use a night-street background (sky gradient, far skyline), the way November uses its harvest sky, with the panel tokens tuned for contrast.
- Reduced motion gives a still strand.

### Plain surfaces

- `lib/theme/tokens.ts` December becomes "December · Light the Block": a plum-night paper, warm cream ink, bulb-red accent and bulb-gold pop, with correct and wrong colours that pass the project's contrast checks.
- `Weather.tsx` December replaces snow and pine with soft drifting bokeh bulbs and a few snowflakes, under the existing opacity discipline.
- The Wordmark glyph becomes a C9 bulb.
- The marketing label ("Pine sparkle") is updated.

## Safety and proof

- **The theme fence passes** (`node scripts/theme-fence.mjs`): no fenced file changes.
- **The world-layer choice is exhaustive,** with tests that December mounts December's world and that no other month mounts it.
- **The engine layout hook** has tests proving October and November get the same slots as before, plus a screenshot comparison of October and November (before against after, 0 pixels different) using the existing dev pages.
- **Capacity and layout tests** cover strand spots, fill order and sign capacity at 1, 18, 40, 48, 60 and 150 players, plus no overlaps, all inside the strip, and names fitting.
- **Mood and phase tests** cover the strand drawing plan, the leader, the tree progress (never backwards), and Dec 26 on (with an injected clock, including year rollover).
- **Phone tests** cover moods per screen and that December gets the strand while other months don't.
- **The crash fuzz** includes December.
- **Every DOM override falls back** to the everyday screen when it throws, as November's do.
- **Full proof:**
  - `npx tsc --noEmit` and `npm test` (all files)
  - the venue-scale suite
  - `npm run build`
  - the theme fence
  - a December night e2e (the November night spec with `NIGHT_THEME=december`, or a December spec) and a December fit spec, which need the local Supabase stack. If that can't run on this machine, it's named as owed.
- **Visual review rounds:** screenshots of every moment at 1600×900 and on phone sizes, reviewed by a fresh reviewer against this doc and the "premium" bar.

## Left to the builder

- Exact SVG art, colours within the palette above, and the timing curves.
- Exact data plumbing for tree progress, within the snapshot's existing fields.
- Whether the December phone code generalises November's per-month branching (preferred where it removes duplication safely) or follows the same pattern. Either way, November must not change.

## Builder-check answers (my calls, 2026-12-02)

1. **Space.** The whole block fits below the screens:
   - December's layout uses the band y 660–890 of the stage. The screens' panel ends at y 656, so nothing important hides behind it.
   - **Houses:** roof peak at about 662, eave about 712, body 712–800, ground at 800.
   - **Yard signs:** 806–886, 4 rows of 13 px names on a 19 px pitch, the same size as November's name stakes.
   - **Town tree:** a small square tree between houses 3 and 4, about 662–800, with its star visible under the panel. Its plaque sits on the sign line.
   - The engine's strip box stays as it is for other months. December's `layout` hook returns slots inside this band.
2. **65 to 150 players.**
   - **Up to 64 players:** up to 8 houses with 8 spots each.
   - **65 to 96 players:** the long spots split (eave, porch, fence, and both roof slopes into halves), giving 12 spots per house on 8 houses (96).
   - **Past 96 players:** the latest joiners share the town tree's garland. They have no personal strand, but their glow counts in the tree. Their house sign shows "+N on the tree". The phone can't tell which players these are (see answer 4), so it shows its normal strand.
   - Every player always appears somewhere, deterministically, and nobody is silently dropped.
   - Tests cover 1, 18, 40, 48, 60, 64, 65, 96, 97 and 150 players.
3. **Leader.** At the leader moments (board, standings, between games, winner, the same rule as November; never during a question or reveal):
   - the leader's own strand burns warm gold-white;
   - a small star hangs at the strand's middle;
   - the leader's sign row is gold when names show.
4. **Finding yourself.**
   - Each strand's bulbs are the player's own colour (`playerColorHex`, the same colour the phone already uses for that player), so the block stays multicoloured and every strand is distinct.
   - The sign lists a house's players in spot order (eave first), each with a dot in their colour.
   - **Revised after plan review:** the phone cannot know its TV strand colour. The TV and phones get different player keys by design (privacy), and matching them would need an API change, which is fenced. So the phone strand uses the multicolour C9 palette, and the lobby line says "Find your name on the block." Names are on the yard signs whenever names show.
   - The phone does not name a house or spot. Its player list and the TV's present-player list can differ (the TV drops players silent for 10+ minutes), so a named spot could be wrong.
5. **Long names.**
   - Signs use one column (full names, up to about 24 characters at 13 px) while a house has 4 or fewer players, which covers rooms of up to 24 players.
   - Past that they use two columns, and names are shortened with "…" by the engine's existing `fitLabel`, as October and November do.
   - The "clipped names" anti-goal means text overflowing or cut mid-letter, not a clean "…".

Minor: after Dec 26 the gold confetti is TV-only. The phone's winner card is unchanged.
