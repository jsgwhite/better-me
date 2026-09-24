"use client";

/**
 * The opening step of a live session (docs/PLAN-SESSION-WORKFLOW.md phase 2,
 * docs/UI-SESSION-FLOW.md §2).
 *
 * Two panels, not one long scroll of mixed controls:
 *  - SETTINGS: every option-button field (type, approach, guessed length) —
 *    nothing here is content, so it reads as configuration, glance-and-move-on.
 *  - CONTENT: everything that's actually about THIS session — a bridge from
 *    prior material (or first-session orientation — never fabricated
 *    continuity), a carried-over note, a few optional openers, the free-text
 *    goal field, and "just start". These all answer "what might today be
 *    about", so they sit together.
 * Everything has a default, so "Start talking" works from first render.
 *
 * Choosing an opener seeds it as the tool's first turn; "just start" begins
 * with the person's turn. Either way the chosen `setup` goes with it.
 */

import { useEffect, useState } from "react";
import type { Bridge, CarriedNote } from "@/lib/session-openers";
import {
  DEFAULT_SETUP,
  makeSetup,
  openersForType,
  type Setup,
} from "@/lib/session-setup";
import { SessionSetup } from "@/components/session-setup";
import { MoodPicker } from "@/components/mood-picker";
import type { RecurringTopic } from "@/components/session-turn-loop";
import { consumeNextSessionNote } from "@/app/insight-actions";

