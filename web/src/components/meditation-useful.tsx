"use client";

/**
 * The usefulness read at the end of a sit — "how useful did this sit feel?".
 *
 * Ten discrete buttons 1–10, nothing pressed until the person chooses. NOT a
 * slider: a slider's thumb would assert a value they never gave (the same
 * stance as PiemQuickEntry and the mood chips). It is a self-report POSITION,
 * never a percentage and never verdict-coloured — your own read, not a mark.
 * Skip records nothing; a skipped sit is absence, not a low number.
 */
import { useState, useTransition } from "react";
import { saveSit } from "@/app/sit-actions";

export function MeditationUseful({ onDone }: { onDone?: () => void }) {
  const [pending, start] = useTransition();
  const [saved, setSaved] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  if (saved !== null) {
    return (
      <p role="status" className="text-sm text-neutral-300">
        Kept your read for this sit ({saved}/10) — your own read, not a mark.
      </p>
    );
  }

  function choose(n: number) {
    setProblem(null);
    start(async () => {
      const res = await saveSit(n);
      if (res.saved) {
        setSaved(n);
        onDone?.();
      } else {
        setProblem(res.reason ?? "the write did not complete");
      }
    });
  }

  return (
    <div className="space-y-2">
      <p className="text-sm text-neutral-200">How useful did this sit feel?</p>
      <div
        role="group"
        aria-label="How useful, 1 to 10"
        className="flex flex-wrap justify-center gap-1.5"
      >
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
          <button
            key={n}
            type="button"
            disabled={pending}
            onClick={() => choose(n)}
            aria-pressed={false}
            className="h-9 w-9 rounded border border-neutral-700 text-sm tabular-nums text-neutral-200 hover:border-amber-600 hover:bg-amber-950/30 disabled:opacity-40"
          >
            {n}
          </button>
        ))}
      </div>
      <div className="flex items-center justify-center gap-3">
        <span className="text-[11px] text-neutral-400">not useful → very</span>
        <button
          type="button"
          onClick={() => onDone?.()}
          className="text-xs text-neutral-400 underline hover:text-neutral-200"
        >
          Skip
        </button>
      </div>
      {problem && (
        <p role="status" className="text-center text-xs text-amber-400">
          Not saved — {problem}.
        </p>
      )}
    </div>
  );
}
