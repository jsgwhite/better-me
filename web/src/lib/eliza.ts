/**
 * A tiny ELIZA-style reflector — the "just listening" session type.
 *
 * It does one thing: bounce the person's own words back as an open question,
 * with pronouns flipped ("I keep putting it off" → "Why do you think you keep
 * putting it off?"). No advice, no cue-based reflection, no memory. Weizenbaum
 * built the original in 1966 precisely to show how little it takes to *seem*
 * understanding — so the UI that uses this must say plainly that it is a
 * scripted echo, not listening (see `ELIZA_DISCLOSURE`).
 *
 * Deterministic: the template is chosen by a caller-supplied turn index, so
 * the same conversation replays identically and a test can pin it. Pure.
 */

/** Shown by the turn loop whenever "just listening" is the active type. */
export const ELIZA_DISCLOSURE =
  "This mode echoes your words back as questions — a scripted stand-in from " +
  "1966, not real listening or understanding. It is here to try the shape of " +
  "the loop, nothing more.";

/** first-person → second-person, applied whole-word, case-insensitive. */
const PRONOUNS: [RegExp, string][] = [
  [/\bi am\b/gi, "you are"],
  [/\bi'm\b/gi, "you are"],
  [/\bi have\b/gi, "you have"],
  [/\bi've\b/gi, "you have"],
  [/\bi was\b/gi, "you were"],
  [/\bi will\b/gi, "you will"],
  [/\bi'll\b/gi, "you will"],
  [/\bi\b/gi, "you"],
  [/\bmy\b/gi, "your"],
  [/\bmine\b/gi, "yours"],
  [/\bmyself\b/gi, "yourself"],
  [/\bme\b/gi, "you"],
  [/\bwe\b/gi, "you"],
  [/\bour\b/gi, "your"],
  [/\bam\b/gi, "are"],
];

export function swapPronouns(text: string): string {
  let out = ` ${text} `;
  for (const [re, to] of PRONOUNS) out = out.replace(re, to);
  return out.trim().replace(/\s+/g, " ");
}

/**
 * Templates. `{it}` is the pronoun-swapped statement (lower-cased, trailing
 * punctuation stripped). Kept short and genuinely open — none can be answered
 * yes/no.
 */
const TEMPLATES = [
  "Why do you say that {it}?",
  "How long has it felt like {it}?",
  "What makes you feel that {it}?",
  "What is it like for you that {it}?",
  "When did you first notice that {it}?",
  "What would it mean for you if {it} were different?",
  "How does it sit with you that {it}?",
];

/** Used when the person's turn is too short to reflect (a word or two). */
const SHORT_FALLBACKS = [
  "Say a little more about that?",
  "What's underneath that, for you?",
  "Where does your mind go with that?",
];

function core(text: string): string {
  // Reflect only the person's LAST sentence — echoing a whole paragraph back
  // reads worse than the 1966 original did.
  const sentences = text.trim().split(/(?<=[.!?])\s+/).filter(Boolean);
  const last = sentences.at(-1) ?? text.trim();
  return swapPronouns(last)
    .replace(/[.!?]+\s*$/, "")
    .toLowerCase();
}

/**
 * One reflective question for the person's latest turn. `turnIndex` (0-based,
 * the count of prior tool turns) rotates the template so replies vary.
 */
export function elizaReflect(personText: string, turnIndex = 0): string {
  const body = core(personText ?? "");
  if (body.split(/\s+/).filter(Boolean).length < 3) {
    return SHORT_FALLBACKS[Math.abs(turnIndex) % SHORT_FALLBACKS.length];
  }
  const template = TEMPLATES[Math.abs(turnIndex) % TEMPLATES.length];
  return template.replace("{it}", body);
}
