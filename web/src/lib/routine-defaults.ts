/**
 * The two suggested check-ins, as pure data — the single source of truth for
 * both the builder's "start from this" prefill and the demo seed.
 *
 * These are SUGGESTIONS. They seed nothing in a real/empty store: the builder
 * offers them as one-tap starting points, and only the demo fixtures
 * materialise them into rows. Both are chosen to work with zero habits, so a
 * first-run person can adopt them before tracking anything.
 *
 * The shape mirrors the owner's framing: morning = set an intention; evening =
 * track (QuickLog + the daily reading) and talk, with a look-back that closes
 * the intention loop.
 */
import type { RoutinePart, StepKind } from "./routines";

export interface DefaultStep {
  kind: StepKind;
  prompt: string;
  /** 'measure' only; null = the whole QuickLog. */
  metricId?: string | null;
}

export interface DefaultRoutine {
  name: string;
  part: RoutinePart;
  timeOfDay?: string;
  steps: DefaultStep[];
}

export const DEFAULT_ROUTINES: readonly DefaultRoutine[] = [
  {
    name: "Point the day somewhere",
    part: "morning",
    timeOfDay: "07:30",
    steps: [
      { kind: "intention", prompt: "Set an intention for the day" },
      { kind: "sit", prompt: "Sit for a few minutes" },
    ],
  },
  {
    name: "Record how it went",
    part: "evening",
    timeOfDay: "21:30",
    steps: [
      { kind: "measure", prompt: "Log the day", metricId: null },
      { kind: "piem", prompt: "Today's quick read" },
      { kind: "lookback", prompt: "Did the day go where you pointed it?" },
      { kind: "talk", prompt: "Talk it through" },
    ],
  },
] as const;
