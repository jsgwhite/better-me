/**
 * A short label for each of the person's own turns, for the wrap-up screen
 * ("Before you go") — replacing a flat repeat of the full transcript (which
 * they'd just read turn by turn as it happened) with something scannable:
 * one short phrase per turn, in the same order, same count.
 *
 * Deliberately NOT a summary of the session as a whole — that's
 * session-summary.ts's job, run once automatically. This is per-turn, so
 * clicking one can still point at a specific thing they said when raising an
 * issue or starting a habit from it.
 *
 * Same shape as session-opening-questions.ts: pure prompt-builder, strict
 * parse, a fallback the caller already owns (a plain word-truncation of the
 * turn itself — see truncateWords in timeline.ts) for when this is
 * unconfigured or fails. Never a blocking call.
 */

export function buildGistPrompt(turns: string[]): string {
  return [
    "You are labelling turns from a self-reflection session, for a short",
    "recap screen. For EACH turn below, write a short label — 2 to 6 words,",
    "the gist of what that turn said, in plain language. Not a summary of the",
    "whole session — just that one turn, on its own.",
    "",
    "Hard rules:",
    "- Exactly one label per turn, same order, same count as the turns given.",
    "- No clinical language, no diagnosis, no verdict on how they're doing.",
    "- Never add anything they didn't say — a label is a compression of the",
    "  turn's own words, not an interpretation or a conclusion.",
    "",
    "Turns:",
    ...turns.map((t, i) => `${i + 1}. ${t}`),
    "",
    'Return ONLY a JSON array of exactly the same number of strings, no prose: ["label 1", "label 2", ...]',
  ].join("\n");
}

/** Strict: any mismatch in count, or a non-string entry, is a full reject —
 *  a partial or reordered set of labels would misattribute what someone
 *  said to the wrong turn, which is worse than no labels at all. */
export function parseGist(raw: string, expectedCount: number): string[] | null {
  const m = raw.match(/\[[\s\S]*\]/);
  if (!m) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(m[0]);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed) || parsed.length !== expectedCount) return null;
  const labels = parsed.map((x) => (typeof x === "string" ? x.trim() : ""));
  if (labels.some((l) => l.length === 0)) return null;
  return labels;
}
