import { describe, expect, it } from "vitest";
import { habitsToday } from "./habits-today";
import type { Snapshot } from "./store/types";

const snap = {
  metrics: [
    { id: "m_walk", name: "Walk", valueKind: "duration", evaluation: "at_least", target: 20, unit: "min" },
    { id: "m_med", name: "Medication (as prescribed)", valueKind: "bool", evaluation: "none" },
    { id: "m_mood", name: "Mood", valueKind: "rating", evaluation: "none" },
  ],
  entries: [
    { metricId: "m_walk", observedOn: "2026-11-06", state: "logged", value: 15, note: "after pharmacy" },
    { metricId: "m_med", observedOn: "2026-11-06", state: "logged", value: 1 },
    { metricId: "m_walk", observedOn: "2026-11-05", state: "logged", value: 40 },
  ],
  routines: [
    { id: "r1", name: "First action", part: "morning", anchor: "the pharmacy visit", remind: false },
  ],
  routineSteps: [{ id: "s1", routineId: "r1", kind: "measure", metricId: "m_walk" }],
  piemRatings: [],
  stepResponses: [],
} as unknown as Snapshot;

describe("habitsToday", () => {
  it("reads only the asked-for day, with neutral verdicts", () => {
    const t = habitsToday(snap, "2026-11-06");
    expect(t.habits).toEqual([
      { name: "Walk", unit: "min", value: 15, state: "logged", verdict: "under", note: "after pharmacy" },
      { name: "Medication (as prescribed)", unit: undefined, value: 1, state: "logged", verdict: "logged", note: undefined },
      { name: "Mood", unit: undefined, value: undefined, state: "not logged", verdict: "none", note: undefined },
    ]);
  });

  it("shows each routine's cue and whether today's data covers it", () => {
    expect(habitsToday(snap, "2026-11-06").routines).toEqual([
      { name: "First action", cue: "After the pharmacy visit", timeOfDay: undefined, steps: 1, doneToday: true },
    ]);
    expect(habitsToday(snap, "2026-11-07").routines[0].doneToday).toBe(false);
  });
});
