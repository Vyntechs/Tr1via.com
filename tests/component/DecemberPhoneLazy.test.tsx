// Phones of other months load no December art: PhoneScreen never imports the
// art module, and the December field (sky + skyline) is its own chunk, asked
// for only when a December screen shows it.

import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";

// Record when each module is first evaluated (a factory runs on first import).
const loaded = vi.hoisted(() => ({ art: false, field: false }));
vi.mock("@/components/experience/december/art", async (importOriginal) => {
  loaded.art = true;
  return importOriginal();
});
vi.mock("@/components/experience/december/PhoneField", async (importOriginal) => {
  loaded.field = true;
  return importOriginal();
});

import { ThemeProvider } from "@/components/system";
import { PhoneScreen } from "@/components/shells/PhoneScreen";
import { PlayerRevealWrong } from "@/components/player";
import type { ThemeKey } from "@/lib/theme/tokens";

describe("December field is code-split", () => {
  it("importing PhoneScreen (and the player screens) loads no December art", () => {
    expect(loaded.art).toBe(false);
    expect(loaded.field).toBe(false);
  });

  it("other months render no field and never ask for its chunk", async () => {
    for (const k of ["house", "october", "november"] as ThemeKey[]) {
      const { unmount } = render(
        <ThemeProvider themeKey={k}>
          <PhoneScreen data-testid="s" blockSky="night">
            <span>hi</span>
          </PhoneScreen>
        </ThemeProvider>,
      );
      expect(screen.getByTestId("s").getAttribute("data-block-sky")).toBeNull();
      await new Promise((r) => setTimeout(r, 20));
      unmount();
    }
    expect(loaded.field).toBe(false);
    expect(loaded.art).toBe(false);
    expect(document.head.innerHTML).not.toContain("data-block-sky");
  });

  it("a December phone paints the field once the chunk resolves", async () => {
    render(
      <ThemeProvider themeKey="december">
        <PlayerRevealWrong chosenSlot={1} />
      </ThemeProvider>,
    );
    // The screen is there at once, on the plain December paper.
    expect(screen.getByTestId("player-reveal-wrong").getAttribute("data-block-sky")).toBe("night");
    expect(screen.getByText("THE ANSWER WAS")).toBeInTheDocument();
    await waitFor(() => expect(document.head.innerHTML).toContain('[data-block-sky="night"]'));
    expect(loaded.field).toBe(true);
    expect(loaded.art).toBe(true);
    expect(document.head.innerHTML).toContain("data:image/svg+xml");
  });
});
