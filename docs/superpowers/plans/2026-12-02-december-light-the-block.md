# December · Light the Block Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace December's placeholder theme with the "Light the Block" experience pack: a living Texas street on the venue TV where every player owns a strand of lights, "your strand" on every phone, and a December palette and weather, at the finish level of October and November.

**Architecture:**
- **Engine:** the shared row engine (`PlayerRowCanvas` + `RowArt`) gets one optional `layout` hook. December's art supplies strand positions on shared houses, and draws the houses, tree, signs and lights on the canvas from code-built SVG sprites, with no image downloads.
- **World:** a `DecemberTVWorld` mounts the same way November's does, through a registry and world-layer switch that is now exhaustive.
- **Phones:** the player screens branch for December the way they do for November.

**Tech Stack:** Next.js 16, React 19, TypeScript strict, Canvas 2D, inline SVG data URLs, Vitest + jsdom, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-02-december-light-the-block-design.md` (read it whole first; its "Builder-check answers" section overrides earlier lines it contradicts).

## Work order

```text
WORK ORDER
Mode:        build
Bite:        December "Light the Block" experience pack per the spec: TV world + row art + TV screen overrides + phone strand + December palette/weather/wordmark + Dec 26–31 New Year touches.
Not in bite: any change to October/November look or behaviour; game logic, API, DB, realtime (fenced); sound; Blender/raster art; adding the fence or e2e to CI; commit to main, push, PR, merge, deploy.
Done when:   every task's red→green test exists; the full proof below is green (or a named item is owed with the reason); October and November TV/phone screenshots are pixel-identical to main; diff stays inside Constraints; screenshots of every December moment are reviewed against the spec.
Proof:       npx tsc --noEmit · npm test (all files) · npx vitest run -c tests/concurrency/vitest.venue-scale.config.ts · npm run build · node scripts/theme-fence.mjs · node scripts/december-pixel-guard.mjs (Task 11) · npx playwright test tests/e2e/december-night.spec.ts tests/e2e/december-fit.spec.ts (needs Docker + local Supabase + Playwright browsers; owed if unavailable).
Stop:        diff stat, raw proof output, December screenshots, Oct/Nov pixel report, handoff written.
Known:       owner chose shared houses (a strand per player), New Year touches from Dec 26, my judgment on polish; players are individuals (never "teams").
Constraints: fenced paths (scripts/theme-fence.mjs list) untouched; October/November files change only for the shared extractions in Task 1 with identical behaviour; no new npm dependencies.
Preflight:   table below.
```

## Preflight table

| # | Invariant | How this work satisfies it | Test / evidence |
|---|---|---|---|
| 1 | No secrets in output | No keys are read or logged. Tests use mocks (`MOCK_EXTERNAL`) and the local Supabase stack's generated keys only. No new env vars. | `git diff main --stat` shows no env or config files. Grep the diff for `KEY\|SECRET\|TOKEN` and get 0 hits (Task 12). |
| 2 | Test hooks gated | No new test-only routes or flags. Dev preview pages (`/dev/*`) are existing, and the e2e uses the existing gated `_test` routes (`TEST_AUTH_ENABLED` + `x-test-secret`). The New Year clock is injected as a parameter, not an env var. | `tests/unit/december-lights.test.ts` "new year week uses the injected clock". No `process.env` read in the `december/` files (grep, Task 12). |
| 3 | Every claim has evidence | Each task opens with a failing test, shown failing, then passing. Visual claims are backed by screenshots and the pixel guard. | The red→green logs per task are recorded in the handoff, plus the Task 11 pixel report. |
| 4 | One bite, no leakage | Only December's pack and the shared extractions it needs. Out-of-scope findings go to Next work orders. Per-task commits land only on `worktree-feat-december-light-the-block`, never main, never pushed. | `git log main..HEAD` is all on the branch. `git diff main --stat` is reviewed against Constraints in Task 12. |
| 5 | Tests isolate side effects | Unit and component tests use jsdom, a fake canvas context, fake timers and injected `now`. E2E uses the local Supabase stack and MSW mocks, never production. | `vitest.config.ts` setup is unchanged. Specs use `seedNight` against localhost. |
| 6 | Fresh review before approval | Fresh-context review of this plan before execution, a review after each task (subagent-driven), a visual review round (Task 11), and a whole-branch review before the owner's final gate. | Review-gate verdicts are recorded in the handoff. |
| 7 | Owner approval at the gates | The owner approved the direction and the build (2026-12-02). Commit on the work branch is approved by the build approval and this plan, which lists it. Push, PR, merge and deploy wait for the owner: never on a Wednesday, never during a show. | The handoff records the ruling. No `git push` in the session log. |
| 8a | Project: theme fence | No change to `lib/live-answer/`, `lib/game/`, `lib/realtime/`, `lib/api/`, `app/api/`, `supabase/`, or the five fenced hooks. | `node scripts/theme-fence.mjs` exits 0. `tests/unit/theme-fence.test.ts` stays green. |
| 8b | Project: theme failure never breaks the game | Every December layer, TV and phone, sits in `ThemeLayerBoundary` with the everyday fallback. Loop errors call `report`/`onFail`. | `tests/component/DecemberTVWorld.test.tsx` "off switch keeps screens mounted"; `tests/component/DecemberScreens.test.tsx` "throwing override falls back"; `tests/component/DecemberPhone.test.tsx` "throwing strand → question screen still renders the answer buttons" and "throwing phone field → everyday background"; the crash fuzz includes December (Task 10). |
| 8c | Project: other months unchanged | Shared changes are behaviour-preserving extractions. | Existing October and November tests stay green. `tests/unit/row-layout-hook.test.ts`. `scripts/december-pixel-guard.mjs` reports 0 pixels different on October, November and house. |
| 8d | Project: venue scale | The layout covers 1 to 150 players, and nobody is dropped. | `tests/unit/december-block-layout.test.ts` capacity cases. The venue-scale suite stays green. |

## Global Constraints

- Players are individuals: no "team(s)" in any copy, test name or fixture name.
- Stage is 1600×900 design units. The screens keep the top 680 (`contentHeight: 680/900`). The December block band is **x 56–1544, y 660–890**. The screens' panel bottom is y 656.
- The New Year window is **Dec 26 00:00 through Dec 31 23:59:59, America/Chicago**. The sign text is `Countdown to ${year + 1}`, computed from the injected `now`.
- Leader moments are exactly November's `LEADER_MOMENTS`: board, standings, between-games, winner. A leader is a single top score above 0; a tie means none.
- Names hide on the engine's existing rule (`RowScene.showNames`). December never shows a name during times-up or the reveal.
- Code-drawn art only (SVG strings → data URLs pre-drawn by the engine, plus canvas). No files in `public/`, no new dependencies, no `backdrop-filter` on December TV screens.
- Reduced motion and the `still` tier draw one frame. The `lite` tier keeps the story with fewer effects (no snow, no stars twinkle, no chase sparkle).
- December palette tokens (`lib/theme/tokens.ts`):
  - name `"December · Light the Block"`, mode `dark`
  - paper `#160F22`, ink `#F7EDDF`, accent `#FF5B4A`, pop `#FFC857`
  - correct `#C8E25E`, wrong `#FF9A8A`

  Adjust only if `lib/theme/contrast.ts` tests fail, and record any change.

## Review Focus

1. **A player leaves or rejoins mid-question.** Strands reflow (glide), and nobody's mood is wrong for the strand they're drawn on. Test: Task 2 "slots are stable for the first N when a later player joins". Task 5 "departed player's strand disappears, others keep moods".
2. **Hostile names:** empty, 24 characters, emoji and RTL names, "constructor" or "__proto__" as a key. Signs never overflow, and no prototype lookups. Test: Task 5 "sign labels fit and never overflow" with those names. (Player keys are always `pk_…` hashes from `useTVWorldFeed`, so key-name collisions can't occur.)
3. **The TV clock or date at a boundary:** Dec 25 23:59 vs Dec 26 00:00 Chicago, with the TV in another timezone, and Dec 31 → Jan 1 (the world is then January's). Test: Task 3 `isNewYearWeek` cases.
4. **The host switches the theme mid-night, or the world fails mid-question.** The screens never remount, and nothing from December lingers on another month. Test: Task 6 "switching december → house unmounts world, screens keep identity".
5. **Small phones** (iPhone SE 375×667) **and a slow TV.** The strand and copy fit without overlap, and lite mode keeps every mood readable. Test: Task 8 "strand fits at 375×667". Task 5 "lite draws every mood without snow".

---

### Task 1: Shared engine extensions (no visible change)

**Files:**
- Modify: `components/experience/shared/rowArt.ts` (add the `layout` hook to `RowArt`)
- Modify: `components/experience/shared/PlayerRowCanvas.tsx:307` (use `art.layout ?? rowLayout`)
- Modify: `lib/experience/packs.ts` (`TVWorldSpec.panel?`; November gets its panel)
- Modify: `components/shells/TVStage.tsx:57-118` (panel and reveal scrim from `world.panel`, not `pack === "november"`)
- Modify: `components/experience/TVWorldLayer.tsx` (exhaustive switch with `assertNever`)
- Create: `lib/experience/shared/scene.ts` (move `leaderKey`, `gameStarted`, `LEADER_MOMENTS` out of `lib/experience/november/harvest.ts`; harvest re-exports them unchanged)
- Test: `tests/unit/row-layout-hook.test.ts`, `tests/component/TVStage-world-panel.test.tsx`, `tests/unit/shared-scene.test.ts`

**Interfaces:**
- Produces:
  - `RowArt.layout?: (count: number) => RowSlot[]`
  - `TVWorldSpec.panel?: { inset: { top: number; side: number; bottom: number }; style: CSSProperties; testId: string }`. November's is `{ inset: NOV_PANEL_INSET, style: NOV_PANEL_STYLE, testId: "november-panel" }`.
  - From `@/lib/experience/shared/scene`: `leaderKey(moment: TVMomentKind, scores): string | null` and `gameStarted({currentGameId, reveals, scores}): boolean`.

Steps:
- [ ] **Write the failing tests.**
  - `row-layout-hook.test.ts` "uses art.layout when provided": render `PlayerRowCanvas` with a fake ctx (copy the fake-context pattern from `tests/component/OctoberPatchCanvas.test.tsx:37-64`) and an art whose `layout` returns 2 fixed slots. Assert `drawSlot` receives `rt.slot.cx` equal to those values.
  - "falls back to rowLayout": the same art without `layout`, with slots equal to `rowLayout(3)`.
  - `TVStage-world-panel.test.tsx`:
    - With a November spec, `getByTestId("november-panel")` exists and the stage's padding is `36px 56px 24px`.
    - With October, there is no panel and the reveal background is `rgba(18,10,6,.72)`.
    - With a spec that has `panel` (testId `"x-panel"`), the panel renders.
  - `shared-scene.test.ts`: the `leaderKey` tie, zero and single cases, and `gameStarted` by reveal and by score (port the November cases).
- [ ] **Run them and see them fail:** `npx vitest run tests/unit/row-layout-hook.test.ts tests/component/TVStage-world-panel.test.tsx tests/unit/shared-scene.test.ts`. Expected: the layout-hook and generic-panel cases FAIL. The ported November cases may pass only after the move, which is expected.
- [ ] **Implement:**
  - In `TVWorldLayer`, switch on `spec.pack` with a `default` that calls `assertNever(spec.pack)` (local helper `function assertNever(x: never): never`).
  - Keep the `pack === "november"` behaviour, now sourced from `spec.panel`.
- [ ] **Run** the new tests plus every existing `tests/**/{october,november,October,November,TVStage}*` test. All PASS.
- [ ] `npx tsc --noEmit`: 0 errors.
- [ ] **Commit:** `refactor(experience): optional row layout, world panel spec, exhaustive world switch, shared leader/game rules`.

### Task 2: Block layout (pure)

**Files:**
- Create: `lib/experience/december/block.ts`
- Test: `tests/unit/december-block-layout.test.ts`

**Interfaces:**
- Produces:
  - `BLOCK_GEOMETRY: RowGeometry`, with box `{x:56,y:660,w:1488,h:230}` (used by the engine for the ripple; the other fields are any sane values, since `layout` replaces `rowLayout`).
  - `type SpotKind = "eave"|"roof-left"|"roof-right"|"porch"|"window-left"|"window-right"|"bush"|"fence"` plus half variants `"eave-a"|"eave-b"|"porch-a"|"porch-b"|"fence-a"|"fence-b"|"roof-left-a"|…` used past 64.
  - `interface BlockHouse { index: number; x: number; w: number; style: 0|1|2|3 }`. The tree sits in the gap between houses 3 and 4 (index 2 and 3), and `treeX` is returned.
  - `interface BlockSlot extends RowSlot { house: number; spot: SpotKind; path: {x:number;y:number}[]; signCol: number; signRow: number; labelX: number; labelY: number; labelMaxW: number }`. `path` holds the strand's bulb anchor points in stage units, and `cx/top/w/h` is the strand's bounding box.
  - `interface BlockLayout { houses: BlockHouse[]; treeX: number; slots: BlockSlot[]; onTree: number; signOverflow: number[] }`. `slots[i]` is player i in join order. `onTree` counts players past 96. `signOverflow[h]` is the "+N" per house.
  - `blockLayout(count: number): BlockLayout`, memoized by count.
- Rules (from the spec's builder-check answers):
  - 6 houses until count > 48; then `min(8, ceil(count/8))` houses.
  - 8 spots each in fill order: eave, roof-left, roof-right, porch, window-left, window-right, bush, fence.
  - Past 64: 8 houses with 12 spots (eave, porch, fence and both roof slopes split into halves, in the same order).
  - Past 96: the extra players are `onTree`, with no slot.
  - Players go round-robin across houses by index.
  - Signs: 1 column when every house holds ≤ 4, else 2 columns. 4 rows. Sign order = spot order. Overflow beyond 8 names becomes "+N".

Steps:
- [ ] **Failing tests**, at counts 0, 1, 18, 24, 25, 40, 48, 49, 60, 64, 65, 96, 97, 150:
  - house count
  - `slots.length === min(count, 96)`
  - `onTree === max(0, count-96)`
  - every slot's bounding box and every `path` point within x 56–1544, y 660–890
  - no two slots' paths closer than 6 units at any point
  - the label box inside its house's sign rect (x within the house, y 806–886)
  - `labelMaxW` ≥ 200 when one column
  - "strands are stable for the first N when a later player joins" (for N ≤ 47: `blockLayout(n).slots[i]` and `blockLayout(n+1).slots[i]` have equal `cx, top, w, h, path, house, spot` while the house count is unchanged; the sign fields may change at the 1→2 column switch at 25 players and are tested separately: 24 players → 1 column, 25 → 2)
  - round-robin: player i is on house `i % houses`
- [ ] **Run** `npx vitest run tests/unit/december-block-layout.test.ts`: FAIL (module missing).
- [ ] **Implement** `blockLayout` with house x from an even split of 1488 minus a 128-wide tree gap in the middle. Spot paths are relative to the house box, from a per-style table.
- [ ] **Run it:** PASS.
- [ ] **Commit:** `feat(december): block layout for strands, signs and capacity`.

### Task 3: Block scene and light rules (pure)

**Files:**
- Create: `lib/experience/december/lights.ts`
- Test: `tests/unit/december-lights.test.ts`

**Interfaces:**
- Consumes: `rowScene` (playerRow) and `leaderKey` (shared/scene).
- Produces:
  - `type BlockSky = "dusk"|"night"|"deep"`
  - `skyFor({moment, gameNo, gameStarted}): BlockSky`: dusk in the lobby and on game 1's board before any question; night through game 1; deep for between-games, game 2 and the winner.
  - `isNewYearWeek(now: Date): boolean`, using `Intl.DateTimeFormat("en-US",{timeZone:"America/Chicago"})` parts.
  - `newYearLabel(now: Date): string` → `"Countdown to 2027"`.
  - `treeProgress(input: {games: TVGame[]; questions: TVQuestion[]}): number`, 0–1: finished questions (`finishedAt !== null`) across all games ÷ Σ over games of `categoryCount × questionCount`. In production `questionCount` is **per category** (default 6 × 7; see `app/api/nights/[id]/preflight/route.ts:105-107`); the demo fixture `lib/experience/demoNight.ts` uses a per-game 42, so check and fix that fixture to the production shape in Task 10. Returns 0 when the total is 0, and is clamped.
  - `interface BlockScene extends RowScene { sky: BlockSky; leader: string|null; winner: string|null; tree: number; newYear: boolean; newYearText: string }`
  - `blockScene(input): BlockScene`
  - `sameBlockScene(a,b): boolean`
  - `bulbLevels(mood: RowMood, phase: RowPhase, t: number /*s since mood change*/, n: number, opts:{still:boolean; seed:number}): number[]`, levels 0–1.3 per bulb:
    - waiting ≈ 0.04 (final-seconds: a weak flicker ≤ 0.35)
    - lit: flicker-on in the first 0.35 s, then 0.72 + a 0.5 decay over 1.2 s
    - blaze: a chase of `0.55 + 0.75·max(0, sin(6t − 0.9j))`
    - smoke: bulb j pops at `0.5 + 0.14j` s, ending ≈ 0.05
    - toppled: 0.03
  - The still tier returns each mood's settled values.
- The winner is `leaderKey("winner", scores)`, but only when the moment is winner; otherwise null.
- `treeProgress` is NOT monotonic: undo and re-reveal set `finished_at: null` (`app/api/games/[id]/undo/route.ts:124`, `reveal/route.ts:153`). `DecemberTVWorld` (Task 6) holds the highest value seen, in a ref reset when `snapshot.night.id` changes.

Steps:
- [ ] **Failing tests:**
  - sky table
  - `isNewYearWeek` at 2026-12-25T23:59:59-06:00 (false), 2026-12-26T00:00:00-06:00 (true), 2026-12-26T05:00:00Z (false: still Dec 25 in Chicago), 2026-12-31T23:59:59-06:00 (true), 2027-01-01T00:00:00-06:00 (false), plus a TV running in UTC+9
  - `newYearLabel` in 2030 → "Countdown to 2031"
  - `treeProgress` with a production-shaped fixture: 2 games × (6 categories × 7), 21 finished → 0.25; 0; all 84 → 1; no games → 0
  - the `bulbLevels` table per mood (lengths, ranges, still values, the smoke pop schedule)
  - `blockScene` leader only at leader moments; a tie → null
  - "new year week uses the injected clock" (no `Date.now` inside)
- [ ] **Run** `npx vitest run tests/unit/december-lights.test.ts`: FAIL.
- [ ] **Implement it.** Run: PASS.
- [ ] **Commit:** `feat(december): block scene, tree progress, new-year week, bulb levels`.

### Task 4: December art (SVG) and glow sprites

**Files:**
- Create: `components/experience/december/art.ts`
- Test: `tests/unit/december-art.test.ts`

**Interfaces:**
- Produces:
  - `HOUSE_ART: Record<0|1|2|3, BlockArt>` (four ranch-house styles, each 240×150 design: gabled ranch, hip-roof ranch with porch, ranch with chimney, L-shaped ranch with a carport)
  - `TREE_ART`, `STREET_ART`, `SIGN_ART`, `SKY_ART: Record<BlockSky, BlockArt>` (1600×900: gradient, moon, stars baked in), `SKYLINE_ART` (1600×300: water tower, steeple, grain elevator, rooftops, tiny far windows), `NEW_YEAR_SIGN_ART`
  - `glowArt(hex: string): BlockArt` (a radial glow 64×64, soft edge), `bulbArt(hex: string, lit: boolean): BlockArt` (a C9 bulb 14×20 with socket and highlight)
  - `artUrl(a: BlockArt): string` (`data:image/svg+xml;charset=utf-8,` + an encoded string)
  - `interface BlockArt { svg: string; width: number; height: number }`
- **Look:**
  - one light direction (from the moon, upper right)
  - every form has a base, a shadow plane and a light edge
  - siding lines, shingle rows, warm window light with a soft inner glow, porch posts, mailbox, bushes
  - no pure black; the darkest value is `#0B0712`
  - house colours sit in the plum-slate family `#2A1F36`–`#3A2B44`, with trim `#4A3B55`
  - every colour within the spec's palette family
