/**
 * PiemQuickEntry — the daily reading, recorded in one line.
 *
 * One nested number input per area (1-10). It sits at the top of every
 * data-recording surface as a quick gut read, not an assessment: type a digit,
 * Tab, next area. Design choices, each load-bearing:
 *
 *  - 5 shown by default on a day with no saved reading. 5 means "normal", and
 *    normal is the commonest answer, so an ordinary day is just Save, and "a
 *    bit worse" is one arrow press. The faster the read, the more often it
 *    gets given, and a read that is actually given beats a more precise one
 *    that is skipped.
 *
 *    This REVERSES an earlier rule (boxes start blank, so no digit appears
 *    that the person never gave). Jason decided it, issue #83: the shown 5 is
 *    a suggestion, not a reading. It is muted until touched, nothing is
 *    written until Save, and pressing Save is the person choosing to keep it.
 *    Any box can be emptied to leave that area out; an empty box is never
 *    written. A day that already has a saved round shows the saved values,
 *    never defaults, and saved history is not changed by any of this.
 *  - No verdict colour, no ✓, no face on the number. Grading the digit would
 *    turn a self-recorded reading into a score, which the app does not do.
 *  - A day scroller, so a missed day can be filled in later. The same control
 *    quick-log.tsx uses, for the same reason.
 *  - One Save button, not two. It writes (via savePiemReading, which already
 *    appends to piem_logs — kept forever — and upserts piem_ratings, the
 *    latest-per-day view) AND clears the boxes for a fresh reading: a
 *    reading can be given many times a day, and there is no reason to make
 *    "keep this" and "start the next one" two separate presses.
 *  - A saved round is never a dead end: reopening one shows the actual
 *    controls, just disabled, rather than a different read-only layout — and
 *    it can be deleted (with a confirm) if it was a mistake.
 */
"use client";

import { useEffect, useId, useState } from "react";
import Link from "next/link";
import { savePiemReading, deletePiemLogRound } from "@/app/piem-actions";
import type { Area } from "@/lib/piem";
import type { PiemLog, PiemRating } from "@/lib/store/types";
import { shiftDate } from "@/lib/measurements";
import { DayLogHeader, SavedRounds } from "@/components/day-log-header";
import { getHideCopyPaste, setHideCopyPaste, onHideCopyPasteChange } from "@/lib/settings";

/** The normal reading: shown on a day with no saved round, and what a stepper
 *  press on an emptied box starts from. */
const DEFAULT_READING = 5;

