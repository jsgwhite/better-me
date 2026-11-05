/**
 * /goals/routines/[id]/run — walk one routine's steps.
 *
 * Server shell: reads the routine, its steps, today's rows (entries / piem /
 * step responses) and — only because a talk step might be present — the same
 * cross-session analysis /flow builds. Hands it all to one client island.
 * force-dynamic because it reads mutable data. Nothing about the "run" is
 * recorded; each step writes through its own path or writes nothing.
 */
import { notFound } from "next/navigation";
import { getStore } from "@/lib/store";
import { today } from "@/lib/today";
import { StepBackLink } from "@/components/step-tabs";
import { RoutineRunner } from "@/components/routine-runner";
import { anchorLine } from "@/lib/routines";
import { topicExtractions } from "@/lib/transcript-fixtures";
import { aggregateTopics } from "@/lib/topic-analysis";
import { bridgeFromHistory } from "@/lib/session-openers";
import { LIVE_SESSION_ENABLED } from "@/lib/flags";

export const dynamic = "force-dynamic";

export default async function RunRoutinePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ fast?: string }>;
}) {
  const { id } = await params;
  const { fast } = await searchParams;
  const snap = await getStore().read();

  const routine = (snap.routines ?? []).find((r) => r.id === id);
  if (!routine) notFound();

  const steps = (snap.routineSteps ?? [])
    .filter((s) => s.routineId === id);

  const day = today();

  // today's text answers, by step
  const responses: Record<string, string> = {};
  for (const r of snap.stepResponses ?? []) {
    if (r.observedOn === day) responses[r.stepId] = r.text;
  }

  // the day's intention: the text of today's intention-kind step, wherever it
  // lives (resolved by kind + day, so reordering routines never breaks it)
  const intentionStepIds = new Set(
    (snap.routineSteps ?? [])
      .filter((s) => s.kind === "intention")
      .map((s) => s.id),
  );
  const intentionText =
    (snap.stepResponses ?? []).find(
      (r) => r.observedOn === day && intentionStepIds.has(r.stepId),
    )?.text ?? null;

  // talk-step wiring, computed exactly as /flow does (used only if present)
  const sessions = snap.sessions ?? [];
  const analysis = aggregateTopics(topicExtractions, {
    sessionsTotal: sessions.length,
    ordinalOf: (sid: string) => sessions.find((s) => s.id === sid)?.ordinal ?? 0,
  });

  return (
    <div className="mx-auto max-w-2xl p-8">
      <StepBackLink href="/goals/routines" label="Routines" />
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">
        {routine.name}
      </h1>
      {anchorLine(routine.anchor) && (
        <p className="mb-2 text-sm text-amber-300/90">
          {anchorLine(routine.anchor)}
        </p>
      )}
      <p className="mb-7 max-w-prose text-sm text-neutral-400">
        Work through the steps in order, or skip any of them and stop whenever
        you like. What you log or write is saved; the sit and the talk are not.
      </p>
      <RoutineRunner
        routineName={routine.name}
        steps={steps}
        today={day}
        metrics={snap.metrics ?? []}
        entries={snap.entries ?? []}
        entryLogs={snap.entryLogs ?? []}
        areas={snap.areas ?? []}
        piemRatings={snap.piemRatings ?? []}
        piemLogs={snap.piemLogs ?? []}
        responses={responses}
        intentionText={intentionText}
        liveEnabled={LIVE_SESSION_ENABLED}
        recurringTopics={analysis.recurring}
        sessionsTotal={analysis.sessionsTotal}
        bridge={bridgeFromHistory(analysis)}
        fast={fast === "1"}
      />
    </div>
  );
}