- Sprite ids are unique per art (prefix every `id=` and `url(#…)` with the art name) so pre-drawing doesn't collide.

Steps:
- [ ] **Failing tests:**
  - every art parses as XML (`DOMParser`, no `parsererror`)
  - the width and height attributes match the fields
  - every `url(#x)` reference resolves to an `id="x"` in the same svg
  - ids are unique across all arts
  - no `<script>`, no `href` to http, no `foreignObject`
  - `artUrl` round-trips (decode equals the svg)
  - `glowArt` and `bulbArt` exist for every `PLAYER_PALETTE` colour plus `#FFE9B8` (warm white) and `#FFD98A` (gold)
- [ ] **Run** `npx vitest run tests/unit/december-art.test.ts`: FAIL.
- [ ] **Implement it.** Run: PASS.
- [ ] **Commit:** `feat(december): code-drawn block art and bulb sprites`.

### Task 5: Block row art (canvas)

**Files:**
- Create: `components/experience/december/blockRowArt.ts`
- Test: `tests/component/DecemberBlockCanvas.test.tsx`

**Interfaces:**
- Consumes: `RowArt`, `RowKit` and `RowRenderer` (rowArt.ts); `blockLayout`, `BLOCK_GEOMETRY` and `BlockSlot` (Task 2); `BlockScene` and `bulbLevels` (Task 3); the arts (Task 4).
- Produces: `BLOCK_ROW_ART: RowArt<BlockScene, StrandFx>` with:
  - `name: "december:block"`, `testId: "december-block"`, `geometry: BLOCK_GEOMETRY`
  - `layout: (n) => blockLayout(n).slots`
  - sprites: houses, tree, street, sign, plus a glow and a bulb (lit and unlit) per colour
  - `startWith` set to houses + street + sign
