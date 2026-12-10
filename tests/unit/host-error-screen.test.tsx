import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import HostError from "@/app/host/error";
import { ThemeProvider } from "@/components/system";

// The host layout supplies the theme above the error screen.
const renderScreen = (ui: React.ReactElement) =>
  render(<ThemeProvider themeKey="house">{ui}</ThemeProvider>);

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({
      matches: false, media: "", onchange: null,
      addListener: vi.fn(), removeListener: vi.fn(),
      addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
    })),
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("host error screen", () => {
  it("says what happened in plain words, with a way to retry and a way home", () => {
    const err = Object.assign(new Error("boom-secret"), { digest: "digest-secret" });
    renderScreen(<HostError error={err} reset={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "We couldn't load this page" })).toBeDefined();
    expect(
      screen.getByText(
        "Your games and questions are safe. We had trouble reaching them just now. Try again, and if it keeps happening, text Brandon.",
      ),
    ).toBeDefined();
    expect(screen.getByRole("button", { name: "Try again" })).toBeDefined();
    expect(screen.getByRole("link", { name: "Back to home" }).getAttribute("href")).toBe("/host");
    expect(screen.getByRole("alert")).toBeDefined();
  });

  it("Try again calls reset once", () => {
    const reset = vi.fn();
    renderScreen(<HostError error={new Error("x")} reset={reset} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it("Try again calls unstable_retry, not reset, when Next provides it", () => {
    const reset = vi.fn();
    const unstable_retry = vi.fn();
    renderScreen(<HostError error={new Error("x")} reset={reset} unstable_retry={unstable_retry} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(unstable_retry).toHaveBeenCalledTimes(1);
    expect(reset).not.toHaveBeenCalled();
  });

  it("never shows the error message or digest, and logs the error once", () => {
    const err = Object.assign(new Error("boom-secret"), { digest: "digest-secret" });
    renderScreen(<HostError error={err} reset={vi.fn()} />);
    expect(document.body.textContent).not.toContain("boom-secret");
    expect(document.body.textContent).not.toContain("digest-secret");
    expect(console.error).toHaveBeenCalledTimes(1);
    expect(console.error).toHaveBeenCalledWith("[host] page failed to load", err);
  });
});
