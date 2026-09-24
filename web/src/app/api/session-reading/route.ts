/**
 * POST /api/session-reading — read one already-recorded session through one
 * therapeutic lens, on explicit request.
 *
 * Unlike /api/session-turn (mid-session, called on every person turn) and
 * /api/session-summary (called once, automatically, on wrap-up), this is
 * only ever called by a person clicking "Read this session" for a specific
 * modality on the session's own analysis page — so there is no stub/live
 * mode to gate CI spend: an unconfigured model (the normal CI/test state)
 * already returns the honest "not run" result with no call made.
 *
 * Body: `{ sessionId, modalityId }`.
 * Reply: `{ analysis: ModalityAnalysis }` on success, or
 *        `{ rejected: true, reason }` on any gate/parse/model failure —
 *        never a fabricated reading. Nothing is persisted on a rejection.
 */

import { getStore } from "@/lib/store";
import {
  buildReadingPrompt,
  parseReading,
  readingGateFor,
  ReadingRejected,
} from "@/lib/session-reading";
import { modalityById, type ModalityId } from "@/lib/session-analysis";
import { runModel, ModelError } from "@/lib/model";
import { resolveModelChoice } from "@/lib/model-selection";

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

  let sessionId: string;
  let modalityId: string;
  try {
    const body = (await req.json()) as { sessionId?: string; modalityId?: string };
    if (!body?.sessionId || !body?.modalityId) {
      return new Response("Expected { sessionId, modalityId }.", { status: 400 });
    }
    sessionId = body.sessionId;
    modalityId = body.modalityId;
  } catch {
    return new Response("Bad request body.", { status: 400 });
  }

  if (!modalityById(modalityId)) {
    return Response.json({ rejected: true, reason: "unknown_modality" });
  }

  const store = getStore();
  const snap = await store.read();
  const session = snap.sessions.find((s) => s.id === sessionId);
  if (!session) {
    return new Response("No such session.", { status: 404 });
  }
  // A real whisper capture (transcripts table) if one exists; otherwise the
  // session's own summary — which is not a paraphrase, it's built directly
  // from the person's own typed/dictated turns, and the page already shows
  // it verbatim as "What you said". Most live sessions are typed rather
  // than voice-captured, so THIS is the source that actually has content
  // for the common case — found live, testing against a real typed
  // session that had no transcripts row at all.
  const transcript = snap.transcripts.find((t) => t.sessionId === sessionId);
  const transcriptText = transcript
    ? transcript.segments.map((s) => s.text.trim()).join(" ")
    : (session.summary ?? "").trim();

  // 1. GATE — deterministic, before any call, and not configurable away.
  const gate = readingGateFor(transcriptText, modalityId);
  if (gate) {
    return Response.json({ rejected: true, reason: gate });
  }

  // Which model, and whose key — the same resolver every model-calling
  // route in this app uses, so "configured" cannot mean something
  // different here than it does mid-session.
  const choice = await resolveModelChoice();
  if (!choice.configured) {
    return Response.json({ rejected: true, reason: "no_key" });
  }

  const calledAt = new Date().toISOString();
  const prompt = buildReadingPrompt({
    transcriptText,
    modalityId: modalityId as ModalityId,
    goal: session.summary || null,
  });

  try {
    const result = await runModel({
      prompt,
      maxTokens: 900,
      model: choice.model,
      apiKey: choice.apiKey ?? undefined,
      signal: req.signal,
    });
    const reading = parseReading(result.text, { transcriptText });

    await store
      .logModelCall({
        calledAt,
        model: result.model,
        purpose: "session_reading",
        inputTokens: result.usage.inputTokens,
        outputTokens: result.usage.outputTokens,
        cacheReadTokens: result.usage.cacheReadTokens,
        cacheCreationTokens: result.usage.cacheCreationTokens,
        costUsd: result.costUsd,
        ms: result.ms,
        ok: true,
      })
      .catch(() => {});

    const analysis = await store.createSessionAnalysis({
      sessionId,
      modalityId,
      model: result.model,
      observations: reading.observations,
      questions: reading.questions,
      limits: reading.limits,
    });
    return Response.json({ analysis });
  } catch (e) {
    await store
      .logModelCall({
        calledAt,
        model: choice.model,
        purpose: "session_reading",
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
        costUsd: 0,
        ms: Date.now() - Date.parse(calledAt),
        ok: false,
        reason: e instanceof ModelError ? e.kind : e instanceof ReadingRejected ? e.rule : "parse",
      })
      .catch(() => {});
    // Never fabricate: a rejected or failed reading persists nothing, and
    // the page's existing "not run" state is already the honest fallback.
    return Response.json({
      rejected: true,
      reason: e instanceof ModelError ? e.kind : e instanceof ReadingRejected ? e.rule : "parse",
    });
  }
}
