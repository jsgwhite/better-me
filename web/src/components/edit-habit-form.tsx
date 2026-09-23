"use client";

/**
 * Edit a habit (a metric) — an edit version of NewHabitForm: same fields,
 * pre-filled, writing through updateHabit instead of createHabit. No
 * starter-habit prefill chips (there's nothing to suggest once the thing
 * already exists).
 *
 * The one real hazard editing adds that creating never had: changing what a
 * habit RECORDS (its `valueKind`) after it already has logged history.
 * updateHabit only ever touches the metrics row — existing entries are never
 * rewritten or deleted (checked in sqlite-store.ts's updateMetric) — but a
 * `bool` history of 1s and 0s displayed as a "0-10 rating" chart, say, would
 * read as a real rating no one gave. So a kind change with existing history
 * is confirmed, not blocked: nothing is destroyed, but what's already logged
 * may no longer mean what the chart implies it means.
 */
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { updateHabit, deleteHabit } from "@/app/goals/actions";
import { AreaIcon } from "@/components/piem";
import type { Area, AreaId } from "@/lib/piem";
import type { Evaluation, Metric, ValueKind } from "@/lib/measurements";

const KINDS: { id: ValueKind; label: string }[] = [
  { id: "bool", label: "Yes / no" },
  { id: "count", label: "A count" },
  { id: "quantity", label: "An amount" },
  { id: "duration", label: "A length of time" },
  { id: "rating", label: "A 0–10 rating" },
];

const AIMS: { id: Evaluation; label: string }[] = [
  { id: "at_least", label: "at least" },
  { id: "at_most", label: "at most" },
  { id: "within_band", label: "a band" },
  { id: "none", label: "no target" },
];

function aimsFor(kind: ValueKind): { id: Evaluation; label: string }[] {
  if (kind === "rating") return [{ id: "none", label: "just record it" }];
  if (kind === "bool") return [{ id: "at_least", label: "aim to do it" }, { id: "none", label: "just record it" }];
  return AIMS;
}

