import { describe, it, expect } from "vitest";
import { checkGoal, checkTodo, splitTodos, dueText, isRealDay } from "./plans";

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
