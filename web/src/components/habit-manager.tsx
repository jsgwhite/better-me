"use client";

/**
 * HabitManager — the /goals/habits editing surface.
 *
 * Mirrors RoutineBuilder's shape (one list, inline row actions, a bulk
 * toolbar once more than one row is selected) so the two management screens
 * — habits and routines — feel like the same pattern rather than two
 * independently invented ones.
 *
 * Three things this adds beyond the old inline list in ManageHabits:
 *  - a real per-habit page at /goals/habits/[id] — the sparkline, full
 *    history, and an edit form, the same shape as /goals/[id]'s own detail
 *    page — replacing an earlier expand-in-place row that only ever showed
 *    a flat text log and had nowhere to put an edit form
 *  - multi-select, so more than one habit can be deleted in one confirm
 *    instead of one Remove-confirm cycle each
 *  - "add to routine", the same addStep() a routine's own builder uses —
 *    this does not invent a second way to add a step, it drives the
 *    existing one from a different screen.
 */
import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { deleteHabit } from "@/app/goals/actions";
import { addStep } from "@/app/goals/routine-actions";
import { NewHabitForm } from "@/components/new-habit-form";
import { AreaIcon } from "@/components/piem";
import { KIND_LABEL, type Entry, type Metric } from "@/lib/measurements";
import type { Area, AreaId } from "@/lib/piem";
import type { Routine, RoutineStep } from "@/lib/routines";

