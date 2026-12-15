/**
 * The quick-log row — the ONLY client component on this page.
 *
 * REVISED after research/2026-09-01-goal-tracking-ux.md. Four changes, each
 * fixing something the first cut got wrong:
 *
 *  1. Ratings are an 11-chip row, not a slider. A slider must render SOME
 *     position, so an unlogged mood displayed as "5" — the UI asserting a
 *     feeling the user never reported. Chips have a true empty state.
 *  2. Skip is a first-class recorded state. "Not applicable" and "never
 *     answered" are different facts; collapsing them makes coverage lie.
 *  3. "Same as yesterday" only prefills quantities and durations. Copying a
 *     mood forward fabricates emotional data.
 *  4. Copy shows a diff and must be confirmed, rather than silently writing.
 *
 * Save button: everything here already autosaves per keystroke (`write()`
 * below), so Save has nothing left to persist. What it actually does is what
 * used to be a separate "Finish round" action: promote whatever's on screen
 * into its own permanent record and clear the boxes for a new one — one
 * button, not two, matching the daily reading's.
 */
"use client";

import { useEffect, useMemo, useState } from "react";
import { saveEntry, addEntryLog, deleteEntryLogRound } from "@/app/log-actions";
import {
  KIND_LABEL,
  isPrefillable,
  shiftDate,
  verdictFor,
  type Entry,
  type Metric,
} from "@/lib/measurements";
import type { EntryLog } from "@/lib/store/types";
import { DayLogFooter, DayLogHeader, SavedRounds } from "@/components/day-log-header";
import { HabitLinkTags } from "@/components/habit-link-tags";
import {
  ALL_HABITS,
  filterOptions,
  isOfferedFilter,
  visibleHabits,
  type HabitLink,
} from "@/lib/habit-links";
import { getHideCopyPaste, setHideCopyPaste, onHideCopyPasteChange } from "@/lib/settings";

const VERDICT_STYLE: Record<string, string> = {
  met: "text-emerald-400",
  under: "text-amber-500",
  over: "text-amber-500",
  logged: "text-neutral-400",
  skipped: "text-neutral-400",
  none: "text-neutral-700",
};

