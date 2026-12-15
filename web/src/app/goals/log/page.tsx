/**
 * /goals/log — logging a day.
 *
 * Split out of `/goals` in the nav restructure: that screen is where you LOOK
 * at the four areas, this is where you ACT. Every earlier version of this app
 * mixed the two on one page, which is what made it hard to answer "what am I
 * supposed to do right now".
 *
 * Server component; the logger itself is the existing <QuickLog> island.
 * The daily 1-10 reading used to sit above it; it has its own page now,
 * /piem (#92), and this page links there.
 */
import Link from "next/link";
import { QuickLog } from "@/components/quick-log";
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
  const { metrics, entries, areas, entryLogs } = snap;

  if (metrics.length === 0) {
    return (
      <div className="mx-auto max-w-4xl p-8">
        <StepBackLink href="/goals" />
        <h1 className="mb-1 text-2xl font-semibold tracking-tight">
          Track numbers
        </h1>
        <PiemMovedNote hasAreas={areas.length > 0} />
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

      <PiemMovedNote hasAreas={areas.length > 0} />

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

/**
 * The daily reading moved to /piem (#92); say where it went. With no areas
 * yet the link goes straight to /first-run, where areas are set up.
 */
function PiemMovedNote({ hasAreas }: { hasAreas: boolean }) {
  return (
    <p className="mb-6 text-sm text-neutral-400">
      The daily 1 to 10 reading has its own page now:{" "}
      <Link href={hasAreas ? "/piem" : "/first-run"} className="underline text-amber-500 hover:text-amber-400">
        {hasAreas ? "log today's reading" : "set up your areas"}
      </Link>
      .
    </p>
  );
}
