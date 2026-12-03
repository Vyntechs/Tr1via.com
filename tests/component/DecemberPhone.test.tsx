// December · "your strand" and the night street on the player's phone: only on
// December nights, in the right mood per screen, never on any other theme,
// never a download, and a throw in either layer never blanks a phone.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";

// Throw seams: the strand's drawing and the field's rule each call one pure
// function; a flag makes it throw for the crash-guard tests.
const boom = vi.hoisted(() => ({ strand: false, field: false }));
vi.mock("@/lib/experience/december/phone", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/experience/december/phone")>();
  return {
    ...real,
    strandLayout: (...a: Parameters<typeof real.strandLayout>) => {
      if (boom.strand) throw new Error("boom in the strand");
      return real.strandLayout(...a);
    },
    phoneFieldCss: (...a: Parameters<typeof real.phoneFieldCss>) => {
      if (boom.field) throw new Error("boom in the field");
      return real.phoneFieldCss(...a);
    },
  };
});

import { ThemeProvider } from "@/components/system";
import {
  PlayerBetweenGames,
  PlayerFinaleView,
  PlayerJoin,
  PlayerJoinGame2,
  PlayerLobby,
  PlayerLocked,
  PlayerQuestion,
  PlayerRecap,
  PlayerRevealCorrect,
  PlayerRevealWrong,
  PlayerWinnerCard,
} from "@/components/player";
import { PhoneScreen } from "@/components/shells/PhoneScreen";
import { useEffect, useRef } from "react";
import { YourStrand } from "@/components/experience/december/YourStrand";
import type { ThemeKey } from "@/lib/theme/tokens";

const wrap = (themeKey: ThemeKey, node: ReactNode) => render(<ThemeProvider themeKey={themeKey}>{node}</ThemeProvider>);
const strand = () => screen.getByTestId("your-strand");
const mood = () => strand().getAttribute("data-strand-mood");

function setReducedMotion(on: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (q: string) => ({
      matches: on && q.includes("reduce"),
      media: q,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
    }),
  });
}

const won = (
  <PlayerFinaleView won rank={1} score={2940} correct={14} answered={20} fastestMs={1800} longestStreak={5} winner={{ name: "Maya", score: 2940 }} />
);

