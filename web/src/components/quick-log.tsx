/**
 * The quick-log row — the ONLY client component on this page.
 *
 * This is the daily friction point: gate G4 says logging five metrics must
 * take ≤ 6 interactions. That constraint is why binary is one tap, count is
 * +/- steppers, and "same as yesterday" exists at all.
 */
"use client";

import { useState } from "react";
import {
  KIND_META,
  shiftDate,
  verdictFor,
  type Entry,
  type Metric,
} from "@/lib/measurements";

const VERDICT_STYLE: Record<string, string> = {
  met: "text-emerald-400",
  under: "text-amber-500",
  over: "text-red-400",
  logged: "text-neutral-400",
  none: "text-neutral-600",
};

export function QuickLog({
  metrics,
  initialEntries,
  today,
}: {
  metrics: Metric[];
  initialEntries: Entry[];
  today: string;
}) {
  const [date, setDate] = useState(today);
  const [entries, setEntries] = useState<Entry[]>(initialEntries);

  const valueFor = (metricId: string, on: string) =>
    entries.find((e) => e.metricId === metricId && e.observedOn === on)?.value;

  /** Upsert, never append — one value per metric per day. */
  function setValue(metricId: string, value: number) {
    setEntries((prev) => {
      const rest = prev.filter(
        (e) => !(e.metricId === metricId && e.observedOn === date),
      );
      return [...rest, { metricId, observedOn: date, value }];
    });
  }

  function copyYesterday() {
    const y = shiftDate(date, -1);
    for (const m of metrics) {
      const v = valueFor(m.id, y);
      if (v !== undefined) setValue(m.id, v);
    }
  }

  const loggedToday = metrics.filter(
    (m) => valueFor(m.id, date) !== undefined,
  ).length;

  return (
    <section className="rounded-lg border border-neutral-800 bg-neutral-950">
      {/* date scrubber — backfill is a first-class action, not a hidden edit */}
      <header className="flex items-center gap-3 border-b border-neutral-800 px-4 py-3">
        <button
          onClick={() => setDate(shiftDate(date, -1))}
          aria-label="Previous day"
          className="rounded px-2 py-1 text-neutral-400 hover:bg-neutral-800"
        >
          ‹
        </button>
        <div className="text-sm font-medium">
          {date === today ? "Today" : date}
        </div>
        <button
          onClick={() => setDate(shiftDate(date, 1))}
          disabled={date >= today}
          aria-label="Next day"
          className="rounded px-2 py-1 text-neutral-400 hover:bg-neutral-800 disabled:opacity-30"
        >
          ›
        </button>

        <span className="ml-auto text-xs text-neutral-500">
          {loggedToday} of {metrics.length} logged
        </span>
        <button
          onClick={copyYesterday}
          className="rounded border border-neutral-700 px-2 py-1 text-xs text-neutral-300 hover:border-neutral-500"
        >
          Same as yesterday
        </button>
      </header>

      <ul className="divide-y divide-neutral-800">
        {metrics.map((m) => {
          const v = valueFor(m.id, date);
          const verdict = verdictFor(m, v);
          return (
            <li key={m.id} className="flex items-center gap-3 px-4 py-2.5">
              <div className="w-32 shrink-0">
                <div className="text-sm">{m.name}</div>
                <div className="text-[10px] uppercase tracking-wide text-neutral-600">
                  {KIND_META[m.kind].label}
                </div>
              </div>

              <div className="flex flex-1 items-center gap-2">
                <Control metric={m} value={v} onChange={(n) => setValue(m.id, n)} />
              </div>

              <div
                className={`w-24 shrink-0 text-right text-xs ${VERDICT_STYLE[verdict]}`}
              >
                {verdictLabel(m, v, verdict)}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function verdictLabel(m: Metric, v: number | undefined, verdict: string) {
  if (v === undefined) return "—";
  if (m.kind === "binary") return v > 0 ? "done" : "not today";
  const unit = m.unit ? ` ${m.unit}` : "";
  const shown = `${v}${unit}`;
  if (verdict === "met") return `${shown} ✓`;
  if (verdict === "over") return `${shown} over`;
  if (verdict === "under") return shown;
  return shown;
}

/** One control per measurement kind. Gate G3 asserts all seven render. */
function Control({
  metric,
  value,
  onChange,
}: {
  metric: Metric;
  value: number | undefined;
  onChange: (n: number) => void;
}) {
  const label = `${metric.name} value`;

  switch (metric.kind) {
    case "binary":
      return (
        <button
          role="checkbox"
          aria-checked={(value ?? 0) > 0}
          aria-label={label}
          onClick={() => onChange((value ?? 0) > 0 ? 0 : 1)}
          className={`h-7 w-7 rounded border text-sm ${
            (value ?? 0) > 0
              ? "border-emerald-600 bg-emerald-900/40 text-emerald-300"
              : "border-neutral-700 text-neutral-600 hover:border-neutral-500"
          }`}
        >
          {(value ?? 0) > 0 ? "✓" : ""}
        </button>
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
            {value ?? 0}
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

    case "rating":
      return (
        <div className="flex flex-1 items-center gap-3">
          <input
            type="range"
            min={1}
            max={10}
            aria-label={label}
            value={value ?? 5}
            onChange={(e) => onChange(Number(e.target.value))}
            className="flex-1 accent-amber-600"
          />
          <span className="w-6 text-sm tabular-nums text-neutral-400">
            {value ?? "–"}
          </span>
        </div>
      );

    case "duration":
    case "quantity":
    case "limit":
    case "band":
      return (
        <input
          type="number"
          inputMode="decimal"
          aria-label={label}
          value={value ?? ""}
          placeholder="–"
          onChange={(e) =>
            onChange(e.target.value === "" ? 0 : Number(e.target.value))
          }
          className="w-24 rounded border border-neutral-700 bg-neutral-900 px-2 py-1 text-sm tabular-nums outline-none focus:border-amber-600"
        />
      );
  }
}
