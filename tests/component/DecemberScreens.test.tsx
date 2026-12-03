import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { ThemeProvider } from "@/components/system";
import { StageWorldContext } from "@/components/experience/StageWorld";
import { tvWorldFor } from "@/lib/experience/packs";

// One switch per override, so a test can make it throw and check the
// everyday screen takes its place.
const boom = vi.hoisted(() => ({ lobby: false, board: false, between: false, burst: false }));

vi.mock("@/components/experience/december/tv/DecemberScreens", async (importActual) => {
  const actual = await importActual<typeof import("@/components/experience/december/tv/DecemberScreens")>();
  const guard =
    <P extends object>(key: keyof typeof boom, C: (p: P) => ReactElement) =>
    (p: P) => {
      if (boom[key]) throw new Error(`boom ${key}`);
      return C(p);
    };
  return {
    ...actual,
    DecemberLobby: guard("lobby", actual.DecemberLobby),
    DecemberBoard: guard("board", actual.DecemberBoard),
    DecemberBetweenGames: guard("between", actual.DecemberBetweenGames),
  };
});

vi.mock("@/components/experience/december/tv/DecemberWinnerBurst", async (importActual) => {
  const actual = await importActual<typeof import("@/components/experience/december/tv/DecemberWinnerBurst")>();
  return {
    ...actual,
    DecemberWinnerBurst: () => {
      if (boom.burst) throw new Error("boom burst");
      return actual.DecemberWinnerBurst();
    },
  };
});

import { DecemberBetweenGames, DecemberBoard, DecemberLobby } from "@/components/experience/december/tv/DecemberScreens";
import { TVLobby } from "@/components/tv/TVLobby";
import { TVGrid } from "@/components/tv/TVGrid";
import { TVIntermission } from "@/components/tv/TVIntermission";
import { TVFinaleWinner } from "@/components/tv/TVFinaleWinner";
import { TVQuestion } from "@/components/tv/TVQuestion";
import { TVReveal } from "@/components/tv/TVReveal";
import {
  DEC,
  DEC_BETWEEN_LAYOUT,
  DEC_BOARD_LAYOUT,
  DEC_FLOOR_Y,
  DEC_LOBBY_LAYOUT,
  type Box,
} from "@/lib/experience/december/tvLook";

const DEC_2 = () => new Date("2026-12-02T20:00:00-06:00");
const DEC_27 = () => new Date("2026-12-27T20:00:00-06:00");
const JOIN = "https://tr1via.com/join?code=K9PR4M";
const NAME_24 = "Les Quizerables of Texas"; // 24 characters

const inDecember = (ui: ReactElement) => render(<ThemeProvider themeKey="december">{ui}</ThemeProvider>);
const inDecemberWorld = (ui: ReactElement) =>
  render(
    <ThemeProvider themeKey="december">
      <StageWorldContext.Provider value={tvWorldFor("december")}>{ui}</StageWorldContext.Provider>
    </ThemeProvider>,
  );

const LONG_TOPICS = [
  "Willie Nelson",
  "Geography of the Gulf Coast",
  "Christmas movies from the eighties",
  "Famous Texans",
  "Breakfast tacos",
  "The color Green",
  "Rodents",
  "Subway stations of the world",
].map((label, i) => ({ position: i + 1, label, name: label, color: null }));

/**
 * Every absolutely placed box on the 1600×680 stage ends above the block, and
 * every one-line (nowrap) text carries a width cap that keeps it inside the
 * panel it starts on (or the stage, off the panels). jsdom has no layout, so
 * the cap is what the test can check: text longer than it is cut, never
 * spilled past the panel edge.
 */
function expectAboveBlock(panels: readonly Box[] = []) {
  const stage = screen.getByTestId("december-fit-stage").firstElementChild as HTMLElement;
  const boxes = Array.from(stage.querySelectorAll<HTMLElement>("[style*='position: absolute']"));
  expect(boxes.length).toBeGreaterThan(5);
  for (const el of boxes) {
    const top = parseFloat(el.style.top);
    if (Number.isFinite(top)) expect(top).toBeLessThan(DEC_FLOOR_Y);
    const h = parseFloat(el.style.height);
    if (Number.isFinite(top) && Number.isFinite(h)) expect(top + h).toBeLessThanOrEqual(DEC_FLOOR_Y);
    const left = parseFloat(el.style.left);
    if (el.style.whiteSpace === "nowrap" && Number.isFinite(left) && Number.isFinite(top)) {
      const cap = parseFloat(el.style.width || el.style.maxWidth);
      expect(cap, `"${el.textContent}" has no width cap`).toBeGreaterThan(0);
      const home = panels.find((b) => left >= b.x && left < b.x + b.w && top >= b.y && top < b.y + b.h);
      const right = home ? home.x + home.w : 1600;
      expect(left + cap, `"${el.textContent}" runs past its panel`).toBeLessThanOrEqual(right);
    }
  }
}