beforeEach(() => {
  boom.strand = false;
  boom.field = false;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("your strand (December phones)", () => {
  it("lobby: the house with your strand on the roof arrives, with the lobby lines", () => {
    wrap("december", <PlayerLobby playerName="Maya" inRoomCount={3} />);
    expect(mood()).toBe("arrive");
    expect(strand().getAttribute("data-strand-variant")).toBe("house");
    expect(screen.getByText("Your lights are up on the block.")).toBeInTheDocument();
    expect(screen.getByText("Find your name on the block.")).toBeInTheDocument();
    expect(screen.getByTestId("player-lobby").getAttribute("data-block-sky")).toBe("dusk");
  });

  it("question unpicked waits; a confirmed pick lights it", () => {
    const { unmount } = wrap("december", <PlayerQuestion seconds={12} />);
    expect(mood()).toBe("waiting");
    expect(screen.getByTestId("player-question").getAttribute("data-block-sky")).toBe("night");
    unmount();
    wrap("december", <PlayerQuestion seconds={12} pick={{ chosenSlot: 2, sendState: "locked", msToLock: 2000 }} />);
    expect(mood()).toBe("lit");
  });

  it("locked: lit, with the locked line", () => {
    wrap("december", <PlayerLocked chosenSlot={2} seconds={9} />);
    expect(mood()).toBe("lit");
    expect(screen.getByText("Your lights are on.")).toBeInTheDocument();
  });

  it("a refused answer hides the strand (its room goes to Try again)", () => {
    wrap("december", <PlayerLocked chosenSlot={2} seconds={9} sendState="rejected" onRetry={() => {}} />);
    expect(screen.queryByTestId("your-strand")).toBeNull();
    expect(screen.getByTestId("player-locked")).toBeInTheDocument();
  });

  it("correct: blaze, the green screen stays", () => {
    wrap("december", <PlayerRevealCorrect />);
    expect(mood()).toBe("blaze");
    expect(screen.getByText("Your strand is chasing on the TV.")).toBeInTheDocument();
    expect(screen.getByTestId("player-reveal-correct").getAttribute("data-block-sky")).toBeNull();
  });

  it("wrong: smoke; no answer: toppled", () => {
    const { unmount } = wrap("december", <PlayerRevealWrong chosenSlot={1} />);
    expect(mood()).toBe("smoke");
    expect(screen.getByText("A bulb blew. Swap it next question.")).toBeInTheDocument();
    unmount();
    wrap("december", <PlayerRevealWrong chosenSlot={null} />);
    expect(mood()).toBe("toppled");
    expect(screen.getByText("Plug in next question.")).toBeInTheDocument();
  });

  it("between games: lit under the deep sky", () => {
    wrap("december", <PlayerBetweenGames playerName="You" top={[]} you={null} />);
    expect(mood()).toBe("lit");
    expect(screen.getByText("Game 2 lights up soon.")).toBeInTheDocument();
    expect(screen.getByTestId("player-between-games").getAttribute("data-block-sky")).toBe("deep");
  });

  it("finale winner: blaze in gold plus the won line", () => {
    wrap("december", won);
    expect(mood()).toBe("blaze");
    expect(strand().getAttribute("data-strand-winner")).toBe("true");
    expect(screen.getByText("Your house is the brightest on the block.")).toBeInTheDocument();
  });

  it("finale, not the winner: a lit strand on the plain layout", () => {
    wrap("december", <PlayerFinaleView won={false} rank={7} score={1} correct={1} answered={1} fastestMs={null} longestStreak={0} winner={{ name: "Linda", score: 2 }} />);
    expect(mood()).toBe("lit");
    expect(screen.queryByText("Your house is the brightest on the block.")).toBeNull();
  });

  it("the saved winner card carries the strand", () => {
    wrap("december", <PlayerWinnerCard />);
    expect(mood()).toBe("blaze");
    expect(screen.getByText("Your house is the brightest on the block.")).toBeInTheDocument();
  });

  it("join, join game 2 and recap sit on the night street", () => {
    const cases: [ReactNode, string, string][] = [
      [<PlayerJoin key="j" />, "player-join", "dusk"],
      [<PlayerJoinGame2 key="j2" />, "player-join-game2", "deep"],
      [<PlayerRecap key="r" />, "player-recap", "deep"],
    ];
    for (const [node, id, sky] of cases) {
      const { unmount } = wrap("december", node);
      expect(screen.getByTestId(id).getAttribute("data-block-sky")).toBe(sky);
      unmount();
    }
  });

  it("house, november and october get no strand and no night street; november keeps its turkey", () => {
    const { unmount } = wrap("december", <PlayerRevealWrong chosenSlot={1} />);
    expect(screen.getByTestId("your-strand")).toBeInTheDocument();
    unmount();
    for (const k of ["house", "november", "october"] as ThemeKey[]) {
      const r = wrap(k, <PlayerRevealWrong chosenSlot={1} />);
      expect(screen.queryByTestId("your-strand")).toBeNull();
      expect(screen.getByTestId("player-reveal-wrong").getAttribute("data-block-sky")).toBeNull();
      if (k === "november") expect(screen.getByTestId("your-turkey")).toBeInTheDocument();
      r.unmount();
    }
  });

  it("no fetch, no Image, no <img>, no downloaded url() on any December screen", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const RealImage = globalThis.Image;
    const imageSpy = vi.fn();
    vi.stubGlobal(
      "Image",
      class extends RealImage {
        constructor(...a: ConstructorParameters<typeof Image>) {
          super(...a);
          imageSpy();
        }
      },
    );
    const nodes: ReactNode[] = [
      <PlayerJoin key="1" />,
      <PlayerLobby key="2" />,
      <PlayerQuestion key="3" seconds={9} />,
      <PlayerLocked key="4" chosenSlot={1} />,
      <PlayerRevealCorrect key="5" />,
      <PlayerRevealWrong key="6" chosenSlot={1} />,
      <PlayerRevealWrong key="7" chosenSlot={null} />,
      <PlayerBetweenGames key="8" />,
      <PlayerJoinGame2 key="9" />,
      won,
      <PlayerWinnerCard key="10" />,
      <PlayerRecap key="11" />,
    ];
    let strands = 0;
    for (const n of nodes) {
      const { container, unmount } = wrap("december", n);
      // Let the street's own chunk load and paint before looking.
      const sky = container.querySelector("[data-block-sky]")?.getAttribute("data-block-sky");
      if (sky) await waitFor(() => expect(document.head.innerHTML).toContain(`[data-block-sky="${sky}"]`));
      strands += container.querySelectorAll('[data-testid="your-strand"]').length;
      expect(container.querySelectorAll("img").length).toBe(0);
      // Inline pictures are fine (their own insides hold url(#id) refs): drop them first.
      const html = (container.innerHTML + document.head.innerHTML).replace(/data:[^"&]*/g, "data:");
      expect(html).not.toContain("/themes/");
      for (const m of html.matchAll(/url\((?:&quot;|["'])?([^"')&]*)/g)) expect(m[1].startsWith("data:") || m[1].startsWith("#"), m[0]).toBe(true);
      unmount();
    }
    expect(strands).toBeGreaterThanOrEqual(8);
    // The field rule is in the page (so the night street is really painted).
    expect(document.head.innerHTML).toContain('[data-block-sky="');
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(imageSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("strand fits at 375x667: the drawn box is inside the screen", () => {
    setReducedMotion(false);
    for (const n of [<PlayerLobby key="l" />, <PlayerQuestion key="q" seconds={9} />, <PlayerRevealCorrect key="c" />, <PlayerBetweenGames key="b" />, won]) {
      const { unmount } = wrap("december", n);
      const w = parseFloat(strand().style.width);
      const h = parseFloat(strand().style.height);
      expect(w).toBeGreaterThan(0);
      expect(w).toBeLessThanOrEqual(375 - 32);
      expect(h).toBeLessThanOrEqual(120);
      unmount();
    }
  });

  it("reduced motion: a still strand (no animation class)", () => {
    setReducedMotion(false);
    const a = wrap("december", <YourStrand mood="blaze" width={200} />);
    expect(a.container.querySelectorAll("[class*='tr1via-dec-strand-anim']").length).toBeGreaterThan(0);
    a.unmount();
    setReducedMotion(true);
    const b = wrap("december", <YourStrand mood="blaze" width={200} />);
    expect(b.container.querySelector("[data-testid='your-strand']")).not.toBeNull();
    expect(b.container.querySelectorAll("[class*='tr1via-dec-strand-anim']").length).toBe(0);
    b.unmount();
    setReducedMotion(false);
  });
});

describe("December phone crash guards", () => {
  it("throwing strand -> the question screen still renders the answer buttons", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    boom.strand = true;
    wrap("december", <PlayerQuestion seconds={9} onTap={() => {}} />);
    for (const s of [1, 2, 3, 4]) expect(screen.getByTestId(`player-answer-${s}`)).toBeInTheDocument();
    expect(screen.queryByTestId("your-strand")).toBeNull();
    expect(warn.mock.calls.some((c) => String(c[0]).includes('[theme] "december:your-strand"'))).toBe(true);
  });

  it("throwing phone field -> everyday background, the screen still renders", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    boom.field = true;
    wrap("december", <PlayerRevealWrong chosenSlot={1} />);
    // The field is its own chunk: it throws once it has loaded.
    await waitFor(() => expect(screen.getByTestId("player-reveal-wrong").getAttribute("data-block-sky")).toBeNull());
    expect(screen.getByTestId("player-reveal-wrong")).toBeInTheDocument();
    expect(screen.getByText("THE ANSWER WAS")).toBeInTheDocument();
    expect(warn.mock.calls.some((c) => String(c[0]).includes('[theme] "december:phone-field"'))).toBe(true);
  });

  it("a failed phone field never remounts the screen: mounts stay at 1 and the input keeps focus and value", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    boom.field = true;
    let mounts = 0;
    function Probe() {
      const seen = useRef(false);
      useEffect(() => {
        if (!seen.current) {
          seen.current = true;
          mounts += 1;
        }
      }, []);
      return <input data-testid="name-input" defaultValue="" />;
    }
    wrap(
      "december",
      <PhoneScreen blockSky="night" data-testid="probe-screen">
        <Probe />
      </PhoneScreen>,
    );
    const input = screen.getByTestId("name-input") as HTMLInputElement;
    input.focus();
    fireEvent.change(input, { target: { value: "Ada" } });
    await waitFor(() => expect(screen.getByTestId("probe-screen").getAttribute("data-block-sky")).toBeNull());
    expect(mounts).toBe(1);
    const after = screen.getByTestId("name-input") as HTMLInputElement;
    expect(after).toBe(input);
    expect(document.activeElement).toBe(input);
    expect(after.value).toBe("Ada");
  });
});
