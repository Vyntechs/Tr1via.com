// @vitest-environment node
import { describe, expect, it } from "vitest";
import Anthropic from "@anthropic-ai/sdk";
import {
  GENERATION_FAILURE_CAUSES,
  GenerationSaveError,
  NotEnoughQuestionsError,
  WriterTimeCapError,
  classifyGenerationFailure,
  parseGenerationFailureCause,
} from "@/lib/ai/generation-failure";
import { StreamIdleTimeoutError } from "@/lib/ai/generate-questions";

const H = new Headers();

describe("classifyGenerationFailure", () => {
  it("not enough good questions", () => {
    expect(classifyGenerationFailure(new NotEnoughQuestionsError(4))).toBe("not_enough_good_questions");
  });

  it("rate limit is ai_busy", () => {
    expect(classifyGenerationFailure(new Anthropic.RateLimitError(429, {}, "x", H))).toBe("ai_busy");
  });

  it("status 529 is ai_busy", () => {
    expect(classifyGenerationFailure(new Anthropic.APIError(529, {}, "x", H))).toBe("ai_busy");
  });

  it("status-less overloaded_error is ai_busy", () => {
    const err = new Anthropic.APIError(undefined, {}, "x", undefined, "overloaded_error");
    expect(classifyGenerationFailure(err)).toBe("ai_busy");
  });

  it("API connection timeout is ai_stopped", () => {
    expect(classifyGenerationFailure(new Anthropic.APIConnectionTimeoutError())).toBe("ai_stopped");
  });

  it("stream idle timeout is ai_stopped", () => {
    expect(classifyGenerationFailure(new StreamIdleTimeoutError(60000))).toBe("ai_stopped");
  });

  it("writer time cap is ai_stopped", () => {
    expect(classifyGenerationFailure(new WriterTimeCapError("x"))).toBe("ai_stopped");
  });

  it("API connection error is ai_stopped", () => {
    expect(classifyGenerationFailure(new Anthropic.APIConnectionError({ message: "x" }))).toBe("ai_stopped");
  });

  it("non-API AnthropicError with a cause (dropped mid-stream) is ai_stopped", () => {
    const err = new Anthropic.AnthropicError("x");
    (err as { cause?: unknown }).cause = new TypeError("terminated");
    expect(classifyGenerationFailure(err)).toBe("ai_stopped");
  });

  it("save error is save_failed", () => {
    expect(classifyGenerationFailure(new GenerationSaveError("commit_generation_questions failed: x"))).toBe(
      "save_failed",
    );
  });

  it("anything else is unknown", () => {
    expect(classifyGenerationFailure(new Error("boom"))).toBe("unknown");
    expect(classifyGenerationFailure("string")).toBe("unknown");
    expect(classifyGenerationFailure(undefined)).toBe("unknown");
  });

  it("never leaks the message", () => {
    const result = classifyGenerationFailure(new Error("sk-ant-FAKEKEY123"));
    expect(GENERATION_FAILURE_CAUSES).toContain(result);
    expect(JSON.stringify(result)).not.toContain("FAKEKEY");
  });
});

describe("parseGenerationFailureCause", () => {
  it("accepts an exact code", () => {
    expect(parseGenerationFailureCause("ai_busy")).toBe("ai_busy");
  });
  it("rejects anything else", () => {
    expect(parseGenerationFailureCause("The question builder paused before it finished.")).toBeNull();
    expect(parseGenerationFailureCause(null)).toBeNull();
    expect(parseGenerationFailureCause(undefined)).toBeNull();
  });
});
