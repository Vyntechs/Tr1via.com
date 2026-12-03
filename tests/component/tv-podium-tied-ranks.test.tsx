// A tie in the standings shares a rank (lib/game/rankScores: 1, 2, 3, 3).
// The winner's runners-up rail and the between-games podium must still give
// every row its own React key: with key={rank}, two players tied for third
// raised React's "two children with the same key" error on the TV and the
// host's TV preview (found by tests/e2e/december-night.spec.ts).

import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { TVFinaleWinner } from "@/components/tv/TVFinaleWinner";
import { TVIntermission } from "@/components/tv/TVIntermission";

afterEach(() => {
  vi.restoreAllMocks();
});

function duplicateKeyErrors(spy: ReturnType<typeof vi.spyOn>) {
  return spy.mock.calls.filter((args: unknown[]) => String(args[0]).includes("same key"));
}

describe("tied ranks on the TV podiums", () => {
  it("the winner's runners-up rail renders two players tied for third, each once, with no key error", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <TVFinaleWinner
        themeKey="house"
        winner={{ name: "Alex", score: 900 }}
        podium={[
          { rank: 3, name: "Brooke", score: 500 },
          { rank: 3, name: "Casey", score: 500 },
        ]}
      />,
    );
    expect(screen.getAllByText("Brooke")).toHaveLength(1);
    expect(screen.getAllByText("Casey")).toHaveLength(1);
    expect(duplicateKeyErrors(spy)).toEqual([]);
  });

  it("the between-games podium renders a tie for second, each once, with no key error", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <TVIntermission
        themeKey="house"
        roomCode="K9PR4M"
        joinUrl="https://tr1via.com/join?code=K9PR4M"
        podium={[
          { rank: 1, name: "Alex", score: 900 },
          { rank: 2, name: "Brooke", score: 500 },
          { rank: 2, name: "Casey", score: 500 },
        ]}
      />,
    );
    expect(screen.getAllByText("Brooke")).toHaveLength(1);
    expect(screen.getAllByText("Casey")).toHaveLength(1);
    expect(duplicateKeyErrors(spy)).toEqual([]);
  });
});
