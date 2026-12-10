import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { HostPastNight } from "@/components/host/HostPastNight";
import type { PastNight, PastNightGame } from "@/lib/host/loadPastNight";

afterEach(cleanup);

function game(gameNo: 1 | 2, topics = 6): PastNightGame {
  return {
    gameNo,
    standings: [],
    topics: Array.from({ length: topics }, (_, i) => ({
      id: `g${gameNo}t${i}`,
      name: `Topic ${gameNo}-${i + 1}`,
      questions: [
        { id: `q${gameNo}${i}a`, pointValue: 100, prompt: `Prompt ${gameNo}-${i}`, options: ["Red", "Green", "Blue", "Gold"], correctIndex: 2, imageUrl: null },
      ],
    })),
  };
}

function night(over: Partial<PastNight> = {}): PastNight {
  return { nightId: "N", venue: "Soul Fire", playedDay: "Wed Dec 2", playerCount: 17, games: [game(1), game(2)], ...over };
}

describe("HostPastNight", () => {
  it("shows both games, 12 topics, the day and player count", () => {
    render(<HostPastNight night={night()} themeKey="june" />);
    expect(screen.getByRole("heading", { level: 1, name: "Soul Fire" })).toBeDefined();
    expect(screen.getByText("Wed Dec 2 · 17 players")).toBeDefined();
    expect(screen.getByRole("heading", { name: "Game 1" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Game 2" })).toBeDefined();
    expect(document.querySelectorAll("details")).toHaveLength(12);
    expect(screen.getByText("Topic 2-6")).toBeDefined();
  });

  it("marks the correct option and links back to /host", () => {
    render(<HostPastNight night={night()} themeKey="june" />);
    const correct = document.querySelectorAll('[data-correct="true"]');
    expect(correct).toHaveLength(12);
    expect(correct[0].textContent).toContain("Blue");
    expect(correct[0].textContent).toContain("Answer: ");
    expect(correct[0].textContent).toContain("Answer: Blue");
    const back = screen.getByRole("link", { name: /Back to your nights/ });
    expect(back.getAttribute("href")).toBe("/host");
  });

  it("puts a decorative chevron in every topic summary", () => {
    render(<HostPastNight night={night()} themeKey="june" />);
    const chevrons = screen.getAllByTestId("topic-chevron");
    expect(chevrons).toHaveLength(12);
    expect(chevrons[0].getAttribute("aria-hidden")).toBe("true");
    expect(chevrons[0].closest("summary")).not.toBeNull();
  });

  it("has no button; only the back link and summaries are interactive", () => {
    render(<HostPastNight night={night()} themeKey="june" />);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(document.querySelectorAll("form, input, select")).toHaveLength(0);
  });

  it("shows the top-3 line only for a game that has standings", () => {
    const n = night();
    n.games[0].standings = [
      { displayName: "Bo", score: 4200 },
      { displayName: "Cy", score: 300 },
      { displayName: "Ann", score: 100 },
    ];
    render(<HostPastNight night={n} themeKey="june" />);
    const line = screen.getByTestId("standings-1");
    expect(line.textContent).toBe("1st Bo 4,200 · 2nd Cy 300 · 3rd Ann 100");
    expect(screen.queryByTestId("standings-2")).toBeNull();
  });

  it("says so when a game has no topics or a topic has no questions", () => {
    const n = night();
    n.games[1].topics = [];
    n.games[0].topics = [{ id: "t", name: "Empty", questions: [] }];
    render(<HostPastNight night={n} themeKey="june" />);
    expect(screen.getByText("No topics were built for this game.")).toBeDefined();
    expect(screen.getByText("No questions were picked for this topic.")).toBeDefined();
  });

  it("uses singular for one player", () => {
    render(<HostPastNight night={night({ playerCount: 1 })} themeKey="june" />);
    expect(screen.getByText("Wed Dec 2 · 1 player")).toBeDefined();
  });

  it("shows the way back to the live console only when consolePath is given", () => {
    const { unmount } = render(<HostPastNight night={night()} themeKey="june" />);
    expect(screen.queryByText(/This night just ended/)).toBeNull();
    expect(screen.queryByRole("link", { name: "Back to the live console" })).toBeNull();
    unmount();
    render(<HostPastNight night={night()} themeKey="june" consolePath="/host/live/N" />);
    expect(
      screen.getByText("This night just ended. To undo the last step or close the night, go back to the live console."),
    ).toBeDefined();
    expect(screen.getByRole("link", { name: "Back to the live console" }).getAttribute("href")).toBe("/host/live/N");
  });
});
