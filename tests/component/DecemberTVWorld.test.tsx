// December · Light the Block on the venue TV: the world mounts once around
// the TV screens on December nights only, counts a strand per present player,
// holds the town tree's progress for the night, hangs the New Year sign from
// Dec 26 (Chicago), and if it breaks it switches off while the screens carry on.

import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { TVStateMachine } from "@/components/tv/TVStateMachine";
import { ThemeProvider } from "@/components/system";
import { demoNight, type DemoMoment } from "@/lib/experience/demoNight";
import { tvWorldFor } from "@/lib/experience/packs";
import { DecemberClockContext } from "@/components/experience/december/clockContext";
import type { TVGame, TVQuestion, TVSnapshot } from "@/lib/hooks/useTVRoom";
import type { ThemeKey } from "@/lib/theme/tokens";

const crash = { row: false, scene: false };
vi.mock("@/lib/experience/december/lights", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/experience/december/lights")>();
  return {
    ...real,
    blockScene: (input: Parameters<typeof real.blockScene>[0]) => {
      if (crash.scene) throw new Error("block scene exploded");
      return real.blockScene(input);
    },
  };
});
vi.mock("@/components/experience/shared/PlayerRowCanvas", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/components/experience/shared/PlayerRowCanvas")>();
  return {
    ...real,
    PlayerRowCanvas: (props: Parameters<typeof real.PlayerRowCanvas>[0]) => {
      if (crash.row) throw new Error("block row exploded");
      return real.PlayerRowCanvas(props);
    },
  };
});

// jsdom has no 2D canvas; the row canvas just stays blank here.
HTMLCanvasElement.prototype.getContext = (() => null) as unknown as HTMLCanvasElement["getContext"];

