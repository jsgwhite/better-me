"use client";

/**
 * A free-text routine step (intention / question / lookback). Writes through
 * saveStepResponse, keyed by (stepId, today). `lookback` also shows the day's
 * intention back, so the evening can ask whether the day went where it was
 * pointed. Saving an empty box clears the answer — absent is a real state.
 */
import { useState, useTransition } from "react";
import { saveStepResponse } from "@/app/goals/routine-actions";

export function TextStep({
  stepId,
  prompt,
  today,
  initialText = "",
  intentionText,
  onDone,
}: {
  stepId: string;
  prompt: string;
  today: string;
  initialText?: string;
  /** for a lookback step: the day's intention, shown back */
  intentionText?: string | null;
  onDone?: () => void;
}) {
  const [text, setText] = useState(initialText);
  const [saved, setSaved] = useState<null | "ok" | string>(null);
  const [pending, start] = useTransition();

  function save() {
    setSaved(null);
    start(async () => {
      const r = await saveStepResponse(stepId, today, text);
      setSaved(r.saved ? "ok" : (r.reason ?? "it did not save"));
      if (r.saved) onDone?.();
    });
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-neutral-200">{prompt}</p>
      {intentionText != null && (
        <p className="rounded border border-neutral-800 bg-neutral-900/50 px-3 py-2 text-sm text-neutral-300">
          <span className="text-[11px] uppercase tracking-widest text-neutral-500">
            This morning
          </span>
          <br />
          {intentionText || "No intention was set this morning."}
        </p>
      )}
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        aria-label={prompt}
        placeholder="in your own words"
        className="w-full rounded border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-100 outline-none focus:border-amber-600"
      />
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={save}
          disabled={pending}
          className="rounded bg-amber-700 px-4 py-1.5 text-sm font-medium text-amber-50 hover:bg-amber-600 disabled:opacity-50"
        >
          Save
        </button>
        {saved === "ok" && <span className="text-xs text-neutral-400">Saved.</span>}
        {saved && saved !== "ok" && (
          <span role="alert" className="text-xs text-amber-300">
            Not saved — {saved}.
          </span>
        )}
      </div>
    </div>
  );
}
