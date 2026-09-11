import { describe, expect, it } from "vitest";
import { sessionThreads, type ThreadsInput } from "./session-threads";
import type { Metric, Goal, Task, Entry } from "./measurements";
import type { SessionLike } from "./timeline";
import type { Insight } from "./store/types";

const TODAY = "2026-09-11";

const metric = (id: string): Metric => ({
  id, name: id, valueKind: "bool", evaluation: "at_least",
});
const session = (id: string, ordinal: number): SessionLike => ({
  id, ordinal, date: "2026-09-01", status: "complete",
  moodBefore: null, moodAfter: null, summary: "", artefactIds: [],
  transcriptStatus: "none",
});
const insight = (id: string, sessionId: string | null, goalId: string | null, on: string): Insight => ({
  id, text: id, source: "session", sessionId, goalId, metricId: null,
  createdAt: `${on}T09:00:00Z`, observedOn: on,
});

function input(over: Partial<ThreadsInput> = {}): ThreadsInput {
  return {
    insights: [], goals: [], tasks: [], metrics: [], entries: [],
    sessions: [session("s1", 1), session("s2", 2)], goalMetrics: [],
    ...over,
  };
}

describe("sessionThreads", () => {
  it("reports a measure with no entries as null, never 0 or an empty string", () => {
    const g: Goal = { id: "g1", statement: "Leave before 7:20", metricId: "m1" };
    const r = sessionThreads(
      input({
        insights: [insight("i1", "s1", "g1", "2026-09-03")],
        goals: [g],
        metrics: [metric("m1")],
        goalMetrics: [{ goalId: "g1", metricId: "m1" }],
        entries: [],
      }),
      { today: TODAY },
    );

    const m = r.threads[0].measures[0];
    expect(m.lastLoggedOn).toBeNull();
    expect(m.firstLoggedOn).toBeNull();
    expect(m.daysLogged).toBe(0);
    // the count is meaningless without its window
    expect(m.windowDays).toBeGreaterThan(0);
  });

  it("excludes a goal no session raised, and counts it instead", () => {
    const raised: Goal = { id: "g1", statement: "from a session", metricId: null };
    const own: Goal = { id: "g2", statement: "made on my own", metricId: null };
    const r = sessionThreads(
      input({
        insights: [
          insight("i1", "s1", "g1", "2026-09-03"),
          // a note with no goal, and a goal-less capture: neither is a thread
          insight("i2", "s1", null, "2026-09-04"),
        ],
        goals: [raised, own],
      }),
      { today: TODAY },
    );

    expect(r.threads.map((t) => t.goal.id)).toEqual(["g1"]);
    expect(r.orphanGoalCount).toBe(1);
  });

  it("filtering by session returns a strict subset, oldest first", () => {
    const goals: Goal[] = [
      { id: "g1", statement: "one", metricId: null },
      { id: "g2", statement: "two", metricId: null },
    ];
    const all = input({
      insights: [
        insight("i2", "s2", "g2", "2026-09-05"),
        insight("i1", "s1", "g1", "2026-09-02"),
      ],
      goals,
    });

    const every = sessionThreads(all, { today: TODAY });
    // oldest raised first — the quietly-dead ones surface at the top
    expect(every.threads.map((t) => t.raisedOn)).toEqual(["2026-09-02", "2026-09-05"]);

    const one = sessionThreads(all, { today: TODAY, sessionId: "s1" });
    expect(one.threads.map((t) => t.goal.id)).toEqual(["g1"]);
    expect(one.threads.length).toBeLessThan(every.threads.length);
  });

  it("counts steps by whether they have a done date, and never as a rate", () => {
    const g: Goal = { id: "g1", statement: "x", metricId: null };
    const tasks: Task[] = [
      { id: "t1", goalId: "g1", title: "a", doneOn: "2026-09-04" },
      { id: "t2", goalId: "g1", title: "b" },
      { id: "t3", goalId: "g2", title: "not mine" },
    ];
    const r = sessionThreads(
      input({ insights: [insight("i1", "s1", "g1", "2026-09-03")], goals: [g], tasks }),
      { today: TODAY },
    );
    expect(r.threads[0].steps.withDoneDate).toBe(1);
    expect(r.threads[0].steps.withoutDoneDate).toBe(1);
    expect(r.threads[0].steps.items).toHaveLength(2);
  });
});
