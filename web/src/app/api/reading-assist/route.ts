/**
 * POST /api/reading-assist — summarise a saved reading, or answer a question
 * about it, using only its own stored body.
 *
 * Body: `{ readingId, mode: "summarise" | "ask", question? }`.
 * Reply: `{ text }` on success (and the summary is persisted for
 * `mode: "summarise"`, replacing any prior one), or `{ rejected: true,
 * reason }` on any gate/parse/model failure.
 *
 * Loopback-only, like the other session/reading routes.
 */
import {
  buildReadingAssistPrompt,
  parseReadingAssist,
  readingAssistGateFor,
  ReadingAssistRejected,
  type ReadingAssistMode,
} from "@/lib/reading-assist";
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
  readingId?: string;
  mode?: ReadingAssistMode;
  question?: string;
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

  if (!body.readingId || (body.mode !== "summarise" && body.mode !== "ask")) {
    return new Response("Bad request body.", { status: 400 });
  }

  const store = getStore();
  const { readings } = await store.read();
  const reading = readings.find((r) => r.id === body.readingId);
  if (!reading) {
    return Response.json({ rejected: true, reason: "not_found" });
  }

  const gate = readingAssistGateFor(reading.body, body.mode, body.question);
  if (gate) {
    return Response.json({ rejected: true, reason: gate });
  }

  const choice = await resolveModelChoice();
  if (!choice.configured) {
    return Response.json({ rejected: true, reason: "no_key" });
  }

  const calledAt = new Date().toISOString();
  const prompt = buildReadingAssistPrompt({
    mode: body.mode,
    body: reading.body!,
    question: body.question,
  });
  const purpose = body.mode === "summarise" ? "reading_summarise" : "reading_ask";

  try {
    const result = await runModel({
      prompt,
      maxTokens: 400,
      model: choice.model,
      apiKey: choice.apiKey ?? undefined,
      signal: req.signal,
    });
    const parsed = parseReadingAssist(result.text, { body: reading.body! });

    await store
      .logModelCall({
        calledAt,
        model: result.model,
        purpose,
        inputTokens: result.usage.inputTokens,
        outputTokens: result.usage.outputTokens,
        cacheReadTokens: result.usage.cacheReadTokens,
        cacheCreationTokens: result.usage.cacheCreationTokens,
        costUsd: result.costUsd,
        ms: result.ms,
        ok: true,
      })
      .catch(() => {});

    if (body.mode === "summarise") {
      await store.setReadingSummary({
        readingId: reading.id,
        text: parsed.text,
        model: result.model,
        createdAt: new Date().toISOString(),
      });
    }

    return Response.json({ text: parsed.text });
  } catch (e) {
    await store
      .logModelCall({
        calledAt,
        model: choice.model,
        purpose,
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
        costUsd: 0,
        ms: Date.now() - Date.parse(calledAt),
        ok: false,
        reason: e instanceof ModelError ? e.kind : e instanceof ReadingAssistRejected ? e.rule : "parse",
      })
      .catch(() => {});
    return Response.json({
      rejected: true,
      reason: e instanceof ModelError ? e.kind : e instanceof ReadingAssistRejected ? e.rule : "parse",
    });
  }
}
