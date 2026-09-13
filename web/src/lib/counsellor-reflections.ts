/**
 * Scripted counsellor reflections — deterministic, no model in the loop.
 *
 * WHY THIS IS NOT AN LLM CALL:
 *
 * PLAN.md D4 says the safety layer — a deterministic risk classifier that can
 * override the model — ships with the *first* real conversation, and P4 builds
 * it. Until then, nothing in this app generates free-form counsellor speech.
 * A voice demo that made the "counsellor" say model-authored sentences would
 * be exactly the thing the plan gates.
 *
 * So the speak-back demo uses a small fixed set of *reflections* — the
 * technique-neutral moves a CBT-ish check-in actually uses (reflecting content,
 * naming a "should", noticing evidence-vs-feeling). They are picked by keyword,
 * not generated. Every user sees the same line for the same cue. It is honest
 * about being canned, and it cannot say anything unsafe because the sentences
 * are all written here, in review, by a person.
 *
 * Pure module: string in, structured suggestions out. No React, no I/O.
 */

import type { ModalityId } from "./session-analysis";

/**
 * Which lens a move belongs to, or `null` for one that belongs to neither.
 *
 * `null` is a real answer, not a gap. Psychoeducation ("a tired mind is a poor
 * judge"), the grounding close and the crisis line are none of cognitive or
 * behavioural, and filing them under one to tidy the table would misdescribe
 * what the session did.
 */
export type MoveModality = ModalityId | null;

export interface Reflection {
  /** Stable id: the cue that selected it. Also shown in the UI for honesty. */
  id: string;
  /** What in the entry triggered this reflection ("" for the always-on close). */
  cue: string;
  /** The sentence a synthetic voice would read aloud. */
  text: string;
  /** the therapeutic lens this move works through, or null for neither */
  modality: MoveModality;
}

/**
 * NZ crisis resources. Mirrors the wording in the left-rail crisis link and
 * README. Spoken and shown whenever the entry trips a distress cue.
 */
export const CRISIS_LINE =
  "If things feel unsafe or too heavy, you can call or text 1737 any time, " +
  "or dial 111 in an emergency. This demo is not able to help in a crisis.";

/**
 * Always read last. A grounding, non-directive close — never advice, never
 * praise, never a score.
 */
export const GROUNDING_REFLECTION: Reflection = {
  id: "close",
  cue: "",
  text:
    "Thank you for saying that out loud. Nothing here needs deciding right now — " +
    "notice how it sits with you, and come back to it when you're ready.",
  modality: null,
};

/**
 * Ordered cue table. First match wins per cue; several cues can fire. Kept
 * small and legible on purpose — this is a script, not a classifier.
 *
 * `test` runs against the lower-cased entry text. `distress: true` cues also
 * surface CRISIS_LINE.
 */
interface Cue {
  id: string;
  label: string;
  test: RegExp;
  text: string;
  /**
   * The lens this cue's SENTENCE actually works through — read off the text,
   * not assigned to balance the table. See docs/PLAN-LIVE-SESSION-MODALITY.md.
   */
  modality: MoveModality;
  distress?: boolean;
}

