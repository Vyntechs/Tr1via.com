// TVStage draws its quiet panel and decides its reveal scrim from the
// world's own spec (world.panel), not from which month it is.
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { ThemeProvider } from "@/components/system";
import { TVStage } from "@/components/shells/TVStage";
import { StageWorldContext } from "@/components/experience/StageWorld";
import { tvWorldFor, type TVWorldSpec } from "@/lib/experience/packs";

function stage(spec: TVWorldSpec | null, page?: "reveal") {
  return render(
    <ThemeProvider themeKey="november">
      <StageWorldContext.Provider value={spec}>
        <TVStage data-testid="stage" page={page} weather={false}>
          <span>inside</span>
        </TVStage>
      </StageWorldContext.Provider>
    </ThemeProvider>,
  );
}

describe("TVStage world panel", () => {
  it("November's spec draws its panel and pads the stage", () => {
    stage(tvWorldFor("november"));
    expect(screen.getByTestId("november-panel")).toBeTruthy();
    expect(screen.getByTestId("stage").style.padding).toBe("36px 56px 24px");
  });

  it("October has no panel and keeps the dark reveal scrim", () => {
    stage(tvWorldFor("october"), "reveal");
    expect(screen.queryByTestId("november-panel")).toBeNull();
    expect(screen.getByTestId("stage").style.background).toBe("rgba(18, 10, 6, 0.72)");
  });

  it("any spec with a panel renders it", () => {
    const base = tvWorldFor("october")!;
    stage({
      ...base,
      panel: { inset: { top: 10, side: 20, bottom: 30 }, style: { background: "red" }, testId: "x-panel" },
    });
    expect(screen.getByTestId("x-panel")).toBeTruthy();
    expect(screen.getByTestId("stage").style.padding).toBe("10px 20px 30px");
  });
});