- **The renderer:**
  - `drawBack`: street, houses (style by index), signs, and the tree with lit bulbs = `round(scene.tree · 36)` (all of them at the winner). The star is lit when `tree ≥ 0.5` or at the winner. The plaque text is `The block · ${pct}% lit`.
  - `drawSlot`: the wire along `slot.path`, with bulbs at the path points in `kit.colorFor(rt.key)`. The level comes from `bulbLevels(rt.mood, scene.phase, (now−rt.changedAt−rt.delay)/1000, n, …)`, drawn as the glow sprite at alpha = level·0.85 plus the bulb sprite.
    - Smoke pops draw 6 short spark lines for 0.18 s.
    - Toppled draws the unplugged end: a short dangling cord with a plug.
    - Leader (`scene.leader === rt.key`): bulbs in gold `#FFD98A` and a star at the path's middle.
    - Winner (`scene.winner === rt.key`): warm white `#FFE9B8`.
  - `drawLabel`: the player's name at `slot.labelX/labelY` via `kit.fitLabel(name, toS(labelMaxW))`, 13 px, a colour dot 5 px left of it, and gold `#FFC857` for the leader.
  - `drawFront`:
    - in the winner phase: snow (60 flakes; none in lite or still), a spotlight cone on the winner's house, and gold confetti when `scene.newYear` (none in lite or still)
    - "+N" sign overflow lines, and "+N on the tree" when `onTree > 0`
