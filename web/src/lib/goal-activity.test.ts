/**
 * goalActivity (#74): the boundaries Jason asked for. Hand-written.
 * Day 14 active / 15 quiet, day 30 quiet / 31 resting, target date ±14,
 * no links, no entries, and an undated goal staying active.
 */
import { describe, expect, it } from "vitest";
import {
  goalActivity,
  matchesGoalFilter,
  QUIET_AFTER_DAYS,
  RESTING_AFTER_DAYS,
  daysFrom,
} from "./plans";

const TODAY = "2026-09-01";
const day = (n: number) => {
  const d = new Date(TODAY + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};
/** dayOf for the tests: the date part, so results do not depend on the machine's timezone. */
const utcDay = (iso: string) => iso.slice(0, 10);
const at = (n: number) => `${day(n)}T12:00:00.000Z`;
const logged = (metricId: string, n: number) => ({ metricId, observedOn: day(n), state: "logged" as const });
const run = (
  goal: Parameters<typeof goalActivity>[0],
  links: string[],
  entries: Parameters<typeof goalActivity>[2] = [],
) => goalActivity(goal, links, entries, TODAY, utcDay);

describe("goalActivity", () => {
  it("uses the thresholds named in #74", () => {
    expect(QUIET_AFTER_DAYS).toBe(14);
    expect(RESTING_AFTER_DAYS).toBe(30);
    expect(daysFrom(day(15), TODAY)).toBe(15);
  });

  it("last log: day 14 is active, day 15 is going quiet", () => {
    const old = { createdAt: at(90), updatedAt: at(90) };
    expect(run(old, ["m"], [logged("m", 14)]).state).toBe("active");
    const q = run(old, ["m"], [logged("m", 15)]);
    expect(q.state).toBe("quiet");
    expect(q.why).toBe("Last logged 15 days ago");
    expect(q.lastLoggedOn).toBe(day(15));
  });

  it("last log: day 30 is going quiet, day 31 is resting", () => {
    const old = { createdAt: at(90), updatedAt: at(90) };
    expect(run(old, ["m"], [logged("m", 30)]).state).toBe("quiet");
    expect(run(old, ["m"], [logged("m", 31)]).state).toBe("resting");
  });

  it("only the goal's own habits count, and a skip is not activity", () => {
    const old = { createdAt: at(90), updatedAt: at(90) };
    const r = run(old, ["m"], [
      logged("other", 1),
      { metricId: "m", observedOn: day(2), state: "skipped" },
      logged("m", 40),
    ]);
    expect(r.state).toBe("resting");
    expect(r.lastLoggedOn).toBe(day(40));
  });

  it("a recent change to the goal counts as activity", () => {
    const r = run({ createdAt: at(90), updatedAt: at(3) }, ["m"], [logged("m", 60)]);
    expect(r.state).toBe("active");
    expect(r.why).toBe("Last changed 3 days ago");
  });

  it("a target date that passed: within 14 days going quiet, after that resting", () => {
    const fresh = { createdAt: at(1), updatedAt: at(1) };
    expect(run({ ...fresh, targetDate: day(14) }, ["m"], [logged("m", 0)]).state).toBe("quiet");
    const r = run({ ...fresh, targetDate: day(15) }, ["m"], [logged("m", 0)]);
    expect(r.state).toBe("resting");
    expect(r.why).toBe("Target date passed 15 days ago");
    // today is not passed
    expect(run({ ...fresh, targetDate: TODAY }, ["m"], [logged("m", 0)]).state).toBe("active");
  });

  it("a passed target date wins over a recent log or change: only moving the date revives it", () => {
    const r = run({ createdAt: at(90), updatedAt: at(1), targetDate: day(20) }, ["m"], [logged("m", 1)]);
    expect(r.state).toBe("resting");
    expect(r.why).toBe("Target date passed 20 days ago");
    // moved to a date ahead: the recent log counts again
    expect(run({ createdAt: at(90), updatedAt: at(0), targetDate: day(-7) }, ["m"], [logged("m", 1)]).state).toBe("active");
  });

  it("says Added for a goal never changed since, and Last changed once it was", () => {
    expect(run({ createdAt: at(5), updatedAt: at(5) }, []).why).toBe("Added 5 days ago");
    expect(run({ createdAt: at(9), updatedAt: at(5) }, []).why).toBe("Last changed 5 days ago");
  });

  it("no habit linked: a target date ahead keeps it active, and it is flagged", () => {
    const r = run({ createdAt: at(200), updatedAt: at(200), targetDate: day(-14) }, []);
    expect(r.state).toBe("active");
    expect(r.noHabit).toBe(true);
    expect(r.why).toBe("Target date still ahead");
  });

  it("no habit and no date: goes by when it was added or changed", () => {
    expect(run({ createdAt: at(10), updatedAt: at(10) }, []).state).toBe("active");
    const r = run({ createdAt: at(31), updatedAt: at(31) }, []);
    expect(r.state).toBe("resting");
    expect(r.why).toBe("Added 31 days ago");
  });

  it("linked habits with no entries say nothing has been logged", () => {
    const r = run({ createdAt: at(20), updatedAt: at(20) }, ["m"]);
    expect(r.state).toBe("quiet");
    expect(r.why).toBe("Added 20 days ago; nothing logged on its habits yet");
  });

  it("a goal from before dates were kept, with nothing logged, stays active: its age is unknown", () => {
    const r = run({}, []);
    expect(r.state).toBe("active");
    expect(r.noHabit).toBe(true);
    expect(r.why).toBe("Added before dates were kept");
    expect(run({}, ["m"]).why).toBe("Nothing logged yet; added before dates were kept");
    // but its logs still count
    expect(run({}, ["m"], [logged("m", 40)]).state).toBe("resting");
  });

  it("a log dated after today is ignored", () => {
    expect(run({}, ["m"], [logged("m", -3)]).lastLoggedOn).toBeNull();
  });
});

describe("matchesGoalFilter", () => {
  it("filters by state and by no habit", () => {
    const quiet = run({ createdAt: at(20), updatedAt: at(20) }, []);
    expect(matchesGoalFilter(quiet, "all")).toBe(true);
    expect(matchesGoalFilter(quiet, "quiet")).toBe(true);
    expect(matchesGoalFilter(quiet, "resting")).toBe(false);
    expect(matchesGoalFilter(quiet, "no_habit")).toBe(true);
  });
});
