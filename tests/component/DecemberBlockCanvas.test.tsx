// December's block canvas actually drawing: every mood in every phase runs
// through the real shared row (PlayerRowCanvas) against a recording stand-in
// for the browser's 2D canvas (jsdom has none). The art is wrapped so each
// sprite it draws is logged by key, which lets the tests check colours,
// brightness and positions without a real canvas.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, waitFor } from "@testing-library/react";
import { PlayerRowCanvas } from "@/components/experience/shared/PlayerRowCanvas";
import { BLOCK_ROW_ART } from "@/components/experience/december/blockRowArt";
import { BULB_COLORS, TREE_TIERS } from "@/components/experience/december/art";
import type { RowKit, RowSlotState } from "@/components/experience/shared/rowArt";
import { blockLayout, type BlockSlot } from "@/lib/experience/december/block";
import type { BlockScene } from "@/lib/experience/december/lights";
import type { RowMood, RowPhase, RowPlayer } from "@/lib/experience/shared/playerRow";
import { PLAYER_PALETTE } from "@/lib/player/playerColor";

// ── recording 2D context ───────────────────────────────────────────────────

type Calls = Record<string, unknown[][]>;
interface SeqEntry {
  op: string;
  args: unknown[];
  strokeStyle: unknown;
  fillStyle: unknown;
}

const MEASURE = 7; // fake text width per character
let calls: Calls;
let seq: SeqEntry[];
let logSeq: boolean;
let explodeOn: string | undefined;

function recordingContext() {
  const state: Record<string, unknown> = {};
  return new Proxy(state, {
    get(target, prop: string) {
      if (prop in target) return target[prop];
      if (prop === "measureText") return (text: string) => ({ width: String(text).length * MEASURE });
      if (prop === "createRadialGradient" || prop === "createLinearGradient") {
        return (...args: unknown[]) => {
          (calls[prop] ??= []).push(args);
          return { addColorStop: () => {} };
        };
      }
      return (...args: unknown[]) => {
        if (prop === explodeOn) throw new Error(`${prop} exploded`);
        (calls[prop] ??= []).push(args);
        if (logSeq) seq.push({ op: prop, args, strokeStyle: target.strokeStyle, fillStyle: target.fillStyle });
      };
    },
    set(target, prop: string, value) {
      target[prop] = value;
      return true;
    },
  });
}

// ── the art, wrapped so every sprite draw is logged by key ─────────────────

interface SpriteDraw {
  key: string;
  cx: number;
  top: number;
  w: number;
  h: number;
  alpha: number;
  frame: number;
}
let sprites: SpriteDraw[];
const frames = () => (calls.clearRect ?? []).length;

const ART: typeof BLOCK_ROW_ART = {
  ...BLOCK_ROW_ART,
  create: (kit: RowKit) =>
    BLOCK_ROW_ART.create({
      ...kit,
      drawSprite: (key, cx, top, w, h, alpha, ...rest) => {
        sprites.push({ key, cx, top, w, h, alpha, frame: frames() });
        kit.drawSprite(key, cx, top, w, h, alpha, ...rest);
      },
    }),
};

const realGetContext = HTMLCanvasElement.prototype.getContext;
const RealImage = window.Image;

beforeEach(() => {
  calls = {};
  seq = [];
  sprites = [];
  logSeq = false;
  explodeOn = undefined;
  HTMLCanvasElement.prototype.getContext = function () {
    return recordingContext() as unknown as CanvasRenderingContext2D;
  } as unknown as HTMLCanvasElement["getContext"];
  class InstantImage {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    decoding = "async";
    width = 64;
    height = 64;
    set src(_value: string) {
      setTimeout(() => this.onload?.(), 0);
    }
  }
  (window as unknown as { Image: unknown }).Image = InstantImage;
  vi.spyOn(HTMLCanvasElement.prototype, "getBoundingClientRect").mockReturnValue({
    width: 1600, height: 900, top: 0, left: 0, right: 1600, bottom: 900, x: 0, y: 0, toJSON: () => ({}),
  } as DOMRect);
});

afterEach(() => {
  HTMLCanvasElement.prototype.getContext = realGetContext;
  (window as unknown as { Image: unknown }).Image = RealImage;
  vi.restoreAllMocks();
});

