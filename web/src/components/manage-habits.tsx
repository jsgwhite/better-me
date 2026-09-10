"use client";

/**
 * ManageHabits — the one "what you're tracking" section.
 *
 * Habits and goals are the same thing to the person: things they are keeping
 * an eye on. So this is a single section holding both — the habit list (with
 * add/remove, wired to goals/actions.ts) and the goals, passed in already
 * rendered as `goalsSlot` (they are server-rendered, coverage maths and all,
 * so none of that ships to the client). This is wiring, not new persistence.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { deleteHabit } from "@/app/goals/actions";
import { NewHabitForm } from "@/components/new-habit-form";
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
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function remove(id: string) {
    setProblem(null);
    start(async () => {
      const r = await deleteHabit(id);
      if (!r.saved) {
        setProblem(r.reason ?? "it did not save");
        return;
      }
      setRemoving(null);
      router.refresh();
    });
  }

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
        {!adding && (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="ml-auto rounded bg-amber-700 px-3 py-1.5 text-xs font-medium text-amber-50 hover:bg-amber-600"
          >
            Add a habit
          </button>
        )}
      </div>

      {metrics.length === 0 ? (
        <p className="mb-4 text-sm text-neutral-400">
          Nothing tracked yet — add the first one below.
        </p>
      ) : (
        <ul className="mb-4 divide-y divide-neutral-900 rounded border border-neutral-800">
          {metrics.map((m) => {
            const mineAreas = areas.filter((a) =>
              (metricAreaMap.get(m.id) ?? []).includes(a.id),
            );
            return (
              <li
                key={m.id}
                className="flex items-center gap-3 px-3 py-2"
              >
                <span className="flex shrink-0 gap-1">
                  {mineAreas.map((a) => (
                    <AreaIcon key={a.id} area={a} size={14} title={a.name} />
                  ))}
                </span>
                <span className="flex-1 text-sm text-neutral-200">
                  {m.name}
                </span>
                <span className="shrink-0 text-[11px] uppercase tracking-wide text-neutral-400">
                  {KIND_LABEL[m.valueKind]}
                </span>
                {removing === m.id ? (
                  <span className="flex shrink-0 items-center gap-2 text-xs">
                    <span className="text-neutral-400">Remove {m.name}?</span>
                    <button
                      type="button"
                      onClick={() => remove(m.id)}
                      disabled={pending}
                      className="text-amber-400 underline hover:text-amber-300 disabled:opacity-50"
                    >
                      Yes
                    </button>
                    <button
                      type="button"
                      onClick={() => setRemoving(null)}
                      className="text-neutral-400 underline hover:text-neutral-200"
                    >
                      Cancel
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setRemoving(m.id)}
                    className="shrink-0 text-xs text-neutral-400 underline hover:text-neutral-200"
                  >
                    Remove
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {problem && (
        <p
          role="alert"
          className="mb-4 rounded border border-amber-600 bg-amber-950/40 px-3 py-2 text-sm text-amber-200"
        >
          Not saved — {problem}.
        </p>
      )}

      {adding ? (
        <>
          <NewHabitForm areas={areas} onCreated={() => setAdding(false)} />
          <button
            type="button"
            onClick={() => setAdding(false)}
            className="mt-3 text-xs text-neutral-400 underline hover:text-neutral-200"
          >
            Cancel
          </button>
        </>
      ) : (
        <p className="text-xs text-neutral-400">
          Write it in your own words. It does not need a measure, a category
          or a plan yet.
        </p>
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
