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
import { NewHabitForm, type HabitFormInput } from "@/components/new-habit-form";
import type { Area, AreaId } from "@/lib/piem";

export type CaptureContext = "meditation" | "session" | "routine" | "self";

/** The heading each context asks under. */
function promptFor(context: CaptureContext): string {
  return context === "self"
    ? "Anything worth keeping an eye on?"
    : `Anything worth keeping from this ${context}?`;
}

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

type Mode = "note" | "issue" | "habit";

export function InsightCapture({
  context,
  onSave,
  onRaiseIssue,
  habitHref = "/goals/new",
  navigateAway = true,
  onCreateHabit,
  areas,
  initialIssueText,
  initialHabitName,
  onDone,
}: {
  context: CaptureContext;
  /** persists the kept note; when omitted the island keeps it in memory only
   *  (the unit tests drive the pure transition directly, without this) */
  onSave?: (text: string) => Promise<{ saved: boolean; reason?: string }>;
  /** raises an issue (creates a goal); when omitted the Note/Issue/Habit
   *  chooser is hidden and the island is note-only (the SSR test path) */
  onRaiseIssue?: (
    statement: string,
  ) => Promise<{ saved: boolean; reason?: string; id?: string }>;
  /** where "Start a habit" links, when there's nowhere to render the form
   *  inline (see onCreateHabit) — the new-goal form's measure path */
  habitHref?: string;
  /** false when this island sits inside state that only lives in this page's
   *  memory (a live, unsaved session) — navigating away from "Set one up"
   *  there would drop every turn said so far, with no way back. */
  navigateAway?: boolean;
  /** when given (together with `areas`), "Habit" mode renders the real
   *  create-habit form INLINE instead of linking away — this is what makes
   *  `navigateAway={false}` never need a new tab: there's simply nowhere
   *  left to navigate to. */
  onCreateHabit?: (
    input: HabitFormInput,
    areaIds: AreaId[],
  ) => Promise<{ saved: boolean; reason?: string; id?: string }>;
  areas?: Area[];
  /** pre-fill and open straight to "Issue"/"Habit" — from clicking a gist
   *  label in the wrap-up recap, so raising it is one click, not
   *  retype-what-you-just-read. Remount with a new `key` to apply a change,
   *  same as NewHabitForm's own `initial`. */
  initialIssueText?: string;
  initialHabitName?: string;
  /** called once the moment is over — saved or skipped */
  onDone?: () => void;
}) {
  const [state, setState] = useState<CaptureState>(INITIAL);
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState<Mode>(
    initialHabitName ? "habit" : initialIssueText ? "issue" : "note",
  );
  const [issueText, setIssueText] = useState(initialIssueText ?? "");
  const [issue, setIssue] = useState<{ id?: string } | null>(null);
  const [issueProblem, setIssueProblem] = useState<string | null>(null);
  const id = useId();

  // The three-way chooser only appears where issue-capture is actually wired.
  const chooser = !!onRaiseIssue;

  const save = async () => {
    const verdict = captureText(state.text);
    if (!verdict.ok) {
      setState({ ...state, saved: false, problem: verdict.reason });
      return;
    }
    if (onSave) {
      setSaving(true);
      const res = await onSave(verdict.text);
      setSaving(false);
      if (!res.saved) {
        setState({
          text: verdict.text,
          saved: false,
          problem: res.reason ?? "the write did not complete",
        });
        return;
      }
    }
    setState({ text: verdict.text, saved: true, problem: null });
    onDone?.();
  };

  const skip = () => {
    setState(nextCaptureState(state, "skip"));
    onDone?.();
  };

  const raise = async () => {
    const verdict = captureText(issueText);
    if (!verdict.ok) {
      setIssueProblem(verdict.reason);
      return;
    }
    if (!onRaiseIssue) return;
    setSaving(true);
    const res = await onRaiseIssue(verdict.text);
    setSaving(false);
    if (res.saved) {
      setIssue({ id: res.id });
      onDone?.();
    } else {
      setIssueProblem(res.reason ?? "the write did not complete");
    }
  };

  if (state.saved) {
    return (
      <section className="rounded-lg border border-neutral-800 bg-neutral-950 p-4">
        <SavedNote context={context} habitHref={habitHref} navigateAway={navigateAway} />
      </section>
    );
  }

  const chip = (m: Mode, label: string) => (
    <button
      type="button"
      onClick={() => setMode(m)}
      aria-pressed={mode === m}
      className={`rounded border px-2.5 py-1 text-xs ${
        mode === m
          ? "border-amber-600 bg-amber-950/40 text-amber-200"
          : "border-neutral-700 text-neutral-300 hover:border-neutral-500"
      }`}
    >
      {label}
    </button>
  );

  return (
    <section className="rounded-lg border border-neutral-800 bg-neutral-950 p-4">
      {chooser && (
        <div
          role="group"
          aria-label="What to capture"
          className="mb-3 flex flex-wrap gap-1.5"
        >
          {chip("note", "Note")}
          {chip("issue", "Issue")}
          {chip("habit", "Habit")}
        </div>
      )}

      {mode === "note" && (
        <>
          <h2 className="mb-2 text-sm font-medium text-neutral-200">
            {promptFor(context)}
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
              disabled={saving}
              className="rounded bg-amber-700 px-3 py-1.5 text-sm font-medium text-amber-50 hover:bg-amber-600 disabled:opacity-40"
            >
              {saving ? "Saving…" : "Save"}
            </button>
            <button
              onClick={skip}
              className="rounded px-3 py-1.5 text-sm text-neutral-400 underline hover:text-neutral-200"
            >
              Skip
            </button>
          </div>
        </>
      )}

      {mode === "issue" &&
        (issue ? (
          <p role="status" className="text-sm text-neutral-300">
            Raised — it is a goal now, one you are keeping an eye on. You can
            attach a measure to it later, from Habits — no need to leave what
            you are doing.
          </p>
        ) : (
          <>
            <h2 className="mb-2 text-sm font-medium text-neutral-200">
              Raise an issue — something to resolve or reduce.
            </h2>
            <input
              aria-label="Name the issue"
              value={issueText}
              onChange={(e) => {
                setIssueText(e.target.value);
                setIssueProblem(null);
              }}
              placeholder="In a line — what is the issue?"
              className="mb-3 w-full rounded border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-100 outline-none focus:border-amber-600"
            />
            {issueProblem && (
              <p role="status" className="mb-3 text-xs text-amber-300">
                {issueProblem}
              </p>
            )}
            <p className="mb-3 text-xs text-neutral-400">
              An issue starts as a free note. You can attach a habit later to
              make it measurable — that is a deliberate step, not forced now.
            </p>
            <button
              onClick={raise}
              disabled={saving}
              className="rounded bg-amber-700 px-3 py-1.5 text-sm font-medium text-amber-50 hover:bg-amber-600 disabled:opacity-40"
            >
              {saving ? "Raising…" : "Raise it"}
            </button>
          </>
        ))}

      {mode === "habit" &&
        (onCreateHabit && areas ? (
          <NewHabitForm
            areas={areas}
            hideExamples
            submitLabel="Add this habit"
            initial={
              initialHabitName
                ? {
                    name: initialHabitName,
                    valueKind: "quantity",
                    evaluation: "at_least",
                    areaIds: [],
                  }
                : undefined
            }
            onSubmit={onCreateHabit}
            onCreated={() => onDone?.()}
          />
        ) : (
          <div className="text-sm text-neutral-300">
            <h2 className="mb-2 font-medium text-neutral-200">
              Start a habit — a measurable thing to track.
            </h2>
            <p className="text-neutral-400">
              A habit needs a measure, so it is set up on the new-goal form.{" "}
              <Link
                href={habitHref}
                target={navigateAway ? undefined : "_blank"}
                rel={navigateAway ? undefined : "noopener"}
                className="text-neutral-200 underline hover:text-amber-200"
              >
                Set one up{!navigateAway && " (opens in a new tab)"}
              </Link>
              .
            </p>
          </div>
        ))}
    </section>
  );
}

/** What a save leaves behind — the sentence, and the offer to track it. */
export function SavedNote({
  context,
  habitHref = "/goals/new",
  navigateAway = true,
}: {
  context: CaptureContext;
  habitHref?: string;
  navigateAway?: boolean;
}) {
  return (
    <p role="status" className="text-sm text-neutral-300">
      Saved — it will sit in the day’s record
      {context === "self" ? "" : ` for this ${context}`}.{" "}
      <Link
        href={habitHref}
        target={navigateAway ? undefined : "_blank"}
        rel={navigateAway ? undefined : "noopener"}
        className="text-neutral-200 underline hover:text-amber-200"
      >
        Add it as something to track{!navigateAway && " (opens in a new tab)"}
      </Link>
    </p>
  );
}

/** Static default-state render for the markup test (no page mounts this yet). */
export const ISLAND_MARKUP = <InsightCapture context="meditation" />;
