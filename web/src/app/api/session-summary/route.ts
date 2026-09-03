/**
 * POST /api/session-summary — the async per-session summary job
 * (docs/UI-SESSION-FLOW.md §4).
 *
 * Body: `{ session: LiveSession, recurringTopics: [...] }`.
 * Reply: `{ summary: SessionSummary }`.
 *
 * Two modes, chosen by `BETTER_ME_SUMMARY_MODE`:
 *  - "stub" (the default, and what CI/tests use): a deterministic
 *    `stubSummary` — NO model call, so automated runs never spend opencode-go
 *    budget.
 *  - "live": one `runModel` call on the cheap prose model, parsed strictly;
 *    if it does not return, falls back to the stub rather than erroring.
 *
 * Loopback-only, like the transcribe route: this shells out to `opencode` and
 * is a dev-machine feature.
 */

import {
  buildSummaryPrompt,
  parseSessionSummary,
  stubSummary,
  type SummaryInput,
} from "@/lib/session-summary";
import { runModel, DEFAULT_PROSE_MODEL } from "@/lib/opencode";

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

  try {
    const text = await runModel({
      model: DEFAULT_PROSE_MODEL,
      prompt: buildSummaryPrompt(input),
      timeoutMs: 120_000,
    });
    const summary = parseSessionSummary(text, {
      session: input.session,
      recurringTopics: input.recurringTopics,
      model: DEFAULT_PROSE_MODEL,
    });
    return Response.json({ summary });
  } catch {
    // The model did not return usable output. Fall back to the deterministic
    // summary rather than showing nothing — but say which one it is (model:
    // "stub"). Never fabricate.
    return Response.json({ summary: stubSummary(input), fellBack: true });
  }
}
