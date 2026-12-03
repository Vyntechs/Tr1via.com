// December · Light the Block: one whole night on real screens.
//
// Host laptop 1440×900, venue TV 1920×1080 and a second TV at 1280×720 in the
// same room, 8 phones in Chromium and 2 in WebKit (iPhone sizes), two games:
// lobby → questions → lock-ins → reveal → between games → game 2 → winner.
//
// On the TV: the December world is up, it hangs one strand per player in the
// game, the town tree fills over the night (and the row draws it full at the
// winner), and the December lobby, between-games and winner screens show.
// On the phones: "your strand" takes the right mood on every screen (lit
// once locked in, blazing on a right answer, smoking on a wrong one, toppled
// for a phone that never answered), and the lobby says "Find your name on
// the block." Every page ends the night with 0 console errors.
//
// NIGHT_SHOTS=<dir> saves screenshots of every surface.

import { test, expect, webkit, devices, type Browser, type BrowserContext, type Page } from "@playwright/test";
import fs from "node:fs";
import {
  loginAsHost,
  seedNight,
  startGame,
  openHostLive,
  revealViaApi,
  fastForwardTimer,
  endGame,
  resetTestData,
} from "./helpers/host-laptop";
import { openTV } from "./helpers/tv";
import { joinPhone } from "./helpers/player-phone";
import { TID } from "./helpers/selectors";

const SHOTS = process.env.NIGHT_SHOTS;

const NAMES = ["Alex", "Brooke", "Casey", "Dana", "Eli", "Fern", "Gus", "Hana", "Ivy", "Jude"];
// Phones 9 and 10 (Ivy, Jude) are WebKit iPhones. Gus (chromium) and Jude
// (webkit) never answer game 1's first question → toppled at the reveal.
const SILENT_Q1 = new Set(["Gus", "Jude"]);
// Ivy sits game 2 out.
const SITS_OUT = "Ivy";

interface Snap {
  players: Array<{ id: string; displayName: string }>;
  scores: Array<{ player_key: string; display_name: string; score: number }>;
  liveAnswers: Array<{ player_name: string; question_id: string; is_correct: boolean | null }>;
}

test.describe.configure({ mode: "serial" });

