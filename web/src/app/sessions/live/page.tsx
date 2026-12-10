import { notFound } from "next/navigation";
import { LIVE_SESSION_ENABLED, SAMPLE_INPUT_ENABLED } from "@/lib/flags";
import { SessionTurnLoop } from "@/components/session-turn-loop";
import { getStore } from "@/lib/store";
import { sessions } from "@/lib/cbt-fixtures";
import { topicExtractions } from "@/lib/transcript-fixtures";
import { aggregateTopics } from "@/lib/topic-analysis";
import {
  bridgeFromHistory,
  FIRST_SESSION_ORIENTATION,
} from "@/lib/session-openers";
import { StepBackLink } from "@/components/step-tabs";
import type { LiveSession } from "@/lib/live-session";

/**
 * /sessions/live — the interactive turn loop (docs/PLAN-SESSION-WORKFLOW.md).
 *
 * Phase 1–2 scaffold: a fresh session every visit, client-only state, no model.
 * The opening bridge is derived from the existing analysis fixtures (phase 5
 * swaps that for a real longitudinal profile). `?first=1` renders the
 * no-history first-session opening instead.
 *
 * Behind `BETTER_ME_LIVE_SESSION`. Folds into `/sessions/[id]/live` and retires
 * the standalone `/sessions/voice` in later phases.
 */
export default async function LiveSessionPage({
  searchParams,
}: {
  searchParams: Promise<{ first?: string; summary?: string; resume?: string }>;
}) {
  if (!LIVE_SESSION_ENABLED) notFound();

  const { first, summary, resume } = await searchParams;

  // `?resume=<session id>` picks an unfinished conversation back up. A draft
  // that is missing or unreadable simply means there is nothing to resume —
  // the page then opens a fresh session rather than failing, which is the
  // honest outcome and never loses anything that still exists.
  const draft = resume ? await getStore().readSessionDraft(resume) : null;
  const resumedState = (draft?.state as LiveSession | undefined) ?? null;
  const isFirstSession = first === "1" || first === "true";

  const { insights, sessions: realSessions, areas } = await getStore().read();
  const pendingNotes = (insights ?? [])
    .filter((i) => i.raiseNextSession && !i.consumedAt)
    .map((i) => ({ id: i.id, text: i.text }));

  // The bridge/recurringTopics below are still the fixture-based demo data
  // (session-openers.ts's own comment already flags that as a placeholder,
  // waiting on a real longitudinal profile). Grounding the opening-questions
  // model call in the REAL most-recent completed session's own words, on top
  // of that, is a small honest step short of replacing it outright — the
  // fixture questions were reading as generic because they never actually
  // reflected anything a real session said.
  const lastRealSession = [...(realSessions ?? [])]
    .filter((s) => s.status === "complete" && s.summary.trim())
    .sort((a, b) => b.ordinal - a.ordinal)[0];
  const lastSessionSummary = lastRealSession?.summary ?? null;

  const ordinalOf = (id: string) =>
    sessions.find((s) => s.id === id)?.ordinal ?? 0;
  const analysis = aggregateTopics(topicExtractions, {
    sessionsTotal: sessions.length,
    ordinalOf,
  });
  const bridge = isFirstSession ? null : bridgeFromHistory(analysis);
  const recurringTopics = analysis.topics
    .filter((t) => t.sessionCount >= 2)
    .map((t) => ({
      label: t.label,
      sessionOrdinals: t.sessionOrdinals,
      sessionsTotal: analysis.sessionsTotal,
    }));

  return (
    <div className="mx-auto max-w-3xl p-8">
      <StepBackLink href="/sessions/landing" />
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">
        Live session
      </h1>
      <p className="mb-7 max-w-prose text-sm text-neutral-400">
        A back-and-forth: you talk or type, and it reflects one thing back
        before handing the turn to you again. Anything dictated can be
        corrected before you send it. A learning demo, not therapy, and not
        for use in a crisis. When you wrap up, the session is kept in your
        list.
      </p>
      <SessionTurnLoop
        bridge={bridge}
        isFirstSession={isFirstSession}
        orientation={FIRST_SESSION_ORIENTATION}
        recurringTopics={recurringTopics}
        areas={areas}
        lastSessionSummary={lastSessionSummary}
        pendingNotes={pendingNotes}
        forceSummaryError={summary === "error"}
        resumed={resumedState}
        resumedId={resumedState ? resume ?? null : null}
        persist
        sampleInput={SAMPLE_INPUT_ENABLED}
      />
    </div>
  );
}