// ── scenes ─────────────────────────────────────────────────────────────────

const MOODS: RowMood[] = ["waiting", "lit", "blaze", "smoke", "toppled"];
const PHASES: RowPhase[] = ["calm", "asking", "final-seconds", "times-up", "reveal", "winner"];
const GOLD = "#FFD98A";
const WARM = "#FFE9B8";

function playersOf(n: number, names?: readonly string[]): RowPlayer[] {
  return Array.from({ length: n }, (_, i) => ({ key: `p${i}`, name: names ? names[i % names.length] : `Name${i}` }));
}

function sceneOf(
  players: readonly RowPlayer[],
  phase: RowPhase,
  opts: Partial<BlockScene> & { moodOf?: (i: number) => RowMood } = {},
): BlockScene {
  const moods: Record<string, RowMood> = {};
  players.forEach((p, i) => {
    moods[p.key] = opts.moodOf ? opts.moodOf(i) : "lit";
  });
  return {
    phase,
    moods,
    showNames: opts.showNames ?? (phase !== "reveal" && phase !== "times-up"),
    sky: "night",
    leader: opts.leader ?? null,
    winner: opts.winner ?? null,
    tree: opts.tree ?? 0.4,
    newYear: opts.newYear ?? false,
    newYearText: "Countdown to 2027",
  };
}

const paletteColor = (key: string) => PLAYER_PALETTE[Number(key.slice(1)) % PLAYER_PALETTE.length];

function mount(
  players: readonly RowPlayer[],
  scene: BlockScene,
  opts: { tier?: "full" | "still"; colorFor?: (k: string) => string; onLite?: () => void } = {},
) {
  const onFail = vi.fn();
  const inputs = (p: readonly RowPlayer[], s: BlockScene) => ({
    players: p,
    scene: s,
    secondsLeftNow: () => null,
    colorFor: opts.colorFor ?? paletteColor,
  });
  const view = render(
    <PlayerRowCanvas art={ART} inputs={inputs(players, scene)} tier={opts.tier ?? "full"} onFail={onFail} onLite={opts.onLite} />,
  );
  const update = (p: readonly RowPlayer[], s: BlockScene) =>
    view.rerender(
      <PlayerRowCanvas art={ART} inputs={inputs(p, s)} tier={opts.tier ?? "full"} onFail={onFail} onLite={opts.onLite} />,
    );
  return { onFail, update, view };
}

const waitFrames = async (n: number, timeout = 3000) => {
  const target = frames() + n;
  await waitFor(() => expect(frames()).toBeGreaterThanOrEqual(target), { timeout });
};

const isBulb = (k: string) => k.startsWith("bulb-");
const fillTexts = () => (calls.fillText ?? []).map((a) => ({ text: String(a[0]), x: Number(a[1]), y: Number(a[2]) }));

/** Calls per frame (clearRect starts a frame) that match `pick`. A frame is
 *  drawn in one synchronous pass, so the last one logged is always whole;
 *  calls logged before the first clearRect (picture loading) are skipped. */
function perFrame(pick: (e: SeqEntry, frameSeq: SeqEntry[], i: number) => number): number[] {
  const counts: number[] = [];
  let frame: SeqEntry[] | null = null;
  const close = (f: SeqEntry[]) => counts.push(f.reduce((n, x, i) => n + pick(x, f, i), 0));
  for (const e of seq) {
    if (e.op === "clearRect") {
      if (frame) close(frame);
      frame = [];
    }
    frame?.push(e);
  }
  if (frame) close(frame);
  return counts;
}

// ── tests ──────────────────────────────────────────────────────────────────

