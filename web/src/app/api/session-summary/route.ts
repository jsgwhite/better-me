/**
 * POST /api/session-summary — the async per-session summary job
 * (docs/UI-SESSION-FLOW.md §4).
 *
 * Body: `{ session: LiveSession, recurringTopics: [...], storeId?: string }`.
 * Reply: `{ summary: SessionSummary, kept: boolean, keptReason?: string }`.
 *
 * A summary the model wrote is kept with the session row `storeId` (#65,
 * decision record 0005), and only that one: the stub and every fallback reply
 * `kept: false`, because a kept summary is later shown as the model's reading.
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
import { runModel, ModelError } from "@/lib/model";
import { resolveModelChoice } from "@/lib/model-selection";
import { getStore } from "@/lib/store";
import { personalContext, personalContextIsBare } from "@/lib/personal-context";
import { sessionThreads } from "@/lib/session-threads";
import { today } from "@/lib/today";
import { keepSessionSummary, type KeepResult } from "@/lib/session-summary-keep";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MODE = process.env.BETTER_ME_SUMMARY_MODE ?? "stub";

/** The reply's `kept` / `keptReason` fields, from a keep result. */
function keptFields(k: KeepResult): { kept: boolean; keptReason?: string } {
  return k.kept ? { kept: true } : { kept: false, keptReason: k.reason };
}

const NOT_A_MODEL_READING = { kept: false, keptReason: "not a model's reading" };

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
  let storeId: string | null = null;
  try {
    const body = (await req.json()) as SummaryInput & { storeId?: unknown };
    if (!body?.session?.id || !Array.isArray(body.session.turns)) {
      return new Response("Expected { session, recurringTopics }.", { status: 400 });
    }
    input = { session: body.session, recurringTopics: body.recurringTopics ?? [] };
    storeId = typeof body.storeId === "string" ? body.storeId : null;
  } catch {
    return new Response("Bad request body.", { status: 400 });
  }

  if (MODE !== "live") {
    // small delay so the "running" state is real for the UI
    await new Promise((r) => setTimeout(r, 400));
    return Response.json({ summary: stubSummary(input), ...NOT_A_MODEL_READING });
  }

  // Which model, and whose key — resolved once, from Settings, falling back
  // to the environment. Same resolver the turn loop uses, so the two paths
  // cannot silently disagree about what "configured" means.
  const choice = await resolveModelChoice();
  if (!choice.configured) {
    // Not an error: an unconfigured app is a normal state and should say so
    // rather than look like a model that had nothing to offer.
    return Response.json({
      summary: stubSummary(input),
      fellBack: true,
      reason: "no_key",
      ...NOT_A_MODEL_READING,
    });
  }

  const store = getStore();
  const calledAt = new Date().toISOString();

  // The person's own record, so the summary can decide WHAT to surface first.
  // Read failures are not fatal: a summary without context is still honest,
  // and losing the whole summary over it would be the worse trade.
  let context: string | null = null;
  try {
    const snap = await store.read();
    const { threads } = sessionThreads(
      {
        insights: snap.insights ?? [],
        goals: snap.goals,
        tasks: snap.tasks,
        metrics: snap.metrics,
        entries: snap.entries,
        sessions: snap.sessions,
        goalMetrics: snap.goalMetrics ?? [],
      },
      { today: today() },
    );
    const ctxInput = {
      goals: snap.goals,
      areas: snap.areas,
      piemRatings: snap.piemRatings ?? [],
      goalAreas: snap.goalAreas ?? [],
      openThreads: threads.map((t) => ({
        goalStatement: t.goal.statement,
        raisedOn: t.raisedOn,
        // A thread has one date per measure; the thread's own "last logged" is
        // the most recent across them. null when nothing was ever logged —
        // which is a different fact from a long-ago date, and stays distinct.
        lastLoggedOn:
          t.measures
            .map((m) => m.lastLoggedOn)
            .filter((d): d is string => d !== null)
            .sort()
            .at(-1) ?? null,
      })),
    };
    // Nothing recorded: send no block at all. Headings full of "none" read as
    // a portrait of an empty life rather than an empty database.
    if (!personalContextIsBare(ctxInput)) {
      context = personalContext(ctxInput, { today: today() });
    }
  } catch {
    context = null;
  }

  try {
    const result = await runModel({
      prompt: buildSummaryPrompt({ ...input, personalContext: context }),
      maxTokens: 4000,
      model: choice.model,
      apiKey: choice.apiKey ?? undefined,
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
    // Keep it with the session. A failed write is reported, never thrown: the
    // summary is still shown, it just says it was not kept.
    const kept = await keepSessionSummary(store, storeId, summary);
    return Response.json({ summary, ...keptFields(kept) });
  } catch (e) {
    // The call happened even though it produced nothing usable — keep the row.
    await store
      .logModelCall({
        calledAt,
        model: choice.model,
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
    // Say WHY it fell back. "no_credit" and "bad_key" are the person's to fix
    // and a generic failure message would send them looking in the wrong place.
    return Response.json({
      summary: stubSummary(input),
      fellBack: true,
      reason: e instanceof ModelError ? e.kind : "parse",
      ...NOT_A_MODEL_READING,
    });
  }
}
