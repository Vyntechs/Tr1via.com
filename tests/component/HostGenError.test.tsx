// HostGenError — failure screen when a question build didn't finish.
// It shows the owner-approved copy for one cause (headline + lines) and
// exactly the buttons that copy names. Nothing else: no eyebrow, no
// "finished work is safe" headline, no Continue / Enter manually explainer.

import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { HostGenError } from "@/components/host/gen/HostGenError";
import {
  generationFailureCopy,
  type FailureCopy,
  type HostFailureCause,
} from "@/lib/host/generationFailureMessages";

afterEach(() => cleanup());

const copyFor = (cause: HostFailureCause, found = 4) =>
  generationFailureCopy({ cause, topic: "Pixar Movies", found });

function buttonNames(): string[] {
  return screen
    .getAllByRole("button")
    .map((b) => (b.textContent ?? "").trim())
    .sort();
}

const EXPECTED_BUTTONS: Record<FailureCopy["buttons"], string[]> = {
  bigger_topic_or_type: ["Try a bigger topic", "Type them myself"],
  retry_only: ["Try again"],
  retry_or_type: ["Try again", "Type them myself"],
  ok_only: ["OK"],
};

const CASES: Array<[HostFailureCause, FailureCopy["buttons"]]> = [
  ["not_enough_good_questions", "bigger_topic_or_type"],
  ["internet_dropped", "retry_only"],
  ["ai_busy", "retry_or_type"],
  ["ai_stopped", "retry_or_type"],
  ["save_failed", "retry_or_type"],
  ["unknown", "retry_or_type"],
  ["new_set_failed", "ok_only"],
];

describe("HostGenError", () => {
  it.each(CASES)(
    "%s: renders the exact headline, every line, and exactly the %s buttons",
    (cause, buttons) => {
      const copy = copyFor(cause);
      expect(copy.buttons).toBe(buttons);
      render(
        <HostGenError
          themeKey="house"
          topic="Pixar Movies"
          copy={copy}
          onRetry={() => {}}
          onEnterManually={() => {}}
          onBack={() => {}}
        />,
      );
      expect(screen.getByText(copy.headline, { exact: true })).toBeInTheDocument();
      for (const line of copy.lines) {
        expect(screen.getByText(line, { exact: true })).toBeInTheDocument();
      }
      // The named action buttons, plus the quiet "Back to setup" exit.
      expect(buttonNames()).toEqual(
        [...EXPECTED_BUTTONS[buttons], "Back to setup"].sort(),
      );
      expect(screen.queryByText(/finished work is safe/i)).toBeNull();
      expect(screen.queryByText(/generation paused/i)).toBeNull();
      expect(screen.queryByText(/certified/i)).toBeNull();
      expect(screen.queryByText(/builder/i)).toBeNull();
    },
  );

  it.each(CASES)("%s: Back to setup calls onBack", (cause) => {
    const onBack = vi.fn();
    const onRetry = vi.fn();
    const onEnter = vi.fn();
    render(
      <HostGenError
        themeKey="house"
        copy={copyFor(cause)}
        onBack={onBack}
        onRetry={onRetry}
        onEnterManually={onEnter}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Back to setup" }));
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(onRetry).not.toHaveBeenCalled();
    expect(onEnter).not.toHaveBeenCalled();
  });

  it("shows the found count in the not-enough headline (singular for 1)", () => {
    render(<HostGenError themeKey="house" copy={copyFor("not_enough_good_questions", 1)} />);
    expect(
      screen.getByText('We only found 1 good question about "Pixar Movies."'),
    ).toBeInTheDocument();
  });

  it("Try again calls onRetry", () => {
    const onRetry = vi.fn();
    render(<HostGenError themeKey="house" copy={copyFor("ai_busy")} onRetry={onRetry} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("Type them myself calls onEnterManually", () => {
    const onEnter = vi.fn();
    render(
      <HostGenError themeKey="house" copy={copyFor("ai_stopped")} onEnterManually={onEnter} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Type them myself" }));
    expect(onEnter).toHaveBeenCalledTimes(1);
  });

  it("Try a bigger topic calls onBack", () => {
    const onBack = vi.fn();
    const onEnter = vi.fn();
    render(
      <HostGenError
        themeKey="house"
        copy={copyFor("not_enough_good_questions")}
        onBack={onBack}
        onEnterManually={onEnter}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Try a bigger topic" }));
    expect(onBack).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Type them myself" }));
    expect(onEnter).toHaveBeenCalledTimes(1);
  });

  it("OK calls onBack", () => {
    const onBack = vi.fn();
    render(<HostGenError themeKey="house" copy={copyFor("new_set_failed")} onBack={onBack} />);
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("disables Try again while a retry is in flight, keeping its label", () => {
    render(<HostGenError themeKey="house" copy={copyFor("internet_dropped")} isRetrying />);
    expect(screen.getByRole("button", { name: "Try again" })).toBeDisabled();
  });

  it("renders as an assertive alert region for screen readers", () => {
    render(<HostGenError themeKey="house" copy={copyFor("unknown")} />);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveAttribute("aria-live", "assertive");
  });
});
