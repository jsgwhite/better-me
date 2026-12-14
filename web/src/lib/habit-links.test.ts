import { describe, expect, it } from "vitest";
import { ALL_HABITS, filterOptions, habitLinks, visibleHabits, type HabitLinkInput } from "./habit-links";

const metrics = [{ id: "m_sleep" }, { id: "m_gym" }, { id: "m_mood" }, { id: "m_coffee" }];

function input(over: Partial<HabitLinkInput> = {}): HabitLinkInput {
  return {
    goals: [
      { id: "g_sleep", statement: "Sleep between 7 and 9 hours", metricId: "m_sleep" },
      { id: "g_move", statement: "Move most days", metricId: null },
      { id: "g_peace", statement: "Make peace with my father", metricId: null },
    ],
    tasks: [
      { id: "t_walk", goalId: null, title: "Walk at lunch this week" },
      { id: "t_old", goalId: null, title: "Finished one", doneOn: "2026-08-01" },
    ],
    goalMetrics: [
      { goalId: "g_sleep", metricId: "m_sleep" }, // same as metricId: listed once
      { goalId: "g_move", metricId: "m_gym" },
    ],
    taskMetrics: [
      { taskId: "t_walk", metricId: "m_gym" },
      { taskId: "t_old", metricId: "m_coffee" },
    ],
    routines: [
      { id: "r_am", name: "Morning", part: "morning", remind: false },
      { id: "r_pm", name: "Evening", part: "evening", remind: false },
    ],
    routineSteps: [
      { id: "s1", routineId: "r_am", kind: "measure", metricId: "m_mood" },
      { id: "s2", routineId: "r_am", kind: "measure", metricId: "m_sleep" },
      { id: "s3", routineId: "r_pm", kind: "measure", metricId: null }, // log the day
      { id: "s4", routineId: "r_pm", kind: "intention" },
    ],
    ...over,
  };
}

describe("habitLinks", () => {
  const links = habitLinks(input());

  it("links a habit to its goals, short-term goals and routines, each once", () => {
    expect(links.get("m_sleep")?.map((l) => l.key)).toEqual(["goal:g_sleep", "routine:r_am"]);
    expect(links.get("m_gym")?.map((l) => l.key)).toEqual(["goal:g_move", "task:t_walk"]);
    expect(links.get("m_mood")?.map((l) => l.name)).toEqual(["Morning"]);
  });

  it("leaves out finished short-term goals and 'log the day' steps", () => {
    expect(links.get("m_coffee")).toBeUndefined();
    expect([...links.values()].flat().some((l) => l.key === "routine:r_pm")).toBe(false);
  });
});

describe("filterOptions", () => {
  const links = habitLinks(input());

  it("offers only goals and routines with at least one habit, goals first", () => {
    const o = filterOptions(metrics.map((m) => m.id), links);
    expect(o.goals.map((l) => l.key)).toEqual(["goal:g_sleep", "goal:g_move", "task:t_walk"]);
    expect(o.routines.map((l) => l.key)).toEqual(["routine:r_am"]);
  });

  it("only counts habits that are shown", () => {
    const o = filterOptions(["m_mood"], links);
    expect(o.goals).toEqual([]);
    expect(o.routines.map((l) => l.key)).toEqual(["routine:r_am"]);
  });

  it("offers nothing when nothing is linked", () => {
    expect(filterOptions(["m_sleep"], habitLinks(input({ goals: [], routineSteps: [] })))).toEqual({
      goals: [],
      routines: [],
    });
  });
});

describe("visibleHabits", () => {
  const links = habitLinks(input());

  it("shows everything for 'all'", () => {
    expect(visibleHabits(metrics, links, ALL_HABITS)).toEqual(metrics);
  });

  it("shows only the habits linked to the chosen goal or routine", () => {
    expect(visibleHabits(metrics, links, "goal:g_move").map((m) => m.id)).toEqual(["m_gym"]);
    expect(visibleHabits(metrics, links, "routine:r_am").map((m) => m.id)).toEqual([
      "m_sleep",
      "m_mood",
    ]);
  });

  it("falls back to everything for a filter no habit carries any more", () => {
    expect(visibleHabits(metrics, links, "goal:gone")).toEqual(metrics);
  });
});