export function SessionOpening({
  bridge,
  isFirstSession,
  orientation,
  recurringTopics = [],
  lastSessionSummary = null,
  pendingNotes = [],
  onStart,
  initialSetup,
  carried = null,
}: {
  bridge: Bridge | null;
  isFirstSession: boolean;
  orientation: readonly string[];
  /** the same cross-session history the bridge is built from — sent to the
   *  model call below so its opening questions are grounded in the same
   *  facts, never a separate, un-cross-checked idea of what recurs. */
  recurringTopics?: RecurringTopic[];
  /** the real last session's own summary, verbatim — see SessionTurnLoop's
   *  own prop for why. */
  lastSessionSummary?: string | null;
  /** "raise next session" notes still waiting to be shown — see
   *  next-session-note.tsx. Shown once here, then marked consumed the
   *  moment the session actually starts (not merely on render, so leaving
   *  this screen without starting doesn't burn one). */
  pendingNotes?: { id: string; text: string }[];
  onStart: (opener: string | null, setup: Setup) => void;
  /** preselect the setup (the full flow passes a shorter target) */
  initialSetup?: Setup;
  /** something the person chose at an earlier step to bring into this session */
  carried?: CarriedNote | null;
}) {
  const [bridgeDismissed, setBridgeDismissed] = useState(false);
  const [setup, setSetup] = useState<Setup>(initialSetup ?? DEFAULT_SETUP);
  const showBridge = !isFirstSession && bridge && !bridgeDismissed;
  const fixedOpeners = openersForType(setup.type, 3);

  /*
   * Model-generated opening questions, grounded in this person's own
   * recurring topics — the "phase 5" work session-openers.ts's own comment
   * already anticipated for OPENER_BANK. Fired once on mount, fire-and-
   * forget: the fixed bank above is already showing and already works, so
   * there is nothing to block on. A rejected or unconfigured call just
   * leaves the fixed bank as-is — never a fabricated question.
   */
  const [modelOpeners, setModelOpeners] = useState<string[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/api/session-opening-questions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            isFirstSession,
            bridgeInvitation: bridge?.invitation ?? null,
            recurringTopics,
            lastSessionSummary,
            goal: initialSetup?.goal ?? null,
          }),
        });
        const data = (await res.json()) as { questions?: string[]; rejected?: boolean };
        if (!cancelled && data.questions?.length) setModelOpeners(data.questions);
      } catch {
        // network/parse failure — the fixed bank is already showing
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openers = modelOpeners ?? fixedOpeners;

  // Merge raw form values verbatim while editing — running every keystroke
  // through `makeSetup` trims the goal, which silently eats a space the moment
  // you type one (you can never get a word gap in). Normalisation happens once,
  // at `onStart`, which is the commit boundary.
  const change = (patch: Partial<Setup>) =>
    setSetup((s) => ({ ...s, ...patch }));

  function start(opener: string | null, setupToUse: Setup) {
    for (const note of pendingNotes) void consumeNextSessionNote(note.id);
    onStart(opener, setupToUse);
  }

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-neutral-800 bg-neutral-950 p-4">
        <h3 className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
          Settings
        </h3>
        <SessionSetup setup={setup} onChange={change} />
      </div>

      <div className="space-y-5 rounded-lg border border-neutral-800 bg-neutral-950 p-4">
        {isFirstSession ? (
          <div
            role="region"
            aria-label="First session orientation"
            className="space-y-2 rounded border border-neutral-800 bg-neutral-900/50 p-4"
          >
            <h3 className="text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
              Before you start
            </h3>
            <ul className="space-y-1.5 text-sm text-neutral-300">
              {orientation.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </div>
        ) : showBridge ? (
          <div
            role="region"
            aria-label="Bridge from your recent sessions"
            className="space-y-2 rounded border border-amber-700/60 bg-amber-950/30 p-4"
          >
            <div className="flex items-start justify-between gap-3">
              <p className="text-sm text-amber-100">{bridge!.invitation}</p>
              <button
                type="button"
                onClick={() => setBridgeDismissed(true)}
                aria-label="Dismiss the bridge"
                className="shrink-0 rounded border border-amber-700 px-2 py-0.5 text-xs text-amber-300 hover:bg-amber-900/40"
              >
                Skip
              </button>
            </div>
            <p className="text-[11px] text-amber-200/70">
              Raised in sessions {bridge!.sessionOrdinals.join(", ")} · this is a
              prompt, not a conclusion.
            </p>
          </div>
        ) : null}

        {carried && (
          <p
            role="note"
            className="rounded border border-neutral-700 bg-neutral-900/50 px-3 py-2 text-sm text-neutral-300"
          >
            You said you wanted to come back to:{" "}
            <span className="text-neutral-100">“{carried.label}”</span>{" "}
            <span className="text-neutral-400">({carried.source})</span>
          </p>
        )}

        {pendingNotes.length > 0 && (
          <div
            role="region"
            aria-label="Notes you saved for this session"
            className="space-y-2 rounded border border-neutral-700 bg-neutral-900/50 p-4"
          >
            <p className="text-[11px] uppercase tracking-widest text-neutral-400">
              You wanted to bring this up
            </p>
            <ul className="space-y-1.5 text-sm text-neutral-200">
              {pendingNotes.map((n) => (
                <li key={n.id}>“{n.text}”</li>
              ))}
            </ul>
          </div>
        )}

        <div className="space-y-2">
          <p className="text-[11px] uppercase tracking-widest text-neutral-400">
            A place to start, if it helps
          </p>
          <ul className="space-y-2">
            {openers.map((opener) => (
              <li key={opener}>
                <button
                  type="button"
                  onClick={() => start(opener, makeSetup(setup))}
                  className="w-full rounded border border-neutral-700 px-3 py-2 text-left text-sm text-neutral-200 hover:border-amber-600 hover:bg-neutral-900/60"
                >
                  {opener}
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="session-goal"
            className="text-[11px] uppercase tracking-widest text-neutral-400"
          >
            What would make this worth your time?{" "}
            <span className="lowercase tracking-normal text-neutral-400">
              optional
            </span>
          </label>
          <input
            id="session-goal"
            type="text"
            maxLength={140}
            value={setup.goal ?? ""}
            onChange={(e) => change({ goal: e.target.value })}
            placeholder="in your words — left as written, never scored"
            className="w-full rounded border border-neutral-700 bg-neutral-900 px-3 py-1.5 text-sm text-neutral-200 outline-none focus:border-amber-600"
          />
        </div>

        {/* Last thing before starting, not the first turn — a rating asked
            inside the conversation itself would read as the app grading
            them. Paired with the same picker at wrap-up. */}
        <MoodPicker
          label="How are you feeling right now, before you start? (0-10, optional)"
          value={setup.moodBefore}
          onChange={(moodBefore) => change({ moodBefore })}
        />
      </div>

      <button
        type="button"
        onClick={() => start(null, makeSetup(setup))}
        className="rounded bg-amber-700 px-4 py-2 text-sm font-medium text-amber-50 hover:bg-amber-600"
      >
        Start talking
      </button>
    </div>
  );
}