describe("December block row art: sprites", () => {
  it("registers every house, sign, tree, street and bulb picture it draws, at its own width", () => {
    const s = BLOCK_ROW_ART.sprites;
    for (const n of [1, 49, 57]) {
      const layout = blockLayout(n);
      const count = layout.houses.length;
      for (const style of [0, 1, 2, 3]) expect(s[`house-${style}-${count}`]?.designW).toBe(layout.houses[0].w);
      expect(s[`sign-${count}`]?.designW).toBe(layout.houses[0].sign.w);
    }
    expect(s.tree?.designW).toBe(80);
    expect(s.street?.designW).toBe(1600);
    for (const hex of BULB_COLORS) {
      for (const k of [`glow-${hex}`, `bulb-on-${hex}`, `bulb-off-${hex}`]) expect(s[k], k).toBeDefined();
    }
    for (const sprite of Object.values(s)) expect(sprite.designW).toBeGreaterThan(0);
    // Every startWith key is a real sprite (a typo would be silently dropped).
    expect(BLOCK_ROW_ART.startWith?.length).toBeGreaterThan(0);
    for (const k of BLOCK_ROW_ART.startWith ?? []) expect(s[k], k).toBeDefined();
    expect(BLOCK_ROW_ART.startWith).toEqual(expect.arrayContaining(["street", "tree", "sign-6", "house-0-6", "house-3-6"]));
  });
});

