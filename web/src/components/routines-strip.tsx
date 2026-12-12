/**
 * The routines strip on the Habits screen: what check-ins you've built, which
 * one fits now (the same `routineForNow` pick as Home — a fact, never a nag),
 * and a way to add one. Server component; no client JS.
 */
import Link from "next/link";
import {
  anchorLine,
  plannedLine,
  type Routine,
  type RoutineStep,
} from "@/lib/routines";
import {
  coverageAt,
  coversToday,
  isTrackable,
  routineForNow,
  type CoverageContext,
} from "@/lib/routine-coverage";

const PART_LABEL: Record<Routine["part"], string> = {
  morning: "Morning",
  evening: "Evening",
  other: "Anytime",
};

export function RoutinesStrip({
  routines,
  steps,
  ctx,
  now,
}: {
  routines: Routine[];
  steps: RoutineStep[];
  ctx: CoverageContext;
  now: Date;
}) {
  const forNow = routineForNow(routines, steps, ctx, now);
  const next = forNow.kind === "routine" ? forNow.routine : null;
  // Before 04:00 an EVENING row reads the same widened dates as the pick
  // (last night's date and today's) and says "tonight". Morning and anytime
  // rows keep the plain calendar day and say "today": a morning routine done
  // yesterday at 07:30 is not "done tonight" at 00:30.
  const evening = coverageAt(ctx, now);
  const eveningWhen = evening.alsoOn != null ? "tonight" : "today";

  return (
    <section className="mb-8 rounded-lg border border-neutral-700 bg-neutral-950 p-5">
      <div className="mb-3 flex flex-wrap items-baseline gap-3">
        <h2 className="text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
          Routines
        </h2>
        <span className="text-xs text-neutral-400">
          {routines.length === 0
            ? "none built yet"
            : `${routines.length} built`}
        </span>
        <Link
          href="/goals/routines"
          className="ml-auto rounded border border-neutral-700 px-3 py-1.5 text-xs text-neutral-200 hover:border-neutral-500"
        >
          {routines.length === 0 ? "Add a routine" : "Edit / add"}
        </Link>
      </div>

      {routines.length === 0 ? (
        <p className="text-sm text-neutral-400">
          A routine is a short set of steps you can run together — an aspiration
          for the day, never a rule.{" "}
          <Link
            href="/goals/routines"
            className="underline text-neutral-300 hover:text-neutral-100"
          >
            Build one
          </Link>
          .
        </p>
      ) : (
        <ul className="divide-y divide-neutral-900 rounded border border-neutral-800">
          {routines.map((r) => {
            const isEvening = r.part === "evening";
            const covered = coversToday(r, steps, isEvening ? evening : ctx);
            const when = isEvening ? eveningWhen : "today";
            const trackable = isTrackable(r, steps);
            const planned = plannedLine(r.timeOfDay);
            const isNext = !covered && next?.id === r.id;
            const count = steps.filter((s) => s.routineId === r.id).length;
            return (
              <li key={r.id} className="flex items-center gap-3 px-3 py-2">
                <span className="flex-1">
                  <span className="text-sm text-neutral-200">{r.name}</span>
                  <span className="ml-2 text-[11px] uppercase tracking-wide text-neutral-400">
                    {PART_LABEL[r.part]} · {count} step{count === 1 ? "" : "s"}
                    {planned && ` · ${planned.replace("planned for ", "")}`}
                  </span>
                  {anchorLine(r.anchor) && (
                    <span className="mt-0.5 block text-xs text-neutral-300">
                      {anchorLine(r.anchor)}
                    </span>
                  )}
                  <span className="mt-0.5 block text-[11px] text-neutral-400">
                    {count === 0
                      ? "no steps yet"
                      : !trackable
                      ? "no step saves anything, so the app can't tell"
                      : covered
                        ? `done ${when}`
                        : `not done ${when}`}
                    {isNext && (
                      <span className="ml-2 rounded border border-neutral-700 px-1.5 text-[10px] text-neutral-300">
                        for now
                      </span>
                    )}
                  </span>
                </span>
                <Link
                  href={`/goals/routines/${r.id}/run`}
                  className="shrink-0 rounded bg-amber-700 px-3 py-1 text-xs font-medium text-amber-50 hover:bg-amber-600"
                >
                  Start
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
