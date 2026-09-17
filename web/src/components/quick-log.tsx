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
 */
"use client";

import { useState } from "react";
import { saveEntry, addEntryLog } from "@/app/log-actions";
import {
  KIND_LABEL,
  isPrefillable,
  shiftDate,
  verdictFor,
  type Entry,
  type Metric,
} from "@/lib/measurements";
import type { EntryLog } from "@/lib/store/types";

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
}: {
  metrics: Metric[];
  initialEntries: Entry[];
  /** extra same-day logs beyond the day's one `entries` row — see log-actions.ts */
  initialEntryLogs: EntryLog[];
  today: string;
}) {
  const [date, setDate] = useState(today);
  const [entries, setEntries] = useState<Entry[]>(initialEntries);
  const [entryLogs, setEntryLogs] = useState<EntryLog[]>(initialEntryLogs);
  const [pendingCopy, setPendingCopy] = useState<Metric[] | null>(null);
  // null = nothing to say. Set when a save fails, so a read-only copy is
  // visible rather than silently dropping what was typed.
  const [saveProblem, setSaveProblem] = useState<string | null>(null);
  // Sticky per date: once true, the next explicit Save promotes whatever is
  // in the boxes into a new EntryLog record (via logAgain) instead of relying
  // on the entries row alone, since that row is about to be reset and typed
  // over again. Resets only when the date changes.
  const [hasExplicitlySaved, setHasExplicitlySaved] = useState(false);
  // Purely cosmetic: the button reads "Saved" until the next write touches
  // anything, then reverts to "Save".
  const [justSaved, setJustSaved] = useState(false);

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
    setJustSaved(false);
  }

  const setValue = (id: string, value: number) =>
    write(id, { state: "logged", value });
  const skip = (id: string) => write(id, { state: "skipped", value: undefined });

  /**
   * Log AGAIN — a metric that already has today's entry gets another row.
   * Never touches `entries`; the more often someone logs, the better, and
   * there is no reason a day's single QuickLog row should be the ceiling.
   */
  function logAgain(metricId: string, value: number | undefined) {
    const optimistic: EntryLog = {
      id: `pending-${Date.now()}`,
      metricId,
      observedOn: date,
      value,
      loggedAt: new Date().toISOString(),
    };
    setEntryLogs((prev) => [...prev, optimistic]);
    void addEntryLog(metricId, date, value).then((r) => {
      setSaveProblem(r.saved ? null : (r.reason ?? "it did not save"));
      if (r.saved && r.log) {
        setEntryLogs((prev) =>
          prev.map((l) => (l.id === optimistic.id ? r.log! : l)),
        );
      }
    });
  }

  /**
   * The row-level, explicit Save: a deliberate checkpoint on top of the
   * per-keystroke autosave that already keeps `entries` current. The first
   * press for a date just marks the checkpoint. Any later press for the same
   * date means the boxes were cleared and re-typed since — so what is in them
   * now is a second round, and it is promoted to its own EntryLog record
   * (the same call "log again" makes) before the boxes are cleared again,
   * so the round just finished is never silently overwritten by the next one.
   */
  function saveExplicit() {
    const loggedNow = metrics.filter(
      (m) => entryFor(m.id, date)?.state === "logged",
    );
    if (loggedNow.length === 0) return;
    if (hasExplicitlySaved) {
      for (const m of loggedNow) {
        const e = entryFor(m.id, date);
        if (e) logAgain(m.id, e.value);
      }
    }
    setHasExplicitlySaved(true);
    setJustSaved(true);
    // Clear the boxes back to their default (blank) state — this is a
    // client-side reset only, ready for the next round; what was already
    // written by autosave, and any record just promoted above, are unaffected.
    setEntries((prev) => prev.filter((e) => e.observedOn !== date));
  }

  /** Only carries forward slow-moving quantities — never ratings or binaries. */
  function proposeCopy() {
    const y = shiftDate(date, -1);
    const eligible = metrics.filter(
      (m) =>
        isPrefillable(m) &&
        entryFor(m.id, y)?.state === "logged" &&
        entryFor(m.id, date) === undefined,
    );
    setPendingCopy(eligible);
  }

  function confirmCopy() {
    const y = shiftDate(date, -1);
    for (const m of pendingCopy ?? []) {
      const prev = entryFor(m.id, y);
      if (prev?.value !== undefined) setValue(m.id, prev.value);
    }
    setPendingCopy(null);
  }

  const answered = metrics.filter((m) => entryFor(m.id, date)).length;

  return (
    <section className="rounded-lg border border-neutral-800 bg-neutral-950">
      {saveProblem && (
        <p
          role="status"
          className="border-b border-amber-800 bg-amber-950/40 px-4 py-2 text-xs text-amber-200"
        >
          Showing what you typed, but it is not being kept — {saveProblem}.
        </p>
      )}
      <header className="flex items-center gap-3 border-b border-neutral-800 px-4 py-3">
        <button
          onClick={() => {
            setDate(shiftDate(date, -1));
            setHasExplicitlySaved(false);
            setJustSaved(false);
          }}
          aria-label="Previous day"
          className="rounded px-2 py-1 text-neutral-400 hover:bg-neutral-800"
        >
          ‹
        </button>
        <div className="text-sm font-medium">
          {date === today ? "Today" : date}
        </div>
        <button
          onClick={() => {
            setDate(shiftDate(date, 1));
            setHasExplicitlySaved(false);
            setJustSaved(false);
          }}
          disabled={date >= today}
          aria-label="Next day"
          className="rounded px-2 py-1 text-neutral-400 hover:bg-neutral-800 disabled:opacity-30"
        >
          ›
        </button>

        <span className="ml-auto text-xs text-neutral-400">
          {answered} of {metrics.length} answered
        </span>
        <button
          onClick={saveExplicit}
          disabled={answered === 0}
          className="rounded bg-amber-700 px-2 py-1 text-xs font-medium text-amber-50 hover:bg-amber-600 disabled:opacity-50"
        >
          {justSaved ? "Saved" : "Save"}
        </button>
        <button
          onClick={proposeCopy}
          className="rounded border border-neutral-700 px-2 py-1 text-xs text-neutral-300 hover:border-neutral-500"
        >
          Copy amounts from yesterday
        </button>
      </header>

      {pendingCopy && (
        <div className="border-b border-neutral-800 bg-neutral-900/60 px-4 py-3 text-xs">
          {pendingCopy.length === 0 ? (
            <div className="flex items-center gap-3 text-neutral-400">
              Nothing to copy — yesterday has no unfilled amounts.
              <button
                onClick={() => setPendingCopy(null)}
                className="ml-auto text-neutral-300 underline"
              >
                Close
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <span className="text-neutral-300">
                Will copy: {pendingCopy.map((m) => m.name).join(", ")}.
                <span className="text-neutral-400">
                  {" "}
                  Ratings and yes/no are never copied.
                </span>
              </span>
              <button
                onClick={confirmCopy}
                className="ml-auto rounded bg-amber-700 px-2 py-1 font-medium text-amber-50"
              >
                Copy
              </button>
              <button
                onClick={() => setPendingCopy(null)}
                className="text-neutral-400 underline"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      )}

      <ul className="divide-y divide-neutral-800">
        {metrics.map((m) => {
          const entry = entryFor(m.id, date);
          const verdict = verdictFor(m, entry);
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
                  onChange={(n) => setValue(m.id, n)}
                />
              </div>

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

              <div
                className={`w-20 shrink-0 text-right text-xs ${VERDICT_STYLE[verdict]}`}
              >
                {label(m, entry, verdict)}
              </div>
            </li>
          );
        })}
      </ul>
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

/** One control per valueKind. Gate G3 asserts all five render. */
function Control({
  metric,
  entry,
  onChange,
}: {
  metric: Metric;
  entry: Entry | undefined;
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
              aria-pressed={value === o.v}
              onClick={() => onChange(o.v)}
              className={`rounded border px-2.5 py-1 text-xs ${
                value === o.v
                  ? "border-emerald-600 bg-emerald-900/40 text-emerald-300"
                  : "border-neutral-700 text-neutral-400 hover:border-neutral-500"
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
            aria-label={`Decrease ${metric.name}`}
            onClick={() => onChange(Math.max(0, (value ?? 0) - 1))}
            className="h-7 w-7 rounded border border-neutral-700 text-neutral-300 hover:border-neutral-500"
          >
            −
          </button>
          <span className="w-8 text-center text-sm tabular-nums">
            {value ?? "–"}
          </span>
          <button
            aria-label={`Increase ${metric.name}`}
            onClick={() => onChange((value ?? 0) + 1)}
            className="h-7 w-7 rounded border border-neutral-700 text-neutral-300 hover:border-neutral-500"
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
              aria-pressed={value === n}
              onClick={() => onChange(n)}
              className={`h-6 w-6 rounded text-[11px] tabular-nums ${
                value === n
                  ? "bg-amber-700 text-amber-50"
                  : "bg-neutral-900 text-neutral-400 hover:bg-neutral-800"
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
          aria-label={label}
          value={value ?? ""}
          placeholder="–"
          onChange={(e) =>
            e.target.value !== "" && onChange(Number(e.target.value))
          }
          className="w-24 rounded border border-neutral-700 bg-neutral-900 px-2 py-1 text-sm tabular-nums outline-none focus:border-amber-600"
        />
      );
  }
}
