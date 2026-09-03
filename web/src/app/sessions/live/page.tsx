import { notFound } from "next/navigation";
import Link from "next/link";
import { LIVE_SESSION_ENABLED } from "@/lib/flags";
import { SessionTurnLoop } from "@/components/session-turn-loop";
import { sessions } from "@/lib/cbt-fixtures";
import { topicExtractions } from "@/lib/transcript-fixtures";
import { aggregateTopics } from "@/lib/topic-analysis";
import {
  bridgeFromHistory,
  FIRST_SESSION_ORIENTATION,
} from "@/lib/session-openers";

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
  searchParams: Promise<{ first?: string; summary?: string }>;
}) {
  if (!LIVE_SESSION_ENABLED) notFound();

  const { first, summary } = await searchParams;
  const isFirstSession = first === "1" || first === "true";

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
      <Link
        href="/sessions"
        className="mb-4 inline-block text-xs text-neutral-400 hover:text-neutral-200"
      >
        ← All sessions
      </Link>
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">
        Live session
      </h1>
      <p className="mb-7 max-w-prose text-sm text-neutral-400">
        A back-and-forth: you talk, it transcribes on this device, and it
        reflects one thing back before handing the turn to you again. Early
        scaffold — the reflections are scripted, and nothing is saved yet.
      </p>
      <SessionTurnLoop
        bridge={bridge}
        isFirstSession={isFirstSession}
        orientation={FIRST_SESSION_ORIENTATION}
        recurringTopics={recurringTopics}
        forceSummaryError={summary === "error"}
      />
    </div>
  );
}
