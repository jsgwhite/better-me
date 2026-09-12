/**
 * Live session — the interactive turn loop's state machine.
 *
 * One session is: opening → (person speaks → tool reflects)* → wrapping → closed.
 * The person's turn is primary; the tool takes exactly one move in reply. The
 * loop is open-ended: when the guessed target (time or turns) is reached — or,
 * with no target, after `NUDGE_AT_PERSON_TURNS` person-turns — the UI offers
 * "wrap up?" once, and a "Wrap up" control is always available.
 *
 * Scaffold (docs/PLAN-SESSION-WORKFLOW.md, docs/UI-SESSION-FLOW.md): NO topic
 * extraction and NO real safety gate yet. State lives in React only — a reload
 * does not resume; the session is marked incomplete and the audio buffer is
 * gone.
 *
 * Pure module: a reducer and predicates, no React, no I/O. `advance` returns
 * the SAME reference for a no-op so callers can skip a re-render. Wall-clock
 * time is always passed IN (`shouldOfferWrap`), never read here.
 */

import type { MoveModality } from "./counsellor-reflections";
import {
  DEFAULT_SETUP,
  makeSetup,
  targetReached,
  type Setup,
} from "./session-setup";

export type LivePhase =
  | "opening"
  | "listening"
  | "reflecting"
  | "wrapping"
  | "closed";

export interface LiveTurn {
  id: string;
  speaker: "person" | "tool";
  text: string;
  /** ISO 8601 */
  at: string;
  /** tool turns only: which reflection move this was ("worry", "grounding", "crisis", …) */
  moveKind?: string;
  /**
   * tool turns only: the therapeutic lens that move worked through.
   *
   * `undefined` means the turn predates the tagging (an older stored session);
   * `null` means the move genuinely belongs to neither lens. The UI must tell
   * those apart rather than rendering both as blank.
   */
  moveModality?: MoveModality;
}

export interface LiveSession {
  id: string;
  startedAt: string;
  phase: LivePhase;
  /** the choices from the opening screen; set at OPEN, editable via UPDATE_SETUP */
  setup: Setup;
  turns: LiveTurn[];
  personTurnCount: number;
  /** the one "wrap up?" offer has been shown at least once */
  nudgeShown: boolean;
  /** the person dismissed that offer — do not show it again */
  nudgeDismissed: boolean;
  /** the optional answer to the goal question on the close screen */
  closingNote: string | null;
  /** closed by a reload/unmount rather than an explicit wrap-up */
  incomplete: boolean;
}

/** With no target set, offer "wrap up?" once after this many person-turns. */
export const NUDGE_AT_PERSON_TURNS = 6;

export type LiveEvent =
  | {
      type: "OPEN";
      opener?: string;
      setup?: Partial<Setup>;
      now?: string;
      id?: string;
    }
  | { type: "PERSON_TURN"; text: string; now?: string; id?: string }
  | {
      type: "TOOL_TURN";
      text: string;
      moveKind: string;
      moveModality?: MoveModality;
      now?: string;
      id?: string;
    }
  | { type: "UPDATE_SETUP"; patch: Partial<Setup>; now?: string; id?: string }
  | { type: "ADD_CLOSING_NOTE"; text: string }
  | { type: "MARK_NUDGE_SHOWN" }
  | { type: "DISMISS_NUDGE" }
  | { type: "REQUEST_WRAP" }
  | { type: "CLOSE" }
  | { type: "MARK_INCOMPLETE" };

let seq = 0;
function turnId(explicit?: string): string {
  return explicit ?? `turn-${Date.now()}-${(seq++).toString(36)}`;
}

export function newLiveSession(id: string, now: string = new Date().toISOString()): LiveSession {
  return {
    id,
    startedAt: now,
    phase: "opening",
    setup: DEFAULT_SETUP,
    turns: [],
    personTurnCount: 0,
    nudgeShown: false,
    nudgeDismissed: false,
    closingNote: null,
    incomplete: false,
  };
}

/**
 * Whether the UI should currently show the one-time "want to wrap up?" offer.
 * Fires once the guessed target is reached (time needs `elapsedMs` passed in),
 * or — with no target — after `NUDGE_AT_PERSON_TURNS`. Stays true until the
 * person dismisses it or the session leaves the loop.
 */
export function shouldOfferWrap(s: LiveSession, elapsedMs: number): boolean {
  if (s.nudgeDismissed) return false;
  if (s.phase !== "listening" && s.phase !== "reflecting") return false;

  const now = { elapsedMs, personTurnCount: s.personTurnCount };
  if (s.setup.target.kind === "none") {
    return s.personTurnCount >= NUDGE_AT_PERSON_TURNS;
  }
  return targetReached(s.setup.target, now);
}

