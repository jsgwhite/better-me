/**
 * Model prices and the cost arithmetic — the pure half of the gateway.
 *
 * Split out from `model.ts` because that module is `server-only`: it reads a
 * secret and opens a socket, so importing it anywhere else is a build error.
 * The cost maths has no such constraint and every reason to be directly
 * testable — it is the part where a wrong number does real damage, because a
 * cost nobody checked is exactly the kind of comfortable figure this project
 * refuses to publish.
 *
 * Pure module: no IO, no React, no secrets.
 */

export type ModelErrorKind =
  | "no_key"
  /** a key is set but the API rejected it */
  | "bad_key"
  /** the key is fine; the account has no credit */
  | "no_credit"
  | "refused"
  | "empty"
  | "unknown_model"
  | "transport";

export class ModelError extends Error {
  readonly kind: ModelErrorKind;
  /** present on a refusal — the API's own category, never our guess */
  readonly category?: string;
  constructor(kind: ModelErrorKind, message: string, category?: string) {
    super(message);
    this.name = "ModelError";
    this.kind = kind;
    this.category = category;
  }
}

export interface ModelUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
}

/**
 * Models this app is allowed to call, with their published per-1M-token prices.
 *
 * The table is the reason a cost can be computed at all, so an unknown model is
 * rejected rather than costed at zero — a silent 0 would read as "this call was
 * free", which is the kind of comfortable wrong number the honesty rules exist
 * to prevent.
 */
export const MODEL_PRICES: Record<string, { inPerM: number; outPerM: number }> = {
  "claude-opus-5": { inPerM: 5, outPerM: 25 },
  "claude-sonnet-5": { inPerM: 2, outPerM: 10 },
  "claude-haiku-4-5": { inPerM: 1, outPerM: 5 },
};

/**
 * The default for anything a person reads.
 *
 * Haiku, deliberately: a session turn is roughly 1-2k in and a few hundred out,
 * so about a third of a cent. The budget here is small and finite, and a loop
 * that can be triggered repeatedly by clicking is the wrong place to default to
 * the dearest model.
 *
 * Overridable with BETTER_ME_MODEL, and per-call via `runModel({ model })` —
 * the summary path can be pointed somewhere stronger without touching the turn
 * loop. Which model actually holds the honesty line is a P3 question; until
 * that eval exists, this is a cost decision and is labelled as one.
 */
export const DEFAULT_MODEL = process.env.BETTER_ME_MODEL ?? "claude-haiku-4-5";

/**
 * What one call cost, given token counts.
 *
 * Cache reads bill at ~0.1x input and cache writes at ~1.25x, so a caller that
 * adds caching later gets a truthful number without touching this.
 */
export function costOf(model: string, usage: ModelUsage): number {
  const price = MODEL_PRICES[model];
  if (!price) {
    throw new ModelError(
      "unknown_model",
      `No published price for ${model}; refusing to report a cost of zero.`,
    );
  }
  const input =
    usage.inputTokens +
    usage.cacheReadTokens * 0.1 +
    usage.cacheCreationTokens * 1.25;
  return (input / 1_000_000) * price.inPerM +
    (usage.outputTokens / 1_000_000) * price.outPerM;
}