/** True when any text in the stage is painted in the leader's gold. */
const goldShown = () =>
  Array.from(document.querySelectorAll<HTMLElement>("[style]")).some((el) => el.style.color === "rgb(255, 217, 138)");

afterEach(() => {
  boom.lobby = boom.board = boom.between = boom.burst = false;
  vi.restoreAllMocks();
});

describe("December lobby", () => {
  it("keeps the everyday content and test ids, with December's copy", () => {
    inDecember(
      <DecemberLobby
        venueName="SOUL FIRE PIZZA"
        roomCode="K9P·R4M"
        joinUrl={JOIN}
        inRoomCount={18}
        roster={["Ricky Bobby", "Ruby"]}
        topics={LONG_TOPICS.slice(0, 2) as never}
      />,
    );
    expect(screen.getByTestId("tv-lobby")).toBeTruthy();
    expect(screen.getByTestId("tv-lobby-room-code").textContent).toBe("K9P·R4M");
    expect(screen.getByTestId("tv-lobby-qr")).toBeTruthy();
    expect(screen.getByTestId("tv-lobby-roster").textContent).toContain("Ricky Bobby");
    expect(screen.getByTestId("tv-lobby-topics")).toBeTruthy();
    expect(screen.getByTestId("december-lobby-count").textContent).toBe("18");
    expect(screen.getAllByTestId("tv-lobby-topic").map((n) => n.textContent)).toEqual([
      "Willie Nelson",
      "Geography of the Gulf Coast",
    ]);
    expect(screen.getByText("Light the block")).toBeTruthy();
    expect(screen.getByText("Join on your phone. Your lights go up the moment you're in.")).toBeTruthy();
    expect(screen.queryByTestId("december-newyear-badge")).toBeNull();
    expect(document.body.textContent?.toLowerCase()).not.toMatch(/\bteams?\b/);
  });

  it("from Dec 26 shows no badge of its own: the world's sign under the QR is the one countdown", () => {
    // The wall clock reads Dec 27 (only Date is faked).
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(DEC_27());
    try {
      inDecember(<DecemberLobby roomCode="K9P·R4M" joinUrl={JOIN} />);
      expect(screen.queryByTestId("december-newyear-badge")).toBeNull();
      expect(document.body.textContent).not.toContain("Countdown to");
    } finally {
      vi.useRealTimers();
    }
  });

  it("fits above the block at 41 players, 24-character names and a long topics list", () => {
    inDecember(
      <DecemberLobby
        venueName="THE VERY LONG NAMED NEIGHBORHOOD ICEHOUSE AND GRILL"
        scheduledDate="SAT DEC 27"
        roomCode="K9P·R4M"
        joinUrl={JOIN}
        inRoomCount={41}
        roster={[NAME_24, ...Array.from({ length: 40 }, (_, i) => `Player ${i}`)]}
        topics={LONG_TOPICS as never}
      />,
    );
    expectAboveBlock([DEC_LOBBY_LAYOUT.panel]);
    // The topics wrap to at most two lines instead of running off the panel.
    const list = screen.getByTestId("december-lobby-topic-list");
    expect(list.style.webkitLineClamp || list.style.getPropertyValue("-webkit-line-clamp")).toBe("2");
    expect(list.style.overflow).toBe("hidden");
  });

  it("throwing override falls back to the everyday lobby", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    boom.lobby = true;
    inDecemberWorld(<TVLobby roomCode="K9P·R4M" joinUrl={JOIN} />);
    expect(screen.getByTestId("tv-lobby")).toBeTruthy();
    expect(screen.queryByText("Light the block")).toBeNull();
    expect(warn.mock.calls.some((c) => String(c[0]).includes('[theme] "december:lobby" switched off'))).toBe(true);
  });

  it("the December world routes the lobby to the December screen", () => {
    inDecemberWorld(<TVLobby roomCode="K9P·R4M" joinUrl={JOIN} />);
    expect(screen.getByText("Light the block")).toBeTruthy();
  });
});

