import { describe, expect, it } from "vitest";
import { coversToday, nextToRun, type CoverageContext } from "./routine-coverage";
import type { Routine, RoutineStep } from "./routines";

const TODAY = "2026-09-10";
const routine: Routine = { id: "r1", name: "Evening", part: "evening", remind: false };
const steps: RoutineStep[] = [
  { id: "s1", routineId: "r1", kind: "measure", metricId: null },
  { id: "s2", routineId: "r1", kind: "lookback" },
];

function ctx(over: Partial<CoverageContext> = {}): CoverageContext {
  return { entries: [], piemRatings: [], stepResponses: [], today: TODAY, ...over };
}

describe("routine coverage (derived, not recorded)", () => {
  it("reads 'covered' only when every contributing step has today's data", () => {
    // nothing today → not covered
    expect(coversToday(routine, steps, ctx())).toBe(false);

    // only the measure logged → still not covered (lookback missing)
    const partial = ctx({
      entries: [{ metricId: "m_x", observedOn: TODAY, state: "logged" }],
    });
    expect(coversToday(routine, steps, partial)).toBe(false);

    // both today → covered
    const full = ctx({
      entries: [{ metricId: "m_x", observedOn: TODAY, state: "logged" }],
      stepResponses: [{ stepId: "s2", observedOn: TODAY, text: "went well" }],
    });
    expect(coversToday(routine, steps, full)).toBe(true);
  });

  it("nextToRun is the first uncovered routine, else null", () => {
    const r2: Routine = { id: "r2", name: "Morning", part: "morning", remind: false };
    const s3: RoutineStep = { id: "s3", routineId: "r2", kind: "intention" };
    const all = [routine, r2];
    const allSteps = [...steps, s3];

    // r1 covered, r2 not → next is r2
    const c = ctx({
      entries: [{ metricId: "m_x", observedOn: TODAY, state: "logged" }],
      stepResponses: [{ stepId: "s2", observedOn: TODAY, text: "x" }],
    });
    expect(nextToRun(all, allSteps, c)?.id).toBe("r2");

    // everything covered → null
    const done = ctx({
      entries: [{ metricId: "m_x", observedOn: TODAY, state: "logged" }],
      stepResponses: [
        { stepId: "s2", observedOn: TODAY, text: "x" },
        { stepId: "s3", observedOn: TODAY, text: "y" },
      ],
    });
    expect(nextToRun(all, allSteps, done)).toBeNull();
  });
});
