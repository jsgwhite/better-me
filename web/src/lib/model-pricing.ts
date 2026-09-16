/**
 * Model registry, prices, and the cost arithmetic — the pure half of the
 * multi-provider gateway.
 *
 * Split out from `model.ts` and `providers/*.ts` because those are
 * `server-only`: they read secrets and open sockets, so importing them
 * anywhere else is a build error. The cost maths has no such constraint and
 * every reason to be directly testable — it is the part where a wrong number
 * does real damage, because a cost nobody checked is exactly the kind of
 * comfortable figure this project refuses to publish.
 *
 * Pure module: no IO, no React, no secrets.
 */

export type ProviderId = "anthropic" | "google";

export type ModelErrorKind =
  | "no_key"
  /** a key is set but the API rejected it */
  | "bad_key"
  /** the key is fine; the account has no credit */
  | "no_credit"
  | "refused"
  /**
   * The model stopped because it ran out of room (`max_tokens`), not because
   * it declined. Found live: Gemini 3.6 Flash's "thinking" tokens count
   * against the same output budget as the visible answer, so a request that
   * looked generous (900 tokens) can be spent entirely on unseen reasoning,
   * leaving zero for the JSON this app actually asked for. Distinct from
   * "refused" because the fix is a bigger budget or less thinking, not a
   * different prompt.
   */
  | "truncated"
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

export interface ModelDef {
  /** the exact id the provider's own API expects */
  id: string;
  provider: ProviderId;
  /** shown in Settings; never used to build a request */
  label: string;
  inPerM: number;
  outPerM: number;
  /**
   * Sourced from a live search on the date below, NOT typed from memory — a
   * fabricated rate is exactly the kind of number this project's honesty
   * rules exist to catch, and a wrong price is worse than an admitted gap.
   */
  pricedOn: string;
  /** where the number came from, so it can be re-checked when it drifts */
  source: string;
}

/**
 * Every model this app is allowed to call, across every provider it knows
 * about. The table is the reason a cost can be computed at all, so a model
 * absent from it is rejected rather than costed at zero — a silent 0 would
 * read as "this call was free", the comfortable wrong number the honesty
 * rules exist to prevent.
 *
 * Adding a provider is: one entry here, one adapter in `providers/`, one line
 * in `providers/index.ts`'s dispatch table. Nothing else moves — the route,
 * the prompt builder, and the validator are provider-agnostic by construction.
 */
export const MODELS: readonly ModelDef[] = [
  {
    id: "claude-haiku-4-5",
    provider: "anthropic",
    label: "Claude Haiku 4.5",
    inPerM: 1,
    outPerM: 5,
    pricedOn: "2026-09",
    source: "Anthropic published API pricing",
  },
  {
    id: "claude-sonnet-5",
    provider: "anthropic",
    label: "Claude Sonnet 5",
    inPerM: 2,
    outPerM: 10,
    pricedOn: "2026-09",
    source: "Anthropic published API pricing",
  },
  {
    id: "claude-opus-5",
    provider: "anthropic",
    label: "Claude Opus 5",
    inPerM: 5,
    outPerM: 25,
    pricedOn: "2026-09",
    source: "Anthropic published API pricing",
  },
  {
    id: "gemini-3.6-flash",
    provider: "google",
    label: "Gemini 3.6 Flash",
    // Standard paid-tier rate. A free AI Studio key pays $0 up to its quota
    // today, but the code must still report the real rate: the same key can
    // be swapped for a billed one without a silent change in what the app
    // claims a call costs.
    inPerM: 1.5,
    outPerM: 7.5,
    pricedOn: "2026-09-16",
    source: "web search, cometapi.com + getmaxim.ai Gemini pricing pages",
  },
  {
    id: "gemini-3.8-flash",
    provider: "google",
    label: "Gemini 3.8 Flash",
    // Introductory rate; the source states it converges to 3.6 Flash's price
    // (1.50 / 7.50) on 2027-01-01. If BETTER_ME's clock crosses that date this
    // entry is stale — check it rather than trust it past that line.
    inPerM: 0.75,
    outPerM: 3.75,
    pricedOn: "2026-09-16",
    source: "web search, cometapi.com Gemini 3.6/3.7/3.8 Flash pricing page",
  },
] as const;

export function modelDef(id: string): ModelDef | undefined {
  return MODELS.find((m) => m.id === id);
}

/** Every model a given provider can serve, in registry order. */
export function modelsFor(provider: ProviderId): ModelDef[] {
  return MODELS.filter((m) => m.provider === provider);
}

/**
 * @deprecated kept only so nothing outside this module needs to change shape
 * in the same commit; new code should read `MODELS` directly. Derived, not
 * hand-maintained, so it cannot drift from the registry above.
 */
export const MODEL_PRICES: Record<string, { inPerM: number; outPerM: number }> =
  Object.fromEntries(MODELS.map((m) => [m.id, { inPerM: m.inPerM, outPerM: m.outPerM }]));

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
 * adds caching later gets a truthful number without touching this. Providers
 * that do not support caching (Google, today) simply always pass zero for
 * those two fields — the formula still holds, it just has nothing to add.
 */
export function costOf(model: string, usage: ModelUsage): number {
  const price = modelDef(model);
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
