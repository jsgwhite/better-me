/**
 * POST /api/session-gist — a short label for each of the person's own turns
 * this session, for the "Before you go" recap. See session-gist.ts.
 *
 * Body: `{ turns: string[] }`. Reply: `{ labels: string[] }` on success, or
 * `{ rejected: true, reason }` — the caller already has an honest fallback
 * (a plain word-truncation of each turn), so a rejection is never a dead end.
 *
 * Loopback-only, like the other session routes. Nothing is persisted —
 * these labels exist only for this one screen, this one render.
 */
import { buildGistPrompt, parseGist } from "@/lib/session-gist";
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

export async function POST(req: Request): Promise<Response> {
  try {
    assertLoopback(req);
  } catch (r) {
    if (r instanceof Response) return r;
    throw r;
  }

  let turns: string[];
  try {
    const body = (await req.json()) as { turns?: unknown };
    if (!Array.isArray(body.turns) || body.turns.some((t) => typeof t !== "string")) {
      return new Response("Expected { turns: string[] }.", { status: 400 });
    }
    turns = body.turns as string[];
  } catch {
    return new Response("Bad request body.", { status: 400 });
  }

  if (turns.length === 0) return Response.json({ labels: [] });

  const choice = await resolveModelChoice();
  if (!choice.configured) {
    return Response.json({ rejected: true, reason: "no_key" });
  }

  const store = getStore();
  const calledAt = new Date().toISOString();
  try {
    const result = await runModel({
      prompt: buildGistPrompt(turns),
      maxTokens: 300,
      model: choice.model,
      apiKey: choice.apiKey ?? undefined,
      signal: req.signal,
    });
    const labels = parseGist(result.text, turns.length);
    if (!labels) throw new Error("labels did not match the turns given");

    await store
      .logModelCall({
        calledAt,
        model: result.model,
        purpose: "session_gist",
        inputTokens: result.usage.inputTokens,
        outputTokens: result.usage.outputTokens,
        cacheReadTokens: result.usage.cacheReadTokens,
        cacheCreationTokens: result.usage.cacheCreationTokens,
        costUsd: result.costUsd,
        ms: result.ms,
        ok: true,
      })
      .catch(() => {});

    return Response.json({ labels });
  } catch (e) {
    await store
      .logModelCall({
        calledAt,
        model: choice.model,
        purpose: "session_gist",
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
    return Response.json({ rejected: true, reason: e instanceof ModelError ? e.kind : "parse" });
  }
}
