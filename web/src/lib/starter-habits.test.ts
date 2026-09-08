import { describe, expect, it } from "vitest";
import { STARTER_HABITS } from "./starter-habits";

/**
 * The starter habits are prefill suggestions only — they seed nothing. These
 * gates pin the two examples the correlation feature depends on existing as
 * offerable independent variables.
 */
describe("starter habits", () => {
  it("offers a medication example: recorded, not graded", () => {
    const med = STARTER_HABITS.find((h) => /medication/i.test(h.name));
    expect(med).toBeDefined();
    // taking a dose is not pass/fail — bool with no target
    expect(med!.valueKind).toBe("bool");
    expect(med!.evaluation).toBe("none");
    expect(med!.target).toBeUndefined();
  });

  it("offers a sugar example — a likely correlate that had no metric before", () => {
    const sugar = STARTER_HABITS.find((h) => /sugar/i.test(h.name));
    expect(sugar).toBeDefined();
    expect(sugar!.valueKind).toBe("quantity");
    expect(sugar!.evaluation).toBe("at_most");
  });

  it("every starter habit is shaped like the form expects", () => {
    for (const h of STARTER_HABITS) {
      expect(h.name.length).toBeGreaterThan(0);
      expect(Array.isArray(h.areaIds)).toBe(true);
    }
  });
});
