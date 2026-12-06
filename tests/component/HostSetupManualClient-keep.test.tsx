// Keep mode for manual entry: the questions the paused build already made
// arrive as `initial` and fill rows 1..N; the rest stay blank. Uses the real
// HostGenManualEntry so an old draft in sessionStorage can't hide the pre-fill.

import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";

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
  it("submits the kept questions with their answers and photos, then the typed rows", async () => {
    const kept: HostGenManualQuestionInput[] = [
      { prompt: "Kept one?", options: ["a1", "b1", "c1", "d1"], correctIndex: 0, imageUrl: null },
      { prompt: "Kept two?", options: ["a2", "b2", "c2", "d2"], correctIndex: 1, imageUrl: null },
      { prompt: "Kept three?", options: ["a3", "b3", "c3", "d3"], correctIndex: 2, imageUrl: null },
      {
        prompt: "Kept four?",
        options: ["a4", "b4", "c4", "d4"],
        correctIndex: 3,
        imageUrl: "https://images.pexels.com/photos/1/x.jpeg",
      },
    ];
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ questions: [] }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    try {
      render(
        <HostSetupManualClient
          nightId="N"
          categoryId="C"
          categoryName="Cat"
          categoryTopic="t"
          themeKey="house"
          initial={kept}
          keptIds={IDS}
        />,
      );
      const typed = [5, 6, 7].map((row) => ({
        row,
        prompt: `Typed ${row}?`,
        options: [`w${row}`, `x${row}`, `y${row}`, `z${row}`],
        correctIndex: row === 5 ? 1 : row === 6 ? 3 : 0,
      }));
      for (const t of typed) {
        fireEvent.change(screen.getByLabelText(`Question prompt for row ${t.row}`), {
          target: { value: t.prompt },
        });
        t.options.forEach((opt, i) =>
          fireEvent.change(screen.getByLabelText(`Row ${t.row} option ${i + 1}`), {
            target: { value: opt },
          }),
        );
        if (t.correctIndex !== 0) {
          fireEvent.click(
            screen.getByRole("button", {
              name: new RegExp(
                `^mark row ${t.row} option ${t.correctIndex + 1} as correct$`,
                "i",
              ),
            }),
          );
        }
      }
      fireEvent.click(screen.getByRole("button", { name: /lock the category/i }));
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
      const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
      expect(url).toBe("/api/categories/C/manual");
      expect(init.method).toBe("POST");
      const body = JSON.parse(init.body as string) as {
        questions: HostGenManualQuestionInput[];
      };
      expect(body.questions).toHaveLength(7);
      expect(body.questions.slice(0, 4)).toEqual(kept);
      expect(body.questions.slice(4)).toEqual(
        typed.map((t) => ({
          prompt: t.prompt,
          options: t.options,
          correctIndex: t.correctIndex,
          imageUrl: null,
        })),
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