test.describe("December night — host + 2 TVs + 10 phones, two games", () => {
  test.setTimeout(420_000);

  let wk: Browser;
  const contexts: BrowserContext[] = [];
  const errors: Record<string, string[]> = {};

  function watch(name: string, page: Page) {
    errors[name] = [];
    page.on("pageerror", (e) => errors[name].push(`pageerror: ${e.message}`));
    page.on("console", (m) => {
      if (m.type() === "error") errors[name].push(`${m.text()} @ ${m.location().url}`);
      if (m.type() === "warning" && m.text().startsWith("[theme]")) errors[name].push(`guard: ${m.text()}`);
    });
  }
  async function shot(page: Page, file: string) {
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${file}.png` });
  }

  test.afterAll(async () => {
    try {
      const page = await contexts[0]?.newPage();
      if (page) await resetTestData(page);
    } catch {}
    await Promise.all(contexts.map((c) => c.close().catch(() => {})));
    await wk?.close().catch(() => {});
  });

  test("lobby → game 1 → between games → game 2 → winner", async ({ browser }) => {
    if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
    wk = await webkit.launch();
    const ctx = async (b: Browser, opts: Parameters<Browser["newContext"]>[0]) => {
      const c = await b.newContext(opts);
      contexts.push(c);
      return c;
    };
    const host = await ctx(browser, { viewport: { width: 1440, height: 900 } });
    const tvCtx = await ctx(browser, { viewport: { width: 1920, height: 1080 } });
    const tv2Ctx = await ctx(browser, { viewport: { width: 1280, height: 720 } });

    const cleanup = await host.newPage();
    await resetTestData(cleanup);
    await cleanup.close();

    const hostPage = await host.newPage();
    const tv = await tvCtx.newPage();
    const tv2 = await tv2Ctx.newPage();
    watch("host", hostPage);
    watch("tv", tv);
    watch("tv2-720p", tv2);

    const { hostId } = await loginAsHost(hostPage, `december-${Date.now()}@tr1via.test`);
    const seed = await seedNight(hostPage, hostId, { scenario: "two-games-ready", themeKey: "december" });

    await openTV(tv, seed.roomCode);
    await openTV(tv2, seed.roomCode);
    const world = tv.getByTestId("december-world");
    const world2 = tv2.getByTestId("december-world");
    await expect(world).toBeVisible({ timeout: 15_000 });
    await expect(world).toHaveAttribute("data-world-pack", "december");
    await expect(world2).toHaveAttribute("data-world-pack", "december", { timeout: 15_000 });

    const snapshot = async (): Promise<Snap> =>
      (await (await tv.request.get(`/api/tv/${seed.roomCode}/snapshot`)).json()) as Snap;
    // The strands the TV should hang: one per player in the game on screen
    // (everyone in the room before game 1 has scores), as lib/tv/gamePlayers.
    const expectedStrands = async () => {
      const snap = await snapshot();
      const inGame = new Set(snap.scores.map((s) => s.player_key));
      const playing = snap.players.filter((p) => inGame.has(p.id));
      return String(playing.length > 0 ? playing.length : snap.players.length);
    };
    const expectStrands = async (label: string) => {
      const want = await expectedStrands();
      await expect(world, `strands at ${label}`).toHaveAttribute("data-world-strands", want, { timeout: 15_000 });
      await expect(world2, `strands at ${label} (TV 2)`).toHaveAttribute("data-world-strands", want, { timeout: 15_000 });
      return want;
    };
    const treeNow = async () => Number(await world.getAttribute("data-world-tree"));

    // The phone's strand on one screen, in one mood.
    const expectStrand = async (page: Page, screen: string, mood: string, label: string) => {
      await expect(page.getByTestId(screen).getByTestId("your-strand"), label).toHaveAttribute("data-strand-mood", mood, {
        timeout: 10_000,
      });
    };

    // ── Ten phones join ────────────────────────────────────────────────
    const phones: { name: string; page: Page }[] = [];
    for (const [i, name] of NAMES.entries()) {
      const c = i < 8
        ? await ctx(browser, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
        : await ctx(wk, i === 8 ? devices["iPhone 13"] : devices["iPhone 15 Pro Max"]);
      const page = await c.newPage();
      watch(`phone-${name}${i >= 8 ? "-webkit" : ""}`, page);
      await joinPhone(page, seed.roomCode, name);
      phones.push({ name, page });
    }
    const phone = (name: string) => phones.find((p) => p.name === name)!.page;

    // The lobby: the December screens on the TV, every phone's strand arriving.
    await expect(tv.getByTestId(TID.tvLobby.root)).toBeVisible();
    await expect(tv.getByTestId("december-lobby-count")).toHaveText("10", { timeout: 15_000 });
    expect(await expectStrands("the lobby")).toBe("10");
    await expect(world).toHaveAttribute("data-world-sky", "dusk");
    await expect(world).toHaveAttribute("data-world-tree", "0");
    for (const { name, page } of phones) {
      await expect(page.getByTestId(TID.playerLobby.root), name).toContainText("Find your name on the block.");
      await expectStrand(page, TID.playerLobby.root, "arrive", `${name} in the lobby`);
    }
    await shot(tv, "tv-01-lobby");
    await shot(tv2, "tv2-01-lobby-720p");
    await shot(phone("Alex"), "phone-01-lobby-alex");
    await shot(phone("Jude"), "phone-01-lobby-jude-webkit");

    await openHostLive(hostPage, seed.nightId);
    await startGame(hostPage, seed.game1.id);

    const counts: Array<{ game: number; q: number; right: number; wrong: number; none: number }> = [];

    async function playQuestion(game: 1 | 2, gameId: string, qid: string, q: number, players: string[], silent: Set<string>) {
      await revealViaApi(hostPage, gameId, qid);
      await expect(phone(players[0]).getByTestId(TID.playerQuestion.root)).toBeVisible({ timeout: 10_000 });
      await expect(tv.getByTestId(TID.tvQuestion.root)).toBeVisible({ timeout: 10_000 });
      await expect(world).toHaveAttribute("data-world-sky", game === 1 ? "night" : "deep");
      // Before tapping, every strand waits.
      for (const n of players) await expectStrand(phone(n), TID.playerQuestion.root, "waiting", `${n} g${game}q${q} question`);
      const first = game === 1 && q === 1;
      if (first) {
        await shot(tv, "tv-02-question");
        await shot(phone("Alex"), "phone-02-question-alex");
        await shot(phone("Jude"), "phone-02-question-jude-webkit");
      }
      // Spread the taps over all four slots so the reveal has right AND wrong.
      // Locked in → the strand switches on.
      await Promise.all(
        players.filter((n) => !silent.has(n)).map(async (n, i) => {
          const p = phone(n);
          await p.getByTestId(TID.playerQuestion.answer(((i + q) % 4 + 1) as 1 | 2 | 3 | 4)).click();
          await expect(p.getByTestId(TID.playerLocked.root)).toBeVisible({ timeout: 5_000 });
          await expectStrand(p, TID.playerLocked.root, "lit", `${n} g${game}q${q} locked`);
        }),
      );
      if (first) {
        await tv.waitForTimeout(1_500);
        await shot(tv, "tv-03-lockins");
        await shot(phone("Alex"), "phone-03-locked-alex");
      }
      // One driver per question. When every phone locks in, the host console
      // reveals by itself (all locked in, after a short grace), exactly as on
      // a real night. Fast-forwarding too raced it: the host's end-early then
      // found the question already resolved and got a 409. When a phone
      // stays silent, the clock has to run out: fast-forward it.
      if (players.some((n) => silent.has(n))) await fastForwardTimer(hostPage, qid);
      await expect(tv.getByTestId(TID.tvReveal.root)).toBeVisible({ timeout: 20_000 });
      await expect(tv2.getByTestId(TID.tvReveal.root)).toBeVisible({ timeout: 10_000 });

      // Every phone shows the right screen, and the right strand, for what it did.
      const snap = await snapshot();
      const tally = { game, q, right: 0, wrong: 0, none: 0 };
      for (const n of players) {
        const a = snap.liveAnswers.find((x) => x.player_name === n && x.question_id === qid);
        const screen = a?.is_correct ? TID.playerRevealCorrect.root : TID.playerRevealWrong.root;
        const mood = !a ? "toppled" : a.is_correct ? "blaze" : "smoke";
        if (!a) tally.none += 1;
        else if (a.is_correct) tally.right += 1;
        else tally.wrong += 1;
        await expect(phone(n).getByTestId(screen), `${n} after g${game}q${q}`).toBeVisible({ timeout: 10_000 });
        await expectStrand(phone(n), screen, mood, `${n} after g${game}q${q}`);
      }
      counts.push(tally);
      if (first) {
        await tv.waitForTimeout(2_000);
        await shot(tv, "tv-04-reveal");
        const right = snap.liveAnswers.find((x) => x.question_id === qid && x.is_correct)?.player_name;
        const wrong = snap.liveAnswers.find((x) => x.question_id === qid && x.is_correct === false)?.player_name;
        if (right) await shot(phone(right), `phone-04-reveal-right-${right}`);
        if (wrong) await shot(phone(wrong), `phone-04-reveal-wrong-${wrong}`);
        await shot(phone("Jude"), "phone-04-reveal-noanswer-jude-webkit");
      }
    }

    // ── Game 1: the first category, then the host ends it early ────────
    const g1 = seed.categories[0].question_ids;
    const treeByQuestion: number[] = [];
    for (const [i, qid] of g1.entries()) {
      await playQuestion(1, seed.game1.id, qid, i + 1, NAMES, i === 0 ? SILENT_Q1 : new Set());
      await expect.poll(treeNow, { timeout: 10_000 }).toBeGreaterThan(treeByQuestion.at(-1) ?? 0);
      treeByQuestion.push(await treeNow());
    }
    const q1 = counts[0];
    expect(q1.none, "two phones stayed silent on Q1").toBe(2);
    expect(q1.right + q1.wrong).toBe(8);
    expect(counts.some((c) => c.right > 0) && counts.some((c) => c.wrong > 0)).toBe(true);
    await expectStrands("game 1");
    const treeAfterGame1 = await treeNow();
    await shot(tv, "tv-05-board-after-game1");

    await endGame(hostPage, seed.game1.id);
    await expect(tv.getByTestId(TID.tvIntermission.root)).toBeVisible({ timeout: 15_000 });
    await expect(tv2.getByTestId(TID.tvIntermission.root)).toBeVisible({ timeout: 15_000 });
    await expect(tv.getByTestId("december-intermission-stats")).toBeVisible();
    await expect(tv.getByTestId("tv-intermission-podium-row").first()).toBeVisible();
    await expect(tv.getByTestId("tv-intermission-qr")).toBeVisible();
    await expect(world).toHaveAttribute("data-world-moment", "between-games");
    await expect(world).toHaveAttribute("data-world-sky", "deep");
    // Ending a game early never takes the tree back.
    expect(await treeNow()).toBeGreaterThanOrEqual(treeAfterGame1);
    for (const { page } of phones) {
      await expect(page.getByTestId(TID.playerJoinGame2.root)).toBeVisible({ timeout: 15_000 });
    }
    await expectStrands("between games");
    await shot(tv, "tv-06-between-games");
    await shot(phone("Alex"), "phone-06-join-game2-alex");

    const g2Players = NAMES.filter((n) => n !== SITS_OUT);
    for (const n of g2Players) await phone(n).getByTestId(TID.playerJoinGame2.submit).click();
    for (const n of g2Players) {
      await expect(phone(n).getByTestId(TID.playerBetweenGames.root)).toBeVisible({ timeout: 15_000 });
      await expectStrand(phone(n), TID.playerBetweenGames.root, "lit", `${n} between games`);
    }
    await shot(phone("Alex"), "phone-07-between-games-alex");
    await shot(phone("Jude"), "phone-07-between-games-jude-webkit");

    // ── Game 2: four questions, then present winners ───────────────────
    await startGame(hostPage, seed.game2.id);
    const g2 = seed.game2Categories[0].question_ids.slice(0, 4);
    for (const [i, qid] of g2.entries()) {
      await playQuestion(2, seed.game2.id, qid, i + 1, g2Players, new Set());
      await expect.poll(treeNow, { timeout: 10_000 }).toBeGreaterThan(treeByQuestion.at(-1) ?? 0);
      treeByQuestion.push(await treeNow());
    }
    expect(await expectStrands("game 2")).toBe(String(g2Players.length));
    await expect(phone(SITS_OUT).getByTestId(TID.playerJoinGame2.root)).toBeVisible();

    await endGame(hostPage, seed.game2.id);
    await expect(tv.getByTestId(TID.tvFinaleWinner.root)).toBeVisible({ timeout: 15_000 });
    await expect(tv2.getByTestId(TID.tvFinaleWinner.root)).toBeVisible({ timeout: 15_000 });
    await expect(tv.getByTestId("december-winner-burst")).toBeVisible();
    // The row draws the tree full at the winner (its plaque reads 100%).
    await expect(world).toHaveAttribute("data-world-phase", "winner", { timeout: 10_000 });
    await expect(world).toHaveAttribute("data-world-sky", "deep");
    expect(await treeNow()).toBeGreaterThanOrEqual(treeByQuestion.at(-1)!);
    await expectStrands("the winner");

    // The finale: the winner's strand blazes, everyone else's stays lit.
    const finalSnap = await snapshot();
    const top = Math.max(...finalSnap.scores.map((s) => s.score));
    const winners = new Set(finalSnap.scores.filter((s) => s.score === top).map((s) => s.display_name));
    expect(winners.size).toBeGreaterThan(0);
    for (const n of g2Players) {
      await expect(phone(n).getByTestId("player-finale")).toBeVisible({ timeout: 15_000 });
      await expectStrand(phone(n), "player-finale", winners.has(n) ? "blaze" : "lit", `${n} at the finale`);
    }
    await tv.waitForTimeout(2_000);
    await shot(tv, "tv-08-winner");
    await shot(tv2, "tv2-08-winner-720p");
    await shot(phone("Alex"), "phone-08-finale-alex");
    await shot(phone("Jude"), "phone-08-finale-jude-webkit");
    await shot(hostPage, "host-08-finale");

    // The tree rose with every finished question across both games.
    for (let i = 1; i < treeByQuestion.length; i++) expect(treeByQuestion[i]).toBeGreaterThan(treeByQuestion[i - 1]);
    await expect(world).not.toHaveAttribute("data-world-off", "true");
    await expect(world2).not.toHaveAttribute("data-world-off", "true");

    // 0 console errors (and no guard fires) on every page.
    const all = Object.entries(errors).flatMap(([k, v]) => v.map((e) => `${k}: ${e}`));
    expect(all).toEqual([]);
  });
});
