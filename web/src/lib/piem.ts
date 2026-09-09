/**
 * The four areas (docs/UI-GOALS.md, design/goals).
 *
 * P·I·E·M is a FRAME, not a score. Four areas are tracked and read separately
 * and are never blended into one number — the design deliberately rejected a
 * composite (hours, a 0–10 rating and a yes/no do not average into anything,
 * and a single number invites optimising the number, which is what the G8
 * gamification gate exists to prevent).
 *
 * The areas are data rather than hard-coded UI so the person can rename them,
 * use their own, or have none. Nothing downstream may assume there are exactly
 * four, or that their ids are P/I/E/M.
 *
 * Pure module: no React, no store, no fixtures.
 */

export type AreaId = string;

export interface Area {
  id: AreaId;
  name: string;
  /** one line, second person, no promise */
  blurb: string;
  /** oklch, same lightness and chroma across the set — only hue varies */
  colour: string;
  /** SVG path data for a 24-box, stroke-based icon */
  icon: string;
  sort: number;
}

/**
 * The default set. "Signals" style: each icon is a reading you might take of a
 * day — a pulse, a point of focus, a wave, a bearing — rather than a
 * body/brain/heart cliché, and each stays legible at 16px in a calendar cell.
 */
export const DEFAULT_AREAS: readonly Area[] = [
  {
    id: "physical",
    name: "Physical",
    blurb: "Your body feeling smooth, pain-free and strong — easy in your own skin.",
    colour: "oklch(70% 0.15 150)",
    icon: "M2 12h4l2.5-6 3.5 12 2.5-6H22",
    sort: 0,
  },
  {
    id: "intellectual",
    name: "Intellectual",
    blurb: "The days your mind feels sharp and clear.",
    colour: "oklch(70% 0.15 240)",
    icon: "M12 8a4 4 0 100 8 4 4 0 000-8M12 2v3M12 19v3M2 12h3M19 12h3",
    sort: 1,
  },
  {
    id: "emotional",
    name: "Emotional",
    blurb: "Your mood and stress — how settled the day felt.",
    colour: "oklch(70% 0.15 30)",
    icon: "M2 9.5q3-4 6 0t6 0 6 0M2 15.5q3-4 6 0t6 0 6 0",
    sort: 2,
  },
  {
    id: "meaning",
    name: "Meaning",
    blurb: "The days that felt like they mattered.",
    colour: "oklch(70% 0.15 305)",
    icon: "M12 3a9 9 0 100 18 9 9 0 000-18M15.5 8.5l-2 5-5 2 2-5z",
    sort: 3,
  },
] as const;

/** The mark for something the analysis surfaced rather than something logged. */
export const INSIGHT_ICON =
  "M12 3.2l1.9 5.4 5.4 1.9-5.4 1.9L12 17.8l-1.9-5.4L4.7 10.5l5.4-1.9z";
export const INSIGHT_COLOUR = "oklch(85% 0.16 95)";

export function areaById(areas: readonly Area[], id: AreaId): Area | undefined {
  return areas.find((a) => a.id === id);
}

/** Areas in display order, filtered to a set of ids. Unknown ids are dropped. */
export function pickAreas(
  areas: readonly Area[],
  ids: readonly AreaId[],
): Area[] {
  const want = new Set(ids);
  return areas.filter((a) => want.has(a.id)).sort((x, y) => x.sort - y.sort);
}

/**
 * Parse the `?areas=` query param. Empty or absent means "none selected",
 * which is a real state — it is how the screen looks before you choose.
 */
export function parseAreaParam(
  raw: string | undefined,
  areas: readonly Area[],
): AreaId[] {
  if (!raw) return [];
  const known = new Set(areas.map((a) => a.id));
  return [...new Set(raw.split(",").map((s) => s.trim()).filter((s) => known.has(s)))];
}

export function toAreaParam(ids: readonly AreaId[]): string {
  return [...ids].join(",");
}

/** Toggle one id in a selection — the link every area card points at. */
export function toggleArea(current: readonly AreaId[], id: AreaId): AreaId[] {
  return current.includes(id)
    ? current.filter((x) => x !== id)
    : [...current, id];
}
