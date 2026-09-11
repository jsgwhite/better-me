"use client";

/**
 * Measures for one goal — the standard add-a-measure UI, wired to associate what
 * it creates (or an existing measure) with this goal. A goal can be measured by
 * several things, or none; nothing here pushes a measure.
 */
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { NewHabitForm } from "@/components/new-habit-form";
import { setGoalMeasures } from "@/app/goals/actions";
import type { Area } from "@/lib/piem";
import type { Metric } from "@/lib/measurements";

export function GoalMeasures({
  goalId,
  areas,
  allMetrics,
  associatedIds,
}: {
  goalId: string;
  areas: Area[];
  allMetrics: Metric[];
  associatedIds: string[];
}) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [pending, start] = useTransition();
  const [problem, setProblem] = useState<string | null>(null);

  const associate = (ids: string[]) => {
    setProblem(null);
    start(async () => {
      const r = await setGoalMeasures(goalId, ids);
      if (!r.saved) {
        setProblem(r.reason ?? "it did not save");
        return;
      }
      setAdding(false);
      router.refresh();
    });
  };

  const unassociated = allMetrics.filter((m) => !associatedIds.includes(m.id));

  return (
    <section className="mb-8">
      <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
        Measures for this goal
      </h2>

      {problem && (
        <p role="alert" className="mb-3 text-xs text-amber-300">
          Not saved — {problem}.
        </p>
      )}

      {unassociated.length > 0 && (
        <div className="mb-3">
          <p className="mb-1.5 text-xs text-neutral-400">
            Associate an existing measure:
          </p>
          <div className="flex flex-wrap gap-2">
            {unassociated.map((m) => (
              <button
                key={m.id}
                type="button"
                disabled={pending}
                onClick={() => associate([...associatedIds, m.id])}
                className="rounded border border-neutral-700 px-2.5 py-1 text-sm text-neutral-300 hover:border-neutral-500 disabled:opacity-50"
              >
                + {m.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {adding ? (
        <div className="rounded-lg border border-neutral-800 bg-neutral-950 p-4">
          <NewHabitForm
            areas={areas}
            onCreated={(id) => associate([...associatedIds, id])}
          />
          <button
            type="button"
            onClick={() => setAdding(false)}
            className="mt-3 text-xs text-neutral-400 underline hover:text-neutral-200"
          >
            Cancel
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="rounded border border-neutral-600 px-3 py-1.5 text-sm text-neutral-200 hover:border-neutral-400"
        >
          + Add a new measure
        </button>
      )}
    </section>
  );
}
