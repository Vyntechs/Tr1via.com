// Keep mode for manual entry: the questions the paused build already made
// arrive as `initial` and fill rows 1..N; the rest stay blank. Uses the real
// HostGenManualEntry so an old draft in sessionStorage can't hide the pre-fill.

import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

import { HostSetupManualClient } from "@/app/host/setup/[nightId]/pick/[categoryId]/manual/HostSetupManualClient";
import type { HostGenManualQuestionInput } from "@/components/host/gen";

const KEPT: HostGenManualQuestionInput[] = [1, 2, 3, 4].map((n) => ({
  prompt: `Kept question ${n}?`,
  options: [`A${n}`, `B${n}`, `C${n}`, `D${n}`],
  correctIndex: 2,
  imageUrl: null,
}));
const IDS = ["q1", "q2", "q3", "q4"];

function promptValue(row: number): string {
  return (
    screen.getByLabelText(`Question prompt for row ${row}`) as HTMLTextAreaElement
  ).value;
}

function renderKeep() {
  render(
    <HostSetupManualClient
      nightId="N"
      categoryId="C"
      categoryName="Cat"
      categoryTopic="t"
      themeKey="house"
      initial={KEPT}
      keptIds={IDS}
    />,
  );
}

beforeEach(() => window.sessionStorage.clear());
afterEach(() => cleanup());

describe("HostSetupManualClient keep mode", () => {
  it("shows the 4 kept prompts in rows 1-4 in order and 3 blank rows", () => {
    renderKeep();
    for (let row = 1; row <= 4; row++) {
      expect(promptValue(row)).toBe(`Kept question ${row}?`);
    }
    for (let row = 5; row <= 7; row++) {
      expect(promptValue(row)).toBe("");
    }
    expect(
      (screen.getByLabelText("Row 1 option 3") as HTMLInputElement).value,
    ).toBe("C1");
  });

  it("a blank draft under the plain key does not hide the kept prompts", () => {
    const blank = Array.from({ length: 7 }, () => ({
      prompt: "",
      options: ["", "", "", ""],
      correctIndex: 0,
      imageUrl: null,
    }));
    window.sessionStorage.setItem("host-manual:N:C", JSON.stringify(blank));
    renderKeep();
    for (let row = 1; row <= 4; row++) {
      expect(promptValue(row)).toBe(`Kept question ${row}?`);
    }
  });

  it("saves the keep draft under a key that names the kept question ids", () => {
    renderKeep();
    expect(
      window.sessionStorage.getItem("host-manual:N:C:keep:q1,q2,q3,q4"),
    ).not.toBeNull();
  });
});