describe("December board", () => {
  it("cells, host click, standings and the leader line", () => {
    const onCellClick = vi.fn();
    inDecember(
      <DecemberBoard
        categories={["Rodents", "Subway"]}
        values={[100, 200]}
        cells={[
          [
            { played: false, selected: true, value: 100 },
            { played: false, selected: false, value: 200, questionId: "q2" },
          ],
          [
            { played: true, selected: false, value: 100 },
            { played: false, selected: false, value: 200 },
          ],
        ]}
        leaders={[
          { rank: 1, name: "Coach K", score: 1450 },
          { rank: 2, name: NAME_24, score: 1210 },
        ]}
        boardLeft={21}
        onCellClick={onCellClick}
      />,
    );
    expect(screen.getByTestId("tv-grid")).toBeTruthy();
    expect(screen.getByTestId("tv-grid-cell-0-100")).toBeTruthy();
    fireEvent.click(screen.getByTestId("host-question-q2"));
    expect(onCellClick).toHaveBeenCalledWith("q2");
    const rows = screen.getAllByTestId(/^tv-grid-standing-\d+$/);
    expect(rows.map((r) => within(r).getByTestId("tv-grid-standing-name").textContent)).toEqual(["Coach K", NAME_24]);
    expect(screen.getByTestId("tv-grid-standings")).toBeTruthy();
    expect(screen.getByTestId("december-board-left").textContent).toBe("21 left");
    expect(screen.getByTestId("december-board-leader")).toBeTruthy();
    expect(document.body.innerHTML.toLowerCase()).not.toMatch(/#(5ee0ff|22d3ee|00e5ff|4dd0e1)/);
    expectAboveBlock([DEC_BOARD_LAYOUT.panel]);
  });

  it("a tie at the top gets no leader line", () => {
    inDecember(
      <DecemberBoard
        categories={["Rodents"]}
        values={[100]}
        leaders={[
          { rank: 1, name: "Coach K", score: 1450 },
          { rank: 1, name: "Ricky Bobby", score: 1450 },
        ]}
      />,
    );
    expect(screen.queryByTestId("december-board-leader")).toBeNull();
    // Gold means "the leader" on the block; a tie has none, so no gold row.
    expect(goldShown()).toBe(false);
  });

  it("one clear leader: the top standing is gold", () => {
    inDecember(
      <DecemberBoard
        categories={["Rodents"]}
        values={[100]}
        leaders={[
          { rank: 1, name: "Coach K", score: 1450 },
          { rank: 2, name: "Ricky Bobby", score: 1210 },
        ]}
      />,
    );
    expect(goldShown()).toBe(true);
  });

  it("throwing override falls back to the everyday board", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    boom.board = true;
    inDecemberWorld(<TVGrid categories={["Rodents"]} values={[100]} />);
    expect(screen.getByTestId("tv-grid")).toBeTruthy();
    expect(screen.queryByTestId("december-board-left")).toBeNull();
    expect(warn.mock.calls.some((c) => String(c[0]).includes('[theme] "december:board" switched off'))).toBe(true);
  });
});

describe("December between games", () => {
  it("standings rows, the QR and December's copy", () => {
    inDecember(
      <DecemberBetweenGames
        podium={[
          { rank: 1, name: "Coach K", score: 4820 },
          { rank: 2, name: "Ricky Bobby", score: 4310 },
          { rank: 3, name: "Hot Sauce", score: 3990 },
        ]}
        roomCode="K9P·R4M"
        joinUrl={JOIN}
        readyCount={12}
        totalCount={24}
        now={DEC_2}
      />,
    );
    expect(screen.getAllByTestId("tv-intermission-podium-row")).toHaveLength(3);
    expect(screen.getByTestId("tv-intermission-qr")).toBeTruthy();
    expect(screen.getByText("Game 2 lights up soon.")).toBeTruthy();
    expect(screen.getByTestId("december-intermission-ready").textContent).toBe("12 of 24 back in");
    expect(screen.getByTestId("december-intermission-room").textContent).toBe("tr1via.com · K9P·R4M");
    expect(screen.queryByTestId("december-newyear-badge")).toBeNull();
    expect(document.body.textContent?.toLowerCase()).not.toMatch(/\bteams?\b/);
  });

  it("fits above the block with six 24-character rows, stats and the New Year badge", () => {
    inDecember(
      <DecemberBetweenGames
        podium={Array.from({ length: 6 }, (_, i) => ({ rank: i + 1, name: NAME_24, score: 12840 - i }))}
        nightStats={[{ v: "12", l: "Questions" }] as never}
        roomCode="K9P·R4M"
        joinUrl={JOIN}
        readyCount={12}
        now={DEC_27}
      />,
    );
    expect(screen.getByTestId("december-newyear-badge").textContent).toBe("Countdown to 2027");
    expectAboveBlock([DEC_BETWEEN_LAYOUT.left, DEC_BETWEEN_LAYOUT.right]);
  });

  it("a tie at rank 1 gets no gold row (gold means one leader)", () => {
    inDecember(
      <DecemberBetweenGames
        podium={[
          { rank: 1, name: "Coach K", score: 4820 },
          { rank: 1, name: "Ricky Bobby", score: 4820 },
          { rank: 3, name: "Hot Sauce", score: 3990 },
        ]}
        roomCode="K9P·R4M"
        joinUrl={JOIN}
        now={DEC_2}
      />,
    );
    expect(goldShown()).toBe(false);
  });

  it("one clear leader: their row is gold", () => {
    inDecember(
      <DecemberBetweenGames
        podium={[
          { rank: 1, name: "Coach K", score: 4820 },
          { rank: 2, name: "Ricky Bobby", score: 4310 },
        ]}
        roomCode="K9P·R4M"
        joinUrl={JOIN}
        now={DEC_2}
      />,
    );
    expect(goldShown()).toBe(true);
  });

  it("the Game 2 title is capped to its 392 px column", () => {
    inDecember(<DecemberBetweenGames roomCode="K9P·R4M" joinUrl={JOIN} now={DEC_2} />);
    const title = screen.getByText("Game 2 lights up soon.");
    expect(parseFloat(title.style.maxWidth || title.style.width)).toBeLessThanOrEqual(392);
    expect(title.style.overflow).toBe("hidden");
    expectAboveBlock([DEC_BETWEEN_LAYOUT.left, DEC_BETWEEN_LAYOUT.right]);
  });

  it("throwing override falls back to the everyday screen", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    boom.between = true;
    inDecemberWorld(<TVIntermission roomCode="K9P·R4M" joinUrl={JOIN} />);
    expect(screen.getByTestId("tv-intermission")).toBeTruthy();
    expect(screen.queryByText("Game 2 lights up soon.")).toBeNull();
    expect(warn.mock.calls.some((c) => String(c[0]).includes('[theme] "december:between-games" switched off'))).toBe(
      true,
    );
  });
});

