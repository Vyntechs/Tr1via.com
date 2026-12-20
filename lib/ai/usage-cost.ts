// Single source of truth for per-model token pricing + cost math.
//
// Both the live generation route and the developer cost/benchmark scripts read
// rates from HERE so cost estimates never silently drift. DeepSeek entries use
// published peak rates (api-docs.deepseek.com/quick_start/pricing, 2026-12) so
// stored cost estimates never under-report spend (off-peak is 50% of peak).
// Legacy Claude entries remain so historical report tests stay deterministic.
//
// Pure math — no `server-only`, so `.mjs` utilities can import it via tsx too.

export interface ModelRate {
  in: number;
  out: number;
  cacheRead?: number;
  cacheWrite?: number;
}

/** $/million tokens, as { in, out, cacheRead?, cacheWrite? }. */
export const MODEL_RATES: Record<string, ModelRate> = {
  "deepseek-flash": { in: 0.3, out: 1.2, cacheRead: 0.006, cacheWrite: 0.3 },
  "deepseek-v4-pro": { in: 1.32, out: 3.96, cacheRead: 0.044, cacheWrite: 1.32 },
  // Legacy Claude models (retained for historical report calculations)
  "claude-opus-4-8": { in: 5, out: 25 },
  "claude-sonnet-4-6": { in: 3, out: 15 },
  "claude-haiku-4-5": { in: 1, out: 5 },
  "claude-opus-5-5": { in: 4, out: 20 },
  "claude-sonnet-5-5": { in: 2, out: 10 },
  "claude-haiku-5-5": { in: 0.1, out: 0.5 },
};

/** Anthropic usage block. `input_tokens` is the UNCACHED remainder only —
 *  cache creation/read are reported separately and priced differently. */
export interface TokenUsage {
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
}

function rateFor(model: string): ModelRate | null {
  if (MODEL_RATES[model]) return MODEL_RATES[model];
  // Tolerate dated suffixes (e.g. "claude-haiku-4-5-20251001").
  const hit = Object.keys(MODEL_RATES).find((k) => model.startsWith(k));
  return hit ? MODEL_RATES[hit]! : null;
}

/**
 * USD cost of a single Anthropic call. Cache reads bill at ~0.1x input;
 * cache writes (5-min ephemeral) at ~1.25x input. Returns 0 for an unknown
 * model rather than throwing — cost logging must never break generation.
 */
export function costUsd(model: string, u: TokenUsage): number {
  const r = rateFor(model);
  if (!r) return 0;
  const freshIn = ((u.input_tokens ?? 0) / 1e6) * r.in;
  const cacheRead =
    ((u.cache_read_input_tokens ?? 0) / 1e6) * (r.cacheRead ?? r.in * 0.1);
  const cacheWrite =
    ((u.cache_creation_input_tokens ?? 0) / 1e6) * (r.cacheWrite ?? r.in * 1.25);
  const out = ((u.output_tokens ?? 0) / 1e6) * r.out;
  return freshIn + cacheRead + cacheWrite + out;
}
