// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), "utf8");

describe("generation failure cause stays client-safe", () => {
  it("the cause module has no import statements", () => {
    const src = read("lib/ai/generation-failure-cause.ts");
    expect(src).not.toMatch(/^\s*import\s/m);
    expect(src).not.toMatch(/\bfrom\s+["']/);
  });

  it.each([
    "app/host/setup/[nightId]/pick/[categoryId]/HostSetupPickClient.tsx",
    "lib/host/generationFailureMessages.ts",
    "lib/ai/generation-job.ts",
    "lib/hooks/useGenerationStatus.ts",
  ])("%s does not import the server-only generation-failure module", (file) => {
    const src = read(file);
    expect(src).not.toMatch(
      /from\s+["'](@\/lib\/ai\/|\.\/)generation-failure["']/,
    );
  });
});
