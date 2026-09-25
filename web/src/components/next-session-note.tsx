"use client";

/**
 * A quick note for next time you talk — the lightweight alternative to the
 * structured thought record above it, for when what you actually want is
 * "remind me to bring this up," not seven fields. Kept as an `insights` row
 * flagged `raiseNextSession`; shown once on the live-session opening screen
 * and then marked consumed there, not here — writing it down doesn't decide
 * when it gets used.
 */
import { useState, useTransition } from "react";
import { saveNoteForNextSession } from "@/app/insight-actions";

export function NextSessionNote() {
  const [text, setText] = useState("");
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function save() {
    setSaved(false);
    setProblem(null);
    start(async () => {
      const r = await saveNoteForNextSession(text);
      if (!r.saved) {
        setProblem(r.reason ?? "it did not save");
        return;
      }
      setText("");
      setSaved(true);
    });
  }

  return (
    <div className="mb-8 rounded-lg border border-neutral-800 bg-neutral-950 p-5">
      <h2 className="mb-1 text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
        Or just a note for next time
      </h2>
      <p className="mb-3 max-w-prose text-sm text-neutral-400">
        Not every issue needs the six steps below. Jot it here and it will be
        shown once, at the start of your next live session.
      </p>
      <textarea
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setSaved(false);
        }}
        rows={2}
        placeholder="in your own words"
        className="w-full rounded border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-100 outline-none focus:border-amber-600"
      />
      <div className="mt-2 flex items-center gap-3">
        <button
          type="button"
          onClick={save}
          disabled={pending || text.trim().length === 0}
          className="rounded bg-amber-700 px-4 py-1.5 text-sm font-medium text-amber-50 hover:bg-amber-600 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {pending ? "Saving…" : "Save for next time"}
        </button>
        {saved && <span className="text-xs text-neutral-400">Saved.</span>}
        {problem && (
          <span role="alert" className="text-xs text-amber-300">
            Not saved — {problem}.
          </span>
        )}
      </div>
    </div>
  );
}
