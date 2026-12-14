// HostDashboard — the headliner card must tell the truth: the THEME label
// reflects the live resolved theme (not a hardcoded month), and the date
// eyebrow only says "TONIGHT" when the night is actually today.

import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { HostDashboard, type HostDashboardTonight } from "@/components/host/HostDashboard";

afterEach(cleanup);

function tonight(overrides: Partial<HostDashboardTonight> = {}): HostDashboardTonight {
  return {
    nightId: "n1",
    venue: "Soul Fire Pizza",
    date: "Wed Jun 3",
    dateLong: "Wednesday night",
    roomCode: "3MJKJR",
    themeKey: "june",
    status: "setup",
    isToday: true,
    ...overrides,
  };
}

describe("HostDashboard headliner truthfulness", () => {
  it("does not offer a separate private-controller route", () => {
    render(
      <HostDashboard
        themeKey="june"
        tonight={tonight({ status: "live" })}
      />,
    );

    expect(screen.queryByRole("link", { name: /private phone controls/i })).toBeNull();
  });

  it("shows the live resolved theme name, not a hardcoded one", () => {
    render(<HostDashboard themeKey="june" tonight={tonight()} />);
    expect(screen.getByText("June · Summer")).toBeDefined();
    expect(screen.queryByText("May · Storm")).toBeNull();
  });

  it("reflects whatever theme is actually rendering", () => {
    render(<HostDashboard themeKey="october" tonight={tonight({ themeKey: "october" })} />);
    expect(screen.getByText("October · Halloween")).toBeDefined();
  });

  it("says TONIGHT only when the night is actually today", () => {
    render(<HostDashboard themeKey="june" tonight={tonight({ date: "Wed Jun 3", isToday: true })} />);
    expect(screen.getByText("TONIGHT · WED JUN 3")).toBeDefined();
  });

  it("drops the false TONIGHT for a past-dated leftover night", () => {
    render(
      <HostDashboard
        themeKey="june"
        tonight={tonight({ date: "Sun May 31", isToday: false })}
      />,
    );
    // The honest date is shown without claiming it's tonight.
    expect(screen.getByText("SUN MAY 31")).toBeDefined();
    expect(screen.queryByText(/^TONIGHT ·/)).toBeNull();
  });
});

describe("HostDashboard still-in-setup section", () => {
  const setupNight = {
    nightId: "abc",
    date: "Wed Jun 4",
    venue: "Soul Fire Pizza",
    cats: ["Music"],
  };

  it("links each in-setup night to its (writable) setup page", () => {
    render(
      <HostDashboard themeKey="june" tonight={tonight()} inSetup={[setupNight]} />,
    );
    expect(screen.getByText("STILL IN SETUP")).toBeDefined();
    // The href is a hand-built template string — lock it so a route rename
    // can't silently strand the host with no way back into a half-built game.
    const link = screen.getByText("Continue setup →").closest("a");
    expect(link?.getAttribute("href")).toBe("/host/setup/abc");
  });

  it("hides the section entirely when there are no in-setup nights", () => {
    render(<HostDashboard themeKey="june" tonight={tonight()} inSetup={[]} />);
    expect(screen.queryByText("STILL IN SETUP")).toBeNull();
  });
});