describe("December block canvas", () => {
  for (const n of [18, 40, 150]) {
    for (const phase of PHASES) {
      it(`draws every mood at ${n} players in the ${phase} phase without throwing`, async () => {
        const players = playersOf(n);
        const scene = sceneOf(players, phase, {
          moodOf: (i) => MOODS[i % MOODS.length],
          leader: phase === "calm" || phase === "winner" ? "p1" : null,
          winner: phase === "winner" ? "p1" : null,
          newYear: phase === "winner",
        });
        const { onFail } = mount(players, scene);
        await waitFrames(4);
        expect(sprites.some((d) => isBulb(d.key))).toBe(true);
        expect(sprites.some((d) => d.key === "street")).toBe(true);
        expect(onFail).not.toHaveBeenCalled();
      });
    }
  }

  it("puts every bulb on its strand's path and every house and sign at its layout spot", async () => {
    const players = playersOf(18);
    const { onFail } = mount(players, sceneOf(players, "calm"), { tier: "still" });
    await waitFor(() => expect(sprites.some((d) => isBulb(d.key))).toBe(true));
    const layout = blockLayout(18);
    const points = new Set(layout.slots.flatMap((s) => s.path.map((p) => `${p.x}|${p.y}`)));
    const bulbs = sprites.filter((d) => isBulb(d.key));
    expect(bulbs.length).toBeGreaterThan(0);
    for (const b of bulbs) expect(points.has(`${b.cx}|${b.top}`), `${b.cx},${b.top}`).toBe(true);
    // Every path point got a bulb.
    const drawn = new Set(bulbs.map((b) => `${b.cx}|${b.top}`));
    for (const p of points) expect(drawn.has(p), p).toBe(true);
    for (const h of layout.houses) {
      expect(sprites.some((d) => d.key === `house-${h.style}-6` && d.cx === h.x + h.w / 2 && d.w === h.w)).toBe(true);
      expect(sprites.some((d) => d.key === "sign-6" && d.cx === h.sign.x + h.sign.w / 2 && d.top === h.sign.y)).toBe(true);
    }
    expect(onFail).not.toHaveBeenCalled();
  });

  it("full tier winner snows (60 flakes) and throws gold confetti in New Year week, within caps", async () => {
    logSeq = true;
    const players = playersOf(150);
    const scene = sceneOf(players, "winner", {
      moodOf: () => "blaze",
      winner: "p3",
      leader: "p3",
      newYear: true,
      showNames: false,
    });
    const { onFail } = mount(players, scene);
    await waitFrames(6);
    const arcs = perFrame((e) => (e.op === "arc" ? 1 : 0)).slice(1);
    const rects = perFrame((e) => (e.op === "fillRect" ? 1 : 0)).slice(1);
    expect(Math.min(...arcs)).toBeGreaterThanOrEqual(60);
    expect(Math.max(...rects)).toBeGreaterThan(0);
    expect(Math.max(...rects)).toBeLessThanOrEqual(90);
    expect(onFail).not.toHaveBeenCalled();
  });

  it("no confetti outside New Year week", async () => {
    logSeq = true;
    const players = playersOf(18);
    mount(players, sceneOf(players, "winner", { moodOf: () => "blaze", winner: "p3", showNames: false }));
    await waitFrames(5);
    expect(perFrame((e) => (e.op === "fillRect" ? 1 : 0)).every((c) => c === 0)).toBe(true);
  });

  it("lite draws every mood without snow or confetti", async () => {
    logSeq = true;
    let ts = 0;
    vi.spyOn(window, "requestAnimationFrame").mockImplementation(
      (cb: FrameRequestCallback) => window.setTimeout(() => cb((ts += 40)), 0) as unknown as number,
    );
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id: number) => window.clearTimeout(id));
    const onLite = vi.fn();
    const players = playersOf(40);
    // Names stay hidden throughout, so every arc would be a snowflake.
    const { onFail, update } = mount(players, sceneOf(players, "reveal", { moodOf: (i) => MOODS[2 + (i % 3)] }), {
      onLite,
    });
    await waitFor(() => expect(onLite).toHaveBeenCalledTimes(1), { timeout: 8000 });
    update(players, sceneOf(players, "times-up", { moodOf: (i) => MOODS[i % 2] }));
    await waitFrames(3);
    seq = [];
    update(players, sceneOf(players, "winner", { moodOf: () => "blaze", winner: "p0", newYear: true, showNames: false }));
    const before = sprites.length;
    await waitFrames(6);
    expect(sprites.length).toBeGreaterThan(before); // still drawing
    expect(seq.filter((e) => e.op === "arc")).toHaveLength(0);
    expect(seq.filter((e) => e.op === "fillRect")).toHaveLength(0);
    expect(onFail).not.toHaveBeenCalled();
  }, 15000);

  it("still draws without an animation loop, and without snow", async () => {
    logSeq = true;
    const raf = vi.spyOn(window, "requestAnimationFrame");
    const players = playersOf(18);
    const { onFail } = mount(
      players,
      sceneOf(players, "winner", { moodOf: () => "blaze", winner: "p0", newYear: true, showNames: false }),
      { tier: "still" },
    );
    await waitFor(() => expect(frames()).toBeGreaterThanOrEqual(1));
    await new Promise((r) => setTimeout(r, 60));
    expect(sprites.some((d) => isBulb(d.key))).toBe(true);
    expect(raf).not.toHaveBeenCalled();
    expect(seq.filter((e) => e.op === "arc" || e.op === "fillRect")).toHaveLength(0);
    expect(onFail).not.toHaveBeenCalled();
  });

  describe("sign labels fit and never overflow", () => {
    const NAMES = ["", "W".repeat(24), "🎄🎅🤶✨🎁🦌⛄️🔔", "عبد الرحمن بن محمد الحسيني", "constructor", "__proto__"];
    for (const n of [18, 40, 60, 96, 150]) {
      it(`at ${n} players`, async () => {
        logSeq = true;
        const players = playersOf(n, NAMES);
        const layout = blockLayout(n);
        const { onFail } = mount(players, sceneOf(players, "calm", { leader: "p1" }), { tier: "still" });
        const labelled = layout.slots.filter((s) => s.signRow >= 0 && players[layout.slots.indexOf(s)].name !== "");
        await waitFor(() => expect(fillTexts().length).toBeGreaterThanOrEqual(labelled.length));
        const texts = fillTexts();
        let onSigns = 0;
        for (const t of texts) {
          // The tree's plaque and its "+N on the tree" sit in the tree's gap.
          if (t.text.startsWith("The block") || t.text.endsWith("on the tree")) continue;
          const house = layout.houses.find((h) => t.x >= h.sign.x && t.x < h.sign.x + h.sign.w);
          if (!house) continue;
          onSigns++;
          expect(t.x + t.text.length * MEASURE, t.text).toBeLessThanOrEqual(house.x + house.w);
          expect(t.y).toBeGreaterThan(house.sign.y);
          expect(t.y).toBeLessThan(house.sign.y + house.sign.h);
        }
        expect(onSigns).toBeGreaterThanOrEqual(labelled.length);
        // Each pass names exactly the players with a sign cell (past a
        // sign's 8 names a player is counted in "+N", not written over).
        const isLabel = (t: string) => !t.startsWith("The block") && !t.startsWith("+");
        const namesPerPass = perFrame((e) => (e.op === "fillText" && isLabel(String(e.args[0])) ? 1 : 0));
        expect(namesPerPass.length).toBeGreaterThan(0);
        for (const c of namesPerPass) expect(c).toBe(labelled.length);
        // Over a sign's 8 names: "+N" per house, and "+N on the tree" past 96.
        const over = layout.signOverflow.filter((c) => c > 0);
        for (const c of over) expect(texts.some((t) => t.text === `+${c}`)).toBe(true);
        if (layout.onTree > 0) expect(texts.some((t) => t.text === `+${layout.onTree} on the tree`)).toBe(true);
        else expect(texts.some((t) => t.text.endsWith("on the tree"))).toBe(false);
        expect(texts.some((t) => /^The block · \d+% lit$/.test(t.text))).toBe(true);
        expect(onFail).not.toHaveBeenCalled();
      });
    }
  });

  it("leader strand uses gold, winner warm white", async () => {
    const players = playersOf(5);
    const keysAt = (slot: BlockSlot) => {
      const pts = new Set(slot.path.map((p) => `${p.x}|${p.y}`));
      return sprites.filter((d) => isBulb(d.key) && pts.has(`${d.cx}|${d.top}`)).map((d) => d.key);
    };
    const slot0 = blockLayout(5).slots[0];

    // No leader: p0's own colour, no gold anywhere.
    const a = mount(players, sceneOf(players, "calm"), { tier: "still" });
    await waitFor(() => expect(keysAt(slot0).length).toBeGreaterThan(0));
    expect(keysAt(slot0).every((k) => k.endsWith(PLAYER_PALETTE[0]))).toBe(true);
    expect(sprites.some((d) => d.key === `bulb-on-${GOLD}`)).toBe(false);
    a.view.unmount();

    sprites = [];
    const b = mount(players, sceneOf(players, "calm", { leader: "p0" }), { tier: "still" });
    await waitFor(() => expect(keysAt(slot0).length).toBeGreaterThan(0));
    expect(keysAt(slot0).every((k) => k.endsWith(GOLD))).toBe(true);
    expect(keysAt(slot0)).toContain(`bulb-on-${GOLD}`);
    expect(keysAt(blockLayout(5).slots[1]).every((k) => k.endsWith(PLAYER_PALETTE[1]))).toBe(true);
    b.view.unmount();

    sprites = [];
    mount(players, sceneOf(players, "winner", { moodOf: () => "blaze", leader: "p0", winner: "p0" }), { tier: "still" });
    await waitFor(() => expect(keysAt(slot0).length).toBeGreaterThan(0));
    expect(keysAt(slot0).every((k) => k.endsWith(WARM))).toBe(true);
    expect(keysAt(slot0)).toContain(`bulb-on-${WARM}`);
    expect(sprites.some((d) => d.key === `bulb-on-${GOLD}`)).toBe(false);
  });

  it("a colour outside the bulb set falls back to a registered bulb instead of throwing", async () => {
    const players = playersOf(4);
    const odd: Record<string, string> = { p0: "#123456", p1: "not-a-colour", p2: "", p3: "#f2a02d" };
    const { onFail } = mount(players, sceneOf(players, "calm"), { tier: "still", colorFor: (k) => odd[k] });
    await waitFor(() => expect(sprites.filter((d) => isBulb(d.key)).length).toBeGreaterThan(10));
    for (const d of sprites) expect(BLOCK_ROW_ART.sprites[d.key], d.key).toBeDefined();
    const slots = blockLayout(4).slots;
    const at = (i: number) =>
      sprites.filter((d) => isBulb(d.key) && slots[i].path.some((p) => p.x === d.cx && p.y === d.top)).map((d) => d.key);
    expect(at(1).every((k) => k.endsWith(WARM))).toBe(true);
    expect(at(3).every((k) => k.endsWith("#F2A02D"))).toBe(true);
    expect(onFail).not.toHaveBeenCalled();
  });

  it("departed player's strand disappears, others keep moods", async () => {
    const players = playersOf(5);
    const moodOf = (i: number): RowMood => (i % 2 ? "waiting" : "lit");
    const { onFail, update } = mount(players, sceneOf(players, "asking", { moodOf }));
    await waitFrames(3);
    await new Promise((r) => setTimeout(r, 450)); // past the lock-in flicker
    expect(sprites.some((d) => isBulb(d.key) && d.key.endsWith(PLAYER_PALETTE[2]))).toBe(true);

    const remaining = players.filter((p) => p.key !== "p2");
    const moods = (k: string) => moodOf(Number(k.slice(1)));
    update(remaining, sceneOf(remaining, "asking", { moodOf: (i) => moods(remaining[i].key) }));
    const from = frames() + 1;
    await waitFrames(6);
    const after = sprites.filter((d) => d.frame > from);
    // (The tree's lights reuse palette glows, so look at strand bulbs.)
    expect(after.some((d) => isBulb(d.key) && d.key.endsWith(PLAYER_PALETTE[2]))).toBe(false);
    const maxOn = (hex: string) => Math.max(0, ...after.filter((d) => d.key === `bulb-on-${hex}`).map((d) => d.alpha));
    // Locked in: bright. Still waiting: unlit glass, at most a faint glow.
    expect(maxOn(PLAYER_PALETTE[0])).toBeGreaterThanOrEqual(0.7);
    expect(maxOn(PLAYER_PALETTE[4])).toBeGreaterThanOrEqual(0.7);
    expect(after.some((d) => d.key === `bulb-off-${PLAYER_PALETTE[1]}`)).toBe(true);
    expect(maxOn(PLAYER_PALETTE[1])).toBeLessThanOrEqual(0.35);
    expect(after.some((d) => d.key === `bulb-off-${PLAYER_PALETTE[3]}`)).toBe(true);
    expect(onFail).not.toHaveBeenCalled();
  });

  describe("names", () => {
    const players = playersOf(18);
    const isName = (t: string) => t.startsWith("Name");

    it("show while a question is up", async () => {
      mount(players, sceneOf(players, "asking", { moodOf: (i) => MOODS[i % 2] }));
      await waitFor(() => expect(fillTexts().filter((t) => isName(t.text)).length).toBeGreaterThanOrEqual(18));
    });

    for (const phase of ["times-up", "reveal"] as const) {
      it(`are hidden at ${phase}`, async () => {
        const { onFail } = mount(players, sceneOf(players, phase, { moodOf: (i) => MOODS[i % MOODS.length] }));
        await waitFrames(8);
        expect(fillTexts().length).toBeGreaterThan(0); // the tree's plaque still shows
        expect(fillTexts().filter((t) => isName(t.text))).toHaveLength(0);
        expect(onFail).not.toHaveBeenCalled();
      });
    }
  });

  it("smoke sparks stay within 60 lines a frame", async () => {
    logSeq = true;
    const players = playersOf(150);
    const { onFail } = mount(players, sceneOf(players, "reveal", { moodOf: () => "smoke" }));
    const sparkLines = () =>
      perFrame((e, f, i) => {
        if (e.op !== "stroke" || e.strokeStyle !== "#FFF1C9") return 0;
        let n = 0;
        for (let j = i - 1; j >= 0 && f[j].op !== "beginPath"; j--) if (f[j].op === "moveTo") n++;
        return n;
      });
    await waitFor(() => expect(Math.max(0, ...sparkLines())).toBe(60), { timeout: 4000 });
    expect(Math.max(...sparkLines())).toBeLessThanOrEqual(60);
    expect(onFail).not.toHaveBeenCalled();
  }, 10000);

  describe("the town tree", () => {
    const players = playersOf(6);
    const treeX = blockLayout(6).treeX;
    // Garland lights are the small glows; the star is the gold glow on the tree's centre line.
    const treeLights = () => sprites.filter((d) => d.key.startsWith("glow-") && d.w === 9).length;
    const starLit = () => sprites.some((d) => d.key === `glow-${GOLD}` && d.cx === treeX);
    const cases: [string, BlockScene, number, boolean, string][] = [
      ["a quarter played", sceneOf(players, "calm", { tree: 0.25 }), 9, false, "The block · 25% lit"],
      ["just under half", sceneOf(players, "calm", { tree: 0.49 }), 18, false, "The block · 49% lit"],
      ["half played", sceneOf(players, "calm", { tree: 0.5 }), 18, true, "The block · 50% lit"],
      ["the winner", sceneOf(players, "winner", { tree: 0.1, moodOf: () => "blaze", winner: "p0" }), 36, true, "The block · 100% lit"],
    ];
    for (const [label, scene, lights, star, plaque] of cases) {
      it(`${label}: ${lights} lights, star ${star ? "lit" : "dark"}, "${plaque}"`, async () => {
        const { onFail } = mount(players, scene, { tier: "still" });
        await waitFor(() => expect(sprites.some((d) => d.key === "tree")).toBe(true));
        const passes = sprites.filter((d) => d.key === "tree").length;
        expect(treeLights()).toBe(lights * passes);
        expect(starLit()).toBe(star);
        expect(fillTexts().some((t) => t.text === plaque)).toBe(true);
        expect(onFail).not.toHaveBeenCalled();
      });
    }
  });

  it("the leader's name is gold on the sign; the others are not", async () => {
    logSeq = true;
    const players = playersOf(6);
    mount(players, sceneOf(players, "calm", { leader: "p2" }), { tier: "still" });
    await waitFor(() => expect(fillTexts().filter((t) => t.text.startsWith("Name")).length).toBeGreaterThanOrEqual(6));
    const names = seq.filter((e) => e.op === "fillText" && String(e.args[0]).startsWith("Name"));
    for (const e of names) expect(e.fillStyle, String(e.args[0])).toBe(e.args[0] === "Name2" ? "#FFC857" : "#F3E6CF");
  });

  it("the winner's house gets the spotlight; a winner with no strand gets none, and nothing breaks", async () => {
    const players = playersOf(150);
    const layout = blockLayout(150);
    const pool = (h: (typeof layout.houses)[number]) =>
      sprites.some((d) => d.key === `glow-${WARM}` && d.w === h.w && d.cx === h.x + h.w / 2);
    const a = mount(players, sceneOf(players, "winner", { moodOf: () => "blaze", winner: "p5" }), { tier: "still" });
    await waitFor(() => expect(sprites.some((d) => isBulb(d.key))).toBe(true));
    const house = layout.houses[layout.slots[5].house];
    expect(pool(house)).toBe(true);
    expect(layout.houses.filter((h) => h !== house).some(pool)).toBe(false);
    a.view.unmount();

    sprites = [];
    const b = mount(players, sceneOf(players, "winner", { moodOf: () => "blaze", winner: "p120" }), { tier: "still" });
    await waitFor(() => expect(sprites.some((d) => isBulb(d.key))).toBe(true));
    expect(layout.houses.some(pool)).toBe(false);
    expect(b.onFail).not.toHaveBeenCalled();
  });

  it("a toppled strand hangs its plug (3 pieces each); nothing else does", async () => {
    logSeq = true;
    const players = playersOf(6);
    const toppled = new Set([1, 4]);
    mount(players, sceneOf(players, "reveal", { moodOf: (i) => (toppled.has(i) ? "toppled" : "smoke") }), {
      tier: "still",
    });
    await waitFor(() => expect(sprites.some((d) => isBulb(d.key))).toBe(true));
    const rects = perFrame((e) => (e.op === "fillRect" ? 1 : 0));
    expect(rects.length).toBeGreaterThan(0);
    for (const c of rects) expect(c).toBe(3 * toppled.size);
  });

  it("an empty room still draws the street, houses, signs and tree", async () => {
    const { onFail } = mount([], sceneOf([], "calm"));
    await waitFrames(3);
    for (const key of ["street", "tree", "sign-6", "house-0-6", "house-1-6", "house-2-6", "house-3-6"]) {
      expect(sprites.some((d) => d.key === key), key).toBe(true);
    }
    expect(sprites.some((d) => isBulb(d.key))).toBe(false);
    expect(onFail).not.toHaveBeenCalled();
  });

  it("draws the layout the row laid out, even when the scene's moods lag a join (49 players, 48 moods)", async () => {
    const players = playersOf(49);
    const layout = blockLayout(49);
    expect(layout.houses).toHaveLength(7); // 49 players -> 7 houses (48 would be 6)
    const { onFail } = mount(players, sceneOf(players.slice(0, 48), "calm"), { tier: "still" });
    await waitFor(() => expect(sprites.some((d) => isBulb(d.key))).toBe(true));
    const houses = sprites.filter((d) => d.key.startsWith("house-"));
    expect(houses.length).toBeGreaterThan(0);
    expect(houses.every((d) => d.key.endsWith("-7"))).toBe(true);
    for (const h of layout.houses) {
      expect(sprites.some((d) => d.key === "sign-7" && d.cx === h.sign.x + h.sign.w / 2)).toBe(true);
    }
    const points = new Set(layout.slots.flatMap((sl) => sl.path.map((p) => `${p.x}|${p.y}`)));
    for (const b of sprites.filter((d) => isBulb(d.key))) expect(points.has(`${b.cx}|${b.top}`)).toBe(true);
    expect(onFail).not.toHaveBeenCalled();
  });

  it("every tree light sits inside the tree's drawn tiers", async () => {
    const players = playersOf(6);
    const treeX = blockLayout(6).treeX;
    mount(players, sceneOf(players, "winner", { moodOf: () => "blaze", winner: "p0" }), { tier: "still" });
    await waitFor(() => expect(sprites.some((d) => d.key === "tree")).toBe(true));
    const lights = sprites.filter((d) => d.key.startsWith("glow-") && d.w === 9);
    expect(lights.length).toBeGreaterThanOrEqual(36);
    // A tier's side is a quadratic from (0, top) via (0.35*hw, 0.55*H) to (hw, bot):
    // at parameter s, y = H(1.1s - 0.1s^2) and half-width = hw(0.7s + 0.3s^2).
    const inside = (x: number, y: number) =>
      TREE_TIERS.some(([top, bot, hw]) => {
        const H = bot - top;
        const f = (y - top) / H;
        if (f < 0 || f > 1) return false;
        const s = (1.1 - Math.sqrt(1.21 - 0.4 * f)) / 0.2;
        return Math.abs(x) <= hw * (0.7 * s + 0.3 * s * s);
      });
    for (const d of lights) {
      const x = d.cx - treeX;
      const y = d.top + d.h / 2 - 662;
      expect(inside(x, y), `${x},${y}`).toBe(true);
    }
  });

  it("a new strand's label dot is in its own colour even before the strand has shown", () => {
    logSeq = true;
    const ctx = recordingContext() as unknown as CanvasRenderingContext2D;
    const id = (v: number) => v;
    const kit: RowKit = {
      ctx,
      still: false,
      isLite: () => false,
      toX: id,
      toY: id,
      toS: id,
      drawSprite: () => {},
      drawSpriteFrame: () => {},
      fitLabel: (name) => name,
      fontFamily: () => "sans-serif",
      secondsLeftNow: () => null,
      colorFor: paletteColor,
    };
    const renderer = BLOCK_ROW_ART.create(kit);
    const players = playersOf(4);
    const scene = sceneOf(players, "calm");
    const slot = blockLayout(4).slots[3];
    const rt: RowSlotState<ReturnType<typeof BLOCK_ROW_ART.newFx>> = {
      key: "p3",
      name: "Name3",
      x: slot.cx,
      top: slot.top,
      w: slot.w,
      h: slot.h,
      slot,
      mood: "lit",
      prevMood: "waiting",
      changedAt: 0,
      delay: 0,
      appearedAt: 0,
      seed: 1,
      fx: BLOCK_ROW_ART.newFx(0),
    };
    renderer.drawBack?.(0, scene, 4);
    renderer.drawSlot(rt, { now: 0, p: 0, e: 0, top: slot.top, born: 0 }, scene);
    renderer.drawLabel(rt, 1);
    const dots = seq.filter((e) => e.op === "arc");
    expect(dots).toHaveLength(1);
    expect(dots[0].fillStyle).toBe(PLAYER_PALETTE[3]);
  });

  for (const op of ["drawImage", "quadraticCurveTo"]) {
    it(`a throw inside a draw (${op}) calls onFail once and stops the canvas`, async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      explodeOn = op;
      const players = playersOf(18);
      const { onFail } = mount(players, sceneOf(players, "asking", { moodOf: (i) => MOODS[i % 2] }));
      await waitFor(() => expect(onFail).toHaveBeenCalledTimes(1));
      expect(warn).toHaveBeenCalledTimes(1);
      const count = frames();
      await new Promise((r) => setTimeout(r, 80));
      expect(onFail).toHaveBeenCalledTimes(1);
      expect(frames()).toBe(count);
    });
  }
});
