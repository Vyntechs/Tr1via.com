#!/usr/bin/env node
// December pixel guard: screenshots the same dev preview pages on two builds
// (BEFORE / AFTER) and fails if any pixel differs for a non-December theme.
//
// Needs two dev servers started under scripts/december-pixel-guard-fake-date.cjs
// (dev/test only; no app code imports it). It pins the SERVER's Date from the
// instant stored in FAKE_DATE_FILE, because non-seasonal themes (house) pick the
// logo skin from the live calendar month during SSR. Run from the repo root;
// BEFORE_DIR / AFTER_DIR are checkouts of the two builds (dependencies installed):
//
//   export FAKE_DATE_FILE=/tmp/pixel-guard-date.txt
//   (cd "$BEFORE_DIR" && NODE_OPTIONS="--require \"$REPO/scripts/december-pixel-guard-fake-date.cjs\"" npm run dev -- --port 3201 &)
//   (cd "$AFTER_DIR"  && NODE_OPTIONS="--require \"$REPO/scripts/december-pixel-guard-fake-date.cjs\"" npm run dev -- --port 3202 &)
//   DEPS_FROM="$AFTER_DIR" OUT_DIR=/tmp/pixel-guard-out \
//     node scripts/december-pixel-guard.mjs http://localhost:3201 http://localhost:3202
//
// (URLs may instead come from BEFORE_URL / AFTER_URL; THEMES overrides the
// default october,november,house; FAKE_DATE_FILE must be the same path for both
// servers and the guard.) The guard writes the pinned November instant into
// FAKE_DATE_FILE itself. It starts nothing.
// The pinned-month shots are the pass/fail set. One extra informational shot
// (house join dated December) is printed but never counted: it is EXPECTED to
// differ, in the top-left logo band only.
// Exit 0 = every shot identical, 1 = any difference or capture failure,
// 2 = bad usage (missing URLs or FAKE_DATE_FILE).
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const before = process.argv[2] ?? process.env.BEFORE_URL;
const after = process.argv[3] ?? process.env.AFTER_URL;
if (!before || !after) {
  console.error("usage: december-pixel-guard.mjs <beforeUrl> <afterUrl>");
  process.exit(2);
}
if (!process.env.FAKE_DATE_FILE) {
  console.error("december-pixel-guard: FAKE_DATE_FILE is not set. Start both dev servers under scripts/december-pixel-guard-fake-date.cjs with the same FAKE_DATE_FILE and export it here (see the header comment).");
  process.exit(2);
}
const depsFrom = process.env.DEPS_FROM ?? process.cwd();
const req = createRequire(path.join(depsFrom, "package.json"));
const { chromium } = req("playwright");
const { PNG } = req("pngjs");

const OUT = process.env.OUT_DIR ?? path.join(process.cwd(), "pixel-guard-out");
const THEMES = (process.env.THEMES ?? "october,november,house").split(",");
const TV_MOMENTS = ["lobby", "board", "question", "reveal", "winner"];
const PHONE_STATES = ["join", "lobby", "question", "locked", "question-locked", "correct", "wrong", "timeup", "between", "winner", "finale", "finale-won", "recap", "join-game-2"];
const FAKE_ORIGIN = "http://guard.test";
const FIXED = new Date("2026-11-18T20:00:00-06:00");
const DEC = new Date("2026-12-02T20:00:00-06:00");
const FAKE_DATE_FILE = process.env.FAKE_DATE_FILE;

const shots = [];
for (const t of THEMES) {
  for (const m of TV_MOMENTS)
    shots.push({ id: `tv-${t}-${m}`, theme: t, path: `/dev/tv/world?theme=${t}&moment=${m}&players=18&tier=still`, vp: { width: 1600, height: 900 } });
  shots.push({ id: `tv-${t}-question-s14`, theme: t, path: `/dev/tv/world?theme=${t}&moment=question&players=18&tier=still&s=14`, vp: { width: 1600, height: 900 } });
  for (const s of PHONE_STATES)
    shots.push({ id: `phone-${t}-${s}`, theme: t, path: `/dev/player/preview?theme=${t}&state=${s}`, vp: { width: 390, height: 844 } });
}

