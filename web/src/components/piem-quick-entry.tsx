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
 *  - A day scroller, so a missed day can be filled in later. The same control
 *    quick-log.tsx uses, for the same reason.
 *  - One Save button, not two. It writes (via savePiemReading, which already
 *    appends a new round to piem_logs and upserts piem_ratings, the
 *    latest-per-day view) AND clears the boxes for a fresh reading: a
 *    reading can be given many times a day, and there is no reason to make
 *    "keep this" and "start the next one" two separate presses. A round once
 *    saved can be corrected in place (updatePiemReading); this component only
 *    offers Delete so far.
 *  - Saving the exact values of the day's latest round again, within ten
 *    minutes of it, is not a new reading but a second press (#84): Save
 *    stays disabled and says so, until a value changes or the window passes.
 *    The same values hours apart are real, separate readings and save as usual.
 *  - A saved round is never a dead end: reopening one shows the actual
 *    controls, just disabled, rather than a different read-only layout — and
 *    it can be deleted (with a confirm) if it was a mistake.
 */
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { savePiemReading, deletePiemLogRound } from "@/app/piem-actions";
import type { Area } from "@/lib/piem";
import type { PiemLog, PiemRating } from "@/lib/store/types";
import { shiftDate } from "@/lib/measurements";
import { DayLogHeader, SavedRounds, clockLabel } from "@/components/day-log-header";
import { PIEM_DUPLICATE_WINDOW_MS, recentDuplicateRound } from "@/lib/piem-rounds";
import { getHideCopyPaste, setHideCopyPaste, onHideCopyPasteChange } from "@/lib/settings";

/** What a stepper press assumes it's starting from on a blank box. */
const DEFAULT_READING = 5;

export function PiemQuickEntry({
  areas,
  initial,
  logs: initialLogs,
  today,
}: {
  areas: Area[];
  initial: PiemRating[];
  /** the full timestamped history — piem_logs, one round per Save, correctable
   *  in place (updatePiemReading) — used only
   *  to list and re-open past rounds; today's editable boxes still come
   *  from `initial`, the latest-per-day view. */
  logs: PiemLog[];
  today: string;
}) {
  const [date, setDate] = useState(today);
  const [logs, setLogs] = useState<PiemLog[]>(initialLogs);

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
  const [saveProblem, setSaveProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  /** The day Copy was last pressed on, or null if nothing's been copied yet. */
  const [copySource, setCopySource] = useState<string | null>(null);
  /** The round currently being LOOKED AT, by its real loggedAt — never a
   *  list position. null means "today's editable boxes", not a saved round.
   *  Read-only: selecting a round never edits it. */
  const [viewingRoundAt, setViewingRoundAt] = useState<string | null>(null);
  const [confirmingClear, setConfirmingClear] = useState(false);
  /** Wall-clock now, for the repeat-Save check. null until mount, so the
   *  server render and the first client render agree; the server action
   *  guards the same rule in the meantime. Ticks so Save re-enables once the
   *  ten minute window has passed without a reload. */
  const [nowMs, setNowMs] = useState<number | null>(null);
  useEffect(() => {
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 15_000);
    return () => clearInterval(id);
  }, []);
  // A cosmetic preference (not app state), so it only settles in after
  // mount; defaulting to "shown" until then costs nothing (worst case: the
  // buttons flash briefly before hiding).
  const [hideCopyPaste, setHideCopyPasteState] = useState(false);
  useEffect(() => {
    setHideCopyPasteState(getHideCopyPaste());
    return onHideCopyPasteChange(setHideCopyPasteState);
  }, []);

  function goToDay(next: string) {
    setDate(next);
    setValues(valuesFor(next));
    setViewingRoundAt(null);
    setConfirmingClear(false);
  }

  // Typing only updates local state now — nothing is written until Save. A read
  // is a deliberate act you can repeat through the day, so it should not autosave
  // a half-typed digit.
  function set(areaId: string, raw: string) {
    setValues((v) => ({ ...v, [areaId]: raw }));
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

  const filled = areas
    .map((a) => ({ areaId: a.id, raw: values[a.id] ?? "" }))
    .map(({ areaId, raw }) => ({ areaId, n: Number(raw), raw }))
    .filter(({ raw, n }) => raw !== "" && Number.isInteger(n) && n >= 1 && n <= 10)
    .map(({ areaId, n }) => ({ areaId, value: n }));

  /** The latest round, when the filled values repeat it within the window. */
  const repeatOf =
    nowMs === null || saving
      ? null
      : recentDuplicateRound(logs, date, filled, nowMs, PIEM_DUPLICATE_WINDOW_MS);

  /**
   * Save: writes (savePiemReading appends to piem_logs and upserts
   * piem_ratings) and clears the boxes. The just-written rows are appended
   * to local `logs` state too, optimistically — otherwise the new round's
   * time chip would not appear until the next full page load, since this
   * component's `logs` prop is only as fresh as the last server render.
   */
  function save() {
    if (filled.length === 0 || repeatOf) return;
    setSaveProblem(null);
    setSaving(true);
    void savePiemReading(date, filled).then((res) => {
      setSaving(false);
      if (!res.saved) {
        setSaveProblem(res.reason ?? "the write did not complete");
        return;
      }
      const loggedAt = res.loggedAt ?? new Date().toISOString();
      setNowMs(Date.now());
      setLogs((prev) => [
        ...prev,
        ...filled.map((f) => ({
          id: `pending-${loggedAt}-${f.areaId}`,
          areaId: f.areaId,
          observedOn: date,
          value: f.value,
          loggedAt,
        })),
      ]);
      setValues({});
    });
  }

  function deleteRound(at: string) {
    setLogs((prev) => prev.filter((l) => !(l.observedOn === date && l.loggedAt === at)));
    setViewingRoundAt(null);
    void deletePiemLogRound(date, at).then((r) => {
      if (!r.saved) setSaveProblem(r.reason ?? "the delete did not complete");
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

  const seeAnalysisLink = (
    <Link
      href="/analysis/areas"
      className="text-xs text-amber-500 underline hover:text-amber-400"
    >
      See analysis
    </Link>
  );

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
          onClick={save}
          disabled={saving || filled.length === 0 || !!repeatOf}
          className="rounded bg-amber-700 px-2 py-1 text-xs font-medium text-amber-50 hover:bg-amber-600 disabled:opacity-50"
        >
          Save
        </button>
        {!hideCopyPaste && (
          <>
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
              Paste
            </button>
            {/* The source day as plain adjacent text, not packed into the
                button label — "Paste (from 2026-09-14)" made the button
                itself one of the widest things in the row. */}
            {copySource && (
              <span className="text-xs text-neutral-400">
                from {copySource === today ? "today" : copySource}
              </span>
            )}
          </>
        )}
        <button
          type="button"
          onClick={() => setHideCopyPaste(!hideCopyPaste)}
          className="text-xs text-neutral-400 underline hover:text-neutral-200"
        >
          {hideCopyPaste ? "Show copy/paste" : "Hide copy/paste"}
        </button>
      </DayLogHeader>

      <SavedRounds
        rounds={rounds}
        activeAt={viewingRoundAt}
        onSelect={(at) => setViewingRoundAt((cur) => (cur === at ? null : at))}
        onBackToToday={() => setViewingRoundAt(null)}
        onDelete={deleteRound}
        trailing={seeAnalysisLink}
        viewedDate={date}
      />

      <fieldset className="p-4">
        {/* Visually hidden: the header bar above already shows which day this
            is, but the fieldset still needs an accessible name of its own —
            "quick read" is how the group is found by role elsewhere. */}
        <legend className="sr-only">
          {date === today ? "Today's quick read" : `Quick read for ${date}`}
        </legend>

        {!viewing && (
          <p className="mb-3 text-xs text-neutral-400">
            1 to 10, first instinct — how each area feels today. Leave any blank,
            or use the arrows: either one starts from 5, the normal reading.
          </p>
        )}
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
                  disabled={!!viewing}
                  value={viewing ? (viewing.get(area.id) ?? "") : (values[area.id] ?? "")}
                  placeholder="–"
                  aria-label={`${area.name}, 1 to 10`}
                  onChange={(e) => set(area.id, e.target.value)}
                  style={{ borderColor: area.colour }}
                  className="w-16 rounded border-2 bg-neutral-900 px-2 py-1.5 text-center text-sm text-neutral-100 placeholder:text-neutral-600 focus:outline-none focus:ring-1 focus:ring-neutral-400 disabled:cursor-not-allowed disabled:opacity-60 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
                {/* One stepper, not two — the box's own native spinner is
                    switched off above so this is the only up/down control,
                    and it can be sized for an easy tap/click. Each press
                    starts from 5 on a blank box — see the top-of-file note. */}
                <span className="flex flex-col">
                  <button
                    type="button"
                    disabled={!!viewing}
                    onClick={() => step(area.id, 1)}
                    aria-label={`${area.name} up`}
                    className="h-6 w-6 rounded text-sm leading-none text-neutral-400 hover:bg-neutral-800 hover:text-neutral-200 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
                  >
                    ▲
                  </button>
                  <button
                    type="button"
                    disabled={!!viewing}
                    onClick={() => step(area.id, -1)}
                    aria-label={`${area.name} down`}
                    className="h-6 w-6 rounded text-sm leading-none text-neutral-400 hover:bg-neutral-800 hover:text-neutral-200 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
                  >
                    ▼
                  </button>
                </span>
              </div>
            </label>
          ))}
          {!viewing &&
            (confirmingClear ? (
              <span className="ml-auto self-center flex items-center gap-2 text-xs text-neutral-400">
                Clear these values?
                <button
                  type="button"
                  onClick={() => {
                    setValues({});
                    setConfirmingClear(false);
                  }}
                  className="font-medium text-amber-400 underline hover:text-amber-300"
                >
                  Yes
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingClear(false)}
                  className="underline hover:text-neutral-200"
                >
                  Cancel
                </button>
              </span>
            ) : (
              <span className="ml-auto flex items-center gap-3 self-center text-xs text-neutral-400">
                <button
                  type="button"
                  onClick={() => setConfirmingClear(true)}
                  className="underline hover:text-neutral-200"
                >
                  Clear
                </button>
              </span>
            ))}
        </div>
        {repeatOf && !viewing && (
          <p className="mt-3 text-xs text-neutral-400" role="status">
            Same as your {clockLabel(repeatOf.at)} reading, nothing to save.
          </p>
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
