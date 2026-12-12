"use client";

/**
 * RoutineBuilder — create, name, order and fill routines. All writes go through
 * goals/routine-actions.ts and then router.refresh() re-reads (the same pattern
 * ManageHabits uses). Reorder is real up/down buttons, never drag-only, so it
 * is fully keyboard-operable.
 */
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { Routine, RoutineStep, StepKind, RoutinePart } from "@/lib/routines";
import {
  createRoutine,
  updateRoutine,
  deleteRoutine,
  addStep,
  updateStep,
  deleteStep,
  reorderSteps,
  startFromDefault,
} from "@/app/goals/routine-actions";

const KIND_LABEL: Record<StepKind, string> = {
  intention: "Set an intention",
  question: "Answer a question",
  lookback: "Look back on the intention",
  measure: "Log a habit",
  piem: "The daily reading",
  sit: "Meditate",
  talk: "Talk it through",
};
const KIND_ORDER: StepKind[] = [
  "intention",
  "question",
  "lookback",
  "measure",
  "piem",
  "sit",
  "talk",
];
const PART_LABEL: Record<RoutinePart, string> = {
  morning: "Morning",
  evening: "Evening",
  other: "Anytime",
};

export function RoutineBuilder({
  routines,
  steps,
  metrics,
}: {
  routines: Routine[];
  steps: RoutineStep[];
  metrics: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [problem, setProblem] = useState<string | null>(null);

  function run(action: () => Promise<{ saved: boolean; reason?: string }>) {
    setProblem(null);
    start(async () => {
      const r = await action();
      if (!r.saved) {
        setProblem(r.reason ?? "it did not save");
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      {problem && (
        <p
          role="alert"
          className="rounded border border-amber-600 bg-amber-950/40 px-3 py-2 text-sm text-amber-200"
        >
          Not saved — {problem}.
        </p>
      )}

      {routines.length === 0 && (
        <section className="rounded-lg border border-neutral-800 bg-neutral-950 p-5">
          <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
            Start from a suggestion
          </h2>
          <p className="mb-3 text-sm text-neutral-400">
            Two ready-made check-ins. Nothing is saved until you pick one — they
            are examples, not a schedule.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => startFromDefault("morning"))}
              className="rounded border border-neutral-700 px-3 py-1.5 text-sm text-neutral-200 hover:border-neutral-500 disabled:opacity-50"
            >
              Morning — point the day somewhere
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => startFromDefault("evening"))}
              className="rounded border border-neutral-700 px-3 py-1.5 text-sm text-neutral-200 hover:border-neutral-500 disabled:opacity-50"
            >
              Evening — record how it went
            </button>
          </div>
        </section>
      )}

      {routines.map((r) => (
        <RoutineCard
          key={r.id}
          routine={r}
          steps={steps.filter((s) => s.routineId === r.id)}
          metrics={metrics}
          pending={pending}
          run={run}
        />
      ))}

      <button
        type="button"
        disabled={pending}
        onClick={() =>
          run(() =>
            createRoutine({ name: "New routine", part: "other", remind: false }),
          )
        }
        className="rounded bg-amber-700 px-4 py-2 text-sm font-medium text-amber-50 hover:bg-amber-600 disabled:opacity-50"
      >
        Add a blank routine
      </button>
    </div>
  );
}

