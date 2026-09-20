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
 *    The box itself still starts BLANK, not pre-filled with 5 — an untouched
 *    area must render empty (P3), because a prefilled digit would be a
 *    fabricated reading the person never gave. "Starts at 5" describes the
 *    stepper's own arithmetic: pressing ▲ or ▼ on a blank box computes from an
 *    assumed 5, so the first press writes 6 or 4 straight into the box. That
 *    press is itself the touch — it is what makes the area recordable, same
 *    as typing a digit directly. An area nobody presses or types into stays
 *    blank and is therefore never included in what Save writes.
 *  - No verdict colour, no ✓, no face on the number. Grading the digit would
 *    turn a self-recorded reading into a score, which the app does not do.
 *  - Skippable and non-blocking: "Skip today's read" records nothing.
 *  - A day scroller, so a missed day can be filled in later. The same control
 *    quick-log.tsx uses, for the same reason.
 *  - Save never clears the boxes — it used to, and it read as "my reading
 *    just vanished" even though `savePiemReading` had already written it to
 *    piem_logs (kept forever) and piem_ratings (the latest-per-day view). Add
 *    is the explicit "start a fresh round" action; see its own comment below.
 */
"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { savePiemReading } from "@/app/piem-actions";
import type { Area } from "@/lib/piem";
import type { PiemLog, PiemRating } from "@/lib/store/types";
import { shiftDate } from "@/lib/measurements";
import { DayLogHeader, SavedRounds, clockLabel } from "@/components/day-log-header";

/** What a stepper press assumes it's starting from on a blank box. */
const DEFAULT_READING = 5;

