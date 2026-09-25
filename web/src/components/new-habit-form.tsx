"use client";

/**
 * Create a habit (a metric) from the UI (design/goals — NewGoal).
 *
 * A client island: it holds the form state, calls the `createHabit` server
 * action, and shows the result honestly (including "read-only" when the store
 * cannot save). The starter habits appear only as tap-to-prefill examples —
 * per the owner's "blank + examples" choice, nothing is decided for the person.
 *
 * Optimistic nothing here: a create is a deliberate button press, not a
 * keystroke, so it waits for the action and reports what happened.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createHabit } from "@/app/goals/actions";
import { AreaIcon } from "@/components/piem";
import { STARTER_HABITS, type StarterHabit } from "@/lib/starter-habits";
import type { Area, AreaId } from "@/lib/piem";
import type { Evaluation, ValueKind } from "@/lib/measurements";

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

/** Rating and yes/no have no meaningful target, so the aim collapses to none. */
function aimsFor(kind: ValueKind): { id: Evaluation; label: string }[] {
  if (kind === "rating") return [{ id: "none", label: "just record it" }];
  if (kind === "bool") return [{ id: "at_least", label: "aim to do it" }, { id: "none", label: "just record it" }];
  return AIMS;
}

export interface HabitFormInput {
  name: string;
  valueKind: ValueKind;
  evaluation: Evaluation;
  unit?: string;
  target?: number;
  bandLow?: number;
  bandHigh?: number;
}

