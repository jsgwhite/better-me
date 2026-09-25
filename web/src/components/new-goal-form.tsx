"use client";

/**
 * Create a goal from the UI (design/goals — NewGoal).
 *
 * A client island: holds the form, calls `createGoalWithMeasure`, and reports
 * the result honestly (including "read-only" when the store cannot save).
 *
 * "How will you know" branches into a real choice, and one of the branches is
 * "not with a number". Not measuring a goal is a first-class option here — the
 * app tracks it with steps and notes instead, and never pretends otherwise.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createGoalWithMeasure, updateGoal } from "@/app/goals/actions";
import { AreaIcon } from "@/components/piem";
import type { Area, AreaId } from "@/lib/piem";
import type { Evaluation, Goal, Metric, ValueKind } from "@/lib/measurements";

const KINDS: { id: ValueKind; label: string }[] = [
  { id: "bool", label: "Yes / no" },
  { id: "count", label: "A count" },
  { id: "quantity", label: "An amount" },
  { id: "duration", label: "A length of time" },
  { id: "rating", label: "A 0–10 rating" },
];

function aimsFor(kind: ValueKind): { id: Evaluation; label: string }[] {
  if (kind === "rating" || kind === "bool")
    return [{ id: "none", label: "just record it" }];
  return [
    { id: "at_least", label: "at least" },
    { id: "at_most", label: "at most" },
    { id: "within_band", label: "a band" },
    { id: "none", label: "no target" },
  ];
}

type Track = "steps" | "measure";

export function NewGoalForm({
  areas,
  goal,
  allMetrics = [],
  initialAreaIds = [],
  initialMetricIds = [],
  sessionId = null,
}: {
  areas: Area[];
  /** present in edit mode — prefills and switches to "Save changes" */
  goal?: Goal;
  /** existing measures offered for association */
  allMetrics?: Metric[];
  initialAreaIds?: AreaId[];
  initialMetricIds?: string[];
  /** set when this was opened from inside a session, so the goal links back */
  sessionId?: string | null;
}) {
  const router = useRouter();
  const editing = !!goal;
  const [pending, start] = useTransition();
  const [result, setResult] = useState<string | null>(null);

  const [statement, setStatement] = useState(goal?.statement ?? "");
  const [note, setNote] = useState(goal?.note ?? "");
  const [chosen, setChosen] = useState<AreaId[]>(initialAreaIds);
  const [track, setTrack] = useState<Track>("steps");
  // existing measures associated with this goal (checkbox multi-select)
  const [associated, setAssociated] = useState<string[]>(initialMetricIds);

  function toggleMetric(id: string) {
    setAssociated((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));
  }

  const [name, setName] = useState("");
  const [kind, setKind] = useState<ValueKind>("quantity");
  const [aim, setAim] = useState<Evaluation>("at_least");
  const [target, setTarget] = useState("");
  const [bandLow, setBandLow] = useState("");
  const [bandHigh, setBandHigh] = useState("");
  const [unit, setUnit] = useState("");

  const aims = aimsFor(kind);
  const aimActual = aims.some((a) => a.id === aim) ? aim : aims[0].id;

  function toggleArea(id: AreaId) {
    setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));
  }

  function submit() {
    const s = statement.trim();
    if (!s) {
      setResult("A goal needs a statement.");
      return;
    }
    let measure: Omit<Metric, "id"> | null = null;
    if (track === "measure") {
      const nm = name.trim() || s;
      measure = {
        name: nm,
        valueKind: kind,
        evaluation: aimActual,
        unit: unit.trim() || undefined,
        target:
          aimActual === "at_least" || aimActual === "at_most"
            ? Number(target) || undefined
            : undefined,
        bandLow: aimActual === "within_band" ? Number(bandLow) || undefined : undefined,
        bandHigh: aimActual === "within_band" ? Number(bandHigh) || undefined : undefined,
      };
    }
    start(async () => {
      if (editing && goal) {
        const res = await updateGoal(
          goal.id,
          { statement: s, note: note.trim() || undefined },
          chosen,
          associated,
        );
        if (res.saved) router.push(`/goals/${goal.id}`);
        else setResult(res.reason ?? "the write did not complete");
        return;
      }
      const res = await createGoalWithMeasure(
        { statement: s, note: note.trim() || undefined },
        measure,
        chosen,
        associated,
        sessionId,
      );
      if (res.saved && res.id) {
        router.push(`/goals/${res.id}`);
      } else {
        setResult(res.reason ?? "the write did not complete");
      }
    });
  }

  const label = "mb-1 block text-xs font-medium text-neutral-300";
  const field =
    "w-full rounded border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-500 focus:border-amber-600 focus:outline-none";

  return (
    <div className="space-y-6 rounded-lg border border-neutral-700 bg-neutral-950 p-5">
      <div>
        <label htmlFor="goal-statement" className={label}>
          What do you want to change?
        </label>
        <input
          id="goal-statement"
          value={statement}
          onChange={(e) => setStatement(e.target.value)}
          placeholder="e.g. Sleep between 7 and 9 hours"
          className={field}
        />
      </div>

      <fieldset>
        <legend className={label}>Which areas does it sit in? (optional)</legend>
        <div className="flex flex-wrap gap-2">
          {areas.map((a) => {
            const on = chosen.includes(a.id);
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => toggleArea(a.id)}
                aria-pressed={on}
                className={`flex items-center gap-1.5 rounded border px-2.5 py-1 text-sm ${
                  on
                    ? "border-amber-600 bg-amber-950/40 text-amber-200"
                    : "border-neutral-700 text-neutral-300 hover:border-neutral-500"
                }`}
              >
                <AreaIcon area={a} size={14} />
                {a.name}
              </button>
            );
          })}
        </div>
      </fieldset>

      {!editing && (
      <fieldset>
        <legend className={label}>How will you know?</legend>
        <div className="mb-3 flex flex-wrap gap-2">
          <TrackChip on={track === "steps"} onClick={() => setTrack("steps")}>
            With steps and notes — not a number
          </TrackChip>
          <TrackChip on={track === "measure"} onClick={() => setTrack("measure")}>
            With a measure
          </TrackChip>
        </div>

        {track === "measure" && (
          <div className="space-y-3 border-l-2 border-neutral-800 pl-4">
            <div>
              <label htmlFor="measure-name" className={label}>
                What to call the measure
              </label>
              <input
                id="measure-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="defaults to the goal"
                className={field}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {KINDS.map((k) => (
                <button
                  key={k.id}
                  type="button"
                  onClick={() => setKind(k.id)}
                  aria-pressed={kind === k.id}
                  className={`rounded border px-2.5 py-1 text-sm ${
                    kind === k.id
                      ? "border-amber-600 bg-amber-950/40 text-amber-200"
                      : "border-neutral-700 text-neutral-300 hover:border-neutral-500"
                  }`}
                >
                  {k.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-end gap-2">
              {aims.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setAim(a.id)}
                  aria-pressed={aimActual === a.id}
                  className={`rounded border px-2.5 py-1 text-sm ${
                    aimActual === a.id
                      ? "border-amber-600 bg-amber-950/40 text-amber-200"
                      : "border-neutral-700 text-neutral-300 hover:border-neutral-500"
                  }`}
                >
                  {a.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-end gap-3">
              {(aimActual === "at_least" || aimActual === "at_most") && (
                <label className="text-xs text-neutral-300">
                  Target
                  <input
                    type="number"
                    value={target}
                    onChange={(e) => setTarget(e.target.value)}
                    className={`${field} mt-1 w-24`}
                  />
                </label>
              )}
              {aimActual === "within_band" && (
                <>
                  <label className="text-xs text-neutral-300">
                    From
                    <input
                      type="number"
                      value={bandLow}
                      onChange={(e) => setBandLow(e.target.value)}
                      className={`${field} mt-1 w-20`}
                    />
                  </label>
                  <label className="text-xs text-neutral-300">
                    To
                    <input
                      type="number"
                      value={bandHigh}
                      onChange={(e) => setBandHigh(e.target.value)}
                      className={`${field} mt-1 w-20`}
                    />
                  </label>
                </>
              )}
              <label className="text-xs text-neutral-300">
                Unit
                <input
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  placeholder="hours, cups…"
                  className={`${field} mt-1 w-28`}
                />
              </label>
            </div>
          </div>
        )}
      </fieldset>
      )}

      {allMetrics.length > 0 && (
        <fieldset>
          <legend className={label}>
            {editing ? "Measures for this goal" : "Also record with existing measures (optional)"}
          </legend>
          <p className="mb-2 text-xs text-neutral-400">
            A goal can be measured by more than one thing — pick any that apply.
            None is fine; it stays tracked with steps and notes.
          </p>
          <div className="flex flex-wrap gap-2">
            {allMetrics.map((m) => {
              const on = associated.includes(m.id);
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => toggleMetric(m.id)}
                  aria-pressed={on}
                  className={`rounded border px-2.5 py-1 text-sm ${
                    on
                      ? "border-amber-600 bg-amber-950/40 text-amber-200"
                      : "border-neutral-700 text-neutral-300 hover:border-neutral-500"
                  }`}
                >
                  {m.name}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}

      <div>
        <label htmlFor="goal-note" className={label}>
          A note, if it helps (optional)
        </label>
        <textarea
          id="goal-note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={2}
          className={field}
        />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={submit}
          disabled={pending || statement.trim().length === 0}
          className="rounded bg-amber-700 px-4 py-2 text-sm font-medium text-amber-50 hover:bg-amber-600 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {pending ? "Saving…" : editing ? "Save changes" : "Create goal"}
        </button>
        {result && (
          <p className="text-xs text-amber-400" role="status">
            Not saved — {result}.
          </p>
        )}
      </div>
    </div>
  );
}

function TrackChip({
  on,
  onClick,
  children,
}: {
  on: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={`rounded border px-3 py-1.5 text-sm ${
        on
          ? "border-amber-600 bg-amber-950/40 text-amber-200"
          : "border-neutral-700 text-neutral-300 hover:border-neutral-500"
      }`}
    >
      {children}
    </button>
  );
}