export function HabitManager({
  metrics,
  areas,
  metricAreaMap,
  entries,
  routines,
  routineSteps,
}: {
  metrics: Metric[];
  areas: Area[];
  metricAreaMap: Record<string, AreaId[]>;
  entries: Entry[];
  routines: Routine[];
  routineSteps: RoutineStep[];
}) {
  const [items, setItems] = useState(metrics);
  // NewHabitForm calls router.refresh() itself on a successful create, which
  // re-runs the server page and hands this component a new `metrics` prop —
  // but `items` only reads its initial value from that prop once, on mount,
  // so without this it would silently keep showing the pre-refresh list.
  useEffect(() => setItems(metrics), [metrics]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [removing, setRemoving] = useState<string | null>(null);
  const [confirmingBulkDelete, setConfirmingBulkDelete] = useState(false);
  const [addingTo, setAddingTo] = useState<string>(routines[0]?.id ?? "");
  const [notice, setNotice] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [pending, start] = useTransition();

  const entriesByMetric = useMemo(() => {
    const m = new Map<string, Entry[]>();
    for (const e of entries) {
      m.set(e.metricId, [...(m.get(e.metricId) ?? []), e]);
    }
    for (const list of m.values()) list.sort((a, b) => (a.observedOn < b.observedOn ? 1 : -1));
    return m;
  }, [entries]);

  // Which routines already carry a given habit — shown so "add to routine"
  // never silently offers a duplicate.
  const routinesByMetric = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const s of routineSteps) {
      if (s.kind !== "measure" || !s.metricId) continue;
      m.set(s.metricId, [...(m.get(s.metricId) ?? []), s.routineId]);
    }
    return m;
  }, [routineSteps]);

  function toggle(id: string) {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function removeOne(id: string) {
    setNotice(null);
    start(async () => {
      const r = await deleteHabit(id);
      if (!r.saved) {
        setNotice(r.reason ?? "it did not save");
        return;
      }
      setItems((cur) => cur.filter((m) => m.id !== id));
      setSelected((s) => {
        const next = new Set(s);
        next.delete(id);
        return next;
      });
      setRemoving(null);
    });
  }

  function removeSelected() {
    setNotice(null);
    const ids = [...selected];
    start(async () => {
      const results = await Promise.all(ids.map((id) => deleteHabit(id)));
      const notDeleted = results.filter((r) => !r.saved).length;
      setItems((cur) => cur.filter((m) => !ids.includes(m.id)));
      setSelected(new Set());
      setConfirmingBulkDelete(false);
      if (notDeleted > 0) {
        setNotice(`${notDeleted} of ${ids.length} did not delete.`);
      }
    });
  }

  function addSelectedToRoutine() {
    if (!addingTo) return;
    setNotice(null);
    const ids = [...selected];
    start(async () => {
      const results = await Promise.all(
        ids.map((id) => addStep(addingTo, { kind: "measure", metricId: id })),
      );
      const notAdded = results.filter((r) => !r.saved).length;
      setSelected(new Set());
      const routineName = routines.find((r) => r.id === addingTo)?.name ?? "that routine";
      setNotice(
        notAdded > 0
          ? `${ids.length - notAdded} of ${ids.length} added to ${routineName}.`
          : `Added to ${routineName}.`,
      );
    });
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <span className="text-xs text-neutral-400">
          {items.length} habit{items.length === 1 ? "" : "s"}
          {selected.size > 0 && ` · ${selected.size} selected`}
        </span>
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

      {selected.size > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-3 rounded border border-amber-700/60 bg-amber-950/30 px-3 py-2 text-sm">
          {confirmingBulkDelete ? (
            <>
              <span className="text-amber-100">
                Delete {selected.size} habit{selected.size === 1 ? "" : "s"}? Entries
                already logged are kept — only the habit itself is removed.
              </span>
              <button
                type="button"
                onClick={removeSelected}
                disabled={pending}
                className="font-medium text-amber-300 underline hover:text-amber-200"
              >
                Yes, delete
              </button>
              <button
                type="button"
                onClick={() => setConfirmingBulkDelete(false)}
                className="text-amber-200 underline hover:text-amber-100"
              >
                Cancel
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setConfirmingBulkDelete(true)}
                className="text-amber-300 underline hover:text-amber-200"
              >
                Delete {selected.size}
              </button>
              {routines.length > 0 && (
                <span className="flex items-center gap-2">
                  <span className="text-amber-100">Add to</span>
                  <select
                    value={addingTo}
                    onChange={(e) => setAddingTo(e.target.value)}
                    className="rounded border border-amber-700 bg-neutral-900 px-2 py-1 text-xs text-amber-100"
                  >
                    {routines.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={addSelectedToRoutine}
                    disabled={pending}
                    className="text-amber-300 underline hover:text-amber-200"
                  >
                    Add
                  </button>
                </span>
              )}
              <button
                type="button"
                onClick={() => setSelected(new Set())}
                className="ml-auto text-amber-200 underline hover:text-amber-100"
              >
                Clear selection
              </button>
            </>
          )}
        </div>
      )}

      {items.length === 0 ? (
        <p className="mb-4 text-sm text-neutral-400">
          Nothing tracked yet — add the first one below.
        </p>
      ) : (
        <ul className="mb-4 divide-y divide-neutral-900 rounded border border-neutral-800">
          {items.map((m) => {
            const mineAreas = areas.filter((a) => (metricAreaMap[m.id] ?? []).includes(a.id));
            const loggedCount = entriesByMetric.get(m.id)?.length ?? 0;
            const inRoutines = routinesByMetric.get(m.id) ?? [];
            return (
              <li key={m.id} className="flex items-center gap-3 px-3 py-2">
                <input
                  type="checkbox"
                  checked={selected.has(m.id)}
                  onChange={() => toggle(m.id)}
                  aria-label={`Select ${m.name}`}
                  className="shrink-0 accent-amber-600"
                />
                <span className="flex shrink-0 gap-1">
                  {mineAreas.map((a) => (
                    <AreaIcon key={a.id} area={a} size={14} title={a.name} />
                  ))}
                </span>
                <Link
                  href={`/goals/habits/${m.id}`}
                  className="flex-1 text-sm text-neutral-200 hover:text-amber-300"
                >
                  {m.name}{" "}
                  <span className="text-neutral-500">
                    · {loggedCount} logged
                    {inRoutines.length > 0 &&
                      ` · in ${inRoutines
                        .map((id) => routines.find((r) => r.id === id)?.name)
                        .filter(Boolean)
                        .join(", ")}`}
                  </span>
                </Link>
                <span className="shrink-0 text-[11px] uppercase tracking-wide text-neutral-400">
                  {KIND_LABEL[m.valueKind]}
                </span>
                {removing === m.id ? (
                  <span className="flex shrink-0 items-center gap-2 text-xs">
                    <span className="text-neutral-400">Remove?</span>
                    <button
                      type="button"
                      onClick={() => removeOne(m.id)}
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

      {notice && (
        <p role="status" className="mb-4 text-sm text-neutral-400">
          {notice}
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
          Write it in your own words. It does not need a measure, a category or a
          plan yet.
        </p>
      )}
    </div>
  );
}