export function EditHabitForm({
  metric,
  areas,
  areaIds: initialAreaIds,
  loggedCount,
}: {
  metric: Metric;
  areas: Area[];
  areaIds: AreaId[];
  /** how many days already have a real (non-skipped) value — the number
   *  named in the value-kind-change warning */
  loggedCount: number;
}) {
  const router = useRouter();
  const [name, setName] = useState(metric.name);
  const [kind, setKind] = useState<ValueKind>(metric.valueKind);
  const [aim, setAim] = useState<Evaluation>(metric.evaluation);
  const [target, setTarget] = useState(metric.target != null ? String(metric.target) : "");
  const [bandLow, setBandLow] = useState(metric.bandLow != null ? String(metric.bandLow) : "");
  const [bandHigh, setBandHigh] = useState(metric.bandHigh != null ? String(metric.bandHigh) : "");
  const [unit, setUnit] = useState(metric.unit ?? "");
  const [areaIds, setAreaIds] = useState<AreaId[]>(initialAreaIds);
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [confirmingKindChange, setConfirmingKindChange] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [pending, start] = useTransition();

  function chooseKind(k: ValueKind) {
    setKind(k);
    setSaved(false);
    const allowed = aimsFor(k).map((a) => a.id);
    if (!allowed.includes(aim)) setAim(allowed[0]);
    if (k === "bool" || k === "rating") setUnit("");
  }

  function toggleArea(id: AreaId) {
    setAreaIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
    setSaved(false);
  }

  function submit() {
    if (name.trim().length === 0) {
      setProblem("give it a name first");
      return;
    }
    // Changing the recorded kind with real history behind it needs a
    // confirm, once, before the write — see the file comment for why this
    // is a warning and not a block.
    if (kind !== metric.valueKind && loggedCount > 0 && !confirmingKindChange) {
      setConfirmingKindChange(true);
      return;
    }
    const num = (s: string) => (s.trim() === "" ? undefined : Number(s));
    const patch = {
      name: name.trim(),
      valueKind: kind,
      evaluation: aim,
      unit: unit.trim() || undefined,
      target: aim === "at_least" || aim === "at_most" ? num(target) : undefined,
      bandLow: aim === "within_band" ? num(bandLow) : undefined,
      bandHigh: aim === "within_band" ? num(bandHigh) : undefined,
    };
    start(async () => {
      const r = await updateHabit(metric.id, patch, areaIds);
      if (!r.saved) {
        setProblem(r.reason ?? "it did not save");
        return;
      }
      setProblem(null);
      setConfirmingKindChange(false);
      setSaved(true);
      router.refresh();
    });
  }

  function remove() {
    start(async () => {
      const r = await deleteHabit(metric.id);
      if (!r.saved) {
        setProblem(r.reason ?? "it did not save");
        return;
      }
      router.push("/goals/habits");
      router.refresh();
    });
  }

  const showTarget = aim === "at_least" || aim === "at_most";
  const showBand = aim === "within_band";
  const showUnit = kind !== "bool" && kind !== "rating";

  return (
    <div className="space-y-5 rounded-lg border border-neutral-800 bg-neutral-950 p-5">
      <h2 className="text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
        Edit habit
      </h2>

      {/* name */}
      <div>
        <label htmlFor="habit-name" className="mb-1 block text-[11px] uppercase tracking-widest text-neutral-400">
          What is it?
        </label>
        <input
          id="habit-name"
          type="text"
          value={name}
          maxLength={60}
          onChange={(e) => {
            setName(e.target.value);
            setSaved(false);
          }}
          placeholder="in your own words"
          className="w-full rounded border border-neutral-700 bg-neutral-900 px-3 py-1.5 text-sm text-neutral-200 outline-none focus:border-amber-600"
        />
      </div>

      {/* kind */}
      <fieldset>
        <legend className="mb-2 text-[11px] uppercase tracking-widest text-neutral-400">Record it as</legend>
        <div className="flex flex-wrap gap-2">
          {KINDS.map((k) => (
            <button
              key={k.id}
              type="button"
              aria-pressed={kind === k.id}
              onClick={() => chooseKind(k.id)}
              className={`rounded border px-3 py-1.5 text-sm ${
                kind === k.id
                  ? "border-amber-600 bg-amber-950/40 text-amber-200"
                  : "border-neutral-700 text-neutral-300 hover:border-neutral-500"
              }`}
            >
              {k.label}
            </button>
          ))}
        </div>
        {kind !== metric.valueKind && loggedCount > 0 && (
          <p className="mt-2 max-w-prose text-xs text-amber-300">
            {loggedCount} day{loggedCount === 1 ? "" : "s"} already logged under
            "{KINDS.find((k) => k.id === metric.valueKind)?.label}". Changing
            this doesn't delete them — but they'll now show as if they were
            recorded as "{KINDS.find((k) => k.id === kind)?.label}", which may
            not mean what it looks like. Consider a new habit instead if the
            old numbers shouldn't be reinterpreted this way.
          </p>
        )}
      </fieldset>

      {/* aim + target */}
      <fieldset>
        <legend className="mb-2 text-[11px] uppercase tracking-widest text-neutral-400">Aim for</legend>
        <div className="flex flex-wrap items-center gap-2">
          {aimsFor(kind).map((a) => (
            <button
              key={a.id}
              type="button"
              aria-pressed={aim === a.id}
              onClick={() => {
                setAim(a.id);
                setSaved(false);
              }}
              className={`rounded border px-3 py-1.5 text-sm ${
                aim === a.id
                  ? "border-amber-600 bg-amber-950/40 text-amber-200"
                  : "border-neutral-700 text-neutral-300 hover:border-neutral-500"
              }`}
            >
              {a.label}
            </button>
          ))}
          {showTarget && (
            <input
              type="number"
              inputMode="decimal"
              value={target}
              onChange={(e) => {
                setTarget(e.target.value);
                setSaved(false);
              }}
              aria-label="Target"
              placeholder="target"
              className="w-24 rounded border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-sm tabular-nums text-neutral-200 outline-none focus:border-amber-600"
            />
          )}
          {showBand && (
            <span className="flex items-center gap-1.5">
              <input type="number" inputMode="decimal" value={bandLow} onChange={(e) => { setBandLow(e.target.value); setSaved(false); }} aria-label="Band low" placeholder="from" className="w-20 rounded border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-sm tabular-nums text-neutral-200 outline-none focus:border-amber-600" />
              <span className="text-neutral-400">to</span>
              <input type="number" inputMode="decimal" value={bandHigh} onChange={(e) => { setBandHigh(e.target.value); setSaved(false); }} aria-label="Band high" placeholder="to" className="w-20 rounded border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-sm tabular-nums text-neutral-200 outline-none focus:border-amber-600" />
            </span>
          )}
          {showUnit && (
            <input
              type="text"
              value={unit}
              maxLength={16}
              onChange={(e) => {
                setUnit(e.target.value);
                setSaved(false);
              }}
              aria-label="Unit"
              placeholder="unit (hours, cups…)"
              className="w-36 rounded border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-sm text-neutral-200 outline-none focus:border-amber-600"
            />
          )}
        </div>
      </fieldset>

      {/* areas */}
      {areas.length > 0 && (
        <fieldset>
          <legend className="mb-2 text-[11px] uppercase tracking-widest text-neutral-400">
            Which areas? <span className="lowercase tracking-normal">— any, or none</span>
          </legend>
          <div className="flex flex-wrap gap-2">
            {areas.map((a) => {
              const on = areaIds.includes(a.id);
              return (
                <button
                  key={a.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleArea(a.id)}
                  className={`flex items-center gap-2 rounded border px-3 py-1.5 text-sm ${
                    on
                      ? "border-amber-600 bg-amber-950/40 text-amber-200"
                      : "border-neutral-700 text-neutral-300 hover:border-neutral-500"
                  }`}
                >
                  <AreaIcon area={a} size={15} />
                  {a.name}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}

      {problem && (
        <p role="alert" className="rounded border border-amber-600 bg-amber-950/40 px-3 py-2 text-sm text-amber-200">
          {problem === "this copy is running read-only"
            ? "This copy is running read-only, so it cannot save — what you typed stays on screen."
            : `Not saved — ${problem}.`}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3 border-t border-neutral-800 pt-4">
        {confirmingKindChange ? (
          <>
            <span className="text-sm text-amber-200">Change how it's recorded anyway?</span>
            <button
              type="button"
              onClick={submit}
              disabled={pending}
              className="rounded bg-amber-700 px-4 py-1.5 text-sm font-medium text-amber-50 hover:bg-amber-600 disabled:opacity-50"
            >
              Yes, save it
            </button>
            <button
              type="button"
              onClick={() => setConfirmingKindChange(false)}
              className="text-sm text-neutral-400 underline hover:text-neutral-200"
            >
              Cancel
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={submit}
              disabled={pending}
              className="rounded bg-amber-700 px-5 py-2 text-sm font-medium text-amber-50 hover:bg-amber-600 disabled:opacity-50"
            >
              {pending ? "Saving…" : "Save changes"}
            </button>
            {saved && <span className="text-xs text-neutral-400">Saved.</span>}
          </>
        )}
      </div>

      <div className="border-t border-neutral-800 pt-4">
        {confirmingDelete ? (
          <span className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-amber-200">
              Delete this habit? Entries already logged are kept — only the
              habit itself is removed.
            </span>
            <button
              type="button"
              onClick={remove}
              disabled={pending}
              className="font-medium text-amber-400 underline hover:text-amber-300"
            >
              Yes, delete
            </button>
            <button
              type="button"
              onClick={() => setConfirmingDelete(false)}
              className="text-neutral-400 underline hover:text-neutral-200"
            >
              Cancel
            </button>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmingDelete(true)}
            className="text-sm text-neutral-400 underline hover:text-neutral-200"
          >
            Delete this habit
          </button>
        )}
      </div>
    </div>
  );
}