const CUES: Cue[] = [
  {
    id: "worry",
    label: "worry / anxiety named",
    // "worrying" and "dreading" are the commonest forms a person types; the
    // original alternation stopped at "worries" and a trailing \b blocked the
    // -ing endings, so those turns fell through to the generic close.
    test: /\b(worr(y|ied|ies|ying)|anxious|anxiety|nervous|scared|afraid|dread(ing|s)?)\b/,
    text:
      "It sounds like the worry felt louder than the evidence you had for it. " +
      "What did the worry predict, and what actually happened?",
    /* asks what the prediction was and what actually occurred — a behavioural
     * experiment compressed into one question */
    modality: "behavioural",
  },
  {
    id: "should",
    label: "a 'should' / 'must' rule",
    test: /\b(should|shouldn't|must|have to|had to|ought to|supposed to)\b/,
    text:
      "I noticed a 'should' in there. Whose rule is that, and would you hold " +
      "a friend to it as tightly as you're holding yourself?",
    /* examines the rule behind the thought — restructuring */
    modality: "cognitive",
  },
  {
    id: "evidence",
    label: "feeling vs evidence",
    test: /\b(feel|felt|feeling)\b.*\b(but|even though|despite)\b|\bevidence\b/,
    text:
      "You're holding a feeling and a fact side by side. Both can be true — " +
      "the feeling is real, and it may still be a stronger signal than the situation warrants.",
    /* holds a belief against the evidence for it */
    modality: "cognitive",
  },
  {
    id: "tired",
    label: "tiredness / sleep",
    // "it's draining" is at least as common as "I feel drained"
    test: /\b(tired|exhausted|drain(ed|ing)|no energy|can't sleep|couldn't sleep|insomnia|sleep)\b/,
    text:
      "A tired mind is a poor judge of how big a problem is. Rest first, if you can, " +
      "and let this look different in the morning.",
    /* psychoeducation about tiredness; it works on neither the thought nor the
     * behaviour, and pretending otherwise would misdescribe the move */
    modality: null,
  },
  {
    id: "self-critical",
    label: "harsh self-talk",
    test: /\b(stupid|idiot|useless|worthless|hate myself|hopeless|pathetic|not good enough)\b/,
    distress: true,
    text:
      "That's a hard way to speak to yourself. If a friend said this exact thing to you, " +
      "what would you want them to hear back?",
    /* the double-standard technique — a cognitive reappraisal of self-talk */
    modality: "cognitive",
  },
  {
    id: "isolation",
    label: "alone / withdrawn",
    test: /\b(alone|lonely|no one|nobody|isolat(ed|ing)|by myself|cut off)\b/,
    text:
      "Feeling on your own with this makes it heavier. Is there one person you'd be " +
      "willing to tell even a small part of it to?",
    /* proposes an action to take, not a thought to examine */
    modality: "behavioural",
  },
  {
    id: "overwhelm",
    label: "too much at once",
    // The bare stem looked like it would catch the inflections, but the
    // trailing \b blocks them: "overwhelmed" and "overwhelming" — far commoner
    // than the bare noun — both missed.
    test: /\b(overwhelm(ed|ing)?|too much|can't cope|drowning|everything at once|piling up|falling apart)\b/,
    text:
      "When it's all arriving at once, nothing gets a fair look. What is the one piece " +
      "that, if it eased, would give you the most room?",
    /* picks something to change and act on */
    modality: "behavioural",
  },
];

/**
 * Reflections for one journal entry.
 *
 * - Up to `MAX_CUE_REFLECTIONS` cue matches, in table order.
 * - A distress cue also yields the crisis reflection, once, first.
 * - Always ends with GROUNDING_REFLECTION.
 * - Empty / whitespace entry → just the grounding close (never an empty list;
 *   a demo that offers nothing to say is worse than a plain one).
 */
export const MAX_CUE_REFLECTIONS = 3;

export function reflectionsFor(entryText: string): Reflection[] {
  const hay = (entryText ?? "").toLowerCase();
  const out: Reflection[] = [];

  const matched = CUES.filter((c) => c.test.test(hay));
  const anyDistress = matched.some((c) => c.distress);

  if (anyDistress) {
    out.push({
      id: "crisis",
      cue: "distress language",
      text: CRISIS_LINE,
      modality: null,
    });
  }

  for (const c of matched.slice(0, MAX_CUE_REFLECTIONS)) {
    out.push({ id: c.id, cue: c.label, text: c.text, modality: c.modality });
  }

  out.push(GROUNDING_REFLECTION);
  return out;
}

/** Join reflections into one block for a single spoken pass. */
export function reflectionsAsSpeech(reflections: Reflection[]): string {
  return reflections.map((r) => r.text).join(" ");
}

/**
 * Pick ONE move for a single turn of the live loop.
 *
 * The turn loop's rule (research doc §1/§4): one move per tool turn. So this
 * returns a single `Reflection`, not a list:
 *  - a distress cue always wins — the crisis line is the move (Phase 1 has no
 *    real safety gate yet; this is the placeholder short-circuit).
 *  - otherwise the first cue that matches AND has not been used yet in this
 *    session, so consecutive turns don't repeat the same reflection.
 *  - `lean` re-orders that search so the person's stated approach is tried
 *    first. It never filters, and never outranks the distress check above.
 *  - if nothing new matches, the grounding move.
 */
export function oneReflectionFor(
  personText: string,
  usedMoveIds: Iterable<string> = [],
  lean: MoveModality = null,
): Reflection {
  const hay = (personText ?? "").toLowerCase();
  const matched = CUES.filter((c) => c.test.test(hay));

  /*
   * The distress short-circuit runs BEFORE any lean is consulted.
   *
   * This ordering is the one rule in the whole feature that cannot be traded:
   * a stated preference must never be able to steer a turn away from the
   * crisis line. Do not move this below the partition, and do not add a lean
   * argument to it. A unit gate asserts this with every lean value.
   */
  const distress = matched.find((c) => c.distress);
  if (distress) {
    return {
      id: "crisis",
      cue: "distress language",
      text: CRISIS_LINE,
      modality: null,
    };
  }

  /*
   * A lean BIASES which already-reviewed sentence wins when several cues
   * match. It does not filter: the un-preferred cues keep their table order
   * behind the preferred ones, so a lean shapes a session rather than
   * censoring it, and a person who leans cognitive can still be met with the
   * one behavioural move that fits what they just said.
   *
   * Nothing is generated. Every sentence reachable with a lean set is one that
   * was reachable without it.
   */
  const ordered = lean
    ? [
        ...matched.filter((c) => c.modality === lean),
        ...matched.filter((c) => c.modality !== lean),
      ]
    : matched;

  const used = new Set(usedMoveIds);
  const fresh = ordered.find((c) => !used.has(c.id));
  if (fresh) {
    return {
      id: fresh.id,
      cue: fresh.label,
      text: fresh.text,
      modality: fresh.modality,
    };
  }

  return GROUNDING_REFLECTION;
}
