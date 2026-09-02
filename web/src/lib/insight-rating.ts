/**
 * Insight reactions — the reader marks how much each analysis point lands.
 *
 * A discrete 3-level reaction, not a slider (PHASE-0 D: ratings are never
 * sliders here). It answers one question: "does this observation give you that
 * 'ah, yes' feeling of insight?"
 *
 * The cardinal rule, same as every other measure in this app: an UNRATED
 * point is not a zero. `undefined` means "not reacted to", and every summary
 * and view must keep it distinct from "Not really".
 *
 * Pure module. The ratings map itself lives in component state (in-memory for
 * the scaffold — no persistence yet).
 */

export type InsightLevel = "not_really" | "some" | "lands";

export const INSIGHT_LEVELS: {
  id: InsightLevel;
  /** button label */
  label: string;
  /** terse glyph for compact rows */
  glyph: string;
}[] = [
  { id: "not_really", label: "Not really", glyph: "·" },
  { id: "some", label: "Some", glyph: "◦" },
  { id: "lands", label: "Yes, that lands", glyph: "●" },
];

/** topic label -> the reader's reaction. Absent key = unrated. */
export type InsightRatings = Record<string, InsightLevel | undefined>;

export interface InsightSummary {
  /** points with any reaction */
  rated: number;
  /** points with no reaction — NOT folded into "not_really" */
  unrated: number;
  /** rated "lands" */
  landed: number;
  total: number;
}

/**
 * Read a rating without falling through to Object.prototype for labels like
 * "toString" or "constructor". `undefined` means genuinely unrated.
 */
export function ratingFor(
  ratings: InsightRatings,
  label: string,
): InsightLevel | undefined {
  return Object.hasOwn(ratings, label) ? ratings[label] : undefined;
}

export function summariseInsight(
  topicLabels: string[],
  ratings: InsightRatings,
): InsightSummary {
  let rated = 0;
  let landed = 0;
  for (const label of topicLabels) {
    const r = ratingFor(ratings, label);
    if (r === undefined) continue;
    rated += 1;
    if (r === "lands") landed += 1;
  }
  return {
    rated,
    unrated: topicLabels.length - rated,
    landed,
    total: topicLabels.length,
  };
}

/** Human caption that never implies the unrated points scored zero. */
export function insightCaption(s: InsightSummary): string {
  if (s.total === 0) return "no points to react to yet";
  if (s.rated === 0) return `${s.total} points · none reacted to yet`;
  const parts = [`${s.landed} landed`];
  if (s.unrated > 0) parts.push(`${s.unrated} not reacted to`);
  return `${parts.join(" · ")} of ${s.total}`;
}