afterEach(() => {
  crash.row = false;
  crash.scene = false;
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** Midday in Chicago, so the Chicago date is the UTC date. */
const DEC_20 = Date.parse("2026-12-20T18:00:00Z");
const DEC_28 = Date.parse("2026-12-28T18:00:00Z");

function freeze(nowMs: number) {
  // Only Date: timers still run. The feed drops players silent for 10+
  // minutes by the real clock, so the night is built at the same instant.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(nowMs);
}

function nightAt(moment: DemoMoment, nowMs: number, players = 18) {
  return demoNight({ moment, nowMs, secondsLeft: 14, locked: 5, players });
}

function tvFor(themeKey: ThemeKey, snapshot: TVSnapshot, revealedAt: string | null, worldTier?: "full" | "still") {
  return (
    <ThemeProvider themeKey={themeKey}>
      <TVStateMachine
        snapshot={{ ...snapshot, night: { ...snapshot.night, themeKey } }}
        lastBroadcastRevealedAt={revealedAt}
        themeKey={themeKey}
        worldTier={worldTier}
      />
    </ThemeProvider>
  );
}

function renderTV(moment: DemoMoment, themeKey: ThemeKey, opts: { nowMs?: number; players?: number; tier?: "full" | "still" } = {}) {
  const nowMs = opts.nowMs ?? DEC_20;
  freeze(nowMs);
  const night = nightAt(moment, nowMs, opts.players);
  return render(tvFor(themeKey, night.snapshot, night.revealedAt, opts.tier));
}

const world = () => screen.getByTestId("december-world");

describe("December world on the venue TV", () => {
  it("mounts with theme december, a strand per present player", async () => {
    renderTV("question", "december", { players: 18 });
    expect(world()).toHaveAttribute("data-world-pack", "december");
    expect(screen.getByTestId("tv-question")).toHaveAttribute("data-stage-world", "december");
    await waitFor(() => expect(world()).toHaveAttribute("data-world-moment", "question"));
    expect(world()).toHaveAttribute("data-world-strands", "18");
    expect(world()).toHaveAttribute("data-world-field", "full");
    expect(screen.getByTestId("december-field")).toBeInTheDocument();
  });

  it("is not mounted on any other theme, and December mounts no other month's world", () => {
    for (const theme of ["house", "may", "july", "september", "october", "november"] as ThemeKey[]) {
      const { unmount } = renderTV("question", theme);
      expect(screen.queryByTestId("december-world")).toBeNull();
      unmount();
    }
    renderTV("question", "december");
    expect(screen.queryByTestId("november-world")).toBeNull();
    expect(screen.queryByTestId("october-world")).toBeNull();
  });

  it("hears every moment of the night, under the right sky", async () => {
    const expected: Array<[DemoMoment, string, string]> = [
      ["lobby", "lobby", "dusk"],
      ["question", "question", "night"],
      ["reveal", "reveal", "night"],
      ["between-games", "between-games", "deep"],
      ["winner", "winner", "deep"],
    ];
    for (const [moment, kind, sky] of expected) {
      const { unmount } = renderTV(moment, "december");
      await waitFor(() => expect(world()).toHaveAttribute("data-world-moment", kind));
      await waitFor(() => expect(world()).toHaveAttribute("data-world-sky", sky));
      unmount();
    }
  });

  it("first paint uses the live moment's sky, with no crossfade from a wrong one", () => {
    // Asserted straight after render(): no timer has run yet.
    for (const [moment, sky] of [
      ["question", "night"],
      ["between-games", "deep"],
    ] as const) {
      const { unmount } = renderTV(moment, "december");
      expect(world()).toHaveAttribute("data-world-moment", moment);
      expect(world()).toHaveAttribute("data-world-sky", sky);
      const skies = screen.getByTestId("december-field").querySelectorAll('[data-layer^="sky-"]');
      expect([...skies].map((el) => el.getAttribute("data-layer"))).toEqual([`sky-${sky}`]);
      unmount();
    }
  });

  it("a scene that throws at mount reports and switches the world off; the screens carry on", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    crash.scene = true;
    renderTV("question", "december");
    await waitFor(() => expect(world()).toHaveAttribute("data-world-off", "true"));
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('"december:world" switched off'),
      expect.objectContaining({ message: "block scene exploded" }),
    );
    expect(screen.getByTestId("tv-question")).toBeInTheDocument();
    expect(screen.getByText("New York City")).toBeInTheDocument();
  });

  it("off switch keeps screens mounted: the question carries on without remounting", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    freeze(DEC_20);
    const night = nightAt("question", DEC_20, 18);
    const tv = (n: number) =>
      tvFor("december", { ...night.snapshot, players: night.snapshot.players.slice(0, n) }, night.revealedAt);
    const { rerender } = render(tv(18));
    const questionBefore = screen.getByTestId("tv-question");
    crash.row = true;
    rerender(tv(17));
    await waitFor(() => expect(world()).toHaveAttribute("data-world-off", "true"));
    expect(screen.queryByTestId("december-field")).toBeNull();
    expect(world()).not.toHaveAttribute("data-world-strands");
    expect(screen.getByTestId("tv-question")).not.toHaveAttribute("data-stage-world");
    expect(screen.getByTestId("tv-question")).toBe(questionBefore);
  });

  it("draws still on the host's phone preview", () => {
    renderTV("question", "december", { tier: "still" });
    expect(world()).toHaveAttribute("data-world-field", "still");
  });

  it("reduced motion draws still", async () => {
    const mm = window.matchMedia;
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      writable: true,
      value: (q: string) => ({
        matches: q.includes("reduce"),
        media: q,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
      }),
    });
    try {
      renderTV("question", "december", { tier: "full" });
      await waitFor(() => expect(world()).toHaveAttribute("data-world-field", "still"));
    } finally {
      Object.defineProperty(window, "matchMedia", { configurable: true, writable: true, value: mm });
    }
  });

  it("a pinned clock (the dev preview's now=) drives the world and between games; without one, the wall clock", async () => {
    freeze(DEC_20);
    const night = nightAt("between-games", DEC_20);
    const pinned = () => new Date(DEC_28);
    const { unmount } = render(
      <DecemberClockContext.Provider value={pinned}>{tvFor("december", night.snapshot, night.revealedAt)}</DecemberClockContext.Provider>,
    );
    await waitFor(() => expect(world()).toHaveAttribute("data-world-newyear", "true"));
    expect(screen.getByTestId("december-newyear-badge")).toHaveTextContent("Countdown to 2027");
    unmount();

    render(tvFor("december", night.snapshot, night.revealedAt));
    await waitFor(() => expect(world()).toHaveAttribute("data-world-moment", "between-games"));
    expect(world()).toHaveAttribute("data-world-newyear", "false");
    expect(screen.queryByTestId("december-newyear-badge")).toBeNull();
  });

  it("hangs the New Year sign on Dec 28 (Chicago), not on Dec 20", async () => {
    const { unmount } = renderTV("lobby", "december", { nowMs: DEC_20 });
    await waitFor(() => expect(world()).toHaveAttribute("data-world-moment", "lobby"));
    expect(world()).toHaveAttribute("data-world-newyear", "false");
    expect(screen.queryByTestId("december-newyear")).toBeNull();
    unmount();

    renderTV("lobby", "december", { nowMs: DEC_28 });
    await waitFor(() => expect(world()).toHaveAttribute("data-world-newyear", "true"));
    const sign = screen.getByTestId("december-newyear");
    expect(sign).toHaveTextContent("Countdown to 2027");
    // Real text over the art, never inside the SVG.
    expect(sign.querySelector("img")?.getAttribute("src") ?? "").not.toContain("Countdown");
  });

  it("hangs no New Year sign behind the winner cards, even on Dec 28", async () => {
    renderTV("winner", "december", { nowMs: DEC_28 });
    await waitFor(() => expect(world()).toHaveAttribute("data-world-moment", "winner"));
    expect(screen.queryByTestId("december-newyear")).toBeNull();
  });

  // ── the town tree ─────────────────────────────────────────────────────

  /** Two games of a 2 × 5 board (20 questions); the first `done` finished. */
  function treeSnapshot(base: TVSnapshot, done: number, nightId = base.night.id): TVSnapshot {
    const games: TVGame[] = base.games.map((g) => ({ ...g, categoryCount: 2, questionCount: 5 }));
    const questions: TVQuestion[] = Array.from({ length: 20 }, (_, i) => ({
      ...base.questions[0],
      id: `tree-q${i}`,
      finishedAt: i < done ? new Date(DEC_20 - 60_000).toISOString() : null,
    }));
    return { ...base, night: { ...base.night, id: nightId }, games, questions };
  }

  function renderTree() {
    freeze(DEC_20);
    const night = nightAt("board", DEC_20, 18);
    const tv = (snap: TVSnapshot) => tvFor("december", snap, night.revealedAt);
    const view = render(tv(treeSnapshot(night.snapshot, 3)));
    return { ...view, base: night.snapshot, tv };
  }

  it("follows the finished questions", async () => {
    const { rerender, base, tv } = renderTree();
    await waitFor(() => expect(world()).toHaveAttribute("data-world-tree", "15"));
    rerender(tv(treeSnapshot(base, 9)));
    await waitFor(() => expect(world()).toHaveAttribute("data-world-tree", "45"));
    rerender(tv(treeSnapshot(base, 20)));
    await waitFor(() => expect(world()).toHaveAttribute("data-world-tree", "100"));
  });

  it("undo (finishedAt cleared) does not lower data-world-tree; a new night resets it", async () => {
    const { rerender, base, tv } = renderTree();
    rerender(tv(treeSnapshot(base, 9)));
    await waitFor(() => expect(world()).toHaveAttribute("data-world-tree", "45"));
    rerender(tv(treeSnapshot(base, 8))); // the host undoes a reveal
    // Let the scene tick run, then check the tree held.
    rerender(tv(treeSnapshot(base, 8)));
    await new Promise((r) => setTimeout(r, 30));
    expect(world()).toHaveAttribute("data-world-tree", "45");
    // A new night starts from its own value, lower or not.
    rerender(tv(treeSnapshot(base, 2, "another-night")));
    await waitFor(() => expect(world()).toHaveAttribute("data-world-tree", "10"));
  });

  // Note: the question view is a new element after a theme switch. The
  // shared TVWorldLayer renders plain themes with no wrapper, so moving
  // between a world and a plain theme remounts the screens (October and
  // November behave the same). Only the world's own failure keeps identity
  // (the off-switch test above).
  it("switching december → house unmounts the world and leaves nothing of December behind", async () => {
    freeze(DEC_20);
    const night = nightAt("question", DEC_20, 18);
    const { rerender } = render(tvFor("december", night.snapshot, night.revealedAt));
    expect(screen.getByTestId("tv-question")).toHaveAttribute("data-stage-world", "december");
    rerender(tvFor("house", night.snapshot, night.revealedAt));
    expect(screen.queryByTestId("december-world")).toBeNull();
    expect(screen.queryByTestId("december-field")).toBeNull();
    expect(screen.queryByTestId("december-block")).toBeNull();
    expect(screen.getByTestId("tv-question")).not.toHaveAttribute("data-stage-world");
    expect(screen.getByText("New York City")).toBeInTheDocument();
  });

  it("registers the December panel", () => {
    const spec = tvWorldFor("december");
    expect(spec?.pack).toBe("december");
    expect(spec?.contentHeight).toBeCloseTo(680 / 900);
    expect(spec?.panel?.testId).toBe("december-panel");
    expect(spec?.panel?.inset).toEqual({ top: 36, side: 56, bottom: 24 });
    expect(spec?.panel?.style).toMatchObject({ background: "rgba(22,15,34,0.98)", borderRadius: 32 });
    expect(String(spec?.panel?.style.border)).toContain("rgba(247,237,223,0.10)");
    expect(spec?.panel?.style).not.toHaveProperty("backdropFilter");
  });
});
