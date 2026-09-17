/**
 * PiemQuickEntry — the daily reading, recorded in one line.
 *
 * One nested number input per area (1-10). It sits at the top of every
 * data-recording surface as a quick gut read, not an assessment: type a digit,
 * Tab, next area. Design choices, each load-bearing:
 *
 *  - A stepper starting at 5, NOT an empty box. 5 means "normal", and normal is
 *    the commonest answer, so starting there costs one click to say "a bit
 *    worse" instead of five to say "average". The faster the read, the more
 *    often it gets given, and a read that is actually given beats a more
 *    precise one that is skipped.
 *
 *    This DOES sit against the rule that replaced the slider here: a thumb
 *    asserts a value the person never gave. The difference is the explicit
 *    Save. Nothing is written by arriving on the page or by tabbing past an
 *    area — the person sees 5/5/5/5 and presses Save, and that press is the
 *    assertion. Blanking a box is still how you decline to record one, so
 *    "not recorded" remains reachable and distinct from a low number.
 *  - No verdict colour, no ✓, no face on the number. Grading the digit would
 *    turn a self-recorded reading into a score, which the app does not do.
 *  - Skippable and non-blocking: "Skip today's read" records nothing.
 *  - A day scroller, so a missed day can be filled in later. The same control
 *    quick-log.tsx uses, for the same reason.
 */
"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { savePiemReading } from "@/app/piem-actions";
import type { Area } from "@/lib/piem";
import type { PiemRating } from "@/lib/store/types";
import { shiftDate } from "@/lib/measurements";

/** "Normal". The commonest answer, so the one that should cost no clicks. */
const DEFAULT_READING = 5;

export function PiemQuickEntry({
  areas,
  initial,
  today,
}: {
  areas: Area[];
  initial: PiemRating[];
  today: string;
}) {
  const [date, setDate] = useState(today);

  /**
   * What the boxes show for a day: whatever was already recorded, else 5.
   * Strings so "" stays a real, distinct "not recorded" — blanking a box is
   * how you decline an area, and that is not the same as a low number.
   */
  function valuesFor(day: string): Record<string, string> {
    const v: Record<string, string> = {};
    for (const a of areas) v[a.id] = String(DEFAULT_READING);
    for (const r of initial) {
      if (r.observedOn === day) v[r.areaId] = String(r.value);
    }
    return v;
  }

  const [values, setValues] = useState<Record<string, string>>(() =>
    valuesFor(today),
  );
  const [skipped, setSkipped] = useState(false);
  /** the last Save landed and nothing has been touched since */
  const [saved, setSaved] = useState(false);

  function goToDay(next: string) {
    setDate(next);
    setValues(valuesFor(next));
    setSaved(false);
    setSavedAt(null);
  }

  function step(areaId: string, delta: number) {
    const now = Number(values[areaId] ?? DEFAULT_READING);
    const base = Number.isFinite(now) && now >= 1 && now <= 10 ? now : DEFAULT_READING;
    set(areaId, String(Math.min(10, Math.max(1, base + delta))));
  }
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
    // The button stops claiming "Saved" the moment the reading it referred to
    // is no longer the reading on screen.
    setSaved(false);
  }

  function valuesFor__defaults(): Record<string, string> {
    const v: Record<string, string> = {};
    for (const a of areas) v[a.id] = String(DEFAULT_READING);
    return v;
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
      const res = await savePiemReading(date, filled);
      if (!res.saved) {
        setSaveProblem(res.reason ?? "the write did not complete");
        return;
      }
      const at = res.loggedAt ? new Date(res.loggedAt) : new Date();
      setSavedAt(
        at.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }),
      );
      setSaved(true);
      // Back to defaults, ready for the next read. A reading can be given many
      // times a day, and leaving the last one in the boxes invites saving the
      // same numbers twice by accident.
      setValues(valuesFor__defaults());
    });
  }

  return (
    <section className="mb-6 rounded-lg border border-neutral-800 bg-neutral-950 p-4">
      <fieldset>
        {/* The same day control quick-log.tsx uses, so a missed day can be
            filled in later and the two tables behave alike. */}
        <div className="mb-3 flex items-center gap-1">
          <button
            type="button"
            onClick={() => goToDay(shiftDate(date, -1))}
            aria-label="Previous day"
            className="rounded px-2 py-1 text-neutral-400 hover:bg-neutral-800"
          >
            ‹
          </button>
          <span className="text-sm font-medium text-neutral-100">
            {date === today ? "Today" : date}
          </span>
          <button
            type="button"
            onClick={() => goToDay(shiftDate(date, 1))}
            disabled={date >= today}
            aria-label="Next day"
            className="rounded px-2 py-1 text-neutral-400 hover:bg-neutral-800 disabled:opacity-30"
          >
            ›
          </button>
        </div>

        <legend className="mb-1 text-sm font-medium text-neutral-100">
          {date === today ? "Today’s quick read" : `Quick read for ${date}`}
        </legend>
        <p className="mb-3 text-xs text-neutral-400">
          5 is normal — step up or down from there. Clear a box to leave that
          area unrecorded, which is not the same as a low number.
        </p>
        <div className="flex flex-wrap items-end gap-4">
          {areas.map((area) => (
            <label key={area.id} className="flex flex-col gap-1">
              <span className="text-xs text-neutral-300">{area.name}</span>
              <div className="flex items-center gap-1">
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
                {/* Stacked so four areas still fit on one row. Each step is one
                    click away from 5, which is the whole point of starting there. */}
                <span className="flex flex-col">
                  <button
                    type="button"
                    onClick={() => step(area.id, 1)}
                    aria-label={`${area.name} up`}
                    className="rounded px-1 text-[10px] leading-none text-neutral-400 hover:bg-neutral-800 hover:text-neutral-200"
                  >
                    ▲
                  </button>
                  <button
                    type="button"
                    onClick={() => step(area.id, -1)}
                    aria-label={`${area.name} down`}
                    className="rounded px-1 text-[10px] leading-none text-neutral-400 hover:bg-neutral-800 hover:text-neutral-200"
                  >
                    ▼
                  </button>
                </span>
              </div>
            </label>
          ))}
          {/* Offering "skip" straight after a save would be about a reading
              that has already been given. */}
          {!saved && (
            <button
              type="button"
              onClick={() => setSkipped(true)}
              className="ml-auto self-center text-xs text-neutral-400 hover:text-neutral-200"
            >
              Skip today&apos;s read
            </button>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={save}
            disabled={pending || filled.length === 0}
            className="rounded bg-amber-700 px-4 py-1.5 text-sm font-medium text-amber-50 hover:bg-amber-600 disabled:opacity-50"
          >
            {saved ? "Saved" : "Save reading"}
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
