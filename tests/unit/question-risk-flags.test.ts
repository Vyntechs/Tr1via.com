import { describe, expect, it } from "vitest";
import {
  blockingRiskFlagsForQuestion,
  riskFlagsForQuestion,
} from "@/lib/ai/question-risk-flags";

const base = {
  prompt: "Which movie features a character named Buzz Lightyear?",
  options: ["Toy Story", "Shrek", "Cars", "Frozen"] as [
    string,
    string,
    string,
    string,
  ],
  factBlurb: "Toy Story introduced Buzz Lightyear in 1995.",
};

describe("riskFlagsForQuestion", () => {
  it("returns no flags for ordinary stable wording", () => {
    expect(riskFlagsForQuestion(base)).toEqual([]);
  });

  it("flags time-sensitive, ranking, and geography-sensitive wording", () => {
    const flags = riskFlagsForQuestion({
      ...base,
      prompt:
        "As of 2026, what is the largest country by area in the world?",
      factBlurb: "Russia is commonly listed as the largest country by area.",
    });

    expect(flags).toEqual([
      "time_sensitive",
      "ranking_or_superlative",
      "geography_sensitive",
    ]);
  });

  it("flags subjective and multiple-answer-risk wording", () => {
    const flags = riskFlagsForQuestion({
      ...base,
      prompt: "Which of these is often called the best movie except by critics?",
      options: ["Movie A", "Movie B", "Movie C", "Movie D"],
    });

    expect(flags).toContain("subjective_wording");
    expect(flags).toContain("multiple_answer_risk");
  });

  it("hard-flags prompts that ask players to interpret an unseen image", () => {
    expect(
      riskFlagsForQuestion({
        ...base,
        prompt: "What does this sign mean?",
      }),
    ).toContain("image_required");

    expect(
      riskFlagsForQuestion({
        ...base,
        prompt: "Which movie features a character named Buzz Lightyear?",
      }),
    ).not.toContain("image_required");
  });
});

describe("blockingRiskFlagsForQuestion", () => {
  it("blocks subjective wording in the prompt", () => {
    expect(
      blockingRiskFlagsForQuestion({
        ...base,
        prompt: "Which iconic song is widely considered the greatest rock anthem?",
      }),
    ).toEqual(["subjective_wording"]);
  });

  it("does not block when subjective words appear only in factBlurb or options", () => {
    expect(
      blockingRiskFlagsForQuestion({
        prompt: "Which song opens with the lyric: 'Just a small town girl'?",
        options: [
          "Don't Stop Believin'",
          "My Favorite Things",
          "Popular",
          "The Best",
        ],
        factBlurb: "One of Journey's most famous and iconic arena-rock hits.",
      }),
    ).toEqual([]);
  });

  it("does not block objective award names or bestseller phrasing in the prompt", () => {
    expect(
      blockingRiskFlagsForQuestion({
        ...base,
        prompt:
          "Which Looney Tunes short was the first to win an Academy Award for Best Animated Short Film?",
      }),
    ).toEqual([]);

    expect(
      blockingRiskFlagsForQuestion({
        ...base,
        prompt: "Which author wrote the best-selling novel of 1997?",
      }),
    ).toEqual([]);
  });

  it("still blocks image_required wording", () => {
    expect(
      blockingRiskFlagsForQuestion({
        ...base,
        prompt: "What does this sign mean?",
      }),
    ).toEqual(["image_required"]);
  });
});
