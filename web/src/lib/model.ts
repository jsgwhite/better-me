// Server-only: reads a secret from the environment and opens a network
// connection. Importing this from a `"use client"` module must stay a build
// error — the key must never reach a browser bundle.
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import {
  costOf,
  DEFAULT_MODEL,
  MODEL_PRICES,
  ModelError,
  type ModelUsage,
} from "./model-pricing";

export * from "./model-pricing";

/**
 * Server-side LLM calls, through the Anthropic API.
 *
 * Replaces the `opencode` CLI gateway. That one shelled out to a binary which
 * had to be installed and signed in, and produced no token counts at all — so
 * a call could not be costed, which P1 requires.
 *
 * A correction to what an earlier version of this comment claimed: the CLI is
 * NOT broken. A one-shot `opencode run` answers in about two seconds with a
 * clear error when the account has no balance. The hangs this project hit were
 * agent-shaped delegated tasks on particular models, which is a different use.
 * The reasons to move off it are that it cannot report tokens, needs a binary
 * installed and signed in, and routes user-facing prose through whatever model
 * a subscription happens to carry — not that it fails to run.
 *
 * What this adds beyond "it works":
 *
 *  - **Every call is costed.** PLAN.md P1 is done when "you can predict a
 *    call's cost before making it". A call returns its own token counts and
 *    dollar cost; `logModelCall` on the store keeps the row. A number you did
 *    not measure is not a number.
 *  - **Streaming.** Long prose over a non-streaming request risks an HTTP
 *    timeout. `runModel` always streams internally and returns the assembled
 *    text; pass `onText` to also receive the answer as it arrives.
 *  - **A refusal is not an error and not an answer.** The API can decline with
 *    HTTP 200 and `stop_reason: "refusal"`. Reading `.content` without
 *    checking would show the person an empty reflection. It is surfaced as its
 *    own error kind so a caller can fall back deliberately.
 *
 * This module does NOT decide what is safe to show anyone. PLAN.md D4 puts a
 * deterministic risk classifier outside the model, before and after every turn,
 * and that layer does not exist yet. Until it does, nothing here may be wired
 * to a live counsellor turn — see docs/ARCHITECTURE-DIAGRAMS.md §7.
 */

export interface ModelResult {
  text: string;
  model: string;
  usage: ModelUsage;
  /** US dollars, computed from MODEL_PRICES — never estimated or rounded to 0 */
  costUsd: number;
  /** wall-clock milliseconds, for the cost table */
  ms: number;
}

/** True when a key is present. Lets a page say "not configured" honestly. */
export function modelConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY?.trim());
}

export interface RunModelOptions {
  prompt: string;
  /** defaults to DEFAULT_MODEL */
  model?: string;
  /** defaults to 8000 — summaries and readings, not essays */
  maxTokens?: number;
  system?: string;
  signal?: AbortSignal;
  /** called with the whole answer so far, for a UI that renders as it arrives */
  onText?: (soFar: string) => void;
}

function client(): Anthropic {
  if (!modelConfigured()) {
    throw new ModelError(
      "no_key",
      "ANTHROPIC_API_KEY is not set. Put it in web/.env.local (gitignored).",
    );
  }
  return new Anthropic();
}

/**
 * Classify an SDK error into something the app can act on.
 *
 * Worth the specificity: a real call against a valid key returned "Your credit
 * balance is too low", which the old catch-all reported as a transport failure
 * — so the app would have said the model "did not complete" when in fact it
 * authenticated and the account simply needs topping up. Those need different
 * words in front of a person.
 *
 * The credit case is matched on the message because the API expresses it as a
 * generic 400 `invalid_request_error` with no distinguishing code. That makes
 * it the fragile branch: if the wording changes it degrades to "transport",
 * which is wrong but not harmful, and never silently succeeds.
 */
function asModelError(e: unknown): ModelError {
  const message = e instanceof Error ? e.message : "The model call did not complete.";
  if (e instanceof Anthropic.AuthenticationError) {
    return new ModelError("bad_key", "The API key was rejected.");
  }
  if (e instanceof Anthropic.APIError && e.status === 400 && /credit balance/i.test(message)) {
    return new ModelError(
      "no_credit",
      "The key works, but the account has no credit for the API.",
    );
  }
  return new ModelError("transport", message);
}

/**
 * One prompt in, one costed answer out.
 *
 * Streams internally so a long answer cannot trip an HTTP timeout, then
 * returns the assembled text. Throws `ModelError` rather than returning a
 * half-answer: a caller that falls back to a deterministic stub needs to know
 * it is falling back, not receive an empty string that renders as a finding.
 */
export async function runModel(opts: RunModelOptions): Promise<ModelResult> {
  const model = opts.model ?? DEFAULT_MODEL;
  if (!MODEL_PRICES[model]) {
    throw new ModelError("unknown_model", `${model} is not in MODEL_PRICES.`);
  }

  const started = Date.now();
  let message;
  try {
    const stream = client().messages.stream(
      {
        model,
        max_tokens: opts.maxTokens ?? 8000,
        ...(opts.system ? { system: opts.system } : {}),
        messages: [{ role: "user", content: opts.prompt }],
      },
      { signal: opts.signal },
    );
    if (opts.onText) {
      stream.on("text", (_delta, snapshot) => opts.onText!(snapshot));
    }
    message = await stream.finalMessage();
  } catch (e) {
    if (e instanceof ModelError) throw e;
    throw asModelError(e);
  }

  // A refusal arrives as HTTP 200 with no usable content. Check it BEFORE
  // reading .content, or an empty answer renders as though the model said
  // nothing worth saying.
  if (message.stop_reason === "refusal") {
    throw new ModelError(
      "refused",
      "The model declined this request.",
      message.stop_details?.category ?? undefined,
    );
  }

  const text = message.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();
  if (text.length === 0) {
    throw new ModelError("empty", `${model} returned no text.`);
  }

  const usage: ModelUsage = {
    inputTokens: message.usage.input_tokens,
    outputTokens: message.usage.output_tokens,
    cacheReadTokens: message.usage.cache_read_input_tokens ?? 0,
    cacheCreationTokens: message.usage.cache_creation_input_tokens ?? 0,
  };

  return {
    text,
    model,
    usage,
    costUsd: costOf(model, usage),
    ms: Date.now() - started,
  };
}

/**
 * What a prompt will cost to send, before sending it.
 *
 * This is the literal wording of PLAN.md's P1 exit criterion. Counts only the
 * input side — the output length is not knowable in advance, and inventing an
 * estimate for it would be exactly the kind of number this project does not
 * publish.
 */
export async function priceInput(
  prompt: string,
  model: string = DEFAULT_MODEL,
  system?: string,
): Promise<{ inputTokens: number; inputCostUsd: number }> {
  const price = MODEL_PRICES[model];
  if (!price) throw new ModelError("unknown_model", `${model} has no price.`);
  const counted = await client().messages.countTokens({
    model,
    ...(system ? { system } : {}),
    messages: [{ role: "user", content: prompt }],
  });
  return {
    inputTokens: counted.input_tokens,
    inputCostUsd: (counted.input_tokens / 1_000_000) * price.inPerM,
  };
}
