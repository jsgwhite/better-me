/**
 * The shape every provider adapter satisfies.
 *
 * This is the entire abstraction. `model.ts` depends only on this interface,
 * never on `@anthropic-ai/sdk` or any Google type directly — that is what lets
 * `providers/index.ts` route a call to whichever provider owns the requested
 * model without the route, the prompt builder, or the validator knowing a
 * second provider exists.
 *
 * Pure types only: no IO, so this file can be imported from anywhere.
 */

import type { ModelUsage } from "../model-pricing";

export interface ProviderCallOptions {
  model: string;
  prompt: string;
  maxTokens: number;
  system?: string;
  signal?: AbortSignal;
  onText?: (soFar: string) => void;
  /**
   * A key supplied by the caller (e.g. read from Settings) that overrides the
   * provider's own environment variable. `undefined` means "use the
   * environment" — the normal path when no user-specific key is stored.
   */
  apiKey?: string;
}

export interface ProviderResult {
  text: string;
  /** the id the provider actually reports back, for the record row */
  model: string;
  usage: ModelUsage;
  /** wall-clock ms for this call */
  ms: number;
}

export interface Provider {
  /**
   * True when this provider has a key configured, without making a call.
   * Environment-only and synchronous by design — a stored (database) key is
   * a separate, async question the route answers itself before calling
   * `run`, by passing `apiKey` once it has read one.
   */
  configured(): boolean;
  /** one prompt in, one answer out. Throws `ModelError` — see model-pricing.ts */
  run(opts: ProviderCallOptions): Promise<ProviderResult>;
}