describe("December winner, question and reveal", () => {
  const winner = { name: NAME_24, score: 12840 } as never;

  it("winner keeps the night sky (no paper of its own) and shows the gold burst", () => {
    inDecemberWorld(<TVFinaleWinner winner={winner} />);
    const screenEl = screen.getByTestId("tv-finale-winner");
    expect(screenEl.style.background).toBe("transparent");
    expect(screen.getByTestId("december-winner-burst")).toBeTruthy();
    // The 24-character name shrinks to one line instead of the 220 px hero.
    const name = screen.getByTestId("tv-finale-winner-name").firstElementChild as HTMLElement;
    expect(parseFloat(name.style.fontSize)).toBeLessThan(220);
  });

  it("winner side cards wear the near-solid panel, so the moon and skyline do not show through", () => {
    inDecemberWorld(
      <TVFinaleWinner
        winner={winner}
        podium={[{ rank: 2, name: "The Quizzly Bear Brigade", score: 12110 }] as never}
        nightStats={[{ l: "PLAYERS", v: "41" }]}
      />,
    );
    const runnerUp = screen.getByText("The Quizzly Bear Brigade").closest("div[style*='border-radius: 14px']") as HTMLElement;
    const numbers = screen.getByText("THE NIGHT IN NUMBERS").closest("div[style*='border-radius: 14px']") as HTMLElement;
    for (const card of [runnerUp, numbers]) expect(card.style.background).toBe("rgba(22, 15, 34, 0.98)");
  });

  it("a failing burst switches off alone; the winner stays", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    boom.burst = true;
    inDecemberWorld(<TVFinaleWinner winner={winner} />);
    expect(screen.getByTestId("tv-finale-winner")).toBeTruthy();
    expect(screen.queryByTestId("december-winner-burst")).toBeNull();
    expect(warn.mock.calls.some((c) => String(c[0]).includes('[theme] "december:winner-burst" switched off'))).toBe(true);
  });

  it("question wears the December timer ring: warm, red at five seconds", () => {
    const { unmount } = inDecemberWorld(<TVQuestion seconds={14} category="Geography" question="Which state?" />);
    const ring = screen.getByTestId("december-timer");
    expect(ring.querySelectorAll("circle")[1].getAttribute("stroke")).toBe(DEC.warm);
    expect(screen.queryByTestId("november-timer")).toBeNull();
    unmount();
    inDecemberWorld(<TVQuestion seconds={4} category="Geography" question="Which state?" />);
    expect(screen.getByTestId("december-timer").querySelectorAll("circle")[1].getAttribute("stroke")).toBe(DEC.red);
  });

  it("reveal narrows the fastest list's number column on the December panel", () => {
    inDecemberWorld(<TVReveal fastestFive={[{ name: NAME_24, t: "1.2s" }] as never} />);
    const row = screen.getByTestId("tv-reveal-fastest-name").parentElement as HTMLElement;
    expect(row.style.gridTemplateColumns).toBe("30px minmax(0, 1fr) auto");
  });
});
