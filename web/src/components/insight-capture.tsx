"use client";

/**
 * The shared capture island — the moment after a practice ends.
 *
 * Meditation, self talk and routines all end the same way: something came up,
 * and the person decides whether to keep it. Rather than three screens each
 * growing its own little form, this is the one island they share, and the rule
 * it enforces (trim; refuse emptiness with a reason) lives in @/lib/capture
 * so it is testable without React.
 *
 * NOT WIRED YET — no page renders this. A later PR mounts it in the meditation
 * player, persists the saved text from the parent, and uses onDone to move
 * on. Until then the island is exercised by unit tests, which is why its
 * state transition is exported pure below.
 */
import { useId, useState } from "react";
import Link from "next/link";
import { captureText } from "@/lib/capture";

export type CaptureContext = "meditation" | "session" | "routine";

/** Everything the island remembers: the draft, the outcome, any refusal. */
export type CaptureState = {
  text: string;
  saved: boolean;
  problem: string | null;
};

/**
 * The one state transition, pure. The component's buttons call this, and the
 * tests call it too — so the rules (trim on save, reason on refusal, a
 * refusal never outliving the next keystroke) hold without a DOM.
 */
export function nextCaptureState(
  state: CaptureState,
  action: "type" | "save" | "skip",
  text?: string,
): CaptureState {
  switch (action) {
    case "type":
      // typing replaces the problem — a refusal must not outlive the edit
      return { ...state, text: text ?? "", problem: null };
    case "save": {
      const verdict = captureText(state.text);
      return verdict.ok
        ? { text: verdict.text, saved: true, problem: null }
        : { ...state, saved: false, problem: verdict.reason };
    }
    case "skip":
      // skipping is a choice, not a cleared failure — it leaves nothing behind
      return { text: "", saved: false, problem: null };
  }
}

const INITIAL: CaptureState = { text: "", saved: false, problem: null };

export function InsightCapture({
  context,
  onDone,
}: {
  context: CaptureContext;
  /** called once the moment is over — saved or skipped */
  onDone?: () => void;
}) {
  const [state, setState] = useState<CaptureState>(INITIAL);
  const id = useId();

  const save = () => {
    const next = nextCaptureState(state, "save");
    setState(next);
    if (next.saved) onDone?.();
  };

  const skip = () => {
    setState(nextCaptureState(state, "skip"));
    onDone?.();
  };

  if (state.saved) {
    return (
      <section className="rounded-lg border border-neutral-800 bg-neutral-950 p-4">
        <SavedNote context={context} />
      </section>
    );
  }

  return (
    <section className="rounded-lg border border-neutral-800 bg-neutral-950 p-4">
      <h2 className="mb-2 text-sm font-medium text-neutral-200">
        Anything worth keeping from this {context}?
      </h2>
      <textarea
        id={id}
        aria-label="What came up?"
        rows={3}
        value={state.text}
        onChange={(e) =>
          setState(nextCaptureState(state, "type", e.target.value))
        }
        placeholder="Anything worth keeping — a line is enough."
        className="mb-3 w-full resize-y rounded border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm outline-none focus:border-amber-600"
      />
      {state.problem && (
        <p role="status" className="mb-3 text-xs text-amber-300">
          {state.problem}
        </p>
      )}
      <div className="flex items-center gap-2">
        <button
          onClick={save}
          className="rounded bg-amber-700 px-3 py-1.5 text-sm font-medium text-amber-50 hover:bg-amber-600"
        >
          Save
        </button>
        <button
          onClick={skip}
          className="rounded px-3 py-1.5 text-sm text-neutral-400 underline hover:text-neutral-200"
        >
          Skip
        </button>
      </div>
    </section>
  );
}

/** What a save leaves behind — the sentence, and the offer to track it. */
export function SavedNote({ context }: { context: CaptureContext }) {
  return (
    <p role="status" className="text-sm text-neutral-300">
      Saved — it will sit in the day’s record for this {context}.{" "}
      <Link
        href="/goals/add"
        className="text-neutral-200 underline hover:text-amber-200"
      >
        Add it as something to track
      </Link>
    </p>
  );
}

/** Static default-state render for the markup test (no page mounts this yet). */
export const ISLAND_MARKUP = <InsightCapture context="meditation" />;