async function shoot(browser, base, shot, fixed = FIXED) {
  const ctx = await browser.newContext({ viewport: shot.vp, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  await page.clock.install({ time: fixed });
  // Freeze time from t=0 so the page's mount instant is identical in both builds,
  // then advance it by an exact amount after load (no real-time dependence).
  await page.clock.pauseAt(new Date(fixed.getTime() + 1));
  // Deterministic randomness: Math.random is seeded identically on both builds.
  await page.addInitScript(() => {
    let s = 123456789;
    Math.random = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  });
  // The lobby QR encodes window.location.origin, so two ports would differ by
  // design. Serve both builds under one fake origin by proxying to the real one.
  await ctx.route(`${FAKE_ORIGIN}/**`, async (route) => {
    const u = new URL(route.request().url());
    const res = await route.fetch({ url: base + u.pathname + u.search });
    await route.fulfill({ response: res });
  });
  await page.goto(FAKE_ORIGIN + shot.path, { waitUntil: "networkidle", timeout: 90000 });
  await page.addStyleTag({ content: "nextjs-portal,[data-nextjs-toast],[data-next-badge-root]{display:none!important}*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}" });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForLoadState("networkidle");
  // Images must be fully decoded (a late <img> paint was the November finale race).
  await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => {}))));
  // Advance the paused clock by an exact amount so JS/rAF-driven motion is sampled
  // at the same phase in both builds.
  await page.clock.runFor(5000);
  await page.waitForTimeout(300);
  // Settle: CSS background art (sprite strips) can land after "load". Re-shoot
  // until two consecutive frames of THIS page are byte-equal; no tolerance involved.
  let buf = await page.screenshot({ animations: "disabled", caret: "hide" });
  for (let n = 0; n < 15; n++) {
    await page.waitForTimeout(250);
    const next = await page.screenshot({ animations: "disabled", caret: "hide" });
    const same = Buffer.compare(buf, next) === 0;
    buf = next;
    if (same) break;
  }
  await ctx.close();
  return buf;
}

function compare(a, b) {
  const A = PNG.sync.read(a), B = PNG.sync.read(b);
  if (A.width !== B.width || A.height !== B.height) return { diff: -1, img: null };
  const D = new PNG({ width: A.width, height: A.height });
  let diff = 0, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
  for (let i = 0; i < A.data.length; i += 4) {
    const d = A.data[i] !== B.data[i] || A.data[i + 1] !== B.data[i + 1] || A.data[i + 2] !== B.data[i + 2] || A.data[i + 3] !== B.data[i + 3];
    if (d) { diff++; const px = (i / 4) % A.width, py = Math.floor(i / 4 / A.width); x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py); D.data.set([255, 0, 255, 255], i); } else D.data.set([A.data[i] >> 2, A.data[i + 1] >> 2, A.data[i + 2] >> 2, 255], i);
  }
  return { diff, img: PNG.sync.write(D), bbox: diff ? [x0, y0, x1, y1] : null };
}

fs.mkdirSync(OUT, { recursive: true });
if (FAKE_DATE_FILE) fs.writeFileSync(FAKE_DATE_FILE, FIXED.toISOString());
const browser = await chromium.launch();
const results = [];
for (const shot of shots) {
  try {
    const [a, b] = [await shoot(browser, before, shot), await shoot(browser, after, shot)];
    const { diff, img } = compare(a, b);
    if (diff !== 0) {
      fs.writeFileSync(path.join(OUT, `${shot.id}.before.png`), a);
      fs.writeFileSync(path.join(OUT, `${shot.id}.after.png`), b);
      if (img) fs.writeFileSync(path.join(OUT, `${shot.id}.diff.png`), img);
    }
    results.push({ ...shot, diff });
    console.log(`${diff === 0 ? "SAME" : "DIFF"} ${shot.id}${diff ? ` (${diff} px)` : ""}`);
  } catch (e) {
    results.push({ ...shot, diff: -2 });
    console.log(`FAIL ${shot.id}: ${String(e.message).split("\n")[0]}`);
  }
}
// Informational only (not pass/fail): house join with SERVER and client dated December.
if (FAKE_DATE_FILE) {
  const info = { id: "info-house-join-december", path: "/dev/player/preview?theme=house&state=join", vp: { width: 390, height: 844 } };
  try {
    fs.writeFileSync(FAKE_DATE_FILE, DEC.toISOString());
    await new Promise((r) => setTimeout(r, 400));
    const [a, b] = [await shoot(browser, before, info, DEC), await shoot(browser, after, info, DEC)];
    const { diff, bbox } = compare(a, b);
    console.log(`INFO (not counted) ${info.id}: ${diff} px differ, bbox ${JSON.stringify(bbox)} (expected: only the top-left logo band; inspect the diff PNG if the bbox grows)`);
  } catch (e) {
    console.log(`INFO (not counted) ${info.id}: failed ${String(e.message).split("\n")[0]}`);
  } finally {
    fs.writeFileSync(FAKE_DATE_FILE, FIXED.toISOString());
  }
}
await browser.close();
for (const t of THEMES) {
  const r = results.filter((x) => x.theme === t);
  console.log(`theme ${t}: ${r.length} shots, ${r.filter((x) => x.diff === 0).length} identical`);
}
const bad = results.filter((x) => x.diff !== 0);
console.log(bad.length ? `RESULT: ${bad.length} of ${results.length} shots differ or failed` : `RESULT: all ${results.length} shots pixel-identical`);
process.exit(bad.length ? 1 : 0);
