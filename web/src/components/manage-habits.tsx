"use client";

/**
 * ManageHabits — the one "what you're tracking" section.
 *
 * Habits and goals are the same thing to the person: things they are keeping
 * an eye on. So this is a single section holding both — a compact habit
 * summary (add/remove/multi-select/history now live at /goals/habits, the
 * same "Edit / add" pattern RoutinesStrip already uses for routines) and the
 * goals, passed in already rendered as `goalsSlot` (they are server-rendered,
 * coverage maths and all, so none of that ships to the client).
 */

import Link from "next/link";
import { AreaIcon } from "@/components/piem";
import { KIND_LABEL, type Metric } from "@/lib/measurements";
import type { Area, AreaId } from "@/lib/piem";

export function ManageHabits({
  metrics,
  areas,
  metricAreaMap,
  goalCount = 0,
  goalsSlot,
  newGoalHref = "/goals/new",
}: {
  metrics: Metric[];
  areas: Area[];
  metricAreaMap: Map<string, AreaId[]>;
  /** how many goals `goalsSlot` renders — for the honest count line */
  goalCount?: number;
  /** the goals, server-rendered as cards; shown under the same section */
  goalsSlot?: React.ReactNode;
  newGoalHref?: string;
}) {
  const countLine =
    `${metrics.length} habit${metrics.length === 1 ? "" : "s"}` +
    ` · ${goalCount} goal${goalCount === 1 ? "" : "s"}`;

  return (
    <section className="mb-8 rounded-lg border border-neutral-700 bg-neutral-950 p-5">
      <div className="mb-3 flex flex-wrap items-baseline gap-3">
        <h2 className="text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
          What you&apos;re tracking
        </h2>
        <span className="text-xs text-neutral-400">{countLine}</span>
        <Link
          href="/goals/habits"
          className="ml-auto rounded border border-neutral-700 px-3 py-1.5 text-xs text-neutral-200 hover:border-neutral-500"
        >
          {metrics.length === 0 ? "Add a habit" : "Edit / add"}
        </Link>
      </div>

      {/* Read-only, same as RoutinesStrip lists routines: what's tracked, at
          a glance. Adding, removing, multi-select and history all live at
          /goals/habits now, behind "Edit / add" above — this list is just
          the fact of what exists. */}
      {metrics.length === 0 ? (
        <p className="mb-4 text-sm text-neutral-400">
          Nothing tracked yet —{" "}
          <Link href="/goals/habits" className="underline text-neutral-300 hover:text-neutral-100">
            add the first one
          </Link>
          .
        </p>
      ) : (
        <ul className="mb-4 divide-y divide-neutral-900 rounded border border-neutral-800">
          {metrics.map((m) => {
            const mineAreas = areas.filter((a) => (metricAreaMap.get(m.id) ?? []).includes(a.id));
            return (
              <li key={m.id} className="flex items-center gap-3 px-3 py-2 hover:bg-neutral-900/60">
                <span className="flex shrink-0 gap-1">
                  {mineAreas.map((a) => (
                    <AreaIcon key={a.id} area={a} size={14} title={a.name} />
                  ))}
                </span>
                <Link href={`/goals/habits/${m.id}`} className="flex-1 text-sm text-neutral-200">
                  {m.name}
                </Link>
                <span className="shrink-0 text-[11px] uppercase tracking-wide text-neutral-400">
                  {KIND_LABEL[m.valueKind]}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {/* Goals — the same thing, kept in the same place. Rendered server-side
          and handed in, so their coverage maths never reaches the client. */}
      <div className="mt-6 mb-3 flex flex-wrap items-baseline justify-between gap-3 border-t border-neutral-800 pt-5">
        <h3 className="text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
          Goals
        </h3>
        <Link
          href={newGoalHref}
          className="rounded border border-neutral-700 px-2.5 py-1 text-xs text-neutral-200 hover:border-neutral-500"
        >
          + Start something new
        </Link>
      </div>
      {goalCount === 0 ? (
        <p className="text-sm text-neutral-400">No goals yet.</p>
      ) : (
        <>
          <ul className="space-y-3">{goalsSlot}</ul>
          <p className="mt-3 max-w-prose text-xs text-neutral-400">
            A goal can sit in more than one area — forcing a single choice would
            record something untrue.
          </p>
        </>
      )}
    </section>
  );
}
