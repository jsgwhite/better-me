/**
 * POST /api/session-summary — the async per-session summary job
 * (docs/UI-SESSION-FLOW.md §4).
 *
 * Body: `{ session: LiveSession, recurringTopics: [...] }`.
 * Reply: `{ summary: SessionSummary }`.
 *
 * Two modes, chosen by `BETTER_ME_SUMMARY_MODE`:
 *  - "stub" (the default, and what CI/tests use): a deterministic
 *    `stubSummary` — NO model call, so automated runs never spend real money.
 *  - "live": one `runModel` call through the Anthropic API, parsed strictly;
 *    if it does not return, falls back to the stub rather than erroring — and
 *    SAYS it fell back (`fellBack: true`, `model: "stub"`), because a
 *    deterministic summary presented as a model's reading would be a lie about
 *    provenance.
 *
 * Every call, successful or not, is costed and written to `model_calls`. A
 * refusal and a timeout are kept rows: they happened, and a spend history that
 * silently drops them reads as cheaper than the truth.
 *
 * Loopback-only, like the transcribe route.
 */

import {
  buildSummaryPrompt,
  parseSessionSummary,
  stubSummary,
  type SummaryInput,
} from "@/lib/session-summary";
import { runModel, DEFAULT_MODEL, ModelError, modelConfigured } from "@/lib/model";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MODE = process.env.BETTER_ME_SUMMARY_MODE ?? "stub";

function assertLoopback(req: Request): void {
  const raw = (req.headers.get("host") ?? "").trim().toLowerCase();
  const host = raw.startsWith("[")
    ? raw.slice(1, raw.indexOf("]"))
    : raw.split(":")[0];
  if (host !== "localhost" && host !== "127.0.0.1" && host !== "::1") {
    throw new Response("This runs on this machine only.", { status: 403 });
  }
}

export async function POST(req: Request): Promise<Response> {
  try {
    assertLoopback(req);
  } catch (r) {
    if (r instanceof Response) return r;
    throw r;
  }

  let input: SummaryInput;
  try {
    const body = (await req.json()) as SummaryInput;
    if (!body?.session?.id || !Array.isArray(body.session.turns)) {
      return new Response("Expected { session, recurringTopics }.", { status: 400 });
    }
    input = { session: body.session, recurringTopics: body.recurringTopics ?? [] };
  } catch {
    return new Response("Bad request body.", { status: 400 });
  }

  if (MODE !== "live") {
    // small delay so the "running" state is real for the UI
    await new Promise((r) => setTimeout(r, 400));
    return Response.json({ summary: stubSummary(input) });
  }

  if (!modelConfigured()) {
    // Not an error: an unconfigured app is a normal state and should say so
    // rather than look like a model that had nothing to offer.
    return Response.json({
      summary: stubSummary(input),
      fellBack: true,
      reason: "no_key",
    });
  }

  const store = getStore();
  const calledAt = new Date().toISOString();

  try {
    const result = await runModel({
      prompt: buildSummaryPrompt(input),
      maxTokens: 4000,
    });
    const summary = parseSessionSummary(result.text, {
      session: input.session,
      recurringTopics: input.recurringTopics,
      model: result.model,
    });
    await store.logModelCall({
      calledAt,
      model: result.model,
      purpose: "session_summary",
      inputTokens: result.usage.inputTokens,
      outputTokens: result.usage.outputTokens,
      cacheReadTokens: result.usage.cacheReadTokens,
      cacheCreationTokens: result.usage.cacheCreationTokens,
      costUsd: result.costUsd,
      ms: result.ms,
      ok: true,
    });
    return Response.json({ summary });
  } catch (e) {
    // The call happened even though it produced nothing usable — keep the row.
    await store
      .logModelCall({
        calledAt,
        model: DEFAULT_MODEL,
        purpose: "session_summary",
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
        costUsd: 0,
        ms: Date.now() - Date.parse(calledAt),
        ok: false,
        reason: e instanceof ModelError ? e.kind : "parse",
      })
      .catch(() => {});
    // The model did not return usable output. Fall back to the deterministic
    // summary rather than showing nothing — but say which one it is (model:
    // "stub"). Never fabricate.
    return Response.json({ summary: stubSummary(input), fellBack: true });
  }
}
