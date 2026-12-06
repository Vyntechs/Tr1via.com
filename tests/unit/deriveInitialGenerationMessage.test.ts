// Regression lock for the pick-page stranding bug.
//
// When the question-generation `after()` job rolls a category back to
// 'draft' (Anthropic error, validation throw, env hiccup, etc.) the
// broadcast can race the host's page subscription — the host can land on
// the pick page AFTER the broadcast has already fired and miss the error.
// Before this fix the page rendered the loading spinner indefinitely
// because: (a) the polling hook only engages when state='generating' and
// (b) the render branch only shows the error UI when a failure cause is
// already set.
//
// This pure helper hydrates that failure cause from the server-rendered
// initial props so a refresh into a rolled-back state surfaces the retry /
// manual-entry UI instead of staring at the spinner.
//
// Run: npm test -- deriveInitialGenerationMessage

import { describe, expect, it } from "vitest";
import { deriveInitialGenerationCause } from "@/lib/host/generationFailureMessages";
import type { CategoryRow } from "@/lib/supabase/types";

type State = CategoryRow["state"];

describe("deriveInitialGenerationCause", () => {
  it("returns ai_stopped for a rolled-back draft with zero questions", () => {
    expect(
      deriveInitialGenerationCause({
        initialState: "draft" as State,
        initialQuestionCount: 0,
      }),
    ).toBe("ai_stopped");
  });
  it("returns null for every other state", () => {
    expect(
      deriveInitialGenerationCause({ initialState: "draft" as State, initialQuestionCount: 5 }),
    ).toBeNull();
    expect(
      deriveInitialGenerationCause({ initialState: "generating" as State, initialQuestionCount: 0 }),
    ).toBeNull();
    expect(
      deriveInitialGenerationCause({ initialState: "review" as State, initialQuestionCount: 20 }),
    ).toBeNull();
  });
});