/** Whose move is it — for disabling the mic / showing a "thinking" state. */
export function isPersonsTurn(s: LiveSession): boolean {
  return s.phase === "listening";
}

export function advance(state: LiveSession, event: LiveEvent): LiveSession {
  switch (event.type) {
    case "OPEN": {
      if (state.phase !== "opening") return state;
      const setup = event.setup ? makeSetup(event.setup) : state.setup;
      const opener = event.opener?.trim();
      if (!opener) return { ...state, phase: "listening", setup };
      // A chosen opener is the tool's first turn — session context, not a
      // conclusion. The person still speaks next.
      return {
        ...state,
        phase: "listening",
        setup,
        turns: [
          {
            id: turnId(event.id),
            speaker: "tool",
            text: opener,
            moveKind: "opener",
            // the opener orients the session; it works through neither lens
            moveModality: null,
            at: event.now ?? new Date().toISOString(),
          },
        ],
      };
    }

    case "UPDATE_SETUP": {
      // Allowed any time before close; never re-arms a dismissed offer.
      if (state.phase === "closed") return state;

      /*
       * A change of approach mid-session is part of the session record.
       *
       * When someone starts cognitive and switches because it is not landing,
       * WHEN they switched is often the most interesting thing that happened —
       * and it is lost entirely if the lean is only a setting. So the change
       * appends a turn of its own, in sequence with everything else.
       *
       * Only when the lean actually moved (editing the goal or target must not
       * produce one) and only once the session is under way (the opening
       * screen sets the lean through OPEN, not here).
       */
      const nextLean = event.patch.lean;
      const leanChanged =
        "lean" in event.patch &&
        nextLean !== state.setup.lean &&
        state.phase !== "opening";
      if (leanChanged) {
        return {
          ...state,
          setup: { ...state.setup, ...event.patch },
          turns: [
            ...state.turns,
            {
              id: turnId(event.id),
              speaker: "tool",
              text: nextLean
                ? `Approach changed to ${nextLean}. Reflections of that kind come first from here.`
                : "Approach preference cleared. Reflections are picked by what you say from here.",
              moveKind: "lens_change",
              // the note ABOUT a lens is not itself a move through one
              moveModality: null,
              at: event.now ?? new Date().toISOString(),
            },
          ],
        };
      }

      // Merge verbatim. `makeSetup` here would trim the goal on every
      // keystroke, which eats a space the instant it's typed (the strip's
      // goal field then can't hold a word gap). `goal` is "verbatim, never
      // rewritten" by its own contract; it's normalised at OPEN and read
      // with `?? null` everywhere.
      return { ...state, setup: { ...state.setup, ...event.patch } };
    }

    case "ADD_CLOSING_NOTE": {
      const text = event.text.trim();
      return { ...state, closingNote: text.length > 0 ? text : null };
    }

    case "PERSON_TURN": {
      if (state.phase !== "listening") return state;
      const text = event.text.trim();
      if (!text) return state;
      return {
        ...state,
        phase: "reflecting",
        personTurnCount: state.personTurnCount + 1,
        turns: [
          ...state.turns,
          {
            id: turnId(event.id),
            speaker: "person",
            text,
            at: event.now ?? new Date().toISOString(),
          },
        ],
      };
    }

    case "TOOL_TURN": {
      if (state.phase !== "reflecting") return state;
      const text = event.text.trim();
      if (!text) return state;
      return {
        ...state,
        phase: "listening",
        turns: [
          ...state.turns,
          {
            id: turnId(event.id),
            speaker: "tool",
            text,
            moveKind: event.moveKind,
            moveModality: event.moveModality,
            at: event.now ?? new Date().toISOString(),
          },
        ],
      };
    }

    case "MARK_NUDGE_SHOWN":
      if (state.nudgeShown) return state;
      return { ...state, nudgeShown: true };

    case "DISMISS_NUDGE":
      if (state.nudgeDismissed) return state;
      return { ...state, nudgeDismissed: true };

    case "REQUEST_WRAP":
      if (state.phase === "closed" || state.phase === "wrapping") return state;
      return { ...state, phase: "wrapping" };

    case "CLOSE":
      if (state.phase !== "wrapping") return state;
      return { ...state, phase: "closed" };

    case "MARK_INCOMPLETE":
      if (state.phase === "closed") return state;
      return { ...state, phase: "closed", incomplete: true };

    default:
      return state;
  }
}

/** A plain-text recap of the person's turns, for the close view. */
export function personTranscript(s: LiveSession): string {
  return s.turns
    .filter((t) => t.speaker === "person")
    .map((t) => t.text)
    .join("\n\n");
}