export function PiemQuickEntry({
  areas,
  initial,
  logs,
  today,
}: {
  areas: Area[];
  initial: PiemRating[];
  /** the full timestamped history — piem_logs, never overwritten — used only
   *  to list and re-open past rounds; today's editable boxes still come
   *  from `initial`, the latest-per-day view. */
  logs: PiemLog[];
  today: string;
}) {
  const [date, setDate] = useState(today);

  /**
   * What the boxes show for a day: whatever was already recorded, else blank.
   * Strings so "" stays a real, distinct "not recorded" — an untouched area
   * must render empty, never a fabricated 5.
   */
  function valuesFor(day: string): Record<string, string> {
    const v: Record<string, string> = {};
    for (const r of initial) {
      if (r.observedOn === day) v[r.areaId] = String(r.value);
    }
    return v;
  }

  const [values, setValues] = useState<Record<string, string>>(() =>
    valuesFor(today),
  );
  const [skipped, setSkipped] = useState(false);
  /** the last Save/Add landed and nothing has been touched since */
  const [saved, setSaved] = useState(false);
  const [saveProblem, setSaveProblem] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  /** The day Copy was last pressed on, or null if nothing's been copied yet. */
  const [copySource, setCopySource] = useState<string | null>(null);
  /** The round currently being LOOKED AT, by its real loggedAt — never a
   *  list position. null means "today's editable boxes", not a saved round.
   *  Read-only: selecting a round never edits it. */
  const [viewingRoundAt, setViewingRoundAt] = useState<string | null>(null);

  function goToDay(next: string) {
    setDate(next);
    setValues(valuesFor(next));
    setSaved(false);
    setSavedAt(null);
    setViewingRoundAt(null);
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

  /** A press on a blank box assumes 5 and steps from there — see the note above. */
  function step(areaId: string, delta: number) {
    const now = Number(values[areaId] ?? DEFAULT_READING);
    const base = Number.isFinite(now) && now >= 1 && now <= 10 ? now : DEFAULT_READING;
    set(areaId, String(Math.min(10, Math.max(1, base + delta))));
  }

  /**
   * Copy/Paste, same shape as the habits table's: scroll to the day you
   * want, press Copy, scroll to where you want it, press Paste. Only fills
   * boxes still blank on the target day — an area already given a reading
   * today is never overwritten by an old one.
   */
  function copyDay() {
    setCopySource(date);
  }

  function pasteDay() {
    if (!copySource) return;
    for (const r of initial) {
      if (r.observedOn === copySource && (values[r.areaId] ?? "") === "") {
        set(r.areaId, String(r.value));
      }
    }
  }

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

  const filled = areas
    .map((a) => ({ areaId: a.id, raw: values[a.id] ?? "" }))
    .map(({ areaId, raw }) => ({ areaId, n: Number(raw), raw }))
    .filter(({ raw, n }) => raw !== "" && Number.isInteger(n) && n >= 1 && n <= 10)
    .map(({ areaId, n }) => ({ areaId, value: n }));

  /**
   * Save and Add both write the same way — `savePiemReading` already appends
   * to piem_logs (kept forever, one row per area) AND upserts piem_ratings
   * (the latest-per-day view) on every call, so nothing here decides what
   * gets kept; that was already true before this rewrite. The only
   * difference is what happens on screen afterward:
   *  - Save: nothing changes. What's in the boxes stays in the boxes —
   *    it is already written, so there is nothing left to protect by
   *    clearing it.
   *  - Add: the boxes clear, ready for a distinct next reading. Safe to do
   *    because the round just finished is already durable in piem_logs by
   *    the time this runs, keyed by the loggedAt this same call returns.
   */
  function doSave(thenClear: boolean) {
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
      if (thenClear) setValues({});
    });
  }

  /** Every distinct saved round for this date, oldest first, by its real
   *  timestamp — never by position, so an area added or removed since
   *  cannot point this at the wrong round. */
  const rounds = (() => {
    const seen = new Set<string>();
    const list: { at: string }[] = [];
    for (const l of logs) {
      if (l.observedOn !== date || seen.has(l.loggedAt)) continue;
      seen.add(l.loggedAt);
      list.push({ at: l.loggedAt });
    }
    return list.sort((a, b) => a.at.localeCompare(b.at));
  })();

  const viewing = viewingRoundAt
    ? new Map(
        logs
          .filter((l) => l.observedOn === date && l.loggedAt === viewingRoundAt)
          .map((l) => [l.areaId, l.value] as const),
      )
    : null;

  return (
    <section aria-labelledby="daily-reading-heading" className="mb-6 rounded-lg border border-neutral-800 bg-neutral-950">
      {/* Same header bar as the habits table (quick-log.tsx) — a shared
          component now, so the two read as one control, not two. */}
      <DayLogHeader
        headingId="daily-reading-heading"
        title="Daily reading"
        subtitle="1 to 10, first instinct — how each area feels."
        date={date}
        today={today}
        onPrev={() => goToDay(shiftDate(date, -1))}
        onNext={() => goToDay(shiftDate(date, 1))}
        prevLabel="Quick read, earlier day"
        nextLabel="Quick read, later day"
      >
        <button
          type="button"
          onClick={() => doSave(false)}
          disabled={pending || filled.length === 0}
          className="ml-auto rounded bg-amber-700 px-2 py-1 text-xs font-medium text-amber-50 hover:bg-amber-600 disabled:opacity-50"
        >
          {saved ? "Saved" : "Save"}
        </button>
        <button
          type="button"
          onClick={() => doSave(true)}
          disabled={pending || filled.length === 0}
          className="rounded border border-neutral-700 px-2 py-1 text-xs text-neutral-300 hover:border-neutral-500 disabled:opacity-40"
        >
          Finish round
        </button>
        <button
          type="button"
          onClick={copyDay}
          className="rounded border border-neutral-700 px-2 py-1 text-xs text-neutral-300 hover:border-neutral-500"
        >
          Copy
        </button>
        <button
          type="button"
          onClick={pasteDay}
          disabled={!copySource || copySource === date}
          className="rounded border border-neutral-700 px-2 py-1 text-xs text-neutral-300 hover:border-neutral-500 disabled:opacity-40"
        >
          Paste{copySource ? ` (from ${copySource === today ? "today" : copySource})` : ""}
        </button>
        <Link
          href="/goals/analysis"
          className="text-xs text-amber-500 underline hover:text-amber-400"
        >
          See analysis
        </Link>
      </DayLogHeader>
      <p className="border-b border-neutral-800 bg-neutral-900/30 px-4 py-2 text-xs text-neutral-400">
        <strong className="text-neutral-300">Save</strong> keeps this reading
        without clearing the boxes.{" "}
        <strong className="text-neutral-300">Finish round</strong> keeps it too,
        then clears them for a new reading — for logging more than once today.
      </p>

      <SavedRounds
        rounds={rounds}
        activeAt={viewingRoundAt}
        onSelect={setViewingRoundAt}
        onBackToToday={() => setViewingRoundAt(null)}
      />

      <fieldset className="p-4">
        {/* Visually hidden: the header bar above already shows which day this
            is, but the fieldset still needs an accessible name of its own —
            "quick read" is how the group is found by role elsewhere. */}
        <legend className="sr-only">
          {date === today ? "Today's quick read" : `Quick read for ${date}`}
        </legend>

        {viewing ? (
          <div className="flex flex-wrap items-end gap-4">
            {areas.map((area) => (
              <div key={area.id} className="flex flex-col gap-1">
                <span className="text-xs text-neutral-300">{area.name}</span>
                <div
                  style={{ borderColor: area.colour }}
                  className="w-16 rounded border-2 bg-neutral-900 px-2 py-1.5 text-center text-sm text-neutral-100"
                >
                  {viewing.get(area.id) ?? "—"}
                </div>
              </div>
            ))}
            <span className="self-center text-[10px] uppercase tracking-wide text-neutral-500">
              saved {clockLabel(viewingRoundAt!)}
            </span>
          </div>
        ) : (
          <>
            <p className="mb-3 text-xs text-neutral-400">
              1 to 10, first instinct — how each area feels today. Leave any blank,
              or use the arrows: either one starts from 5, the normal reading.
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
                      className="w-16 rounded border-2 bg-neutral-900 px-2 py-1.5 text-center text-sm text-neutral-100 placeholder:text-neutral-600 focus:outline-none focus:ring-1 focus:ring-neutral-400 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                    />
                    {/* One stepper, not two — the box's own native spinner is
                        switched off above so this is the only up/down control,
                        and it can be sized for an easy tap/click. Each press
                        starts from 5 on a blank box — see the top-of-file note. */}
                    <span className="flex flex-col">
                      <button
                        type="button"
                        onClick={() => step(area.id, 1)}
                        aria-label={`${area.name} up`}
                        className="h-6 w-6 rounded text-sm leading-none text-neutral-400 hover:bg-neutral-800 hover:text-neutral-200"
                      >
                        ▲
                      </button>
                      <button
                        type="button"
                        onClick={() => step(area.id, -1)}
                        aria-label={`${area.name} down`}
                        className="h-6 w-6 rounded text-sm leading-none text-neutral-400 hover:bg-neutral-800 hover:text-neutral-200"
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
            {savedAt && (
              <p className="mt-3 text-xs text-neutral-400" role="status">
                Saved at {savedAt}. You can save a reading more than once a
                day — each is kept.
              </p>
            )}
          </>
        )}
        {saveProblem && (
          <p className="mt-3 text-xs text-amber-400" role="status">
            Not saved — {saveProblem}. What you typed is still here.
          </p>
        )}
      </fieldset>
    </section>
  );
}
