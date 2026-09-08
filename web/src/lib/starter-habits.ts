/**
 * Example habits, offered as prefills in the new-habit form (design/goals).
 *
 * These seed NOTHING. Per the owner's "blank + examples" choice, a fresh store
 * starts empty and these appear only as suggestions the person can tap to
 * prefill the form — so every habit that ends up tracked is genuinely theirs,
 * not something the app decided for them.
 *
 * Each carries the same fields the form collects, plus the PIEM area(s) it
 * would plausibly sit in. Pure data.
 */
import type { Evaluation, ValueKind } from "./measurements";
import type { AreaId } from "./piem";

export interface StarterHabit {
  name: string;
  valueKind: ValueKind;
  evaluation: Evaluation;
  target?: number;
  bandLow?: number;
  bandHigh?: number;
  unit?: string;
  areaIds: AreaId[];
}

export const STARTER_HABITS: readonly StarterHabit[] = [
  { name: "Sleep", valueKind: "quantity", evaluation: "within_band", bandLow: 7, bandHigh: 9, unit: "hours", areaIds: ["physical"] },
  { name: "Move / exercise", valueKind: "duration", evaluation: "at_least", target: 30, unit: "min", areaIds: ["physical"] },
  { name: "Coffee", valueKind: "count", evaluation: "at_most", target: 3, unit: "cups", areaIds: ["physical"] },
  { name: "Meditated", valueKind: "bool", evaluation: "at_least", target: 1, areaIds: ["emotional"] },
  { name: "Deep work", valueKind: "quantity", evaluation: "at_least", target: 4, unit: "hours", areaIds: ["intellectual"] },
  { name: "Read (not work)", valueKind: "duration", evaluation: "at_least", target: 20, unit: "min", areaIds: ["intellectual", "emotional"] },
  { name: "Evening screen time", valueKind: "quantity", evaluation: "at_most", target: 2, unit: "hours", areaIds: ["intellectual", "emotional"] },
  { name: "Mood", valueKind: "rating", evaluation: "none", areaIds: ["emotional"] },
  { name: "One good thing", valueKind: "bool", evaluation: "none", areaIds: ["meaning"] },
  // Taking a prescribed dose is not pass/fail, so no target — just record it.
  // Medications belong here because they can move the daily reading a lot, and
  // the correlation screen treats them like any other independent variable.
  { name: "Medication (as prescribed)", valueKind: "bool", evaluation: "none", areaIds: [] },
  // One of the owner's expected obvious correlation hits, with no metric to
  // stand against until now.
  { name: "Sugar", valueKind: "quantity", evaluation: "at_most", target: 1, unit: "servings", areaIds: ["physical"] },
] as const;
