import { describe, it, expect } from "vitest";
import { checkGoal, checkHorizon, checkTodo, dateLabel, splitTodos, dueText, isRealDay } from "./plans";

const known = { metrics: [{ id: "m1" }, { id: "m2" }], goals: [{ id: "g1" }] };

describe("checkGoal", () => {
  it("trims, nulls blanks, dedupes habits; zero habits is valid", () => {
    const r = checkGoal({ statement: "  Sleep better ", targetDate: "", metricIds: ["m1", "m1"] }, known);
    expect(r).toEqual({ ok: true, value: { statement: "Sleep better", targetDate: null, note: null, metricIds: ["m1"] } });
    expect(checkGoal({ statement: "x" }, known).ok).toBe(true);
  });
  it("rejects empty, bad dates and unknown habits", () => {
    expect(checkGoal({ statement: "  " }, known).ok).toBe(false);
    expect(checkGoal({ statement: "x", targetDate: "2026-02-30" }, known).ok).toBe(false);
    expect(checkGoal({ statement: "x", metricIds: ["nope"] }, known).ok).toBe(false);
  });
});

describe("checkTodo", () => {
  it("accepts a known goal and habits", () => {
    const r = checkTodo({ title: "Ring GP", dueOn: "2026-10-12", goalId: "g1", metricIds: ["m1", "m2"] }, known);
    expect(r.ok && r.value.goalId).toBe("g1");
  });
  it("rejects an unknown goal or a non-date", () => {
    expect(checkTodo({ title: "x", goalId: "g9" }, known).ok).toBe(false);
    expect(checkTodo({ title: "x", dueOn: "next week" }, known).ok).toBe(false);
  });
});

describe("splitTodos / dueText", () => {
  it("orders open by due date with undated last, done newest first", () => {
    const { open, done } = splitTodos([
      { id: "a", goalId: null, title: "b" },
      { id: "b", goalId: null, title: "a", dueOn: "2026-10-20" },
      { id: "c", goalId: null, title: "c", dueOn: "2026-10-05" },
      { id: "d", goalId: null, title: "d", doneOn: "2026-10-01" },
      { id: "e", goalId: null, title: "e", doneOn: "2026-10-03" },
    ]);
    expect(open.map((t) => t.id)).toEqual(["c", "b", "a"]);
    expect(done.map((t) => t.id)).toEqual(["e", "d"]);
  });
  it("states overdue as a fact, with no urgency words", () => {
    expect(dueText("2026-10-03", "2026-10-09")).toBe("Due 3 Oct, open");
    expect(dueText("2026-10-12", "2026-10-09")).toBe("Due 12 Oct");
    expect(isRealDay("2026-13-01")).toBe(false);
  });
});

describe("checkHorizon", () => {
  it("long term with no date saves no date", () => {
    expect(checkHorizon({ horizon: "long", when: "none" })).toEqual({
      ok: true,
      value: { horizon: "long", date: null },
    });
  });

  it("No date drops a date typed before switching back", () => {
    expect(checkHorizon({ horizon: "short", when: "none", date: "2026-12-20" })).toEqual({
      ok: true,
      value: { horizon: "short", date: null },
    });
  });

  it("By a date keeps a real date", () => {
    expect(checkHorizon({ horizon: "short", when: "date", date: " 2026-12-20 " })).toEqual({
      ok: true,
      value: { horizon: "short", date: "2026-12-20" },
    });
  });

  it("By a date with no date is refused with a reason", () => {
    expect(checkHorizon({ horizon: "long", when: "date", date: "" })).toEqual({
      ok: false,
      reason: "pick the date, or choose No date",
    });
    expect(checkHorizon({ horizon: "long", when: "date" }).ok).toBe(false);
  });

  it("By a date with an impossible date is refused", () => {
    expect(checkHorizon({ horizon: "long", when: "date", date: "2026-02-30" })).toEqual({
      ok: false,
      reason: "that is not a real date",
    });
  });

  it("an unknown horizon or date choice is refused", () => {
    expect(checkHorizon({ horizon: "someday", when: "none" }).ok).toBe(false);
    expect(checkHorizon({ horizon: "short", when: "soon" }).ok).toBe(false);
  });

  it("names the date for each horizon", () => {
    expect(dateLabel("short")).toBe("Due date");
    expect(dateLabel("long")).toBe("Target date");
  });
});
