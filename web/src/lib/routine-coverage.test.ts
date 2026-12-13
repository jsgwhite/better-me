import { describe, expect, it } from "vitest";
import {
  coverageAt,
  coverageDate,
  coverageFor,
  coverageWord,
  coversToday,
  dayPartAt,
  isTrackable,
  routineForNow,
  untrackableNames,
  type CoverageContext,
} from "./routine-coverage";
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

});

// local clock times on the test day; routineForNow reads only hours/minutes
const at = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return new Date(2026, 8, 10, h, m);
};

const morning: Routine = { id: "m", name: "Point the day", part: "morning", timeOfDay: "07:30", remind: false };
const evening: Routine = { id: "e", name: "Record how it went", part: "evening", timeOfDay: "21:30", remind: false };
const anytime: Routine = { id: "o", name: "Check in", part: "other", remind: false };
const quiet: Routine = { id: "q", name: "Just sit", part: "evening", remind: false };
const rSteps: RoutineStep[] = [
  { id: "ms", routineId: "m", kind: "intention" },
  { id: "es", routineId: "e", kind: "lookback" },
  { id: "os", routineId: "o", kind: "question" },
  { id: "qs", routineId: "q", kind: "sit" },
  { id: "qt", routineId: "q", kind: "talk" },
];
const answered = (...ids: string[]) =>
  ctx({ stepResponses: ids.map((stepId) => ({ stepId, observedOn: TODAY, text: "x" })) });

describe("dayPartAt boundaries", () => {
  it.each([
    ["03:59", "evening"],
    ["04:00", "morning"],
    ["11:59", "morning"],
    ["12:00", "afternoon"],
    ["16:59", "afternoon"],
    ["17:00", "evening"],
    ["00:00", "evening"],
  ])("%s is %s", (t, part) => {
    expect(dayPartAt(at(t))).toBe(part);
  });
});

describe("routineForNow", () => {
  const all = [morning, evening, anytime, quiet];

  it("picks the routine for this part of the day at each boundary", () => {
    const pick = (t: string) => {
      const r = routineForNow(all, rSteps, ctx(), at(t));
      return r.kind === "routine" ? r.routine.id : r.kind;
    };
    expect(pick("03:59")).toBe("e");
    expect(pick("04:00")).toBe("m");
    expect(pick("11:59")).toBe("m");
    expect(pick("12:00")).toBe("o");
    expect(pick("16:59")).toBe("o");
    expect(pick("17:00")).toBe("e");
  });

  it("does not let an uncovered morning routine follow the person into the evening", () => {
    const r = routineForNow([morning], rSteps, ctx(), at("21:00"));
    expect(r).toEqual({ kind: "none-fits", part: "evening" });
  });

  it("falls back to an uncovered anytime routine when none fits the part of day", () => {
    // evening done, morning not, at 20:00 → the anytime routine, never morning
    const r = routineForNow(all, rSteps, answered("es"), at("20:00"));
    expect(r.kind === "routine" && r.routine.id).toBe("o");
  });

  it("says nothing is left when every trackable routine is covered", () => {
    const r = routineForNow(all, rSteps, answered("ms", "es", "os"), at("21:00"));
    expect(r).toEqual({ kind: "all-covered", part: "evening" });
  });

  it("never picks a routine made only of sit or talk steps", () => {
    expect(isTrackable(quiet, rSteps)).toBe(false);
    expect(isTrackable(evening, rSteps)).toBe(true);
    // the sit-only evening routine is listed first, but is not 'next'
    const r = routineForNow([quiet, evening], rSteps, ctx(), at("18:00"));
    expect(r.kind === "routine" && r.routine.id).toBe("e");
    // only untrackable routines → nothing the data could show
    expect(routineForNow([quiet], rSteps, ctx(), at("18:00")).kind).toBe("no-routines");
    expect(routineForNow([], rSteps, ctx(), at("18:00")).kind).toBe("no-routines");
  });

  it("prefers the nearest planned time, then sort order", () => {
    const early: Routine = { ...evening, id: "e1", timeOfDay: "18:00" };
    const late: Routine = { ...evening, id: "e2", timeOfDay: "23:30" };
    const untimed: Routine = { ...evening, id: "e3", timeOfDay: undefined };
    const st: RoutineStep[] = ["e1", "e2", "e3"].map((id) => ({ id: `${id}s`, routineId: id, kind: "lookback" }));
    const pick = (rs: Routine[], t: string) => {
      const r = routineForNow(rs, st, ctx(), at(t));
      return r.kind === "routine" ? r.routine.id : r.kind;
    };
    expect(pick([untimed, early, late], "18:30")).toBe("e1");
    expect(pick([untimed, early, late], "22:30")).toBe("e2");
    // across midnight: 00:30 is nearer 23:30 than 18:00
    expect(pick([untimed, early, late], "00:30")).toBe("e2");
    // a tie (20:45 is 165 min from both) goes to the earlier in sort order
    expect(pick([late, early], "20:45")).toBe("e2");
    expect(pick([early, late], "20:45")).toBe("e1");
    // no planned times at all → sort order
    const u2: Routine = { ...untimed, id: "e4" };
    const st2: RoutineStep[] = [...st, { id: "e4s", routineId: "e4", kind: "lookback" }];
    const r = routineForNow([untimed, u2], st2, ctx(), at("19:00"));
    expect(r.kind === "routine" && r.routine.id).toBe("e3");
  });
});