export function QuickLog({
  metrics,
  initialEntries,
  initialEntryLogs,
  today,
  linksByHabit,
}: {
  metrics: Metric[];
  initialEntries: Entry[];
  /** extra same-day logs beyond the day's one `entries` row — see log-actions.ts */
  initialEntryLogs: EntryLog[];
  today: string;
  /**
   * metricId -> the goals and routines it belongs to (lib/habit-links.ts).
   * Given only where the full table is shown (/goals/log): turns on the
   * "Show habits for" filter and the tags on each row. A routine step or
   * /flow, which already shows a chosen set, leaves it out.
   */
  linksByHabit?: Record<string, HabitLink[]>;
}) {
  // A plain object over the server/client boundary, a Map inside.
  const links = useMemo(
    () => (linksByHabit ? new Map(Object.entries(linksByHabit)) : null),
    [linksByHabit],
  );
  const [date, setDate] = useState(today);
  const [chosenFilter, setFilter] = useState(ALL_HABITS);
  const options = links ? filterOptions(metrics.map((m) => m.id), links) : null;
  const hasOptions = !!options && options.goals.length + options.routines.length > 0;
  // A chosen value the menu no longer offers (its goal deleted or unlinked
  // since) counts as "All habits", so the select, the rows and Save agree.
  const filter = isOfferedFilter(chosenFilter, options) ? chosenFilter : ALL_HABITS;
  // Everything that acts on "the table" (answered count, Save, Paste) acts on
  // what is shown, never on rows a filter has hidden: Save clears the boxes it
  // promotes, and clearing rows the person cannot see would lose their values.
  const shown = links ? visibleHabits(metrics, links, filter) : metrics;
  const shownIds = new Set(shown.map((m) => m.id));
  const [entries, setEntries] = useState<Entry[]>(initialEntries);
  const [entryLogs, setEntryLogs] = useState<EntryLog[]>(initialEntryLogs);
  /** The day Copy was last pressed on, or null if nothing's been copied yet. */
  const [copySource, setCopySource] = useState<string | null>(null);
  // null = nothing to say. Set when a save fails, so a read-only copy is
  // visible rather than silently dropping what was typed.
  const [saveProblem, setSaveProblem] = useState<string | null>(null);
  // The round currently being LOOKED AT, by its real loggedAt — never a list
  // position. null means "the current, editable entry for this date", not
  // any particular saved round. Read-only: selecting a round never edits it.
  const [viewingRoundAt, setViewingRoundAt] = useState<string | null>(null);
  // A cosmetic preference (not app state), so it only settles in after
  // mount; defaulting to "shown" until then costs nothing.
  const [hideCopyPaste, setHideCopyPasteState] = useState(false);
  useEffect(() => {
    setHideCopyPasteState(getHideCopyPaste());
    return onHideCopyPasteChange(setHideCopyPasteState);
  }, []);

  const entryFor = (metricId: string, on: string) =>
    entries.find((e) => e.metricId === metricId && e.observedOn === on);

  const logsFor = (metricId: string, on: string) =>
    entryLogs.filter((l) => l.metricId === metricId && l.observedOn === on);

  /**
   * Upsert, never append — one row per metric per day.
   *
   * The local state updates first and the save follows: typing a number must
   * not wait on a disk. If the save comes back refused we say so rather than
   * rolling the number back, because silently undoing what someone typed is
   * worse than showing them it did not stick.
   */
  function write(metricId: string, patch: Partial<Entry>) {
    const next = {
      metricId,
      observedOn: date,
      state: "logged",
      ...patch,
    } as Entry;
    setEntries((prev) => [
      ...prev.filter(
        (e) => !(e.metricId === metricId && e.observedOn === date),
      ),
      next,
    ]);
    void saveEntry(next).then((r) =>
      setSaveProblem(r.saved ? null : (r.reason ?? "it did not save")),
    );
  }

  const setValue = (id: string, value: number) =>
    write(id, { state: "logged", value });
  const skip = (id: string) => write(id, { state: "skipped", value: undefined });

  /**
   * Log AGAIN — a metric that already has today's entry gets another row.
   * Never touches `entries`; the more often someone logs, the better, and
   * there is no reason a day's single QuickLog row should be the ceiling.
   *
   * `loggedAt`, when given, is a shared timestamp several metrics logged
   * together (via `save`) all get stamped with — that shared value is what
   * makes them one "round" to re-open later, rather than several unrelated
   * single logs that happened to land close together.
   */
  function logAgain(metricId: string, value: number | undefined, loggedAt?: string) {
    const at = loggedAt ?? new Date().toISOString();
    const optimistic: EntryLog = {
      id: `pending-${Date.now()}-${metricId}`,
      metricId,
      observedOn: date,
      value,
      loggedAt: at,
    };
    setEntryLogs((prev) => [...prev, optimistic]);
    void addEntryLog(metricId, date, value, at).then((r) => {
      setSaveProblem(r.saved ? null : (r.reason ?? "it did not save"));
      if (r.saved && r.log) {
        setEntryLogs((prev) =>
          prev.map((l) => (l.id === optimistic.id ? r.log! : l)),
        );
      }
    });
  }

  /**
   * Save: what is currently on screen is promoted into its own permanent
   * EntryLog record (one per logged metric, all sharing one timestamp — see
   * `logAgain`) before the boxes clear, so the round just finished is never
   * silently overwritten by whatever gets typed into the next one.
   */
  function save() {
    const loggedNow = shown.filter(
      (m) => entryFor(m.id, date)?.state === "logged",
    );
    if (loggedNow.length === 0) return;
    const roundAt = new Date().toISOString();
    for (const m of loggedNow) {
      const e = entryFor(m.id, date);
      if (e) logAgain(m.id, e.value, roundAt);
    }
    setEntries((prev) =>
      prev.filter((e) => !(e.observedOn === date && shownIds.has(e.metricId))),
    );
  }

  function deleteRound(at: string) {
    // selectRound already resets the filter; never delete under one.
    if (filter !== ALL_HABITS) return;
    setEntryLogs((prev) =>
      prev.filter((l) => !(l.observedOn === date && l.loggedAt === at)),
    );
    setViewingRoundAt(null);
    void deleteEntryLogRound(date, at).then((r) => {
      if (!r.saved) setSaveProblem(r.reason ?? "the delete did not complete");
    });
  }

  /** Every distinct saved round for this date, oldest first, by its real
   *  timestamp — never by position, so an added or removed habit since
   *  cannot point this at the wrong round. */
  function roundsForDate(): { at: string }[] {
    const seen = new Set<string>();
    const list: { at: string }[] = [];
    for (const l of entryLogs) {
      if (l.observedOn !== date || seen.has(l.loggedAt)) continue;
      seen.add(l.loggedAt);
      list.push({ at: l.loggedAt });
    }
    return list.sort((a, b) => a.at.localeCompare(b.at));
  }

  /**
   * Copy/Paste, replacing the old one-click "copy from yesterday": scroll to
   * the day you want, press Copy, scroll to where you want it, press Paste.
   * `copySource` is just the day that was showing at the Copy press — the
   * same eligibility-and-apply logic the old yesterday-only version used
   * (slow-moving quantities only, never ratings or binaries, never over an
   * already-answered box) now just runs against that day instead of a
   * hardcoded "yesterday".
   */
  function copyDay() {
    setCopySource(date);
  }

  function pasteDay() {
    if (!copySource) return;
    const eligible = shown.filter(
      (m) =>
        isPrefillable(m) &&
        entryFor(m.id, copySource)?.state === "logged" &&
        entryFor(m.id, date) === undefined,
    );
    for (const m of eligible) {
      const prev = entryFor(m.id, copySource);
      if (prev?.value !== undefined) setValue(m.id, prev.value);
    }
  }

  const answered = shown.filter((m) => entryFor(m.id, date)).length;
  const rounds = roundsForDate();
  // The round being looked at, resolved to {metricId: value} — undefined
  // (not present) means the metric had no value in that round, which the
  // read-only view below shows as "—", same as any other unrecorded value.
  const viewing = viewingRoundAt
    ? new Map(
        entryLogs
          .filter((l) => l.observedOn === date && l.loggedAt === viewingRoundAt)
          .map((l) => [l.metricId, l.value] as const),
      )
    : null;

  /**
   * Opening a saved round shows every habit. Delete removes the whole round,
   * so it must never run while a filter hides some of the values it would
   * remove (the same rule as Save: never act on rows the person cannot see).
   * Choosing a filter closes the round again.
   */
  function selectRound(at: string) {
    setFilter(ALL_HABITS);
    setViewingRoundAt((cur) => (cur === at ? null : at));
  }

  function goToDay(next: string) {
    setDate(next);
    setViewingRoundAt(null);
  }

  return (
    <section aria-labelledby="habits-log-heading" className="rounded-lg border border-neutral-800 bg-neutral-950">
      {saveProblem && (
        <p
          role="status"
          className="border-b border-amber-800 bg-amber-950/40 px-4 py-2 text-xs text-amber-200"
        >
          Showing what you typed, but it is not being kept — {saveProblem}.
        </p>
      )}
      <DayLogHeader
        headingId="habits-log-heading"
        title="Habits log"
        date={date}
        today={today}
        onPrev={() => goToDay(shiftDate(date, -1))}
        onNext={() => goToDay(shiftDate(date, 1))}
        prevLabel="Previous day"
        nextLabel="Next day"
      >
        {hasOptions && options && (
          <label className="flex items-center gap-2 text-xs text-neutral-400">
            Show habits for
            <select
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value);
                // A saved round is only ever looked at (and deleted) whole,
                // with every row showing: see `selectRound`.
                setViewingRoundAt(null);
              }}
              className="max-w-56 rounded border border-neutral-700 bg-neutral-900 px-2 py-1 text-xs text-neutral-200 outline-none focus:border-amber-600"
            >
              <option value={ALL_HABITS}>All habits</option>
              {options.goals.length > 0 && (
                <optgroup label="Goals">
                  {options.goals.map((o) => (
                    <option key={o.key} value={o.key}>
                      {o.name}
                    </option>
                  ))}
                </optgroup>
              )}
              {options.routines.length > 0 && (
                <optgroup label="Routines">
                  {options.routines.map((o) => (
                    <option key={o.key} value={o.key}>
                      {o.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </label>
        )}
      </DayLogHeader>

      <SavedRounds
        rounds={rounds}
        activeAt={viewingRoundAt}
        onSelect={selectRound}
        onBackToToday={() => setViewingRoundAt(null)}
        onDelete={deleteRound}
        viewedDate={date}
      />

      <ul className="divide-y divide-neutral-800">
        {shown.map((m) => {
          const liveEntry = entryFor(m.id, date);
          const roundEntry: Entry | undefined = viewing?.has(m.id)
            ? { metricId: m.id, observedOn: date, state: "logged", value: viewing.get(m.id) }
            : undefined;
          const entry = viewing ? roundEntry : liveEntry;
          const verdict = viewing ? "none" : verdictFor(m, entry);
          const extraLogs = logsFor(m.id, date);
          return (
            <li key={m.id} className="flex items-center gap-3 px-4 py-2.5">
              <div className="w-28 shrink-0">
                <div className="text-sm">{m.name}</div>
                <div className="text-[10px] uppercase tracking-wide text-neutral-400">
                  {KIND_LABEL[m.valueKind]}
                </div>
              </div>

              <div className="flex flex-1 items-center gap-2">
                <Control
                  metric={m}
                  entry={entry}
                  disabled={!!viewing}
                  onChange={(n) => setValue(m.id, n)}
                />
              </div>

              {!viewing && (
                <>
                  {/* Logging is not a quota: today's entry is never a ceiling —
                      another log can always be added, and each one is counted,
                      visibly, rather than silently overwriting the day's row. */}
                  {entry?.state === "logged" && (
                    <button
                      onClick={() => logAgain(m.id, entry.value)}
                      className="shrink-0 rounded border border-neutral-700 px-1.5 py-0.5 text-[11px] text-neutral-300 hover:border-neutral-500"
                    >
                      {extraLogs.length > 0
                        ? `log again (${extraLogs.length + 1} today)`
                        : "log again"}
                    </button>
                  )}

                  <button
                    onClick={() => skip(m.id)}
                    aria-label={`Skip ${m.name}`}
                    className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] ${
                      entry?.state === "skipped"
                        ? "bg-neutral-800 text-neutral-300"
                        : "text-neutral-400 hover:text-neutral-400"
                    }`}
                  >
                    skip
                  </button>
                </>
              )}

              <div
                className={`w-20 shrink-0 text-right text-xs ${viewing ? "text-neutral-500" : VERDICT_STYLE[verdict]}`}
              >
                {label(m, entry, verdict)}
              </div>

              {links && (
                <div className="w-36 shrink-0">
                  <HabitLinkTags links={links.get(m.id)} />
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <DayLogFooter>
        <span className="text-xs text-neutral-400">
          {answered} of {shown.length} answered
        </span>
        <button
          onClick={save}
          disabled={answered === 0}
          className="rounded bg-amber-700 px-2 py-1 text-xs font-medium text-amber-50 hover:bg-amber-600 disabled:opacity-50"
        >
          Save
        </button>
        {!hideCopyPaste && (
          <>
            <button
              onClick={copyDay}
              className="rounded border border-neutral-700 px-2 py-1 text-xs text-neutral-300 hover:border-neutral-500"
            >
              Copy
            </button>
            <button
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
          onClick={() => setHideCopyPaste(!hideCopyPaste)}
          className="text-xs text-neutral-400 underline hover:text-neutral-200"
        >
          {hideCopyPaste ? "Show copy/paste" : "Hide copy/paste"}
        </button>
      </DayLogFooter>
    </section>
  );
}

function label(m: Metric, e: Entry | undefined, verdict: string) {
  if (!e) return "—";
  if (e.state === "skipped") return "skipped";
  if (m.valueKind === "bool") return (e.value ?? 0) > 0 ? "yes" : "no";
  const shown = `${e.value}${m.unit ? ` ${m.unit}` : ""}`;
  if (verdict === "met") return `${shown} ✓`;
  if (verdict === "over") return `${shown} over`;
  return shown;
}

/** One control per valueKind. Gate G3 asserts all five render. `disabled`
 *  reuses the exact same markup for a read-only saved round — never a
 *  different summary layout — so looking at an old round looks like the
 *  screen a moment before, just inert. */
function Control({
  metric,
  entry,
  disabled = false,
  onChange,
}: {
  metric: Metric;
  entry: Entry | undefined;
  disabled?: boolean;
  onChange: (n: number) => void;
}) {
  const logged = entry?.state === "logged";
  const value = logged ? entry?.value : undefined;
  const label = `${metric.name} value`;

  switch (metric.valueKind) {
    case "bool":
      return (
        <div className="flex gap-1.5" role="group" aria-label={label}>
          {[
            { v: 1, t: "Yes" },
            { v: 0, t: "No" },
          ].map((o) => (
            <button
              key={o.v}
              disabled={disabled}
              aria-pressed={value === o.v}
              onClick={() => onChange(o.v)}
              className={`rounded border px-2.5 py-1 text-xs disabled:cursor-not-allowed ${
                value === o.v
                  ? "border-emerald-600 bg-emerald-900/40 text-emerald-300"
                  : "border-neutral-700 text-neutral-400 hover:border-neutral-500 disabled:hover:border-neutral-700"
              }`}
            >
              {o.t}
            </button>
          ))}
        </div>
      );

    case "count":
      return (
        <div className="flex items-center gap-1.5">
          <button
            disabled={disabled}
            aria-label={`Decrease ${metric.name}`}
            onClick={() => onChange(Math.max(0, (value ?? 0) - 1))}
            className="h-7 w-7 rounded border border-neutral-700 text-neutral-300 hover:border-neutral-500 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-neutral-700"
          >
            −
          </button>
          <span className="w-8 text-center text-sm tabular-nums">
            {value ?? "–"}
          </span>
          <button
            disabled={disabled}
            aria-label={`Increase ${metric.name}`}
            onClick={() => onChange((value ?? 0) + 1)}
            className="h-7 w-7 rounded border border-neutral-700 text-neutral-300 hover:border-neutral-500 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-neutral-700"
          >
            +
          </button>
        </div>
      );

    /**
     * Chips, not a slider. A slider always shows a thumb somewhere, so an
     * unanswered rating renders as a value the user never gave. In a
     * reflection app that is fabricated emotional data.
     */
    case "rating":
      return (
        <div className="flex flex-wrap gap-1" role="group" aria-label={label}>
          {Array.from({ length: 11 }, (_, n) => (
            <button
              key={n}
              disabled={disabled}
              aria-pressed={value === n}
              onClick={() => onChange(n)}
              className={`h-6 w-6 rounded text-[11px] tabular-nums disabled:cursor-not-allowed ${
                value === n
                  ? "bg-amber-700 text-amber-50"
                  : "bg-neutral-900 text-neutral-400 hover:bg-neutral-800 disabled:hover:bg-neutral-900"
              }`}
            >
              {n}
            </button>
          ))}
        </div>
      );

    case "quantity":
    case "duration":
      return (
        <input
          type="number"
          inputMode="decimal"
          disabled={disabled}
          aria-label={label}
          value={value ?? ""}
          placeholder="–"
          onChange={(e) =>
            e.target.value !== "" && onChange(Number(e.target.value))
          }
          className="w-24 rounded border border-neutral-700 bg-neutral-900 px-2 py-1 text-sm tabular-nums outline-none focus:border-amber-600 disabled:cursor-not-allowed disabled:opacity-60"
        />
      );
  }
}
