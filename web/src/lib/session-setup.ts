/**
 * Session setup — the choices made on the opening screen before the loop
 * (docs/UI-SESSION-FLOW.md §2). Type, an optional goal, and a guessed length.
 *
 * All of it has a working default, so "Start talking" is one click from
 * page load. In this scaffold `type` changes only which responder runs and
 * which openers lead; the deeper behaviour (question rate, move policy) is a
 * later phase.
 *
 * Pure module.
 */

import { OPENER_BANK } from "./session-openers";
import type { MoveModality } from "./counsellor-reflections";

export type SessionTypeId =
  | "open"
  | "one_thing"
  | "venting"
  | "planning"
  | "just_listening";

export interface SessionTypeDef {
  id: SessionTypeId;
  /** chip label */
  label: string;
  /** one line under the chips when selected */
  blurb: string;
  /** which turn-loop responder this type uses */
  responder: "reflection" | "eliza";
  /** index into OPENER_BANK for this type's lead opener */
  leadOpener: number;
}

export const SESSION_TYPES: readonly SessionTypeDef[] = [
  {
    id: "open",
    label: "Open reflection",
    blurb: "No agenda — follow whatever comes up.",
    responder: "reflection",
    leadOpener: 0,
  },
  {
    id: "one_thing",
    label: "One thing",
    blurb: "Stay with a single topic rather than roaming.",
    responder: "reflection",
    leadOpener: 3,
  },
  {
    id: "venting",
    label: "Venting",
    blurb: "Get it out. Fewer questions back.",
    responder: "reflection",
    leadOpener: 4,
  },
  {
    id: "planning",
    label: "Planning",
    blurb: "Work toward one concrete next step.",
    responder: "reflection",
    leadOpener: 1,
  },
  {
    id: "just_listening",
    label: "Just listening",
    blurb:
      "It only echoes your words back as questions — a scripted stand-in, not real listening.",
    responder: "eliza",
    leadOpener: 5,
  },
] as const;

export function sessionType(id: SessionTypeId): SessionTypeDef {
  return SESSION_TYPES.find((t) => t.id === id) ?? SESSION_TYPES[0];
}

export type SessionTarget =
  | { kind: "time"; minutes: number }
  | { kind: "turns"; count: number }
  | { kind: "none" };

export const TIME_PRESETS = [5, 10, 20] as const;
export const TURN_PRESETS = [3, 6, 10] as const;

/** Prefilled: 10 minutes. A guess, not a limit — the label says so, and the
 * nudge that fires when it's reached only asks. "No target" is one tap away. */
export const DEFAULT_TARGET: SessionTarget = { kind: "time", minutes: 10 };

export interface Setup {
  type: SessionTypeId;
  /** free text, verbatim, never rewritten or scored. null = not set. */
  goal: string | null;
  target: SessionTarget;
  /**
   * Which therapeutic approach to try first. `null` = no preference.
   *
   * null is the default on purpose. Real CBT blends the two; a session locked
   * to one lens is a teaching exercise, not therapy. A lean is a nudge — it
   * re-orders which reviewed sentence wins when several cues match, and never
   * filters one out. It also never outranks the distress check.
   */
  lean: MoveModality;
  /**
   * Off by the person's own hand, mid-session — not a global setting. A turn
   * built while this is true never asks the model for a suggestion at all
   * (cheaper, and nothing to reject), rather than asking and discarding one.
   */
  suggestionsOff: boolean;
  /**
   * A 0-10 mood reading taken right before starting — paired with one taken
   * at wrap-up (session-turn-loop.tsx's own local state; asked after this
   * setup screen is long gone, so it isn't part of Setup) so the analysis
   * dashboard's mood chart has something real instead of forever-null
   * moodBefore/moodAfter. null = not given — there is no distinct
   * "declined" state yet, so skipping and never being asked look the same
   * to the chart; a real limitation, tracked rather than hidden.
   */
  moodBefore: number | null;
}

export const DEFAULT_SETUP: Setup = {
  type: "open",
  goal: null,
  target: DEFAULT_TARGET,
  lean: null,
  suggestionsOff: false,
  moodBefore: null,
};

/** The lean options, in the order the opening screen offers them. */
export const LEAN_CHOICES: readonly { value: MoveModality; label: string }[] = [
  { value: null, label: "No preference" },
  { value: "cognitive", label: "Cognitive" },
  { value: "behavioural", label: "Behavioural" },
] as const;

/** Normalise raw form values into a `Setup` (trims the goal, empty → null). */
export function makeSetup(patch: Partial<Setup>): Setup {
  const merged = { ...DEFAULT_SETUP, ...patch };
  const goal = merged.goal?.trim() ?? "";
  return { ...merged, goal: goal.length > 0 ? goal : null };
}

/** The muted in-loop strip line. Omits any part that is still the default. */
export function describeSetup(s: Setup): string {
  const parts: string[] = [];
  if (s.type !== "open") parts.push(sessionType(s.type).label);
  if (s.target.kind === "time") parts.push(`~${s.target.minutes} min`);
  else if (s.target.kind === "turns") parts.push(`~${s.target.count} turns`);
  // named only when chosen — "no preference" is the default and says nothing
  if (s.lean) parts.push(`${s.lean} first`);
  if (s.goal?.trim()) parts.push(`“${s.goal.trim()}”`);
  return parts.join(" · ");
}

/** True when there is nothing worth showing in the strip. */
export function setupIsBare(s: Setup): boolean {
  return describeSetup(s).length === 0;
}

/**
 * Openers for a type: the type's lead opener first, then the rest of the bank
 * in order, capped at `count`.
 */
export function openersForType(typeId: SessionTypeId, count = 3): string[] {
  const lead = sessionType(typeId).leadOpener;
  const ordered = [
    OPENER_BANK[lead],
    ...OPENER_BANK.filter((_, i) => i !== lead),
  ];
  return ordered.slice(0, Math.max(0, Math.min(count, OPENER_BANK.length)));
}

/**
 * Has the guessed target been reached? Drives the one-time wrap offer. `none`
 * never reaches on its own — the turn-count fallback in `live-session.ts`
 * takes over.
 */
export function targetReached(
  target: SessionTarget,
  now: { elapsedMs: number; personTurnCount: number },
): boolean {
  if (target.kind === "time") return now.elapsedMs >= target.minutes * 60_000;
  if (target.kind === "turns") return now.personTurnCount >= target.count;
  return false;
}
