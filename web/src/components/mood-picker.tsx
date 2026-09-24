"use client";

/**
 * A 0-10 mood reading, chips not a slider — same reasoning as quick-log.tsx's
 * own rating control: a slider always shows a thumb somewhere, so an
 * unanswered reading would render as a value nobody gave. Used once before a
 * live session starts and once at wrap-up, so the analysis dashboard's mood
 * chart (session-metrics.ts) has real values instead of the permanent nulls
 * every session has had until now.
 *
 * "Skip" is a real, separate action from leaving it untouched — both end up
 * storing `null` today (moodBefore/moodAfter have no distinct "declined"
 * state yet, a real limitation this component doesn't paper over), but the
 * PERSON'S choice not to answer is still worth a deliberate button rather
 * than an implicit default, the same way PIEM's own skip works.
 */
import { useState } from "react";

export function MoodPicker({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
}) {
  const [skipped, setSkipped] = useState(false);

  if (skipped && value === null) {
    return (
      <p className="text-sm text-neutral-400">
        {label} — skipped.{" "}
        <button
          type="button"
          onClick={() => setSkipped(false)}
          className="underline hover:text-neutral-200"
        >
          Actually, rate it
        </button>
      </p>
    );
  }

  return (
    <div>
      <p className="mb-1.5 text-sm text-neutral-300">{label}</p>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1" role="group" aria-label={label}>
          {Array.from({ length: 11 }, (_, n) => (
            <button
              key={n}
              type="button"
              aria-pressed={value === n}
              onClick={() => {
                setSkipped(false);
                onChange(n);
              }}
              className={`h-7 w-7 rounded text-[11px] tabular-nums ${
                value === n
                  ? "bg-amber-700 text-amber-50"
                  : "bg-neutral-900 text-neutral-400 hover:bg-neutral-800"
              }`}
            >
              {n}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => {
            setSkipped(true);
            onChange(null);
          }}
          className="text-xs text-neutral-400 underline hover:text-neutral-200"
        >
          Skip
        </button>
      </div>
    </div>
  );
}