- Particle caps: sparks ≤ 60 and confetti ≤ 90.

Steps:
- [ ] **Failing tests**, with a fake 2D context recording calls (pattern: `OctoberPatchCanvas.test.tsx:37-64`). Mount `PlayerRowCanvas` with `BLOCK_ROW_ART` and drive the scenes:
  - "draws every mood at 18/40/150 players without throwing", for each phase
  - "lite draws every mood without snow" (no snow arcs in lite)
  - "still draws one frame" (requestAnimationFrame not re-queued)
  - "sign labels fit and never overflow", with the names `""`, 24×"W", emoji, Arabic, `"constructor"`, `"__proto__"`: each `fillText` x + measured width ≤ house right edge
  - "leader strand uses gold, winner warm white"
  - "departed player's strand disappears, others keep moods"
  - "names hidden at times-up and reveal" (no name `fillText` in those phases)
  - "throws inside a draw → onFail called once, canvas stops"
- [ ] **Run** `npx vitest run tests/component/DecemberBlockCanvas.test.tsx`: FAIL.
- [ ] **Implement it.** Run: PASS.
- [ ] **Commit:** `feat(december): block row art — strands, signs, tree, winner`.

### Task 6: December TV world and registry

**Files:**
- Create: `components/experience/december/DecemberTVWorld.tsx` (modelled on `components/experience/november/NovemberTVWorld.tsx`)
- Create: `lib/experience/december/tvLook.ts` (`DEC` palette constants, `DEC_PANEL_INSET`, `DEC_PANEL_STYLE`)
- Modify: `lib/experience/packs.ts` (`WorldPackId` adds `"december"`; `TV_WORLDS.december = { pack:"december", contentHeight: 680/900, panel: {inset: DEC_PANEL_INSET, style: DEC_PANEL_STYLE, testId:"december-panel"} }`)
- Modify: `components/experience/TVWorldLayer.tsx` (the `"december"` case)
- Test: `tests/component/DecemberTVWorld.test.tsx`