describe("HostDashboard past nights", () => {
  const past = (id: string, over: Record<string, unknown> = {}) => ({
    nightId: id,
    date: "Wed Dec 2",
    venue: "Soul Fire Pizza",
    topicsByGame: [["Birds", "Cheese"], ["Rivers"]] as [string[], string[]],
    players: 11,
    ...over,
  });

  it("each past row is a link to that night, named by date and venue", () => {
    render(<HostDashboard themeKey="house" previousGames={[past("n-old")]} />);
    const link = screen.getByRole("link", { name: /^Wed Dec 2\s*Soul Fire Pizza/ });
    expect(link.getAttribute("data-testid")).toBe("past-night-n-old");
    expect(link.getAttribute("href")).toBe("/host/nights/n-old");
  });

  it("shows each game's topics on its own labelled line", () => {
    render(<HostDashboard themeKey="house" previousGames={[past("n-old")]} />);
    const row = screen.getByTestId("past-night-n-old");
    expect(row.textContent).toContain("Game 1");
    expect(row.textContent).toContain("Birds · Cheese");
    expect(row.textContent).toContain("Game 2");
    expect(row.textContent).toContain("Rivers");
  });

  it("a game with no topics says so", () => {
    render(
      <HostDashboard
        themeKey="house"
        previousGames={[past("n-old", { topicsByGame: [["Birds"], []] })]}
      />,
    );
    expect(screen.getByTestId("past-night-n-old").textContent).toContain("No topics");
  });

  it("offers every night when more exist than are shown", () => {
    render(<HostDashboard themeKey="house" previousGames={[past("a")]} pastNightTotal={29} />);
    const link = screen.getByTestId("host-all-nights-link");
    expect(link.textContent).toBe("See all 29 nights");
    expect(link.getAttribute("href")).toBe("/host/nights");
  });

  it("has no see-all link beside \"No nights yet\" (total counts only a live headliner)", () => {
    render(<HostDashboard themeKey="house" previousGames={[]} pastNightTotal={1} />);
    expect(screen.queryByTestId("host-all-nights-link")).toBeNull();
  });

  it("offers 'See all 9 nights' when 8 rows are shown and 9 exist", () => {
    const rows = Array.from({ length: 8 }, (_, i) => past(`n${i}`));
    render(<HostDashboard themeKey="house" previousGames={rows} pastNightTotal={9} />);
    expect(screen.getByTestId("host-all-nights-link").textContent).toBe("See all 9 nights");
  });

  it("has no see-all link when 3 rows are shown and 3 exist", () => {
    const rows = Array.from({ length: 3 }, (_, i) => past(`n${i}`));
    render(<HostDashboard themeKey="house" previousGames={rows} pastNightTotal={3} />);
    expect(screen.queryByTestId("host-all-nights-link")).toBeNull();
  });

  it("links to Topics you've used whenever there is a past night", () => {
    render(<HostDashboard themeKey="house" previousGames={[past("a")]} pastNightTotal={1} />);
    const link = screen.getByTestId("host-topics-link");
    expect(link.textContent).toBe("Topics you've used");
    expect(link.getAttribute("href")).toBe("/host/topics");
    expect(link.style.minHeight).toBe("44px");
    expect(screen.queryByTestId("host-all-nights-link")).toBeNull();
  });

  it("shows both links when more nights exist than are shown", () => {
    render(<HostDashboard themeKey="house" previousGames={[past("a")]} pastNightTotal={29} />);
    expect(screen.getByTestId("host-topics-link")).toBeDefined();
    expect(screen.getByTestId("host-all-nights-link")).toBeDefined();
  });

  it("has no topics link with no past nights", () => {
    render(<HostDashboard themeKey="house" previousGames={[]} />);
    expect(screen.queryByTestId("host-topics-link")).toBeNull();
  });

  it("has no see-all link when every night is already shown", () => {
    render(<HostDashboard themeKey="house" previousGames={[past("a")]} pastNightTotal={1} />);
    expect(screen.queryByTestId("host-all-nights-link")).toBeNull();
  });
});

describe("HostDashboard lifetime label", () => {
  it("shows nights and questions when both are known", () => {
    render(<HostDashboard themeKey="house" lifetime={{ nights: 12, questions: 1234 }} />);
    expect(screen.getByText(/12 NIGHTS · 1,234 QUESTIONS/)).toBeDefined();
  });

  it("shows only nights when the question count is unknown", () => {
    render(<HostDashboard themeKey="house" lifetime={{ nights: 12, questions: null }} />);
    expect(screen.getByText("12 NIGHTS")).toBeDefined();
    expect(screen.queryByText(/QUESTIONS/)).toBeNull();
  });
});

describe("HostDashboard with no night in progress", () => {
  it("shows her own venue and no demo placeholders", () => {
    render(
      <HostDashboard
        themeKey="june"
        tonight={null}
        defaultVenue="Heather's Tavern"
        previousGames={[]}
        lifetime={{ nights: 3, questions: 252 }}
      />,
    );
    expect(screen.getByText("YOUR NEXT NIGHT")).toBeDefined();
    expect(screen.getByText("Heather's Tavern")).toBeDefined();
    expect(screen.queryByText(/Soul Fire Pizza/)).toBeNull();
    expect(screen.queryByText(/MAY 27/)).toBeNull();
    expect(screen.queryByText(/PR4M/)).toBeNull();
    expect(screen.queryByText("GAME CODE")).toBeNull();
    expect(screen.getByText(/Set up tonight's games/)).toBeDefined();
  });

  it("shows the game code only when a night exists", () => {
    render(<HostDashboard themeKey="june" tonight={tonight()} />);
    expect(screen.getByText("GAME CODE")).toBeDefined();
  });

  it("says 1 NIGHT, not 1 NIGHTS", () => {
    render(
      <HostDashboard themeKey="june" tonight={null} previousGames={[]} lifetime={{ nights: 1, questions: 84 }} />,
    );
    expect(screen.getByText("1 NIGHT · 84 QUESTIONS")).toBeDefined();
  });
});
