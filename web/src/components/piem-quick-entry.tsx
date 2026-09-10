/**
 * PiemQuickEntry — the daily reading, recorded in one line.
 *
 * One nested number input per area (1-10). It sits at the top of every
 * data-recording surface as a quick gut read, not an assessment: type a digit,
 * Tab, next area. Design choices, each load-bearing:
 *
 *  - Number inputs, NOT a slider. A slider must render a thumb somewhere, which
 *    would assert a value the person never gave; a number input has a true
 *    empty state (placeholder "–"). This is the same reason quick-log.tsx uses
 *    chips over a slider for ratings.
 *  - No verdict colour, no ✓, no face on the number. Grading the digit would
 *    turn a self-recorded reading into a score, which the app does not do.
 *  - An untouched area stays absent, never 0. Recording three of four is fine;
 *    the fourth is simply unrecorded (which the correlation math relies on).
 *  - Skippable and non-blocking: "Skip today's read" records nothing.
 */
"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { savePiemReading } from "@/app/piem-actions";
import type { Area } from "@/lib/piem";
import type { PiemRating } from "@/lib/store/types";

export function PiemQuickEntry({
  areas,
  initial,
  today,
}: {
  areas: Area[];
  initial: PiemRating[];
  today: string;
}) {
  // input values as strings so "" is a real, distinct empty state
  const [values, setValues] = useState<Record<string, string>>(() => {
    const v: Record<string, string> = {};
    for (const r of initial) {
      if (r.observedOn === today) v[r.areaId] = String(r.value);
    }
    return v;
  });
  const [skipped, setSkipped] = useState(false);
  const [saveProblem, setSaveProblem] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (areas.length === 0) {
    return (
      <section className="mb-6 rounded-lg border border-neutral-800 bg-neutral-950 p-4">
        <p className="text-sm text-neutral-400">
          No areas set up yet, so there is no reading to record.{" "}
          <Link
            href="/first-run"
            className="underline text-amber-500 hover:text-amber-400"
          >
            Set up your areas
          </Link>
          .
        </p>
      </section>
    );
  }

  if (skipped) {
    return (
      <section className="mb-6 rounded-lg border border-neutral-800 bg-neutral-950 p-4">
        <p className="text-sm text-neutral-400">
          Skipped today&apos;s read — you can still add it.{" "}
          <button
            type="button"
            onClick={() => setSkipped(false)}
            className="underline text-amber-500 hover:text-amber-400"
          >
            Add it
          </button>
        </p>
      </section>
    );
  }

  // Typing only updates local state now — nothing is written until Save. A read
  // is a deliberate act you can repeat through the day, so it should not autosave
  // a half-typed digit.
  function set(areaId: string, raw: string) {
    setValues((v) => ({ ...v, [areaId]: raw }));
    setSavedAt(null);
  }

  const filled = areas
    .map((a) => ({ areaId: a.id, raw: values[a.id] ?? "" }))
    .map(({ areaId, raw }) => ({ areaId, n: Number(raw), raw }))
    .filter(({ raw, n }) => raw !== "" && Number.isInteger(n) && n >= 1 && n <= 10)
    .map(({ areaId, n }) => ({ areaId, value: n }));

  function save() {
    if (filled.length === 0) return;
    setSaveProblem(null);
    startTransition(async () => {
      const res = await savePiemReading(today, filled);
      if (!res.saved) {
        setSaveProblem(res.reason ?? "the write did not complete");
        return;
      }
      const at = res.loggedAt ? new Date(res.loggedAt) : new Date();
      setSavedAt(
        at.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }),
      );
    });
  }

  return (
    <section className="mb-6 rounded-lg border border-neutral-800 bg-neutral-950 p-4">
      <fieldset>
        <legend className="mb-1 text-sm font-medium text-neutral-100">
          Today&apos;s quick read
        </legend>
        <p className="mb-3 text-xs text-neutral-400">
          1 to 10, first instinct — how each area feels today. Leave any blank.
        </p>
        <div className="flex flex-wrap items-end gap-4">
          {areas.map((area) => (
            <label key={area.id} className="flex flex-col gap-1">
              <span className="text-xs text-neutral-300">{area.name}</span>
              <input
                type="number"
                min={1}
                max={10}
                step={1}
                inputMode="numeric"
                value={values[area.id] ?? ""}
                placeholder="–"
                aria-label={`${area.name}, 1 to 10`}
                onChange={(e) => set(area.id, e.target.value)}
                style={{ borderColor: area.colour }}
                className="w-16 rounded border-2 bg-neutral-900 px-2 py-1.5 text-center text-sm text-neutral-100 placeholder:text-neutral-600 focus:outline-none focus:ring-1 focus:ring-neutral-400"
              />
            </label>
          ))}
          <button
            type="button"
            onClick={() => setSkipped(true)}
            className="ml-auto self-center text-xs text-neutral-400 hover:text-neutral-200"
          >
            Skip today&apos;s read
          </button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={save}
            disabled={pending || filled.length === 0}
            className="rounded bg-amber-700 px-4 py-1.5 text-sm font-medium text-amber-50 hover:bg-amber-600 disabled:opacity-50"
          >
            Save reading
          </button>
          <span className="text-xs text-neutral-400">
            You can save a reading more than once a day — each is kept.
          </span>
          {savedAt && (
            <span className="text-xs text-neutral-400" role="status">
              Saved at {savedAt}.
            </span>
          )}
        </div>
        {saveProblem && (
          <p className="mt-3 text-xs text-amber-400" role="status">
            Not saved — {saveProblem}. What you typed is still here.
          </p>
        )}
      </fieldset>
    </section>
  );
}
