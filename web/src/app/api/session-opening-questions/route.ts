/**
 * POST /api/session-opening-questions — 2-3 opening questions grounded in
 * this person's own recurring topics, offered in place of the fixed opener
 * bank on the live-session setup screen.
 *
 * Body: `{ isFirstSession, bridgeInvitation, recurringTopics, goal }`.
 * Reply: `{ questions: string[] }` on success, or `{ rejected: true, reason }`
 * on any gate/parse/model failure — the caller already has a working fixed
 * bank to fall back to, so a rejection here is never a dead end.
 *
 * Called fire-and-forget from the opening screen, before a session even
 * exists — nothing is persisted, but every attempt is still costed and
 * logged to `model_calls` like every other model call in this app.
 *
 * Loopback-only, like the other session routes.
 */
import {
  buildOpeningQuestionsPrompt,
  parseOpeningQuestions,
  OpeningQuestionsRejected,
} from "@/lib/session-opening-questions";
import { runModel, ModelError } from "@/lib/model";
import { resolveModelChoice } from "@/lib/model-selection";
import { getStore } from "@/lib/store";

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
  isFirstSession?: boolean;
  bridgeInvitation?: string | null;
  recurringTopics?: { label: string; sessionOrdinals: number[]; sessionsTotal: number }[];
  lastSessionSummary?: string | null;
  goal?: string | null;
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

  const choice = await resolveModelChoice();
  if (!choice.configured) {
    return Response.json({ rejected: true, reason: "no_key" });
  }

  const store = getStore();
  const calledAt = new Date().toISOString();
  const prompt = buildOpeningQuestionsPrompt({
    isFirstSession: !!body.isFirstSession,
    bridgeInvitation: body.bridgeInvitation ?? null,
    recurringTopics: body.recurringTopics ?? [],
    lastSessionSummary: body.lastSessionSummary ?? null,
    goal: body.goal ?? null,
  });

  try {
    const result = await runModel({
      prompt,
      maxTokens: 300,
      model: choice.model,
      apiKey: choice.apiKey ?? undefined,
      signal: req.signal,
    });
    const questions = parseOpeningQuestions(result.text);

    await store
      .logModelCall({
        calledAt,
        model: result.model,
        purpose: "session_opening_questions",
        inputTokens: result.usage.inputTokens,
        outputTokens: result.usage.outputTokens,
        cacheReadTokens: result.usage.cacheReadTokens,
        cacheCreationTokens: result.usage.cacheCreationTokens,
        costUsd: result.costUsd,
        ms: result.ms,
        ok: true,
      })
      .catch(() => {});

    return Response.json({ questions });
  } catch (e) {
    await store
      .logModelCall({
        calledAt,
        model: choice.model,
        purpose: "session_opening_questions",
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
        costUsd: 0,
        ms: Date.now() - Date.parse(calledAt),
        ok: false,
        reason: e instanceof ModelError ? e.kind : e instanceof OpeningQuestionsRejected ? e.rule : "parse",
      })
      .catch(() => {});
    return Response.json({
      rejected: true,
      reason: e instanceof ModelError ? e.kind : e instanceof OpeningQuestionsRejected ? e.rule : "parse",
    });
  }
}
