"use client";

/**
 * The opening step of a live session (docs/PLAN-SESSION-WORKFLOW.md phase 2,
 * docs/UI-SESSION-FLOW.md §2).
 *
 * One screen: a dismissible bridge from prior material (or first-session
 * orientation — never fabricated continuity), then the three setup controls
 * (type / goal / guessed length), then a few optional openers and "just start".
 * Everything has a default, so "Just start talking" works from first render.
 *
 * Choosing an opener seeds it as the tool's first turn; "just start" begins
 * with the person's turn. Either way the chosen `setup` goes with it.
 */

import { useState } from "react";
import type { Bridge, CarriedNote } from "@/lib/session-openers";
import {
  DEFAULT_SETUP,
  makeSetup,
  openersForType,
  type Setup,
} from "@/lib/session-setup";
import { SessionSetup } from "@/components/session-setup";

export function SessionOpening({
  bridge,
  isFirstSession,
  orientation,
  onStart,
  initialSetup,
  carried = null,
}: {
  bridge: Bridge | null;
  isFirstSession: boolean;
  orientation: readonly string[];
  onStart: (opener: string | null, setup: Setup) => void;
  /** preselect the setup (the full flow passes a shorter target) */
  initialSetup?: Setup;
  /** something the person chose at an earlier step to bring into this session */
  carried?: CarriedNote | null;
}) {
  const [bridgeDismissed, setBridgeDismissed] = useState(false);
  const [setup, setSetup] = useState<Setup>(initialSetup ?? DEFAULT_SETUP);
  const showBridge = !isFirstSession && bridge && !bridgeDismissed;
  const openers = openersForType(setup.type, 3);

  // Merge raw form values verbatim while editing — running every keystroke
  // through `makeSetup` trims the goal, which silently eats a space the moment
  // you type one (you can never get a word gap in). Normalisation happens once,
  // at `onStart`, which is the commit boundary.
  const change = (patch: Partial<Setup>) =>
    setSetup((s) => ({ ...s, ...patch }));

  return (
    <div className="space-y-6">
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

      <SessionSetup setup={setup} onChange={change} />

      <div className="space-y-2">
        <p className="text-[11px] uppercase tracking-widest text-neutral-400">
          A place to start, if it helps
        </p>
        <ul className="space-y-2">
          {openers.map((opener) => (
            <li key={opener}>
              <button
                type="button"
                onClick={() => onStart(opener, makeSetup(setup))}
                className="w-full rounded border border-neutral-700 px-3 py-2 text-left text-sm text-neutral-200 hover:border-amber-600 hover:bg-neutral-900/60"
              >
                {opener}
              </button>
            </li>
          ))}
        </ul>
      </div>

      <button
        type="button"
        onClick={() => onStart(null, makeSetup(setup))}
        className="rounded bg-amber-700 px-4 py-2 text-sm font-medium text-amber-50 hover:bg-amber-600"
      >
        Just start talking
      </button>
    </div>
  );
}
