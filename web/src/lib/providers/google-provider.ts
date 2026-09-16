// Server-only: reads a secret and opens a socket.
import "server-only";
import { ModelError, type ModelUsage } from "../model-pricing";
import type { Provider, ProviderCallOptions, ProviderResult } from "./types";

/**
 * The Gemini adapter — plain REST, not the `@google/genai` SDK.
 *
 * A deliberate scope call, not an oversight: this app makes ONE kind of
 * request (a single-turn text prompt, no tools, no vision), and the REST
 * surface for that is small enough that a typed SDK buys little here while
 * adding a dependency for a second provider that exists mainly to prove the
 * abstraction is real. If this adapter grows tool use or streaming, that is
 * the point to reconsider.
 *
 * No streaming, unlike the Anthropic adapter — session turns are capped at a
 * few hundred output tokens, well under anything that risks an HTTP timeout,
 * so the extra SSE-parsing code has no honest justification yet.
 */

const BASE = "https://generativelanguage.googleapis.com/v1beta";

export function googleConfigured(): boolean {
  return Boolean(process.env.GOOGLE_API_KEY?.trim());
}

interface GeminiResponse {
  candidates?: {
    content?: { parts?: { text?: string }[] };
    finishReason?: string;
  }[];
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
  };
  error?: { code: number; message: string; status: string };
}

/**
 * Classify a REST failure. Gemini reports errors as HTTP status + a JSON
 * `error` object rather than typed exceptions, so this reads the body instead
 * of catching a class — the REST equivalent of `asModelError` in the
 * Anthropic adapter, same job, different shape of evidence.
 */
function asModelError(status: number, body: GeminiResponse): ModelError {
  const message = body.error?.message ?? `HTTP ${status}`;
  if (status === 401 || status === 403) {
    return new ModelError("bad_key", message);
  }
  if (status === 429 || /quota|resource_exhausted/i.test(body.error?.status ?? "")) {
    return new ModelError("no_credit", message);
  }
  return new ModelError("transport", message);
}

export const googleProvider: Provider = {
  configured: googleConfigured,

  async run(opts: ProviderCallOptions): Promise<ProviderResult> {
    const key = opts.apiKey ?? process.env.GOOGLE_API_KEY?.trim();
    if (!key) {
      throw new ModelError(
        "no_key",
        "No Google key: set it in Settings, or GOOGLE_API_KEY in web/.env.local.",
      );
    }

    const started = Date.now();
    const url = `${BASE}/models/${encodeURIComponent(opts.model)}:generateContent?key=${key}`;
    let res: Response;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: opts.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: opts.prompt }] }],
          ...(opts.system
            ? { systemInstruction: { parts: [{ text: opts.system }] } }
            : {}),
          generationConfig: {
            maxOutputTokens: opts.maxTokens,
            // Found live, not read: Gemini 3.x's "thinking" tokens are billed
            // and counted AGAINST maxOutputTokens like any other output token
            // — a request that looked generous (900) was spent entirely on
            // unseen reasoning, leaving nothing for the visible answer. This
            // app's turns are one short reflection and one question; that is
            // not reasoning-shaped work, so thinking buys nothing here and
            // only spends the budget it needs to hold the actual reply.
            thinkingConfig: { thinkingBudget: 0 },
          },
        }),
      });
    } catch (e) {
      throw new ModelError(
        "transport",
        e instanceof Error ? e.message : "The Gemini call did not complete.",
      );
    }

    const body = (await res.json().catch(() => ({}))) as GeminiResponse;
    if (!res.ok) {
      throw asModelError(res.status, body);
    }

    const candidate = body.candidates?.[0];
    // Two different shapes of "not an answer", found live rather than read:
    // MAX_TOKENS means it ran out of room (fixable with a bigger budget or —
    // as above — less thinking); everything else (SAFETY, RECITATION, ...) is
    // an actual decline, the same shape of problem as Anthropic's
    // stop_reason "refusal". Conflating them under one kind is what this app
    // did on its first real Gemini call, and it reported the wrong thing to
    // fix.
    if (candidate?.finishReason === "MAX_TOKENS") {
      throw new ModelError(
        "truncated",
        "The model ran out of output budget before finishing.",
        "MAX_TOKENS",
      );
    }
    if (candidate?.finishReason && candidate.finishReason !== "STOP") {
      throw new ModelError(
        "refused",
        `The model stopped early: ${candidate.finishReason}.`,
        candidate.finishReason,
      );
    }

    const text = (candidate?.content?.parts ?? [])
      .map((p) => p.text ?? "")
      .join("")
      .trim();
    if (text.length === 0) {
      throw new ModelError("empty", `${opts.model} returned no text.`);
    }

    const usage: ModelUsage = {
      inputTokens: body.usageMetadata?.promptTokenCount ?? 0,
      outputTokens: body.usageMetadata?.candidatesTokenCount ?? 0,
      // Gemini has no cache-token concept in this call shape; always zero
      // rather than omitted, so costOf's formula needs no provider branch.
      cacheReadTokens: 0,
      cacheCreationTokens: 0,
    };

    return { text, model: opts.model, usage, ms: Date.now() - started };
  },
};
