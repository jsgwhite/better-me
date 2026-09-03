"use client";

/**
 * The opening step of a live session (docs/PLAN-SESSION-WORKFLOW.md phase 2).
 *
 * Returning session: a dismissible bridge from prior material + a few optional
 * openers + "just start". First session: orientation copy in place of a bridge
 * (never fabricated continuity) + the same openers.
 *
 * Choosing an opener seeds it as the tool's first turn; "just start" / free
 * begins with the person's turn.
 */

import { useState } from "react";
import type { Bridge } from "@/lib/session-openers";

export function SessionOpening({
  bridge,
  openers,
  isFirstSession,
  orientation,
  onStart,
}: {
  bridge: Bridge | null;
  openers: string[];
  isFirstSession: boolean;
  orientation: readonly string[];
  onStart: (opener: string | null) => void;
}) {
  const [bridgeDismissed, setBridgeDismissed] = useState(false);
  const showBridge = !isFirstSession && bridge && !bridgeDismissed;

  return (
    <div className="space-y-5">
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

      <div className="space-y-2">
        <p className="text-[11px] uppercase tracking-widest text-neutral-400">
          A place to start, if it helps
        </p>
        <ul className="space-y-2">
          {openers.map((opener) => (
            <li key={opener}>
              <button
                type="button"
                onClick={() => onStart(opener)}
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
        onClick={() => onStart(null)}
        className="rounded bg-amber-700 px-4 py-2 text-sm font-medium text-amber-50 hover:bg-amber-600"
      >
        Just start talking
      </button>
    </div>
  );
}