export function NewHabitForm({
  areas,
  onCreated,
  initial,
  hideExamples = false,
  submitLabel = "Create it",
  onSubmit,
}: {
  areas: Area[];
  /** what to do after a successful create — clear, or navigate */
  onCreated?: (id: string) => void;
  /** pre-fill the form (a suggested habit from a live session, so far) —
   *  same shape as a StarterHabit chip, just applied on mount instead of on
   *  a click. */
  initial?: StarterHabit;
  /** hide the "for example" chips — noise next to a proposal already drawn
   *  from the person's own words, rather than a cold-start prompt. */
  hideExamples?: boolean;
  submitLabel?: string;
  /** overrides the default createHabit call — the live-session suggestion
   *  flow uses this to call acceptHabitSuggestion instead, so the created
   *  habit stays linked back to the session it came from. */
  onSubmit?: (
    input: HabitFormInput,
    areaIds: AreaId[],
  ) => Promise<{ saved: boolean; reason?: string; id?: string }>;
}) {
  const router = useRouter();
  const [name, setName] = useState(initial?.name ?? "");
  const [kind, setKind] = useState<ValueKind>(initial?.valueKind ?? "quantity");
  const [aim, setAim] = useState<Evaluation>(initial?.evaluation ?? "at_least");
  const [target, setTarget] = useState(initial?.target != null ? String(initial.target) : "");
  const [bandLow, setBandLow] = useState(initial?.bandLow != null ? String(initial.bandLow) : "");
  const [bandHigh, setBandHigh] = useState(initial?.bandHigh != null ? String(initial.bandHigh) : "");
  const [unit, setUnit] = useState(initial?.unit ?? "");
  const [areaIds, setAreaIds] = useState<AreaId[]>(
    initial ? initial.areaIds.filter((a) => areas.some((x) => x.id === a)) : [],
  );
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function prefill(h: StarterHabit) {
    setName(h.name);
    setKind(h.valueKind);
    setAim(h.evaluation);
    setTarget(h.target != null ? String(h.target) : "");
    setBandLow(h.bandLow != null ? String(h.bandLow) : "");
    setBandHigh(h.bandHigh != null ? String(h.bandHigh) : "");
    setUnit(h.unit ?? "");
    setAreaIds(areas.length ? h.areaIds.filter((a) => areas.some((x) => x.id === a)) : []);
    setProblem(null);
  }

  function chooseKind(k: ValueKind) {
    setKind(k);
    const allowed = aimsFor(k).map((a) => a.id);
    if (!allowed.includes(aim)) setAim(allowed[0]);
    if (k === "bool" || k === "rating") setUnit("");
  }

  function toggleArea(id: AreaId) {
    setAreaIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  }

  function submit() {
    if (name.trim().length === 0) {
      setProblem("give it a name first");
      return;
    }
    const num = (s: string) => (s.trim() === "" ? undefined : Number(s));
    const input = {
      name: name.trim(),
      valueKind: kind,
      evaluation: aim,
      unit: unit.trim() || undefined,
      target: aim === "at_least" || aim === "at_most" ? num(target) : undefined,
      bandLow: aim === "within_band" ? num(bandLow) : undefined,
      bandHigh: aim === "within_band" ? num(bandHigh) : undefined,
    };
    start(async () => {
      const r = onSubmit ? await onSubmit(input, areaIds) : await createHabit(input, areaIds);
      if (!r.saved) {
        setProblem(r.reason ?? "it did not save");
        return;
      }
      setProblem(null);
      setName("");
      setTarget("");
      setBandLow("");
      setBandHigh("");
      setUnit("");
      setAreaIds([]);
      router.refresh();
      if (r.id) onCreated?.(r.id);
    });
  }

  const showTarget = aim === "at_least" || aim === "at_most";
  const showBand = aim === "within_band";
  const showUnit = kind !== "bool" && kind !== "rating";

  return (
    <div className="space-y-5 rounded-lg border border-neutral-800 bg-neutral-950 p-5">
      {/* examples */}
      {!hideExamples && (
        <div>
          <div className="mb-2 text-[11px] uppercase tracking-widest text-neutral-400">
            For example — tap to fill it in
          </div>
          <div className="flex flex-wrap gap-2">
            {STARTER_HABITS.map((h) => (
              <button
                key={h.name}
                type="button"
                onClick={() => prefill(h)}
                className="rounded border border-neutral-700 px-2.5 py-1 text-xs text-neutral-300 hover:border-neutral-500"
              >
                {h.name}
              </button>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-neutral-400">
            These are only suggestions — nothing is added until you create it, and
            you can change every part.
          </p>
        </div>
      )}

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
          onChange={(e) => setName(e.target.value)}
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
              onClick={() => setAim(a.id)}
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
              onChange={(e) => setTarget(e.target.value)}
              aria-label="Target"
              placeholder="target"
              className="w-24 rounded border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-sm tabular-nums text-neutral-200 outline-none focus:border-amber-600"
            />
          )}
          {showBand && (
            <span className="flex items-center gap-1.5">
              <input type="number" inputMode="decimal" value={bandLow} onChange={(e) => setBandLow(e.target.value)} aria-label="Band low" placeholder="from" className="w-20 rounded border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-sm tabular-nums text-neutral-200 outline-none focus:border-amber-600" />
              <span className="text-neutral-400">to</span>
              <input type="number" inputMode="decimal" value={bandHigh} onChange={(e) => setBandHigh(e.target.value)} aria-label="Band high" placeholder="to" className="w-20 rounded border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-sm tabular-nums text-neutral-200 outline-none focus:border-amber-600" />
            </span>
          )}
          {showUnit && (
            <input
              type="text"
              value={unit}
              maxLength={16}
              onChange={(e) => setUnit(e.target.value)}
              aria-label="Unit"
              placeholder="unit (hours, cups…)"
              className="w-36 rounded border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-sm text-neutral-200 outline-none focus:border-amber-600"
            />
          )}
        </div>
      </fieldset>

      {/* areas (only when some exist) */}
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

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={submit}
          disabled={pending}
          className="rounded bg-amber-700 px-5 py-2 text-sm font-medium text-amber-50 hover:bg-amber-600 disabled:opacity-50"
        >
          {pending ? "Saving…" : submitLabel}
        </button>
        <span className="text-xs text-neutral-400">Saved to this machine.</span>
      </div>
    </div>
  );
}
