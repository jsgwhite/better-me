/**
 * POST /api/entity-proposal — turn a sentence into PROPOSED goals, todos and
 * habits. Body: `{ text }`. Reply: `{ items, questions, notes }` or
 * `{ rejected: true, reason }`. This route never writes entities: the person
 * confirms each card in the UI, which calls the ordinary server actions. The
 * only write here is the model_calls log row. Loopback-only.
 */
import { proposeEntities } from "@/lib/entity-proposal-flow";
import { runModel, ModelError } from "@/lib/model";
import { resolveModelChoice } from "@/lib/model-selection";
import { getStore } from "@/lib/store";
import { today } from "@/lib/today";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function assertLoopback(req: Request): void {
  const raw = (req.headers.get("host") ?? "").trim().toLowerCase();
  const host = raw.startsWith("[") ? raw.slice(1, raw.indexOf("]")) : raw.split(":")[0];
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

  let body: { text?: unknown };
  try {
    body = (await req.json()) as { text?: unknown };
  } catch {
    return new Response("Bad request body.", { status: 400 });
  }
  if (typeof body.text !== "string") return new Response("Bad request body.", { status: 400 });

  const store = getStore();
  const snap = await store.read();
  const goals = snap.goals.map((g) => ({ id: g.id, statement: g.statement }));
  const habits = snap.metrics.map((m) => ({ id: m.id, name: m.name, valueKind: m.valueKind }));
  const calledAt = new Date().toISOString();
  const choice = await resolveModelChoice();

  const log = (ok: boolean, reason: string | undefined, r?: { model?: string; usage?: unknown; ms?: number; costUsd?: number }) => {
    const u = (r?.usage ?? {}) as Record<string, number>;
    return store
      .logModelCall({
        calledAt,
        model: r?.model ?? choice.model,
        purpose: "entity_proposal",
        inputTokens: u.inputTokens ?? 0,
        outputTokens: u.outputTokens ?? 0,
        cacheReadTokens: u.cacheReadTokens ?? 0,
        cacheCreationTokens: u.cacheCreationTokens ?? 0,
        costUsd: r?.costUsd ?? 0,
        ms: r?.ms ?? Date.now() - Date.parse(calledAt),
        ok,
        ...(reason ? { reason } : {}),
      })
      .catch(() => {});
  };

  try {
    const outcome = await proposeEntities({
      text: body.text,
      goals,
      habits,
      todayIso: today(),
      callModel: async (prompt) => {
        if (!choice.configured) throw new ModelError("no_key", "no model configured");
        const r = await runModel({
          prompt,
          maxTokens: 800,
          model: choice.model,
          apiKey: choice.apiKey ?? undefined,
          signal: req.signal,
        });
        return { text: r.text, model: r.model, usage: r.usage, ms: r.ms, costUsd: r.costUsd };
      },
    });
    if (!outcome.ok) {
      // Gate refusals never reached a model, so there is nothing to log.
      if (outcome.model) await log(false, outcome.reason);
      return Response.json({ rejected: true, reason: outcome.reason });
    }
    await log(true, undefined, outcome);
    return Response.json({ ...outcome.proposal, known: { goals, habits } });
  } catch (e) {
    const reason = e instanceof ModelError ? e.kind : "parse";
    if (!(e instanceof ModelError && e.kind === "no_key")) await log(false, reason);
    return Response.json({ rejected: true, reason });
  }
}
