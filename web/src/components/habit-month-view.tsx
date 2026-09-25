"use client";

/**
 * A month calendar for one habit's history, replacing the old flat
 * "2026-09-22 / 8" list — a real month is scannable in a way a scroll of
 * dates isn't, and it's the same underlying grid the artefacts calendar
 * uses (monthGrid), just laid out plainly instead of hand-drawn.
 *
 * Each day shows what was actually logged, plus — for a habit with a real
 * target — how it compared: "120/30" (a count/quantity/duration against its
 * target) rather than a bare number, so a day that blew past an "at most"
 * cap doesn't read as merely "logged: 120" with no sense of whether that was
 * fine. Colour is a hint on top of that fact, not a replacement for it: a
 * habit with NO target (a rating, or evaluation "none") is never coloured —
 * there is nothing to have met or missed, and colouring it anyway would be
 * inventing a verdict nobody asked for. This is the one place in the app
 * that colours an individual day at all; Sparkline and the goal detail page
 * deliberately don't ("none of them are marked as failures") because a
 * multi-day trend line reading isn't the same claim as "here is the one
 * number you logged and the one number you were aiming for, compared" — the
 * habit owner supplied both numbers themselves.
 */
import { useState } from "react";
import { monthGrid, monthLabel } from "@/lib/timeline";
import type { Entry, Metric } from "@/lib/measurements";

function shiftMonth(yyyyMm: string, delta: number): string {
  const [y, m] = yyyyMm.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

type Verdict = "good" | "bad" | "neutral";

function verdictFor(metric: Metric, value: number): Verdict {
  switch (metric.evaluation) {
    case "at_least":
      return metric.target === undefined ? "neutral" : value >= metric.target ? "good" : "bad";
    case "at_most":
      return metric.target === undefined ? "neutral" : value <= metric.target ? "good" : "bad";
    case "within_band":
      return metric.bandLow === undefined || metric.bandHigh === undefined
        ? "neutral"
        : value >= metric.bandLow && value <= metric.bandHigh
          ? "good"
          : "bad";
    default:
      return "neutral";
  }
}

function cellText(metric: Metric, value: number): string {
  if (metric.valueKind === "bool") return value ? "Yes" : "No";
  const hasTarget =
    (metric.evaluation === "at_least" || metric.evaluation === "at_most") &&
    metric.target !== undefined;
  if (hasTarget) return `${value}/${metric.target}`;
  return String(value);
}

const VERDICT_CLASS: Record<Verdict, string> = {
  good: "text-emerald-400",
  bad: "text-rose-400",
  neutral: "text-neutral-200",
};

export function HabitMonthView({
  metric,
  entries,
  initialMonth,
}: {
  metric: Metric;
  /** already filtered to this metric */
  entries: Entry[];
  /** "YYYY-MM" to open on — the latest logged month, or the current one */
  initialMonth: string;
}) {
  const [month, setMonth] = useState(initialMonth);
  const byDay = new Map(entries.map((e) => [e.observedOn, e]));
  const weeks = monthGrid(month);

  return (
    <div className="rounded border border-neutral-800 bg-neutral-950 p-3">
      <div className="mb-2 flex items-center justify-between">
        <button
          type="button"
          onClick={() => setMonth((m) => shiftMonth(m, -1))}
          aria-label="Previous month"
          className="rounded px-2 py-1 text-neutral-400 hover:bg-neutral-800"
        >
          ‹
        </button>
        <span className="text-xs font-medium text-neutral-300">{monthLabel(month)}</span>
        <button
          type="button"
          onClick={() => setMonth((m) => shiftMonth(m, 1))}
          aria-label="Next month"
          className="rounded px-2 py-1 text-neutral-400 hover:bg-neutral-800"
        >
          ›
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-[10px] text-neutral-500">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
          <div key={d}>{d}</div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {weeks.flat().map((cell) => {
          const entry = byDay.get(cell.on);
          const day = Number(cell.on.slice(8, 10));
          const verdict: Verdict =
            entry?.state === "logged" && entry.value !== undefined
              ? verdictFor(metric, entry.value)
              : "neutral";
          return (
            <div
              key={cell.on}
              title={
                entry?.state === "skipped"
                  ? `${cell.on}: skipped`
                  : entry?.value !== undefined
                    ? `${cell.on}: ${cellText(metric, entry.value)}`
                    : cell.on
              }
              className={`rounded border px-1 py-1.5 text-center text-[11px] ${
                cell.inMonth ? "border-neutral-800" : "border-transparent opacity-30"
              }`}
            >
              <div className="text-[10px] text-neutral-500">{day}</div>
              <div className={`tabular-nums ${VERDICT_CLASS[verdict]}`}>
                {entry?.state === "skipped" ? (
                  <span className="text-neutral-600">skip</span>
                ) : entry?.value !== undefined ? (
                  cellText(metric, entry.value)
                ) : (
                  <span className="text-neutral-700">·</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
