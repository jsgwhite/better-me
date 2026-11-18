import { describe, expect, it } from "vitest";
import { planEntry, resolveHabit } from "./log-entry";
import type { Metric } from "./measurements";

const m = (id: string, name: string, rest: Partial<Metric> = {}): Metric => ({
  id, name, valueKind: "duration", evaluation: "none", ...rest,
});
const habits = [
  m("move", "Move / exercise", { evaluation: "at_least", target: 30, unit: "min" }),
  m("mood", "Mood", { valueKind: "rating" }),
  m("med", "Meditated", { valueKind: "bool" }),
  m("yt", "morning youtube reduction", { unit: "min" }),
];

describe("resolveHabit", () => {
  it("matches case- and punctuation-insensitively", () => {
    expect(resolveHabit(habits, "move exercise")).toMatchObject({ ok: true, metric: { id: "move" } });
    expect(resolveHabit(habits, "MOOD")).toMatchObject({ ok: true, metric: { id: "mood" } });
  });

  it("takes a unique prefix or contained word", () => {
    expect(resolveHabit(habits, "move")).toMatchObject({ ok: true, metric: { id: "move" } });
    expect(resolveHabit(habits, "youtube")).toMatchObject({ ok: true, metric: { id: "yt" } });
  });

  it("refuses to guess between two matches, and names them", () => {
    expect(resolveHabit(habits, "m")).toEqual({
      ok: false, reason: "ambiguous",
      candidates: ["Move / exercise", "Mood", "Meditated", "morning youtube reduction"],
    });
  });

  it("returns every real name when nothing matches, so the model can retry", () => {
    const r = resolveHabit(habits, "walk");
    expect(r).toMatchObject({ ok: false, reason: "none" });
    expect(!r.ok && r.candidates).toContain("Move / exercise");
  });
});

describe("planEntry", () => {
  const day = "2026-11-06";
  it("logs a number with the app's own neutral verdict", () => {
    expect(planEntry(habits[0], { value: 40, observedOn: day }, undefined, day)).toEqual({
      ok: true,
      entry: { metricId: "move", observedOn: day, state: "logged", value: 40, note: undefined },
      verdict: "met",
      replaced: null,
    });
  });

  it("reports what it replaces", () => {
    const p = planEntry(habits[0], { value: 40, observedOn: day },
      { metricId: "move", observedOn: day, state: "logged", value: 30 }, day);
    expect(p.ok && p.replaced).toEqual({ state: "logged", value: 30 });
  });

  it("coerces yes/no, defaulting to yes", () => {
    expect(planEntry(habits[2], { observedOn: day }, undefined, day)).toMatchObject({ entry: { value: 1 } });
    expect(planEntry(habits[2], { value: false, observedOn: day }, undefined, day)).toMatchObject({ entry: { value: 0 } });
  });

  it("records a skip with no value", () => {
    const p = planEntry(habits[0], { state: "skipped", observedOn: day }, undefined, day);
    expect(p).toMatchObject({ ok: true, verdict: "skipped" });
    expect(p.ok && p.entry).toEqual({ metricId: "move", observedOn: day, state: "skipped", note: undefined });
  });

  it("explains bad input instead of storing it", () => {
    expect(planEntry(habits[1], { value: 11, observedOn: day }, undefined, day))
      .toEqual({ ok: false, message: '"Mood" is a rating from 0 to 10.' });
    expect(planEntry(habits[0], { value: true, observedOn: day }, undefined, day))
      .toEqual({ ok: false, message: '"Move / exercise" needs a number in min.' });
    expect(planEntry(habits[0], { value: 10, observedOn: "2026-11-07" }, undefined, day))
      .toMatchObject({ ok: false, message: expect.stringContaining("future") });
  });
});