**Interfaces:**
- Consumes: `useTVWorldFeed`, `useStageScale`, `PlayerRowCanvas`, `BLOCK_ROW_ART`, `blockScene` and `treeProgress`; `playerColorHex`; `questionDurationFor("december")`.
- Produces:
  - `DecemberTVWorld(props: { spec; snapshot; tier; off?; onFail; children })`
  - Root attributes: `data-testid="december-world"`, `data-world-pack="december"`, `data-world-moment`, `data-world-phase`, `data-world-sky`, `data-world-strands`, `data-world-tree` (rounded %), `data-world-newyear`, `data-world-off`, `data-world-field` (full|lite|still)
  - A `now` prop is optional (default `() => new Date()`) for tests.
- **Field layers** behind the screens, in a boundary `"december:field"`:
  - `SKY_ART[sky]`, with 2 s crossfades between skies (none in still)
  - `SKYLINE_ART` at the bottom of the field, with a 0.25 px/s drift and 3% zoom like November (none in lite or still)
  - star twinkle on a separate small canvas, or CSS opacity, on ≤ 24 stars (none in lite or still)
  - `NEW_YEAR_SIGN_ART` with `newYearText` when `scene.newYear`
- **Panel:** `DEC_PANEL_STYLE` is `rgba(22,15,34,0.86)` with an edge of `rgba(247,237,223,0.10)`, radius 32, and no backdrop-filter. `DEC_PANEL_INSET = { top: 36, side: 56, bottom: 24 }`.

