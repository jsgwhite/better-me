"use client";

/**
 * A free-text routine step (intention / question / lookback). Writes through
 * saveStepResponse, keyed by (stepId, today). `lookback` also shows the day's
 * intention back, so the evening can ask whether the day went where it was
 * pointed. Saving an empty box clears the answer — absent is a real state.
 *
 * The routine runner's own Skip/Next footer used to be able to advance past
 * this step WITHOUT calling save() at all — typing an answer and pressing
 * "Next step" straight away silently discarded it, because saving was only
 * ever wired to this component's own button. `save` is now exposed via a
 * ref so the runner can call it itself before advancing; the on-screen Save
 * button stays too, for anyone who wants to see "Saved." without moving on.
 */
import { forwardRef, useImperativeHandle, useState, useTransition } from "react";
import { saveStepResponse } from "@/app/goals/routine-actions";

export interface TextStepHandle {
  hasText: () => boolean;
  /** saves the current text; resolves true if there was nothing to save or
   *  the save succeeded, false only on an actual write failure. */
  save: () => Promise<boolean>;
}

export const TextStep = forwardRef<
  TextStepHandle,
  {
    stepId: string;
    prompt: string;
    today: string;
    initialText?: string;
    /** for a lookback step: the day's intention, shown back */
    intentionText?: string | null;
    /** fires on every keystroke, so a parent footer can react to "is there
     *  text right now" without owning the text itself */
    onTextChange?: (hasText: boolean) => void;
    onDone?: () => void;
  }
>(function TextStep(
  { stepId, prompt, today, initialText = "", intentionText, onTextChange, onDone },
  ref,
) {
  const [text, setText] = useState(initialText);
  const [saved, setSaved] = useState<null | "ok" | string>(null);
  const [pending, start] = useTransition();

  function setTextAndNotify(next: string) {
    setText(next);
    onTextChange?.(next.trim().length > 0);
  }

  async function doSave(): Promise<boolean> {
    const r = await saveStepResponse(stepId, today, text);
    setSaved(r.saved ? "ok" : (r.reason ?? "it did not save"));
    return r.saved;
  }

  useImperativeHandle(
    ref,
    () => ({
      hasText: () => text.trim().length > 0,
      save: doSave,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [text, stepId, today],
  );

  function save() {
    setSaved(null);
    start(async () => {
      const ok = await doSave();
      if (ok) onDone?.();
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
        onChange={(e) => setTextAndNotify(e.target.value)}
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
});
