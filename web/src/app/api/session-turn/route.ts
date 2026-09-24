/**
 * POST /api/session-turn — one model-written counsellor reply.
 *
 * This route is the whole LLM integration in miniature, and the order of the
 * steps is the point. Every LLM feature in any domain has this shape; only the
 * prompt and the validator change.
 *
 *   1. GATE (deterministic, in code)   — decide whether to call at all
 *   2. CONTEXT (your own data)         — what the model is allowed to know
 *   3. PROMPT (a pure function)        — assembled, testable, no IO
 *   4. CALL (streaming, costed)        — the only non-deterministic step
 *   5. PARSE + VALIDATE (in code)      — reject anything you would not ship
 *   6. FALL BACK (never nothing)       — a deterministic answer always exists
 *   7. RECORD (tokens, cost, outcome)  — what it cost, whether it worked
 *
 * Steps 1, 5 and 6 are what make step 4 safe to depend on. A model call is an
 * untrusted subroutine that occasionally returns prose instead of JSON, and the
 * code either treats it that way or discovers it in production.
 *
 * Body: `{ session, personText, personalContextWanted? }`
 * Reply: `{ turn }` — always. `turn.model` says what produced it, including
 * "scripted" when the model was not used or its answer was rejected.
 */

import { NextResponse } from "next/server";
import {
  buildTurnPrompt,
  crisisTurn,
  distressInTurn,
  lensFor,
  parseTurn,
  previousQuestions,
  TurnRejected,
  type CounsellorTurn,
} from "@/lib/counsellor-turn";
import { oneReflectionFor } from "@/lib/counsellor-reflections";
import { runModel, ModelError } from "@/lib/model";
import { resolveModelChoice } from "@/lib/model-selection";
import { getStore } from "@/lib/store";
import { personalContext, personalContextIsBare } from "@/lib/personal-context";
import { sessionThreads } from "@/lib/session-threads";
import { today } from "@/lib/today";
import type { LiveSession } from "@/lib/live-session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** The deterministic answer. Always available, never a placeholder. */
function scriptedTurn(session: LiveSession, personText: string): CounsellorTurn {
  const r = oneReflectionFor(personText, [], session.setup.lean ?? null);
  return {
    reflection: r.text,
    question: "",
    followUp: null,
    suggestion: null,
    modality: r.modality,
    model: "scripted",
  };
}

async function contextFor(): Promise<string | null> {
  try {
    const snap = await getStore().read();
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
    const input = {
      goals: snap.goals,
      areas: snap.areas,
      piemRatings: snap.piemRatings ?? [],
      goalAreas: snap.goalAreas ?? [],
      openThreads: threads.map((t) => ({
        goalStatement: t.goal.statement,
        raisedOn: t.raisedOn,
        lastLoggedOn:
          t.measures
            .map((m) => m.lastLoggedOn)
            .filter((d): d is string => d !== null)
            .sort()
            .at(-1) ?? null,
      })),
    };
    return personalContextIsBare(input)
      ? null
      : personalContext(input, { today: today() });
  } catch {
    return null;
  }
}

export async function POST(req: Request): Promise<Response> {
  let session: LiveSession;
  let personText: string;
  try {
    const body = (await req.json()) as { session: LiveSession; personText: string };
    if (!body?.session?.turns || typeof body.personText !== "string") {
      return new Response("Expected { session, personText }.", { status: 400 });
    }
    session = body.session;
    personText = body.personText;
  } catch {
    return new Response("Bad request body.", { status: 400 });
  }

  // 1. GATE. Runs before anything else and cannot be configured away. The
  //    model is not consulted, so it has no opportunity to talk past it.
  if (distressInTurn(personText)) {
    return NextResponse.json({ turn: crisisTurn(), gated: true });
  }

  // Which model, and whose key — resolved once, from Settings (a real user's
  // choice) falling back to the environment (this machine's .env.local).
  const choice = await resolveModelChoice();

  // Model off or unconfigured is a normal state, not an error.
  if (!choice.configured) {
    return NextResponse.json({
      turn: scriptedTurn(session, personText),
      reason: "no_key",
    });
  }

  // 2. CONTEXT — the person's own rows, never anyone else's.
  const context = await contextFor();
  // 3. PROMPT — pure, unit-tested, no IO.
  const prompt = buildTurnPrompt({
    session,
    personText,
    lean: lensFor(session),
    personalContext: context,
    previousQuestions: previousQuestions(session),
    suggestionsOff: session.setup.suggestionsOff,
  });

  const store = getStore();
  const calledAt = new Date().toISOString();

  try {
    // 4. CALL. Forward the INCOMING request's own abort signal, not just an
    // internal one: React's dev-mode Strict Mode double-invokes this effect
    // (mount -> cleanup -> mount) to surface exactly this class of bug, and
    // the client aborts its stale fetch on that cleanup. Without wiring
    // req.signal through, both requests still ran to completion and both got
    // billed - found live, on a real Gemini call, as two logged rows for one
    // visible reply.
    const result = await runModel({
      prompt,
      maxTokens: 900,
      model: choice.model,
      apiKey: choice.apiKey ?? undefined,
      signal: req.signal,
    });
    // 5. PARSE + VALIDATE — throws rather than trimming.
    const turn = parseTurn(result.text, {
      model: result.model,
      modality: lensFor(session),
    });

    // 7. RECORD
    await store
      .logModelCall({
        calledAt,
        model: result.model,
        purpose: "session_turn",
        inputTokens: result.usage.inputTokens,
        outputTokens: result.usage.outputTokens,
        cacheReadTokens: result.usage.cacheReadTokens,
        cacheCreationTokens: result.usage.cacheCreationTokens,
        costUsd: result.costUsd,
        ms: result.ms,
        ok: true,
      })
      .catch(() => {});

    return NextResponse.json({ turn, costUsd: result.costUsd });
  } catch (e) {
    // 6. FALL BACK. A rejected turn and a transport problem land here alike:
    //    the person gets the scripted move, and the reason is reported rather
    //    than dressed up as the model having nothing to say.
    const reason =
      e instanceof TurnRejected
        ? `rejected:${e.rule}`
        : e instanceof ModelError
          ? e.kind
          : "unknown";

    await store
      .logModelCall({
        calledAt,
        model: choice.model,
        purpose: "session_turn",
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
        costUsd: 0,
        ms: Date.now() - Date.parse(calledAt),
        ok: false,
        reason,
      })
      .catch(() => {});

    return NextResponse.json({
      turn: scriptedTurn(session, personText),
      reason,
    });
  }
}
