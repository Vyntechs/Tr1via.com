// Shared DeepSeek client and model constants (Anthropic-compatible Messages API).
//
// DeepSeek serves an Anthropic-compatible `/v1/messages` surface under
// `https://api.deepseek.com/anthropic`, letting us reuse `@anthropic-ai/sdk`
// for SSE streaming (`client.messages.stream`), partial tool-JSON progress
// ticks, idle-timeout aborts, and typed `Anthropic.APIError` failure handling.
//
// Two models power TR1VIA:
//   - `deepseek-flash` (DeepSeek-V4.1-Flash): fast, low-cost writer for
//     20-question category batches and single-sentence fun-fact rewrites.
//   - `deepseek-v4-pro` (DeepSeek-V4-Pro): independent flagship model for the
//     blind + adversarial 2-pass answer fact-checker.

import "server-only";

import Anthropic from "@anthropic-ai/sdk";

export const DEEPSEEK_ANTHROPIC_BASE_URL = "https://api.deepseek.com/anthropic";

export const DEEPSEEK_WRITER_MODEL = "deepseek-flash";
export const DEEPSEEK_VERIFIER_MODEL = "deepseek-v4-pro";

export function requireDeepSeekApiKey(): string {
  const key = process.env.DEEPSEEK_API_KEY;
  if (!key) {
    throw new Error(
      "Missing env: DEEPSEEK_API_KEY — set in .env.local (and Vercel) before calling DeepSeek",
    );
  }
  return key;
}

export function getDeepSeekBaseUrl(): string {
  const override = process.env.DEEPSEEK_BASE_URL?.trim();
  return override && override.length > 0 ? override : DEEPSEEK_ANTHROPIC_BASE_URL;
}

export function makeDeepSeekClient(): Anthropic {
  return new Anthropic({
    apiKey: requireDeepSeekApiKey(),
    baseURL: getDeepSeekBaseUrl(),
  });
}
