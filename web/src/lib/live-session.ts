/**
 * Live session — the interactive turn loop's state machine.
 *
 * One session is: opening → (person speaks → tool reflects)* → wrapping → closed.
 * The person's turn is primary; the tool takes exactly one move in reply
 * (`counsellor-reflections.ts` picks it). The loop is open-ended: after
 * `NUDGE_AT_PERSON_TURNS` person-turns the UI offers "wrap up?" once, and a
 * "Wrap up" control is always available.
 *
 * Phase 1 scaffold (docs/PLAN-SESSION-WORKFLOW.md): NO model, NO topic
 * extraction, NO real safety gate. State lives in React only — a reload does
 * not resume; the session is marked incomplete and the audio buffer is gone.
 *
 * Pure module: a reducer and predicates, no React, no I/O. `advance` returns
 * the SAME reference for a no-op so callers can skip a re-render.
 */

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
}

export interface LiveSession {
  id: string;
  startedAt: string;
  phase: LivePhase;
  turns: LiveTurn[];
  personTurnCount: number;
  /** the ~6-turn "wrap up?" offer has been shown at least once */
  nudgeShown: boolean;
  /** the person dismissed that offer — do not show it again */
  nudgeDismissed: boolean;
  /** closed by a reload/unmount rather than an explicit wrap-up */
  incomplete: boolean;
}

/** After this many person-turns, offer "wrap up?" once. Not a cap. */
export const NUDGE_AT_PERSON_TURNS = 6;

export type LiveEvent =
  | { type: "OPEN"; opener?: string; now?: string; id?: string }
  | { type: "PERSON_TURN"; text: string; now?: string; id?: string }
  | { type: "TOOL_TURN"; text: string; moveKind: string; now?: string; id?: string }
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
    turns: [],
    personTurnCount: 0,
    nudgeShown: false,
    nudgeDismissed: false,
    incomplete: false,
  };
}

/**
 * Whether the UI should currently show the one-time "want to wrap up?" offer.
 * True once the person has taken enough turns, until they dismiss it or the
 * session leaves the loop.
 */
export function shouldOfferWrap(s: LiveSession): boolean {
  return (
    s.personTurnCount >= NUDGE_AT_PERSON_TURNS &&
    !s.nudgeDismissed &&
    (s.phase === "listening" || s.phase === "reflecting")
  );
}

/** Whose move is it — for disabling the mic / showing a "thinking" state. */
export function isPersonsTurn(s: LiveSession): boolean {
  return s.phase === "listening";
}

export function advance(state: LiveSession, event: LiveEvent): LiveSession {
  switch (event.type) {
    case "OPEN": {
      if (state.phase !== "opening") return state;
      const opener = event.opener?.trim();
      if (!opener) return { ...state, phase: "listening" };
      // A chosen opener is the tool's first turn — session context, not a
      // conclusion. The person still speaks next.
      return {
        ...state,
        phase: "listening",
        turns: [
          {
            id: turnId(event.id),
            speaker: "tool",
            text: opener,
            moveKind: "opener",
            at: event.now ?? new Date().toISOString(),
          },
        ],
      };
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
