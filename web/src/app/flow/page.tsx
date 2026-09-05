/**
 * /flow — the recommended three-step run: track → sit → talk (docs/UI-HOME.md §3).
 *
 * Server shell. Reads every fixture, computes the cross-session analysis and
 * the opening bridge exactly as `/sessions/live` does, and hands it all to one
 * client island. `?fast=1` compresses the meditation clock for the e2e gate.
 *
 * Nothing here is saved. Deep links always open at step 1 — there is no
 * `?step=` param, because a URL that lands mid-flow implies the earlier steps
 * happened.
 */
import { FlowRunner } from "@/components/flow-runner";
import { TODAY } from "@/lib/fixtures";
import { getStore } from "@/lib/store";
import { topicExtractions } from "@/lib/transcript-fixtures";
import { aggregateTopics } from "@/lib/topic-analysis";
import { bridgeFromHistory } from "@/lib/session-openers";
import { LIVE_SESSION_ENABLED } from "@/lib/flags";

export default async function FlowPage({
  searchParams,
}: {
  searchParams: Promise<{ fast?: string }>;
}) {
  const { fast } = await searchParams;
  const { metrics, entries, goals, sessions } = await getStore().read();

  const ordinalOf = (id: string) =>
    sessions.find((s) => s.id === id)?.ordinal ?? 0;
  const analysis = aggregateTopics(topicExtractions, {
    sessionsTotal: sessions.length,
    ordinalOf,
  });
  const bridge = bridgeFromHistory(analysis);

  return (
    <div className="mx-auto max-w-2xl p-8">
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">
        The full flow
      </h1>
      <p className="mb-7 max-w-prose text-sm text-neutral-400">
        Three steps, in order: log today and pick something to carry, sit for
        ten minutes, then say what came up. Skip any step, stop at any point.
        Nothing is recorded or saved.
      </p>
      <FlowRunner
        metrics={metrics}
        entries={entries}
        goals={goals}
        today={TODAY}
        recurringTopics={analysis.recurring}
        sessionsTotal={analysis.sessionsTotal}
        bridge={bridge}
        liveEnabled={LIVE_SESSION_ENABLED}
        fast={fast === "1"}
      />
    </div>
  );
}
