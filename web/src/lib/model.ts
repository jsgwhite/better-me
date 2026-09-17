// Server-only: dispatches to adapters that read secrets and open sockets.
// Importing this from a `"use client"` module must stay a build error — no
// key of any provider may reach a browser bundle.
import "server-only";
import {
  costOf,
  DEFAULT_MODEL,
  modelDef,
  ModelError,
  type ModelUsage,
} from "./model-pricing";
import { providerFor } from "./providers";

export * from "./model-pricing";

/**
 * The multi-provider LLM gateway.
 *
 * One call site, `runModel`, for every model this app knows about — Anthropic
 * and Google today. The model id alone decides which provider handles a call
 * (`modelDef(id).provider`), so a caller never names a provider directly and
 * cannot get the pairing wrong.
 *
 * Why a provider abstraction earns its place here, beyond "the user asked for
 * a picker": the two adapters disagree in real ways — Anthropic streams and
 * reports cache tokens and a typed refusal; Gemini is a single REST call with
 * no cache concept and a `finishReason` string instead. `providers/types.ts`
 * is the seam that absorbs those differences so nothing above this file
 * (the route, the prompt builder, the validator) has to know a second
 * provider exists.
 *
 * What every provider must give this module, regardless of vendor:
 *
 *  - **Every call is costed.** PLAN.md P1 is done when "you can predict a
 *    call's cost before making it". A call returns its own token counts and
 *    dollar cost; `logModelCall` on the store keeps the row.
 *  - **A refusal is not an error and not an answer.** Both adapters translate
 *    their vendor's "the model declined" signal into the same `ModelError`
 *    kind, so a caller never has to know which provider produced it.
 *
 * This module does NOT decide what is safe to show anyone. PLAN.md D4 puts a
 * deterministic risk classifier outside the model, before and after every
 * turn, and that layer does not exist yet. Until it does, nothing here may be
 * wired to a live counsellor turn without the pre/post checks in
 * `counsellor-turn.ts` — see docs/ARCHITECTURE-DIAGRAMS.md §7.
 */

export interface ModelResult {
  text: string;
  model: string;
  usage: ModelUsage;
  /** US dollars, computed from the registry — never estimated or rounded to 0 */
  costUsd: number;
  /** wall-clock milliseconds, for the cost table */
  ms: number;
}

export interface RunModelOptions {
  prompt: string;
  /** defaults to DEFAULT_MODEL */
  model?: string;
  /** defaults to 8000 — summaries and readings, not essays */
  maxTokens?: number;
  system?: string;
  signal?: AbortSignal;
  /** called with the whole answer so far. Anthropic streams live; the Google
   *  adapter has no streaming yet and calls this once, with the full text,
   *  when the response arrives — see providers/google-provider.ts. */
  onText?: (soFar: string) => void;
  /** overrides the provider's environment key — a route passes this after
   *  reading a Settings-stored key. Omit to use the environment. */
  apiKey?: string;
}

/**
 * True when the model this app would actually call has a key configured.
 * Lets a page say "not configured" honestly, without hardcoding a provider.
 */
export function modelConfigured(model: string = DEFAULT_MODEL): boolean {
  const def = modelDef(model);
  return def ? providerFor(def.provider).configured() : false;
}

/**
 * Same question, but also counting a key a caller looked up itself — a route
 * that reads Settings before calling passes what it found (or `null`). This
 * is the function a route should actually gate on: `modelConfigured` alone
 * only sees the environment, which is honest for a single-operator dev
 * machine but wrong the moment a real user's key lives in the database.
 */
export function modelConfiguredWith(
  model: string,
  storedKey: string | null,
): boolean {
  return Boolean(storedKey) || modelConfigured(model);
}

/**
 * One prompt in, one costed answer out — routed to whichever provider owns
 * `opts.model`. Throws `ModelError` rather than returning a half-answer: a
 * caller that falls back to a deterministic stub needs to know it is falling
 * back, not receive an empty string that renders as a finding.
 */
export async function runModel(opts: RunModelOptions): Promise<ModelResult> {
  const model = opts.model ?? DEFAULT_MODEL;
  const def = modelDef(model);
  if (!def) {
    throw new ModelError("unknown_model", `${model} is not in the model registry.`);
  }

  const result = await providerFor(def.provider).run({
    model,
    prompt: opts.prompt,
    maxTokens: opts.maxTokens ?? 8000,
    system: opts.system,
    signal: opts.signal,
    onText: opts.onText,
    apiKey: opts.apiKey,
  });

  return {
    text: result.text,
    model: result.model,
    usage: result.usage,
    costUsd: costOf(model, result.usage),
    ms: result.ms,
  };
}

/**
 * What a prompt will cost to send, before sending it.
 *
 * This is the literal wording of PLAN.md's P1 exit criterion. Counts only the
 * input side — the output length is not knowable in advance, and inventing an
 * estimate for it would be exactly the kind of number this project does not
 * publish.
 *
 * Anthropic-only today: it is the one provider with a dedicated token-counting
 * endpoint. Gemini's REST surface has no equivalent cheap pre-count, so a
 * Gemini call falls through to `unsupported` rather than a guessed number.
 */
export async function priceInput(
  prompt: string,
  model: string = DEFAULT_MODEL,
  system?: string,
): Promise<{ inputTokens: number; inputCostUsd: number }> {
  const def = modelDef(model);
  if (!def) throw new ModelError("unknown_model", `${model} has no price.`);
  if (def.provider !== "anthropic") {
    throw new ModelError(
      "transport",
      `priceInput is not supported for provider "${def.provider}" yet.`,
    );
  }
  // Anthropic-specific: only this branch needs the SDK, so it is imported
  // lazily rather than at module scope, keeping the Google-only path free of
  // an Anthropic dependency it would never use.
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const counted = await new Anthropic().messages.countTokens({
    model,
    ...(system ? { system } : {}),
    messages: [{ role: "user", content: prompt }],
  });
  return {
    inputTokens: counted.input_tokens,
    inputCostUsd: (counted.input_tokens / 1_000_000) * def.inPerM,
  };
}