export function PiemQuickEntry({
  areas,
  initial,
  logs: initialLogs,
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
  const [logs, setLogs] = useState<PiemLog[]>(initialLogs);
  const suggestedNoteId = useId();

  /**
   * What the boxes show for a day: whatever was already recorded, else blank.
   * Strings so "" stays a real, distinct "not recorded" — an untouched area
   * must render empty, never a fabricated 5.
   */
  /**
   * Whether a day already has a saved reading. Checks the local `logs` too,
   * not only `initial`: `initial` is only as fresh as the last server render,
   * so a day saved in this visit must not go back to suggesting 5s when the
   * person scrolls away and back.
   */
  function dayHasReading(day: string, knownLogs: PiemLog[]): boolean {
    return (
      initial.some((r) => r.observedOn === day) ||
      knownLogs.some((l) => l.observedOn === day)
    );
  }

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
  /**
   * Whether an area nobody has touched shows (and Save writes) the default 5.
   * True only on a day with no saved reading; a saved day shows what was
   * saved. Turned off after Save and after Clear, so the next round on that
   * day starts empty rather than re-suggesting.
   */
  const [suggestDefaults, setSuggestDefaults] = useState(
    () => !dayHasReading(today, initialLogs),
  );
  /** What a box shows: what was typed or saved, else the suggested 5, else blank. */
  function shown(areaId: string): string {
    if (areaId in values) return values[areaId];
    return suggestDefaults ? String(DEFAULT_READING) : "";
  }
  const [saveProblem, setSaveProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  /** The day Copy was last pressed on, or null if nothing's been copied yet. */
  const [copySource, setCopySource] = useState<string | null>(null);
  /** The round currently being LOOKED AT, by its real loggedAt — never a
   *  list position. null means "today's editable boxes", not a saved round.
   *  Read-only: selecting a round never edits it. */
  const [viewingRoundAt, setViewingRoundAt] = useState<string | null>(null);
  const [confirmingClear, setConfirmingClear] = useState(false);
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
    const saved = valuesFor(next);
    setValues(saved);
    setSuggestDefaults(!dayHasReading(next, logs));
    setViewingRoundAt(null);
    setConfirmingClear(false);
  }

  // Typing only updates local state now — nothing is written until Save. A read
  // is a deliberate act you can repeat through the day, so it should not autosave
  // a half-typed digit.
  function set(areaId: string, raw: string) {
    setValues((v) => ({ ...v, [areaId]: raw }));
  }

  /** Steps from what the box shows; an empty box steps from 5. */
  function step(areaId: string, delta: number) {
    const now = Number(shown(areaId) || DEFAULT_READING);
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
      // An untouched suggested 5 is not a reading yet, so Paste may replace it.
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
    .map((a) => ({ areaId: a.id, raw: shown(a.id) }))
    .map(({ areaId, raw }) => ({ areaId, n: Number(raw), raw }))
    .filter(({ raw, n }) => raw !== "" && Number.isInteger(n) && n >= 1 && n <= 10)
    .map(({ areaId, n }) => ({ areaId, value: n }));

  /**
   * Save: writes (savePiemReading appends to piem_logs and upserts
   * piem_ratings) and clears the boxes. The just-written rows are appended
   * to local `logs` state too, optimistically — otherwise the new round's
   * time chip would not appear until the next full page load, since this
   * component's `logs` prop is only as fresh as the last server render.
   */
  function save() {
    if (filled.length === 0) return;
    setSaveProblem(null);
    setSaving(true);
    void savePiemReading(date, filled).then((res) => {
      setSaving(false);
      if (!res.saved) {
        setSaveProblem(res.reason ?? "the write did not complete");
        return;
      }
      const loggedAt = res.loggedAt ?? new Date().toISOString();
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
      setSuggestDefaults(false);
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
      href="/goals/analysis"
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
          disabled={saving || filled.length === 0}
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
            {suggestDefaults
              ? "1 to 10, first instinct — how each area feels today. Each box shows 5, the normal reading, as a suggestion; change it, or empty a box to leave that area out. Nothing is kept until you press Save."
              : "1 to 10, first instinct — how each area feels today. Leave any blank; the arrows on an empty box start from 5, the normal reading. Nothing is kept until you press Save."}
          </p>
        )}
        <span id={suggestedNoteId} className="sr-only">
          Suggested value, the normal reading. Not recorded unless you press Save.
        </span>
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
                  value={viewing ? (viewing.get(area.id) ?? "") : shown(area.id)}
                  data-suggested={!viewing && !(area.id in values) && suggestDefaults ? "true" : undefined}
                  title={!viewing && !(area.id in values) && suggestDefaults ? "Suggested: 5, the normal reading. Saved only if you press Save." : undefined}
                  // The muting is visual; this gives a screen reader the same
                  // cue, so a suggested 5 is not heard as a value already given.
                  aria-describedby={!viewing && !(area.id in values) && suggestDefaults ? suggestedNoteId : undefined}
                  onFocus={(e) => e.currentTarget.select()}
                  placeholder="–"
                  aria-label={`${area.name}, 1 to 10`}
                  onChange={(e) => set(area.id, e.target.value)}
                  style={{ borderColor: area.colour }}
                  className="w-16 rounded border-2 bg-neutral-900 px-2 py-1.5 text-center text-sm text-neutral-100 data-[suggested=true]:italic data-[suggested=true]:text-neutral-400 placeholder:text-neutral-600 focus:outline-none focus:ring-1 focus:ring-neutral-400 disabled:cursor-not-allowed disabled:opacity-60 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
                {/* One stepper, not two — the box's own native spinner is
                    switched off above so this is the only up/down control,
                    and it can be sized for an easy tap/click. Each press
                    steps from the shown value; an empty box steps from 5. */}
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
                    setSuggestDefaults(false);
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
        {saveProblem && (
          <p className="mt-3 text-xs text-amber-400" role="status">
            Not saved — {saveProblem}. What you typed is still here.
          </p>
        )}
      </fieldset>
    </section>
  );
}
