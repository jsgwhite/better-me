/**
 * Tests for the personal-context block.
 *
 * These assert the HONESTY PROPERTIES of what gets sent to a model, not its
 * wording. The block is the first thing in this project that hands a person's
 * own record to something that will write prose back about them, so the rules
 * about what it may and may not imply are the whole point of the module.
 */
import { describe, expect, it } from "vitest";
import {
  personalContext,
  personalContextIsBare,
  MAX_GOALS,
  READING_WINDOW_DAYS,
  type PersonalContextInput,
} from "./personal-context";
import type { Goal } from "./measurements";

const TODAY = "2026-09-12";

function goal(id: string, statement: string): Goal {
  return { id, statement, metricId: null };
}

function input(over: Partial<PersonalContextInput> = {}): PersonalContextInput {
  return {
    goals: [],
    areas: [
      { id: "p", name: "Physical", blurb: "", colour: "", icon: "" },
      { id: "e", name: "Emotional", blurb: "", colour: "", icon: "" },
    ] as PersonalContextInput["areas"],
    piemRatings: [],
    openThreads: [],
    goalAreas: [],
    ...over,
  };
}

describe("goals are the person's own words", () => {
  it("copies a goal statement verbatim, never tidied", () => {
    const messy = "get to bed before 11  — actually before 11, not 'about' 11";
    const out = personalContext(input({ goals: [goal("g1", messy)] }), {
      today: TODAY,
    })!;
    expect(out).toContain(messy);
  });

  it("names the area a goal belongs to when one is linked", () => {
    const out = personalContext(
      input({
        goals: [goal("g1", "walk daily")],
        goalAreas: [{ goalId: "g1", areaId: "p" }],
      }),
      { today: TODAY },
    )!;
    expect(out).toContain("(Physical)");
  });

  it("says how many goals were left out rather than showing a subset as all", () => {
    const many = Array.from({ length: MAX_GOALS + 3 }, (_, i) =>
      goal(`g${i}`, `goal number ${i}`),
    );
    const out = personalContext(input({ goals: many }), { today: TODAY })!;
    expect(out).toContain("3 more goals not listed");
  });
});

describe("unrecorded is never a zero", () => {
  it("says nothing was recorded, and says what that does NOT mean", () => {
    const out = personalContext(input(), { today: TODAY })!;
    expect(out).toContain("none recorded in the last");
    // the load-bearing half: an absence must not read as a low score
    expect(out).toMatch(/NOT that things were bad/);
  });

  it("excludes readings older than the window instead of ageing them in", () => {
    const old = "2026-01-01"; // far outside READING_WINDOW_DAYS
    const out = personalContext(
      input({ piemRatings: [{ observedOn: old, areaId: "p", value: 3 }] }),
      { today: TODAY },
    )!;
    expect(out).not.toContain(old);
    expect(out).toContain("none recorded in the last");
  });

  it("includes a reading inside the window, with its day and area", () => {
    const recent = "2026-09-10";
    const out = personalContext(
      input({ piemRatings: [{ observedOn: recent, areaId: "e", value: 7 }] }),
      { today: TODAY },
    )!;
    expect(out).toContain(`${recent}: Emotional 7/10`);
  });

  it("distinguishes a thread never logged from one logged recently", () => {
    const out = personalContext(
      input({
        openThreads: [
          { goalStatement: "call my brother", raisedOn: "2026-08-01", lastLoggedOn: null },
          { goalStatement: "swim weekly", raisedOn: "2026-08-02", lastLoggedOn: "2026-09-09" },
        ],
      }),
      { today: TODAY },
    )!;
    expect(out).toContain("never logged since");
    expect(out).toContain("last logged 2026-09-09");
  });
});

describe("the block never makes a claim about the person", () => {
  const full = input({
    goals: [goal("g1", "sleep earlier")],
    piemRatings: [{ observedOn: "2026-09-11", areaId: "p", value: 4 }],
    openThreads: [
      { goalStatement: "sleep earlier", raisedOn: "2026-08-01", lastLoggedOn: null },
    ],
  });

  it("instructs the model not to judge progress or read absence as a signal", () => {
    const out = personalContext(full, { today: TODAY })!;
    expect(out).toMatch(/do NOT judge progress/i);
    expect(out).toMatch(/do NOT\s+treat a missing entry as a zero/i);
  });

  it("carries no verdict language of its own", () => {
    const out = personalContext(full, { today: TODAY })!.toLowerCase();
    // The block states what is recorded. It never grades it.
    for (const verdict of [
      "on track",
      "behind",
      "improving",
      "declining",
      "good progress",
      "struggling",
      "consistent",
    ]) {
      expect(out).not.toContain(verdict);
    }
  });

  it("never presents a reading as a measurement OF them", () => {
    const out = personalContext(full, { today: TODAY })!;
    expect(out).toContain("not a measurement of them");
  });
});

describe("bareness", () => {
  it("is bare when nothing at all is recorded", () => {
    expect(personalContextIsBare(input())).toBe(true);
  });

  it("is not bare once a single goal exists", () => {
    expect(personalContextIsBare(input({ goals: [goal("g1", "x")] }))).toBe(false);
  });

  it("a window of zero days still names the window it used", () => {
    // guards against the window becoming implicit and unauditable
    const out = personalContext(input(), { today: TODAY })!;
    expect(out).toContain(String(READING_WINDOW_DAYS));
  });
});