Steps:
- [ ] **Failing tests** (pattern: `tests/component/OctoberTVWorld.test.tsx`; fake Date with `vi.useFakeTimers({toFake:["Date"]})`):
  - mounts with `theme december` → `december-world` is present, with `data-world-strands` equal to the present players
  - no December world on house, may, july, september, october or november, and no November or October world on december
  - "off switch keeps screens mounted" (the child keeps identity after `onFail`)
  - still tier → `data-world-field="still"`
  - reduced motion → still
  - `data-world-newyear="true"` on 2026-12-28, false on 12-20
  - `data-world-tree` follows the finished questions
  - "undo (finishedAt cleared) does not lower data-world-tree", and a new `night.id` resets it to the new night's value
  - "switching december → house unmounts world, screens keep identity"
  - `tvWorldFor("december")?.panel?.testId === "december-panel"`
- [ ] **Run** `npx vitest run tests/component/DecemberTVWorld.test.tsx`: FAIL.
- [ ] **Implement it.** Run: PASS, and the existing October and November world tests still PASS.
- [ ] **Commit:** `feat(december): TV world — sky, skyline, new-year sign, block row`.

### Task 7: December TV screens

**Files:**
- Create: `components/experience/december/tv/DecemberScreens.tsx` (`DecemberLobby`, `DecemberBoard`, `DecemberBetweenGames`; modelled on `components/experience/november/tv/NovemberScreens.tsx`, keeping the same everyday test ids and `FitStage`)
- Create: `components/experience/december/tv/DecemberWinnerBurst.tsx` (a soft gold ray burst behind the winner's name; confetti stays in the canvas)
- Modify:
  - `components/tv/TVLobby.tsx:109` (add the December branch beside November's)
  - `components/tv/TVGrid.tsx:110`, `components/tv/TVIntermission.tsx:104`
  - `components/tv/TVFinaleWinner.tsx:131-193` (a `dec` flag: transparent paper plus the burst in a boundary)
  - `components/tv/TVQuestion.tsx:139,302-304,451-462` (December uses the November question sizes and the timer ring with `DEC` colours; refactor the `nov` check into a `worldLook` lookup only if it keeps November's output identical)
  - `components/tv/TVReveal.tsx:93,279`
- Test: `tests/component/DecemberScreens.test.tsx`, `tests/unit/december-tv-look.test.ts`

**Interfaces:**
- Consumes: `DEC`, `DEC_PANEL_*`, `FitStage` (from `components/experience/october/tv/FitStage.tsx`), and the snapshot props the November screens take (mirror their prop types exactly).
- **Lobby copy:**
  - title "Light the block"
  - sub "Join on your phone. Your lights go up the moment you're in."
  - from Dec 26, a badge with `newYearLabel(now)`
- **Between-games copy:** "Game 2 lights up soon".
- Every element stays in y < 656 on the stage, at 24-character names and 41 players.

Steps:
- [ ] **Failing tests:**
  - the everyday test ids are present for each December screen
  - "throwing override falls back" (mock `DecemberLobby` to throw → `TVLobbyInner` renders, and `[theme] "december:lobby" switched off` is logged)
  - a tie → no leader text
  - `december-tv-look.test.ts`: element boxes from the layout constants stay above 656, and the timer colours switch at ≤ 5 s (mirror `tests/unit/november-tv-look.test.ts`)
  - every November screen test still passes
- [ ] **Run** `npx vitest run tests/component/DecemberScreens.test.tsx tests/unit/december-tv-look.test.ts`: FAIL.
- [ ] **Implement it.** Run: PASS. Then run `npx vitest run tests/component tests/unit` and check that the November and October tests are still green.
- [ ] **Commit:** `feat(december): TV lobby, board, between games, winner burst`.

### Task 8: Your strand on the phone

**Files:**
- Create: `lib/experience/december/phone.ts`:
  - `isDecemberPhone(themeKey)`
  - `type StrandMood = RowMood | "arrive"`
  - `phoneStrandMood(sendState)`, mirroring `phoneTurkeyMood` in `lib/experience/november/phone.ts:145`
  - `phoneStrandCopy(screen, mood, opts:{won:boolean}): {head?:string; line:string}` with the spec's copy, plus lobby "Find your name on the block."
  - `phoneGameSky(gameNo): BlockSky`
- Create: `components/experience/december/YourStrand.tsx`: an inline SVG strand of 7 C9 bulbs in the multicolour C9 palette (`#FF5B4A #FFC857 #4FD18B #5BB8FF #FF8AD8`; NOT the TV strand colour, because phone and TV player keys differ by design), with animation by CSS keyframes per mood (`usePrefersReducedMotion` → static). Variant `"house"` for the lobby: a small house with the strand on the roof. `data-testid="your-strand"`, `data-strand-mood`.
- Create: `components/experience/december/phoneContext.ts` (`DecemberPhoneContext`, `DecemberGameNoContext`), mirroring November's.
- Modify, adding a December branch beside each November one:
  - `components/shells/PhoneScreen.tsx:57-128` (the `blockSky` prop plus the night-street background from `SKY_ART`/`SKYLINE_ART` and the panel tokens)
  - `components/system/AnswerCard.tsx:81,141`
  - `components/player/PlayerLobby.tsx:51-52,217`, `PlayerQuestion.tsx:133-142,378,394`, `PlayerLocked.tsx:149-155,218`
  - `PlayerRevealCorrect.tsx:119,126`, `PlayerRevealWrong.tsx:68-96`, `PlayerBetweenGames.tsx:95,106`
  - `PlayerFinale.tsx:79-91,134-138`, `PlayerWinnerCard.tsx:98-117,188-201`, `PlayerJoin.tsx:125-131`, `PlayerJoinGame2.tsx:59`, `PlayerRecap.tsx:82`
  - `app/(player)/room/[code]/page.tsx:524,666` (game-number context; no preload is needed, since there are no downloads)
- Test: `tests/unit/december-phone.test.ts`, `tests/component/DecemberPhone.test.tsx`

**Interfaces:**
- Consumes: `BlockSky`. Never `playerColorHex`: the phone's player id is not the TV's key, so its colour would not match the TV strand.
- No asset fetches anywhere on the phone path.
- `YourStrand` wraps itself in `ThemeLayerBoundary name="december:your-strand"` (fallback: nothing), as `YourTurkey.tsx:51` does. PhoneScreen's December background sits in `ThemeLayerBoundary name="december:phone-field"`, whose fallback is the everyday background.

Steps:
- [ ] **Failing tests:**
  - `isDecemberPhone` is true only for december
  - the mood table per send state
  - the copy table: no line contains "team", "colour" or "color"
  - per screen, December renders `your-strand` with the right `data-strand-mood`: lobby → arrive (house variant), question unpicked → waiting, locked → lit, correct → blaze, wrong → smoke, no answer → toppled, between games → lit, finale winner → blaze plus the won copy
  - house, november and october render no `your-strand`, and november still renders the turkey
  - "strand fits at 375×667": the strand box width is ≤ the viewport minus 32, and its height is ≤ 120
  - no `fetch` or `Image` is constructed on December screens (spy)
  - reduced motion → no animation class
  - the saved winner card on December renders the strand (`PlayerWinnerCard`)
  - "throwing strand → question screen still renders the answer buttons", with `[theme] "december:your-strand"` logged (mock `YourStrand`'s inner drawing to throw)
  - "throwing phone field → everyday background, screen still renders"
- [ ] **Run** `npx vitest run tests/unit/december-phone.test.ts tests/component/DecemberPhone.test.tsx`: FAIL.
- [ ] **Implement it.** Run: PASS. Then run all `tests/component/*Phone*` and `tests/component/Player*` tests: PASS.
- [ ] **Commit:** `feat(december): your strand on every phone screen`.

### Task 9: December on plain surfaces

**Files:**
- Modify: `lib/theme/tokens.ts:57` (the Global Constraints palette), then run `npm run predev` to regenerate `app/themes.generated.css`
- Modify: `components/system/Weather.tsx:173-194,240` (December becomes 10 soft warm bokeh bulbs drifting from the palette plus 8 snowflakes, opacity ≤ 0.3 bulbs / 0.5 flakes as the existing discipline; label `"lights + snow"`)
- Modify: `components/system/Wordmark.tsx:262` (a C9 bulb glyph in place of the tree)
- Modify: `components/marketing/ThemeCharacterBand.tsx:25` (label `"Light the block"`), `components/marketing/ThemeShowcase.tsx:199` copy ("December lights"), `app/(marketing)/trivia-night/page.tsx:598` if it names pine
- Test: `tests/unit/december-tokens.test.ts`, plus updating the existing `tests/component/ThemeCharacterBand.test.tsx:43-50` expectations (a deliberate copy change, called out in the commit)

Steps:
- [ ] **Failing tests:**
  - December's token values equal the spec
  - `contrastRatio(ink, paper) ≥ 7`, and accent, pop, correct and wrong against paper are ≥ 4.5 (`contrastRatio(fg, bg)` from `lib/theme/contrast.ts`)
  - `weatherLabel("december") === "lights + snow"`
  - Wordmark December renders the `data-glyph="bulb"` path
- [ ] **Run them:** FAIL.
- [ ] **Implement.** Run the targeted tests plus `tests/unit/theme*.test.ts tests/component/YearInOneTouch.test.tsx tests/component/ThemeCharacterBand.test.tsx`: PASS.
- [ ] **Commit:** `feat(december): palette, weather, wordmark and marketing label`.

### Task 10: Dev previews, crash fuzz, and e2e specs

**Files:**
- Modify: `app/dev/tv/world/page.tsx` (accept `theme=december` and `now=YYYY-MM-DD` for the New Year look, the dev page only); `app/dev/player/preview/page.tsx` (December states)
- Modify: `tests/component/OctoberCrashFuzz.test.tsx` (December joins the "TV nights" and "phones" runs with the same counts as November; keep the seed)
- Create: `tests/e2e/december-night.spec.ts` (copy `tests/e2e/november-night.spec.ts`, theme december: host, TV and 10 phones through two games; assert `december-world`, the strands count, `your-strand` moods per screen, and 0 console errors) and `tests/e2e/december-fit.spec.ts` (copy `november-fit.spec.ts`: winner, reveal and stumper with 24-character names at 1600×900, nothing below y 656 except the block)

Steps:
- [ ] **Failing test:** the fuzz run, with December included before any guards exist, should pass once Tasks 5–8 are in. If it fails, debug with `superpowers:systematic-debugging` and fix the cause in December code, never by loosening the fuzz.
- [ ] **Run** `npx vitest run tests/component/OctoberCrashFuzz.test.tsx`: PASS, with `guard fires 0, world off 0` for December lines.
- [ ] **Run the e2e** if the environment allows (Docker running, `supabase start`, `npx playwright install chromium webkit`; the owner must approve the browser download): `npx playwright test tests/e2e/december-night.spec.ts tests/e2e/december-fit.spec.ts`. Otherwise record it as owed.
- [ ] **Commit:** `test(december): dev previews, crash fuzz, e2e night and fit`.

### Task 11: Pixel guard and visual polish round

**Files:**
- Create: `scripts/december-pixel-guard.mjs`: starts `next dev` with the same flags the e2e uses (`MOCK_EXTERNAL=1`, no DB needed for `/dev/*`), and uses Playwright (already a devDependency) to screenshot `/dev/tv/world` for october, november and house at moments lobby, board, question(s=14), reveal and winner at 1600×900 (still tier), plus `/dev/player/preview` for those themes at 390×844 and 10 states. It compares them against the same shots taken from a `main` worktree build and prints a per-shot diff count; it exits 1 on any nonzero diff. Pixel compare imports `pngjs` (in the lockfile as a dependency of another package; no `package.json` change; if the import fails, decode in the browser with an `<img>` + canvas `getImageData` and compare there). Both the main and branch pages are shot with `animations: "disabled"`, the still tier, and a fixed clock (the dev page's `builtAtMs`/clock pinned by a query param added in Task 10, dev page only) so the only differences are real ones.
- Screenshots of every December moment (TV: lobby, board, question s=14 and s=3, times-up, reveal right/wrong/none, standings, between-games, winner; Dec 20 and Dec 28; 18, 41 and 150 players; phone: all states at 390×844 and 375×667) go to the scratchpad.

Steps:
- [ ] **Run the guard:** 0 pixels different on every October, November and house shot. Any difference is a bug, so debug it and fix the cause.
- [ ] **Visual review:** dispatch a fresh reviewer with the spec, the "premium" bar and the December screenshots. Every finding that makes it look rough (jaggies, hard glows, misalignment, clipping, flat shapes, unreadable names at 41) gets fixed in the owning file and re-shot. Repeat until there are no blocking findings, for at most 3 rounds, then report what remains.
- [ ] **Commit:** `test(december): pixel guard for other months; polish from visual review`.

### Task 12: Full verification and handoff

- [ ] `npx tsc --noEmit`: 0 errors.
- [ ] `npm test`: all files pass, at the baseline count or more (baseline 387 files / 3549 tests).
- [ ] `npx vitest run -c tests/concurrency/vitest.venue-scale.config.ts`: 35 or more passed.
- [ ] `npm run build`: success.
- [ ] `node scripts/theme-fence.mjs`: exit 0.
- [ ] `node scripts/december-pixel-guard.mjs`: exit 0.
- [ ] E2E (Task 10): green, or owed with the reason.
- [ ] Grep the diff for secrets and env reads (preflight rows 1 and 2): 0 hits.
- [ ] `git diff main --stat` reviewed against Constraints.
- [ ] Whole-branch fresh review (`superpowers:requesting-code-review`); fix the blocking findings.
- [ ] Write `docs/handoff.md` (in the main checkout) with the record and a decision card for the owner: merge timing (never Wednesday; the next show is Dec 9).