function RoutineCard({
  routine,
  steps,
  metrics,
  pending,
  run,
}: {
  routine: Routine;
  steps: RoutineStep[];
  metrics: { id: string; name: string }[];
  pending: boolean;
  run: (a: () => Promise<{ saved: boolean; reason?: string }>) => void;
}) {
  const [name, setName] = useState(routine.name);
  const [anchor, setAnchor] = useState(routine.anchor ?? "");
  const [timeOfDay, setTimeOfDay] = useState(routine.timeOfDay ?? "");
  const [newKind, setNewKind] = useState<StepKind>("intention");
  const [confirmDel, setConfirmDel] = useState(false);
  const ordered = [...steps].sort(
    (a, b) => steps.indexOf(a) - steps.indexOf(b),
  );

  function move(i: number, dir: -1 | 1) {
    const ids = ordered.map((s) => s.id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    run(() => reorderSteps(routine.id, ids));
  }

  return (
    <section className="rounded-lg border border-neutral-700 bg-neutral-950 p-5">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor={`name-${routine.id}`}>
          Routine name
        </label>
        <input
          id={`name-${routine.id}`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => {
            if (name.trim() && name !== routine.name)
              run(() => updateRoutine(routine.id, { name: name.trim() }));
          }}
          className="flex-1 rounded border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-sm text-neutral-100 outline-none focus:border-amber-600"
        />
        <label className="sr-only" htmlFor={`part-${routine.id}`}>
          When
        </label>
        <select
          id={`part-${routine.id}`}
          value={routine.part}
          onChange={(e) =>
            run(() =>
              updateRoutine(routine.id, { part: e.target.value as RoutinePart }),
            )
          }
          className="rounded border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-sm text-neutral-200 outline-none focus:border-amber-600"
        >
          {(["morning", "evening", "other"] as RoutinePart[]).map((p) => (
            <option key={p} value={p}>
              {PART_LABEL[p]}
            </option>
          ))}
        </select>
        <Link
          href={`/goals/routines/${routine.id}/run`}
          className="rounded bg-amber-700 px-3 py-1.5 text-xs font-medium text-amber-50 hover:bg-amber-600"
        >
          Run
        </Link>
      </div>

      <div className="mb-4 flex items-center gap-2">
        <label
          htmlFor={`anchor-${routine.id}`}
          className="shrink-0 text-sm text-neutral-400"
        >
          After…
        </label>
        <input
          id={`anchor-${routine.id}`}
          value={anchor}
          placeholder="something that already happens daily, e.g. the pharmacy visit"
          onChange={(e) => setAnchor(e.target.value)}
          onBlur={() => {
            if (anchor.trim() !== (routine.anchor ?? ""))
              run(() => updateRoutine(routine.id, { anchor: anchor.trim() }));
          }}
          className="flex-1 rounded border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-sm text-neutral-100 outline-none placeholder:text-neutral-500 focus:border-amber-600"
        />
      </div>

      <div className="mb-4 flex items-center gap-2">
        <label
          htmlFor={`time-${routine.id}`}
          className="shrink-0 text-sm text-neutral-400"
        >
          Roughly when
        </label>
        <input
          id={`time-${routine.id}`}
          type="time"
          value={timeOfDay}
          onChange={(e) => setTimeOfDay(e.target.value)}
          onBlur={(e) => {
            const saved = routine.timeOfDay ?? "";
            // a half-typed time reports "" — don't let that clear the saved one
            if (e.currentTarget.validity.badInput) {
              setTimeOfDay(saved);
              return;
            }
            if (timeOfDay === saved) return;
            run(async () => {
              const r = await updateRoutine(routine.id, { timeOfDay });
              // rejected: show the time that is actually saved, not the typed one
              if (!r.saved) setTimeOfDay(saved);
              return r;
            });
          }}
          className="rounded border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-sm text-neutral-100 outline-none focus:border-amber-600"
        />
        <span className="text-xs text-neutral-400">
          optional; used to pick the routine for now, never a reminder
        </span>
      </div>

      {ordered.length === 0 ? (
        <p className="mb-3 text-sm text-neutral-400">No steps yet.</p>
      ) : (
        <ul className="mb-3 divide-y divide-neutral-900 rounded border border-neutral-800">
          {ordered.map((s, i) => (
            <li key={s.id} className="flex items-center gap-2 px-3 py-2">
              <span className="flex-1 text-sm text-neutral-200">
                {KIND_LABEL[s.kind]}
                {s.kind === "measure" && (
                  <span className="ml-2 text-[11px] text-neutral-400">
                    {s.metricId
                      ? (metrics.find((m) => m.id === s.metricId)?.name ??
                        "a habit")
                      : "the whole log"}
                  </span>
                )}
                {s.prompt && (
                  <span className="ml-2 text-[11px] italic text-neutral-400">
                    “{s.prompt}”
                  </span>
                )}
              </span>
              <button
                type="button"
                disabled={pending || i === 0}
                onClick={() => move(i, -1)}
                aria-label={`Move ${KIND_LABEL[s.kind]} up`}
                className="rounded border border-neutral-700 px-1.5 text-xs text-neutral-300 hover:border-neutral-500 disabled:opacity-30"
              >
                ↑
              </button>
              <button
                type="button"
                disabled={pending || i === ordered.length - 1}
                onClick={() => move(i, 1)}
                aria-label={`Move ${KIND_LABEL[s.kind]} down`}
                className="rounded border border-neutral-700 px-1.5 text-xs text-neutral-300 hover:border-neutral-500 disabled:opacity-30"
              >
                ↓
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => run(() => deleteStep(s.id))}
                className="text-xs text-neutral-400 underline hover:text-neutral-200 disabled:opacity-50"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor={`kind-${routine.id}`}>
          Step kind
        </label>
        <select
          id={`kind-${routine.id}`}
          value={newKind}
          onChange={(e) => setNewKind(e.target.value as StepKind)}
          className="rounded border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-sm text-neutral-200 outline-none focus:border-amber-600"
        >
          {KIND_ORDER.map((k) => (
            <option key={k} value={k}>
              {KIND_LABEL[k]}
            </option>
          ))}
        </select>
        {newKind === "measure" ? (
          // A "Log a habit" step logs one metric (or, left unset, the whole
          // log). Rather than a second dropdown, small text buttons — one
          // per habit already tracked, plus "Whole log" — keep this a single
          // click without another form control to learn.
          <span className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => addStep(routine.id, { kind: "measure", metricId: null }))}
              className="rounded border border-neutral-600 px-2 py-1 text-xs text-neutral-300 hover:border-neutral-400 disabled:opacity-50"
            >
              Whole log
            </button>
            {metrics.map((m) => (
              <button
                key={m.id}
                type="button"
                disabled={pending}
                onClick={() => run(() => addStep(routine.id, { kind: "measure", metricId: m.id }))}
                className="rounded border border-neutral-700 px-2 py-1 text-xs text-neutral-300 hover:border-neutral-500 disabled:opacity-50"
              >
                {m.name}
              </button>
            ))}
          </span>
        ) : (
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              run(() =>
                addStep(routine.id, {
                  kind: newKind,
                  metricId: null,
                }),
              )
            }
            className="rounded border border-neutral-600 px-3 py-1.5 text-sm text-neutral-200 hover:border-neutral-400 disabled:opacity-50"
          >
            Add step
          </button>
        )}
      </div>

      {confirmDel ? (
        <span className="flex items-center gap-2 text-xs">
          <span className="text-neutral-400">Delete this routine?</span>
          <button
            type="button"
            disabled={pending}
            onClick={() => run(() => deleteRoutine(routine.id))}
            className="text-amber-400 underline hover:text-amber-300 disabled:opacity-50"
          >
            Yes, delete
          </button>
          <button
            type="button"
            onClick={() => setConfirmDel(false)}
            className="text-neutral-400 underline hover:text-neutral-200"
          >
            Cancel
          </button>
        </span>
      ) : (
        <button
          type="button"
          onClick={() => setConfirmDel(true)}
          className="text-xs text-neutral-400 underline hover:text-neutral-200"
        >
          Delete routine
        </button>
      )}
    </section>
  );
}