describe("after midnight it is still last night's evening", () => {
  // TODAY is the 10th; at 00:30 on the 10th the evening began on the 9th
  const doneLastNight = ctx({
    stepResponses: [{ stepId: "es", observedOn: "2026-09-09", text: "x" }],
  });

  it("reads coverage against the previous date before 04:00", () => {
    expect(coverageDate(TODAY, at("00:30"))).toBe("2026-09-09");
    expect(coverageDate(TODAY, at("03:59"))).toBe("2026-09-09");
    expect(coverageDate(TODAY, at("04:00"))).toBe(TODAY);
    expect(coverageDate("2026-03-01", at("01:00"))).toBe("2026-02-28");
  });

  it("does not offer an evening routine done at 22:00 again at 00:30", () => {
    const r = routineForNow([evening], rSteps, doneLastNight, at("00:30"));
    expect(r).toEqual({ kind: "all-covered", part: "evening" });
  });

  it("does not offer an evening routine run at 00:30 again (rows saved under today)", () => {
    const ranAfterMidnight = ctx({
      stepResponses: [{ stepId: "es", observedOn: TODAY, text: "x" }],
    });
    const r = routineForNow([evening], rSteps, ranAfterMidnight, at("00:30"));
    expect(r).toEqual({ kind: "all-covered", part: "evening" });
  });

  it("coverageAt counts both dates before 04:00 and only today after", () => {
    const before = coverageAt(ctx(), at("01:00"));
    expect(before.today).toBe("2026-09-09");
    expect(before.alsoOn).toBe(TODAY);
    const after = coverageAt(ctx(), at("04:00"));
    expect(after.today).toBe(TODAY);
    expect(after.alsoOn).toBeUndefined();
    // a row two days back never counts
    const old = ctx({ stepResponses: [{ stepId: "es", observedOn: "2026-09-08", text: "x" }] });
    expect(coversToday(evening, rSteps, coverageAt(old, at("00:30")))).toBe(false);
  });

  it("before 04:00 an anytime routine done yesterday is still open (same split as the strip)", () => {
    // evening done at 22:00 last night, anytime done yesterday afternoon
    const c = ctx({
      stepResponses: [
        { stepId: "es", observedOn: "2026-09-09", text: "x" },
        { stepId: "os", observedOn: "2026-09-09", text: "x" },
      ],
    });
    const r = routineForNow([evening, anytime], rSteps, c, at("00:30"));
    expect(r.kind === "routine" && r.routine.id).toBe("o");
    // and each routine's context agrees with what the strip reads
    expect(coverageFor(evening, c, at("00:30")).alsoOn).toBe(TODAY);
    expect(coverageFor(anytime, c, at("00:30"))).toBe(c);
    expect(coverageFor(evening, c, at("09:00"))).toBe(c);
  });

  it("a row from last night does not cover this morning", () => {
    const r = routineForNow([morning], rSteps, ctx({
      stepResponses: [{ stepId: "ms", observedOn: "2026-09-09", text: "x" }],
    }), at("07:00"));
    expect(r.kind === "routine" && r.routine.id).toBe("m");
  });
});

describe("untrackableNames", () => {
  it("names sit/talk-only routines but never a routine with no steps", () => {
    const blank: Routine = { id: "b", name: "New routine", part: "other", remind: false };
    expect(untrackableNames([quiet, blank, evening], rSteps)).toEqual(["Just sit"]);
    expect(untrackableNames([blank], rSteps)).toEqual([]);
  });
});

describe("coverageWord", () => {
  it("says 'tonight' before 04:00 only when every routine is an evening one", () => {
    expect(coverageWord([evening], at("00:30"))).toBe("tonight");
    expect(coverageWord([morning, anytime], at("00:30"))).toBe("today");
    // a mix: no single word is true for all of them
    expect(coverageWord([evening, morning], at("00:30"))).toBeNull();
  });

  it("says 'today' from 04:00 on, whatever the routines", () => {
    expect(coverageWord([evening], at("04:00"))).toBe("today");
    expect(coverageWord([evening, morning], at("21:00"))).toBe("today");
    expect(coverageWord([], at("00:30"))).toBe("today");
  });
});
