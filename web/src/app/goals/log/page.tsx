/**
 * /goals/log — logging a day.
 *
 * Split out of `/goals` in the nav restructure: that screen is where you LOOK
 * at the four areas, this is where you ACT. Every earlier version of this app
 * mixed the two on one page, which is what made it hard to answer "what am I
 * supposed to do right now".
 *
 * Server component; the logger itself is the existing <QuickLog> island.
 */
import Link from "next/link";
import { QuickLog } from "@/components/quick-log";
import { PiemQuickEntry } from "@/components/piem-quick-entry";
import { getStore } from "@/lib/store";
import { today } from "@/lib/today";
import { StepBackLink } from "@/components/step-tabs";
import { habitLinks } from "@/lib/habit-links";

/**
 * Reads mutable data, so it must never be statically prerendered — a
 * build-time snapshot made the store look broken (see app/page.tsx).
 */
export const dynamic = "force-dynamic";

export default async function LogPage() {
  const snap = await getStore().read();
  const { metrics, entries, areas, piemRatings, piemLogs, entryLogs } = snap;

  if (metrics.length === 0) {
    return (
      <div className="mx-auto max-w-4xl p-8">
        <StepBackLink href="/goals" />
        <h1 className="mb-1 text-2xl font-semibold tracking-tight">
          Track numbers
        </h1>
        {areas.length > 0 && (
          <div className="mt-6">
            <PiemQuickEntry areas={areas} initial={piemRatings} logs={piemLogs} today={today()} />
          </div>
        )}
        <p className="max-w-prose text-sm text-neutral-400">
          No habits to log yet. Once you are tracking something, a day&apos;s log
          appears here.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl p-8">
      <StepBackLink href="/goals" />
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">Track numbers</h1>
      <p className="mb-7 max-w-prose text-sm text-neutral-400">
        Log a day. A skipped metric is recorded as skipped, which is a different
        fact from never answering — neither is counted against you.
      </p>

      {areas.length > 0 && (
        <PiemQuickEntry areas={areas} initial={piemRatings} logs={piemLogs} today={today()} />
      )}

      <QuickLog
        metrics={metrics}
        initialEntries={entries}
        initialEntryLogs={entryLogs}
        today={today()}
        linksByHabit={Object.fromEntries(
          habitLinks({
            goals: snap.goals,
            tasks: snap.tasks,
            goalMetrics: snap.goalMetrics ?? [],
            taskMetrics: snap.taskMetrics ?? [],
            routines: snap.routines ?? [],
            routineSteps: snap.routineSteps ?? [],
          }),
        )}
      />

      <p className="mt-6 text-sm text-neutral-400">
        To see what any of it adds up to,{" "}
        <Link href="/goals" className="underline text-amber-500 hover:text-amber-400">
          look at the four areas
        </Link>
        .
      </p>
    </div>
  );
}
