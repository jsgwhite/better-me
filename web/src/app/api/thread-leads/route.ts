/**
 * POST /api/thread-leads — "things you could look for" on one open thread.
 *
 * Body: `{ goalId }`. Reply: `{ leads, limits, searchTerms }` on success, or
 * `{ rejected: true, reason }` on any gate/parse/model failure — there is no
 * fallback content here, an empty result is honest.
 *
 * Named suggestions only, never "found" — see thread-leads.ts's own header
 * for why. Loopback-only, like the other session/reading routes.
 */
import {
  buildThreadLeadsPrompt,
  parseThreadLeads,
  threadLeadsGateFor,
  ThreadLeadsRejected,
} from "@/lib/thread-leads";
import { sessionThreads } from "@/lib/session-threads";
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

interface Body {
  goalId?: string;
}

export async function POST(req: Request): Promise<Response> {
  try {
    assertLoopback(req);
  } catch (r) {
    if (r instanceof Response) return r;
    throw r;
  }

  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return new Response("Bad request body.", { status: 400 });
  }
  if (!body.goalId) {
    return new Response("Bad request body.", { status: 400 });
  }

  const store = getStore();
  const snap = await store.read();
  const { threads } = sessionThreads(
    {
      insights: snap.insights,
      goals: snap.goals,
      tasks: snap.tasks,
      metrics: snap.metrics,
      entries: snap.entries,
      sessions: snap.sessions,
      goalMetrics: snap.goalMetrics,
    },
    { today: today() },
  );
  const thread = threads.find((t) => t.goal.id === body.goalId);
  if (!thread) {
    return Response.json({ rejected: true, reason: "not_found" });
  }

  const gate = threadLeadsGateFor(thread.goal.statement, thread.insight.text);
  if (gate) {
    return Response.json({ rejected: true, reason: gate });
  }

  const choice = await resolveModelChoice();
  if (!choice.configured) {
    return Response.json({ rejected: true, reason: "no_key" });
  }

  const calledAt = new Date().toISOString();
  const prompt = buildThreadLeadsPrompt({
    goalStatement: thread.goal.statement,
    insightText: thread.insight.text,
  });

  try {
    const result = await runModel({
      prompt,
      maxTokens: 500,
      model: choice.model,
      apiKey: choice.apiKey ?? undefined,
      signal: req.signal,
    });
    const parsed = parseThreadLeads(result.text);

    await store
      .logModelCall({
        calledAt,
        model: result.model,
        purpose: "thread_leads",
        inputTokens: result.usage.inputTokens,
        outputTokens: result.usage.outputTokens,
        cacheReadTokens: result.usage.cacheReadTokens,
        cacheCreationTokens: result.usage.cacheCreationTokens,
        costUsd: result.costUsd,
        ms: result.ms,
        ok: true,
      })
      .catch(() => {});

    return Response.json(parsed);
  } catch (e) {
    await store
      .logModelCall({
        calledAt,
        model: choice.model,
        purpose: "thread_leads",
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
        costUsd: 0,
        ms: Date.now() - Date.parse(calledAt),
        ok: false,
        reason: e instanceof ModelError ? e.kind : e instanceof ThreadLeadsRejected ? e.rule : "parse",
      })
      .catch(() => {});
    return Response.json({
      rejected: true,
      reason: e instanceof ModelError ? e.kind : e instanceof ThreadLeadsRejected ? e.rule : "parse",
    });
  }
}
