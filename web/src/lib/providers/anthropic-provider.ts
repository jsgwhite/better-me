// Server-only: reads a secret and opens a socket.
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { ModelError, type ModelUsage } from "../model-pricing";
import type { Provider, ProviderCallOptions, ProviderResult } from "./types";

export function anthropicConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY?.trim());
}

function client(apiKey?: string): Anthropic {
  const key = apiKey ?? process.env.ANTHROPIC_API_KEY?.trim();
  if (!key) {
    throw new ModelError(
      "no_key",
      "No Anthropic key: set it in Settings, or ANTHROPIC_API_KEY in web/.env.local.",
    );
  }
  return new Anthropic({ apiKey: key });
}

/**
 * Classify an SDK error into something the app can act on.
 *
 * Worth the specificity: a real call against a valid key once returned "Your
 * credit balance is too low", which a catch-all would report as a transport
 * failure — so the app would say the model "did not complete" when in fact it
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

export const anthropicProvider: Provider = {
  configured: anthropicConfigured,

  async run(opts: ProviderCallOptions): Promise<ProviderResult> {
    const started = Date.now();
    let message;
    try {
      const stream = client(opts.apiKey).messages.stream(
        {
          model: opts.model,
          max_tokens: opts.maxTokens,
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
    // Distinct from a refusal: the model was mid-answer and ran out of room,
    // which leaves truncated JSON that would otherwise fail parseTurn's regex
    // with an unhelpful "no JSON object" error, hiding the real cause. Added
    // for symmetry after the Google adapter hit exactly this live — the two
    // providers name the same failure differently ("max_tokens" vs
    // "MAX_TOKENS"), but the app needs one answer to "what actually happened".
    if (message.stop_reason === "max_tokens") {
      throw new ModelError(
        "truncated",
        "The model ran out of output budget before finishing.",
        "max_tokens",
      );
    }

    const text = message.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("")
      .trim();
    if (text.length === 0) {
      throw new ModelError("empty", `${opts.model} returned no text.`);
    }

    const usage: ModelUsage = {
      inputTokens: message.usage.input_tokens,
      outputTokens: message.usage.output_tokens,
      cacheReadTokens: message.usage.cache_read_input_tokens ?? 0,
      cacheCreationTokens: message.usage.cache_creation_input_tokens ?? 0,
    };

    return { text, model: opts.model, usage, ms: Date.now() - started };
  },
};
